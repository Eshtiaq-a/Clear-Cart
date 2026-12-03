import { NextRequest, NextResponse } from "next/server";
import { getPublicCatalog } from "@/lib/public-catalog";

export async function GET(request: NextRequest) {
  const category = request.nextUrl.searchParams.get("category")?.trim();

  try {
    const { products, source } = await getPublicCatalog({ category });
    return NextResponse.json(products, {
      headers: { "x-lastcall-catalog": source },
    });
  } catch (error) {
    console.error("Unexpected products list error:", error);
    return NextResponse.json(
      { error: "Unable to load products" },
      { status: 500 },
    );
  }
}
