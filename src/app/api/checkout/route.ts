import { NextResponse } from "next/server";
import { requireAuthenticated } from "@/lib/authz";
import { revalidateOrderAndCatalogCache } from "@/lib/cache-tags";
import { validateDeliveryDetails } from "@/lib/checkout-details";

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
    const idempotencyKey = typeof body?.idempotency_key === "string"
      ? body.idempotency_key.trim().slice(0, 80)
      : "";
    if (!idempotencyKey) {
      return NextResponse.json({ error: "Missing checkout confirmation key." }, { status: 400 });
    }

    const { data: orderId, error: checkoutError } = await authz.supabase
      .rpc("place_cod_order", {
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
      // Surface known business errors; hide unexpected DB internals.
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
