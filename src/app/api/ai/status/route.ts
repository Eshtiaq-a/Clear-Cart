import { connection, NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/ai/gemini";

export async function GET() {
  // Next.js 16 + cacheComponents can bake process.env at build time.
  // Wait for a real request so Vercel runtime secrets are visible.
  await connection();

  const configured = isGeminiConfigured();
  return NextResponse.json({
    geminiConfigured: configured,
    hint: configured
      ? "GEMINI_API_KEY is present on the server."
      : "GEMINI_API_KEY is missing on this deployment. Add it in Vercel → Settings → Environment Variables → Production, then Redeploy the Production deployment.",
  });
}
