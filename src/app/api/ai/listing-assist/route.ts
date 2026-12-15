import { connection, NextRequest, NextResponse } from "next/server";
import { assistListing } from "@/lib/ai/listing-assist";
import { requireApprovedSeller } from "@/lib/authz";
import { clientRateKey, rateLimit, rateLimitResponse } from "@/lib/rate-limit";

/** Gemini free-tier can take 15–20s when overloaded. */
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  try {
    // Ensure GEMINI_API_KEY is read at request time, not build/prerender time.
    await connection();
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const limit = rateLimit(clientRateKey(request, `listing-assist:${authz.user.id}`), 12, 60_000);
    if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json({ error: "Product name is required for AI listing help." }, { status: 400 });
    }

    const result = await assistListing({
      name,
      category: typeof body.category === "string" ? body.category : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
      original_price: body.original_price === "" || body.original_price == null
        ? undefined
        : Number(body.original_price),
      stock: body.stock === "" || body.stock == null ? undefined : Number(body.stock),
      stock_unit: body.stock_unit === "kg" ? "kg" : "piece",
      expiry_date: typeof body.expiry_date === "string" ? body.expiry_date : null,
      date_type: typeof body.date_type === "string" ? body.date_type : null,
      demand_level: typeof body.demand_level === "string" ? body.demand_level : undefined,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Listing assist error:", error);
    return NextResponse.json(
      { error: "Unable to generate listing help" },
      { status: 500 },
    );
  }
}
