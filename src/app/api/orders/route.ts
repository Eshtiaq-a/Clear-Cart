import { NextResponse } from "next/server";
import { loadBuyerOrders } from "@/lib/buyer-orders";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { orders, error } = await loadBuyerOrders(supabase, user.id);
    if (error) {
      return NextResponse.json({ error }, { status: 500 });
    }

    return NextResponse.json(orders);
  } catch (error) {
    console.error("Unexpected orders fetch error:", error);
    return NextResponse.json({ error: "Unable to load orders" }, { status: 500 });
  }
}
