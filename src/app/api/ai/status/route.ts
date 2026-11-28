import { NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/ai/gemini";

export async function GET() {
  return NextResponse.json({
    geminiConfigured: isGeminiConfigured(),
    // Never return the key. This only helps confirm Vercel env wiring.
    hint: isGeminiConfigured()
      ? "GEMINI_API_KEY is present on the server."
      : "GEMINI_API_KEY is missing on this deployment. Add it in Vercel → Settings → Environment Variables → Production, then redeploy.",
  });
}
