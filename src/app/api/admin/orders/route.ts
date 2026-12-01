import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authz";

export async function GET(request: NextRequest) {
  try {
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
    const pageSize = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("pageSize") || 20)));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    // Admins need broader order visibility than buyer RLS allows.
    // Prefer service-role if configured; otherwise return only what RLS permits + a hint.
    try {
      const { createSupabaseServiceClient } = await import("@/lib/supabase/admin");
      const service = createSupabaseServiceClient();
      const { data, error, count } = await service
        .from("orders")
        .select(`
          id,
          user_id,
          total,
          status,
          created_at,
          order_items (
            id,
            quantity,
            price,
            product_id
          )
        `, { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) {
        console.error("Admin orders service query error:", error);
        return NextResponse.json({ error: "Unable to load orders" }, { status: 500 });
      }

      return NextResponse.json({
        items: data ?? [],
        page,
        pageSize,
        total: count ?? 0,
        source: "service_role",
      });
    } catch {
      const { data, error, count } = await authz.supabase
        .from("orders")
        .select("id, user_id, total, status, created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);

      if (error) {
        return NextResponse.json({ error: "Unable to load orders" }, { status: 500 });
      }

      return NextResponse.json({
        items: data ?? [],
        page,
        pageSize,
        total: count ?? 0,
        source: "session",
        hint: "Set SUPABASE_SERVICE_ROLE_KEY for full admin order visibility.",
      });
    }
  } catch (error) {
    console.error("Admin orders GET error:", error);
    return NextResponse.json({ error: "Unable to load orders" }, { status: 500 });
  }
}
