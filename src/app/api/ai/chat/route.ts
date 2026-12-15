import { connection, NextRequest, NextResponse } from "next/server";
import { getAiStatus } from "@/lib/ai/provider";
import { answerRescueChat } from "@/lib/ai/rescue-assistant";
import { withAiResponseCache } from "@/lib/ai/response-cache";
import { getCachedPublicCatalog } from "@/lib/cached-marketplace";
import { clientRateKey, rateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const maxDuration = 25;

export async function POST(request: NextRequest) {
  try {
    await connection();
    const limit = rateLimit(clientRateKey(request, "ai-chat"), 30, 60_000);
    if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

    const body = await request.json().catch(() => null);
    const message = typeof body?.message === "string" ? body.message.trim().slice(0, 400) : "";
    const locale = body?.locale === "bn" ? "bn" : "en";

    const { products } = await getCachedPublicCatalog({ limit: 140 });
    const aiStatus = getAiStatus();

    const { value, cached, latencyMs } = await withAiResponseCache({
      namespace: `rescue-chat:${aiStatus.provider}:${locale}:${products.length}`,
      payload: { message, locale },
      ttlMs: 5 * 60 * 1000,
      compute: () =>
        answerRescueChat({
          message,
          catalog: products,
          locale,
          allowModelNarration: true,
        }),
    });

    return NextResponse.json(
      {
        ...value,
        provenance: {
          ...value.provenance,
          cached,
          latencyMs,
        },
      },
      {
        headers: {
          "x-clearcart-ai-cache": cached ? "HIT" : "MISS",
        },
      },
    );
  } catch (error) {
    console.error("Rescue AI chat error:", error);
    return NextResponse.json(
      { error: "Clear Cart AI is temporarily busy. Please try again." },
      { status: 500 },
    );
  }
}
