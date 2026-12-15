import { NextResponse } from "next/server";
import { getCachedProductById } from "@/lib/cached-marketplace";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  try {
    const { product, source } = await getCachedProductById(id);
    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }
    return NextResponse.json(product, {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        "x-lastcall-catalog": source,
      },
    });
  } catch (error) {
    console.error("Unexpected product detail error:", error);
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }
}
