import { connection, NextRequest, NextResponse } from "next/server";
import { assessPriceFairness } from "@/lib/ai/price-fairness";

/** Keep parity with listing-assist under free-tier Gemini latency. */
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  try {
    // Ensure GEMINI_API_KEY is read at request time, not build/prerender time.
    // Left intentionally unauthenticated so product detail pages can show fairness
    // to shoppers; listing-assist remains seller-gated.
    await connection();
    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "Product";
    const originalPrice = Number(body?.original_price);
    const discountedPrice = Number(body?.discounted_price);

    if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
      return NextResponse.json({ error: "Original price is required." }, { status: 400 });
    }
    if (!Number.isFinite(discountedPrice) || discountedPrice < 0) {
      return NextResponse.json({ error: "Discounted price is required." }, { status: 400 });
    }

    const result = await assessPriceFairness({
      name,
      category: typeof body.category === "string" ? body.category : undefined,
      original_price: originalPrice,
      discounted_price: discountedPrice,
      expiry_date: typeof body.expiry_date === "string" ? body.expiry_date : null,
      date_type: typeof body.date_type === "string" ? body.date_type : null,
      demand_level: typeof body.demand_level === "string" ? body.demand_level : null,
      stock: body.stock === "" || body.stock == null ? null : Number(body.stock),
      price_floor: body.price_floor === "" || body.price_floor == null
        ? null
        : Number(body.price_floor),
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Price fairness error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to check price fairness" },
      { status: 500 },
    );
  }
}
