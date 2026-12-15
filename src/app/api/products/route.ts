import { NextRequest, NextResponse } from "next/server";
import { getCachedPublicCatalog } from "@/lib/cached-marketplace";

export async function GET(request: NextRequest) {
  const category = request.nextUrl.searchParams.get("category")?.trim();
  const paging = request.nextUrl.searchParams.has("offset") || request.nextUrl.searchParams.has("limit");
  const offset = Math.max(0, Number(request.nextUrl.searchParams.get("offset")) || 0);
  const limit = paging
    ? Math.min(48, Math.max(1, Number(request.nextUrl.searchParams.get("limit")) || 24))
    : 100;

  try {
    const { products, source } = await getCachedPublicCatalog({
      category,
      limit: offset + limit + 1,
    });
    const page = products.slice(offset, offset + limit);
    const hasMore = products.length > offset + limit;
    return NextResponse.json(page, {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        "x-lastcall-catalog": source,
        "x-catalog-offset": String(offset),
        "x-catalog-limit": String(limit),
        "x-catalog-has-more": hasMore ? "1" : "0",
      },
    });
  } catch (error) {
    console.error("Unexpected products list error:", error);
    return NextResponse.json(
      { error: "Unable to load products" },
      { status: 500 },
    );
  }
}
