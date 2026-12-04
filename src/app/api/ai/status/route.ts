import { connection, NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/ai/gemini";

/** Public readiness probe — boolean only; no deployment internals. */
export async function GET() {
  await connection();
  return NextResponse.json({
    geminiConfigured: isGeminiConfigured(),
  });
}
