import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authz";
import { revalidateOrderAndCatalogCache } from "@/lib/cache-tags";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const body = await request.json().catch(() => null);
    const status = body?.status;
    if (!["pending", "confirmed", "delivered", "cancelled"].includes(status)) {
      return NextResponse.json({ error: "Invalid order status" }, { status: 400 });
    }

    const { data, error } = await authz.supabase.rpc("admin_set_order_status", {
      p_order_id: id,
      p_status: status,
    });

    if (error) {
      return NextResponse.json({ error: error.message || "Unable to update order" }, { status: 400 });
    }

    revalidateOrderAndCatalogCache();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Admin order PATCH error:", error);
    return NextResponse.json({ error: "Unable to update order" }, { status: 500 });
  }
}
