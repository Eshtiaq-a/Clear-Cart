import { connection, NextResponse } from "next/server";
import { getAiStatus } from "@/lib/ai/provider";

/** Public readiness probe. Reports which provider is active. Never returns keys. */
export async function GET() {
  await connection();
  const status = getAiStatus();
  return NextResponse.json({
    provider: status.provider,
    nvidiaConfigured: status.nvidiaConfigured,
    geminiConfigured: status.geminiConfigured,
    textModel: status.textModel,
    visionModel: status.visionModel,
  });
}
