import { connection, NextRequest, NextResponse } from "next/server";
import { recognizeProduct } from "@/lib/ai/product-recognition";
import { requireApprovedSeller } from "@/lib/authz";
import type { GeminiImageInput } from "@/lib/ai/gemini";
import { clientRateKey, rateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const maxDuration = 30;

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function parseImage(body: Record<string, unknown>): GeminiImageInput | null {
  const mimeType = typeof body.image_mime_type === "string" ? body.image_mime_type : "";
  const base64 = typeof body.image_base64 === "string" ? body.image_base64.trim() : "";
  if (!base64) return null;
  if (!ALLOWED_MIME.has(mimeType)) return null;
  // Guard oversized payloads (~4MB decoded upper bound for free-tier friendliness).
  if (base64.length > 5_500_000) return null;
  return {
    mimeType: mimeType as GeminiImageInput["mimeType"],
    base64: base64.replace(/^data:[^;]+;base64,/, ""),
  };
}

export async function POST(request: NextRequest) {
  try {
    await connection();
    const authz = await requireApprovedSeller();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const limit = rateLimit(clientRateKey(request, `recognition:${authz.user.id}`), 8, 60_000);
    if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

    const body = await request.json() as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const image = parseImage(body);

    if (!name && !image) {
      return NextResponse.json(
        { error: "Provide a product name and/or product image for recognition." },
        { status: 400 },
      );
    }

    if (body.image_base64 && !image) {
      return NextResponse.json(
        { error: "Image must be JPG, PNG, WEBP, or GIF and under size limits." },
        { status: 400 },
      );
    }

    const result = await recognizeProduct({
      name,
      category,
      image,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Product recognition error:", error);
    return NextResponse.json(
      { error: "Unable to analyze product image" },
      { status: 500 },
    );
  }
}
