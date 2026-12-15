import { connection, NextRequest, NextResponse } from "next/server";
import { assistListing } from "@/lib/ai/listing-assist";
import { getAiStatus } from "@/lib/ai/provider";
import { withAiResponseCache } from "@/lib/ai/response-cache";
import { requireApprovedSeller } from "@/lib/authz";
import { clientRateKey, rateLimit, rateLimitResponse } from "@/lib/rate-limit";

/** Gemini free-tier can take 15–20s when overloaded. */
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  try {
    await connection();
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const limit = rateLimit(clientRateKey(request, `listing-assist:${authz.user.id}`), 20, 60_000);
    if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json({ error: "Product name is required for AI listing help." }, { status: 400 });
    }

    const input = {
      name,
      category: typeof body.category === "string" ? body.category : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
      original_price: body.original_price === "" || body.original_price == null
        ? undefined
        : Number(body.original_price),
      stock: body.stock === "" || body.stock == null ? undefined : Number(body.stock),
      stock_unit: (body.stock_unit === "kg" ? "kg" : "piece") as "kg" | "piece",
      expiry_date: typeof body.expiry_date === "string" ? body.expiry_date : null,
      date_type: typeof body.date_type === "string" ? body.date_type : null,
      demand_level: typeof body.demand_level === "string" ? body.demand_level : undefined,
    };

    const aiStatus = getAiStatus();
    const { value, cached, latencyMs, cacheKey } = await withAiResponseCache({
      namespace: `listing-assist:${aiStatus.provider}:${aiStatus.textModel ?? "rules"}`,
      payload: input,
      compute: () => assistListing(input),
    });

    return NextResponse.json(
      {
        ...value,
        provenance: {
          source: value.source,
          model: value.source === "rules" ? "clearcart-local-rules-v1" : aiStatus.textModel,
          cached,
          latencyMs,
          cacheKey: cacheKey.slice(0, 12),
          deterministicGuard: true,
        },
      },
      {
        headers: {
          "x-clearcart-ai-cache": cached ? "HIT" : "MISS",
        },
      },
    );
  } catch (error) {
    console.error("Listing assist error:", error);
    return NextResponse.json(
      { error: "Unable to generate listing help" },
      { status: 500 },
    );
  }
}
