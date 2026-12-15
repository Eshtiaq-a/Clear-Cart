import { NextResponse } from "next/server";
import { getCachedSimilarProducts } from "@/lib/cached-marketplace";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const products = await getCachedSimilarProducts(id);
    return NextResponse.json(products, {
      headers: {
        "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    console.error("Unexpected similar products error:", error);
    return NextResponse.json([]);
  }
}
