import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authz";

export async function GET(request: NextRequest) {
  try {
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";
    const includeDeleted = request.nextUrl.searchParams.get("includeDeleted") === "1";
    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
    const pageSize = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("pageSize") || 20)));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = authz.supabase
      .from("products")
      .select(
        "id, seller_id, name, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, created_at, deleted_at",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .range(from, to);

    if (!includeDeleted) {
      query = query.is("deleted_at", null);
    }

    const { data, error, count } = await query;
    if (error) {
      const fallback = await authz.supabase
        .from("products")
        .select(
          "id, seller_id, name, category, original_price, discounted_price, stock, image_url, created_at",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .range(from, to);
      if (fallback.error) {
        return NextResponse.json({ error: "Unable to load products" }, { status: 500 });
      }
      return NextResponse.json({
        items: fallback.data ?? [],
        page,
        pageSize,
        total: fallback.count ?? 0,
      });
    }

    const items = q
      ? (data ?? []).filter((row) => `${row.name} ${row.category}`.toLowerCase().includes(q))
      : (data ?? []);

    return NextResponse.json({
      items,
      page,
      pageSize,
      total: count ?? items.length,
    });
  } catch (error) {
    console.error("Admin products GET error:", error);
    return NextResponse.json({ error: "Unable to load products" }, { status: 500 });
  }
}
