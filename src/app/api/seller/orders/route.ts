import { NextRequest, NextResponse } from "next/server";
import { requireApprovedSeller } from "@/lib/authz";
import { revalidateOrderAndCatalogCache } from "@/lib/cache-tags";
import { assessExpiryTransparency } from "@/lib/expiry-transparency";
import { isProductUuid } from "@/lib/product-id";
import {
  aggregateSellerOrders,
  type SellerOrderLineInput,
} from "@/lib/seller-orders";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

type RawOrderJoin = {
  id?: string | null;
  user_id?: string | null;
  status?: string | null;
  created_at?: string | null;
  delivery_name?: string | null;
  delivery_phone?: string | null;
  delivery_address?: string | null;
};

export async function GET() {
  try {
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const { supabase, user } = authz;

    const { data: products, error: productsError } = await supabase
      .from("products")
      .select("id, name, stock_unit")
      .eq("seller_id", user.id);

    if (productsError) {
      console.error("Seller orders products lookup error:", productsError);
      return NextResponse.json({ error: "Unable to load seller products" }, { status: 500 });
    }

    const sellerProducts = products ?? [];
    if (sellerProducts.length === 0) {
      return NextResponse.json(aggregateSellerOrders([]));
    }

    const productMap = new Map(
      sellerProducts.map((p) => [
        p.id,
        {
          name: p.name || "Product",
          unit: (p.stock_unit === "kg" ? "kg" : "piece") as "piece" | "kg",
        },
      ]),
    );
    const productIds = [...productMap.keys()];

    let serviceClient: ReturnType<typeof createSupabaseServiceClient> | null = null;
    try {
      serviceClient = createSupabaseServiceClient();
    } catch {
      serviceClient = null;
    }
    const client = serviceClient ?? supabase;

    let rawLines: Array<{
      id: unknown;
      order_id: string | null;
      product_id: string | null;
      quantity: unknown;
      price: unknown;
      orders: RawOrderJoin | RawOrderJoin[] | null;
    }> = [];

    const primaryQuery = await client
      .from("order_items")
      .select(`
        id,
        order_id,
        product_id,
        quantity,
        price,
        orders (
          id,
          user_id,
          status,
          created_at,
          delivery_name,
          delivery_phone,
          delivery_address
        )
      `)
      .in("product_id", productIds);

    if (primaryQuery.error) {
      const legacyQuery = await client
        .from("order_items")
        .select(`
          id,
          order_id,
          product_id,
          quantity,
          price,
          orders (
            id,
            user_id,
            status,
            created_at
          )
        `)
        .in("product_id", productIds);

      if (legacyQuery.error) {
        console.error("Seller orders query error:", legacyQuery.error);
        return NextResponse.json({
          ...aggregateSellerOrders([]),
          hint: "Order history unavailable until order RLS migration is applied.",
        });
      }
      rawLines = (legacyQuery.data ?? []) as typeof rawLines;
    } else {
      rawLines = (primaryQuery.data ?? []) as typeof rawLines;
    }

    const orderIds = [
      ...new Set(
        rawLines
          .map((line) => line.order_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    ];

    const totalLinesByOrder = new Map<string, number>();
    if (orderIds.length > 0) {
      const { data: allOrderLines } = await client
        .from("order_items")
        .select("order_id")
        .in("order_id", orderIds);
      for (const row of allOrderLines ?? []) {
        if (row.order_id) {
          totalLinesByOrder.set(row.order_id, (totalLinesByOrder.get(row.order_id) ?? 0) + 1);
        }
      }
    }

    // Backfill buyer display name from profiles when an older pre-014 order had no delivery_name
    const missingNameBuyerIds = [
      ...new Set(
        rawLines.flatMap((row) => {
          const orderObj = Array.isArray(row.orders) ? row.orders[0] : row.orders;
          if (!orderObj?.user_id || orderObj.delivery_name?.trim()) return [];
          return [orderObj.user_id];
        }),
      ),
    ];
    const buyerNames = new Map<string, string>();
    if (missingNameBuyerIds.length > 0 && serviceClient) {
      const { data: buyerProfiles } = await serviceClient
        .from("profiles")
        .select("id, full_name, email")
        .in("id", missingNameBuyerIds);
      for (const profile of buyerProfiles ?? []) {
        const label =
          (profile.full_name ?? "").trim() ||
          (profile.email ? profile.email.split("@")[0] : "") ||
          "Clear Cart Customer";
        buyerNames.set(profile.id, label);
      }
    }

    const normalized: SellerOrderLineInput[] = rawLines.flatMap((row) => {
      if (!row.order_id || !row.product_id) return [];
      const orderRecord = Array.isArray(row.orders) ? row.orders[0] : row.orders;
      if (!orderRecord) return [];
      const meta = productMap.get(row.product_id);
      const fallbackBuyer = orderRecord.user_id ? buyerNames.get(orderRecord.user_id) : undefined;
      return [
        {
          id: String(row.id),
          order_id: String(row.order_id),
          product_id: String(row.product_id),
          product_name: meta?.name ?? "Product",
          stock_unit: meta?.unit ?? "piece",
          quantity: Number(row.quantity) || 0,
          price: Number(row.price) || 0,
          order_status: String(orderRecord.status ?? "pending"),
          order_created_at: String(orderRecord.created_at ?? ""),
          delivery_name: orderRecord.delivery_name?.trim() || fallbackBuyer || null,
          delivery_phone: orderRecord.delivery_phone ?? null,
          delivery_address: orderRecord.delivery_address ?? null,
          total_order_lines: totalLinesByOrder.get(String(row.order_id)),
        },
      ];
    });

    return NextResponse.json(aggregateSellerOrders(normalized));
  } catch (error) {
    console.error("Unexpected seller orders GET error:", error);
    return NextResponse.json({ error: "Unable to load seller orders" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const { supabase, user } = authz;
    const body = await request.json().catch(() => null);
    const orderId = typeof body?.order_id === "string" ? body.order_id.trim() : "";
    const nextStatus = typeof body?.status === "string" ? body.status.trim() : "";

    if (!isProductUuid(orderId)) {
      return NextResponse.json({ error: "Valid order ID is required" }, { status: 400 });
    }
    if (nextStatus !== "confirmed" && nextStatus !== "delivered" && nextStatus !== "cancelled") {
      return NextResponse.json(
        { error: "Sellers can transition orders to confirmed, delivered, or cancelled." },
        { status: 400 },
      );
    }

    // 1. Prefer SECURITY DEFINER RPC (migrations/018_seller_order_fulfillment.sql),
    // which atomically validates ownership, restores stock on cancel, and works even
    // when SUPABASE_SERVICE_ROLE_KEY is not configured in serverless env.
    const rpcResult = await supabase.rpc("seller_set_order_status", {
      p_order_id: orderId,
      p_status: nextStatus,
    });

    if (!rpcResult.error) {
      revalidateOrderAndCatalogCache();
      return NextResponse.json({ id: orderId, status: nextStatus });
    }

    const rpcMessage = rpcResult.error.message || "";
    const rpcMissing =
      rpcResult.error.code === "PGRST202" ||
      rpcResult.error.code === "42883" ||
      /could not find the function|seller_set_order_status/i.test(rpcMessage);

    if (!rpcMissing) {
      const status = /unauthorized|not found for this seller|active seller/i.test(rpcMessage)
        ? 403
        : /order not found/i.test(rpcMessage)
          ? 404
          : 400;
      return NextResponse.json({ error: rpcMessage || "Unable to update order" }, { status });
    }

    // 2. Fallback when migration 018 has not yet been applied in Supabase SQL Editor
    let service: ReturnType<typeof createSupabaseServiceClient> | null = null;
    try {
      service = createSupabaseServiceClient();
    } catch {
      service = null;
    }
    const client = service ?? supabase;

    const { data: orderItems, error: itemsError } = await client
      .from("order_items")
      .select(`
        id,
        product_id,
        quantity,
        products (
          id,
          seller_id,
          name,
          description,
          category,
          stock,
          expiry_date,
          date_type,
          deleted_at
        )
      `)
      .eq("order_id", orderId);

    if (itemsError || !orderItems || orderItems.length === 0) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const ownsAtLeastOneLine = orderItems.some((item) => {
      const prod = Array.isArray(item.products) ? item.products[0] : item.products;
      return (prod as { seller_id?: string | null } | null)?.seller_id === user.id;
    });

    if (!ownsAtLeastOneLine) {
      return NextResponse.json(
        { error: "You do not own any products in this order." },
        { status: 403 },
      );
    }

    const { data: currentOrder } = await client
      .from("orders")
      .select("id, status")
      .eq("id", orderId)
      .maybeSingle();

    if (!currentOrder) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    if (currentOrder.status === nextStatus) {
      return NextResponse.json({ id: orderId, status: nextStatus });
    }

    const allowedTransition =
      (currentOrder.status === "pending" &&
        (nextStatus === "confirmed" || nextStatus === "delivered" || nextStatus === "cancelled")) ||
      (currentOrder.status === "confirmed" &&
        (nextStatus === "delivered" || nextStatus === "cancelled"));

    if (!allowedTransition) {
      return NextResponse.json(
        { error: `Cannot move order from ${currentOrder.status} to ${nextStatus}.` },
        { status: 400 },
      );
    }

    // Restore stock for non-deleted, still-sellable listings when cancelling
    if (nextStatus === "cancelled") {
      for (const item of orderItems) {
        const prod = (Array.isArray(item.products) ? item.products[0] : item.products) as {
          id?: string;
          seller_id?: string | null;
          name?: string | null;
          description?: string | null;
          category?: string | null;
          stock?: number | string | null;
          expiry_date?: string | null;
          date_type?: string | null;
          deleted_at?: string | null;
        } | null;
        if (!prod?.id || prod.deleted_at) continue;
        if (!service && prod.seller_id !== user.id) continue;

        const sellable = assessExpiryTransparency({
          name: prod.name,
          description: prod.description,
          category: prod.category,
          expiry_date: prod.expiry_date,
          date_type: prod.date_type,
        }).isPurchasable;
        if (!sellable) continue;

        const restoredStock = Math.max(0, Number(prod.stock ?? 0)) + Math.max(0, Number(item.quantity ?? 0));
        await client
          .from("products")
          .update({ stock: restoredStock })
          .eq("id", prod.id);
      }
    }

    const { data: updatedRows, error: updateError } = await client
      .from("orders")
      .update({ status: nextStatus })
      .eq("id", orderId)
      .select("id, status");

    if (updateError || !updatedRows || updatedRows.length === 0) {
      console.error("Seller order status update error:", updateError);
      return NextResponse.json(
        {
          error:
            updateError?.message ||
            "Order update requires applying migrations/018_seller_order_fulfillment.sql in Supabase.",
        },
        { status: service ? 500 : 503 },
      );
    }

    revalidateOrderAndCatalogCache();
    return NextResponse.json({ id: orderId, status: nextStatus });
  } catch (error) {
    console.error("Unexpected seller orders PATCH error:", error);
    return NextResponse.json({ error: "Unable to update order" }, { status: 500 });
  }
}
