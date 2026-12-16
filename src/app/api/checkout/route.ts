import { NextResponse } from "next/server";
import { requireAuthenticated } from "@/lib/authz";
import { revalidateOrderAndCatalogCache } from "@/lib/cache-tags";
import { isServerCartRowSellable, type ServerCartRow } from "@/lib/cart-reconcile";
import { validateDeliveryDetails } from "@/lib/checkout-details";
import { isProductUuid } from "@/lib/product-id";

type ExpectedItem = {
  product_id: string;
  quantity: number;
};

function parseExpectedItems(raw: unknown): ExpectedItem[] | null {
  if (!Array.isArray(raw)) return null;
  const parsed: ExpectedItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const pid =
      typeof (entry as { product_id?: unknown }).product_id === "string"
        ? (entry as { product_id: string }).product_id.trim()
        : "";
    const qty = Number((entry as { quantity?: unknown }).quantity);
    if (isProductUuid(pid) && Number.isFinite(qty) && qty > 0 && qty <= 100) {
      parsed.push({ product_id: pid, quantity: Math.round(qty * 100) / 100 });
    }
  }
  return parsed.length > 0 ? parsed : null;
}

export async function POST(request: Request) {
  try {
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const body = await request.json().catch(() => null);
    const delivery = validateDeliveryDetails({
      name: body?.delivery_name,
      phone: body?.delivery_phone,
      address: body?.delivery_address,
    });
    if (!delivery.ok) {
      return NextResponse.json({ error: delivery.error }, { status: 400 });
    }
    const idempotencyKey =
      typeof body?.idempotency_key === "string"
        ? body.idempotency_key.trim().slice(0, 80)
        : "";
    if (!idempotencyKey) {
      return NextResponse.json({ error: "Missing checkout confirmation key." }, { status: 400 });
    }

    // Reconcile Postgres cart_items against what the shopper actually reviewed on /checkout
    // and purge any hidden expired/sold-out zombie rows (such as an old expired "orange" row)
    // so place_cod_order never fails on invisible leftovers from earlier sessions.
    const expectedItems = parseExpectedItems(body?.expected_items);
    const expectedMap = expectedItems
      ? new Map(expectedItems.map((item) => [item.product_id, item.quantity]))
      : null;

    if (expectedMap) {
      const simpleCart = await authz.supabase
        .from("cart_items")
        .select("id, product_id, quantity")
        .eq("user_id", authz.user.id);

      if (!simpleCart.error && Array.isArray(simpleCart.data)) {
        const idsToDelete: string[] = [];
        const seenProductIds = new Set<string>();

        for (const row of simpleCart.data as Array<{
          id: string;
          product_id: string;
          quantity: number | string;
        }>) {
          if (!expectedMap.has(row.product_id) || seenProductIds.has(row.product_id)) {
            idsToDelete.push(row.id);
            continue;
          }
          seenProductIds.add(row.product_id);
          const wantedQty = expectedMap.get(row.product_id)!;
          if (Number(row.quantity) !== wantedQty) {
            await authz.supabase
              .from("cart_items")
              .update({ quantity: wantedQty })
              .eq("id", row.id)
              .eq("user_id", authz.user.id);
          }
        }

        if (idsToDelete.length > 0) {
          await authz.supabase
            .from("cart_items")
            .delete()
            .in("id", idsToDelete)
            .eq("user_id", authz.user.id);
        }

        for (const [pid, qty] of expectedMap.entries()) {
          if (!seenProductIds.has(pid)) {
            await authz.supabase
              .from("cart_items")
              .insert({ user_id: authz.user.id, product_id: pid, quantity: qty });
          }
        }
      }
    } else {
      const currentCartQuery = await authz.supabase
        .from("cart_items")
        .select(`
          id,
          product_id,
          quantity,
          products (
            id,
            name,
            description,
            category,
            original_price,
            discounted_price,
            stock,
            stock_unit,
            image_url,
            expiry_date,
            date_type,
            deleted_at
          )
        `)
        .eq("user_id", authz.user.id);

      if (!currentCartQuery.error && Array.isArray(currentCartQuery.data)) {
        const existingRows = (currentCartQuery.data as unknown as ServerCartRow[]).map((row) => ({
          ...row,
          products: Array.isArray(row.products) ? (row.products[0] ?? null) : row.products,
        }));

        const idsToDelete = existingRows
          .filter((row) => !isServerCartRowSellable(row).sellable)
          .map((row) => row.id);

        if (idsToDelete.length > 0 && idsToDelete.length < existingRows.length) {
          await authz.supabase
            .from("cart_items")
            .delete()
            .in("id", idsToDelete)
            .eq("user_id", authz.user.id);
        }
      }
    }

    const { data: orderId, error: checkoutError } = await authz.supabase.rpc("place_cod_order", {
      p_idempotency_key: idempotencyKey,
      p_delivery_name: delivery.value.name,
      p_delivery_phone: delivery.value.phone,
      p_delivery_address: delivery.value.address,
    });

    if (checkoutError) {
      console.error("Checkout RPC error:", checkoutError);
      const message = checkoutError.message || "Unable to place order";
      if (/unauthorized/i.test(message)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const safe =
        /cart is empty|no longer available|left in stock|expires before|cannot be ordered|not eligible for sale|not available for purchase|delivery address|mobile number|receiving the order/i.test(
          message,
        )
          ? message
          : "Unable to place order";
      return NextResponse.json({ error: safe }, { status: 400 });
    }

    if (!orderId) {
      return NextResponse.json({ error: "Unable to place order" }, { status: 500 });
    }

    revalidateOrderAndCatalogCache();
    return NextResponse.json({ id: orderId }, { status: 201 });
  } catch (error) {
    console.error("Unexpected checkout error:", error);
    return NextResponse.json({ error: "Unable to place order" }, { status: 500 });
  }
}
