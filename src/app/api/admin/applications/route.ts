import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authz";

export async function GET(request: NextRequest) {
  try {
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const status = request.nextUrl.searchParams.get("status")?.trim();
    const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";
    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
    const pageSize = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("pageSize") || 20)));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = authz.supabase
      .from("seller_applications")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (status === "pending" || status === "approved" || status === "rejected") {
      query = query.eq("status", status);
    }

    const { data, error, count } = await query;
    if (error) {
      console.error("Admin applications list error:", error);
      return NextResponse.json({ error: "Unable to load applications" }, { status: 500 });
    }

    const filtered = q
      ? (data ?? []).filter((row) => {
        const haystack = [
          row.full_name,
          row.email,
          row.shop_name,
          row.phone,
          row.product_categories,
        ].join(" ").toLowerCase();
        return haystack.includes(q);
      })
      : (data ?? []);

    return NextResponse.json({
      items: filtered,
      page,
      pageSize,
      total: count ?? filtered.length,
    });
  } catch (error) {
    console.error("Unexpected admin applications GET error:", error);
    return NextResponse.json({ error: "Unable to load applications" }, { status: 500 });
  }
}
