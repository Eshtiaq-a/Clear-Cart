import { NextResponse } from "next/server";
import { requireAuthenticated } from "@/lib/authz";

export async function POST() {
  try {
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const { data: orderId, error: checkoutError } = await authz.supabase
      .rpc("place_cod_order");

    if (checkoutError) {
      console.error("Checkout RPC error:", checkoutError);
      const message = checkoutError.message || "Unable to place order";
      if (/unauthorized/i.test(message)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      // Surface known business errors; hide unexpected DB internals.
      const safe =
        /cart is empty|no longer available|left in stock|expires before|cannot be ordered/i.test(
          message,
        )
          ? message
          : "Unable to place order";
      return NextResponse.json({ error: safe }, { status: 400 });
    }

    if (!orderId) {
      return NextResponse.json({ error: "Unable to place order" }, { status: 500 });
    }

    return NextResponse.json({ id: orderId }, { status: 201 });
  } catch (error) {
    console.error("Unexpected checkout error:", error);
    return NextResponse.json({ error: "Unable to place order" }, { status: 500 });
  }
}
