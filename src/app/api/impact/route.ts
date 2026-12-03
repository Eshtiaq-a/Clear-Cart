import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getPlatformImpactSummary } from "@/lib/platform-impact";

/** Public aggregated platform impact. No customer or order identifiers. */
export async function GET() {
  await connection();

  try {
    const result = await getPlatformImpactSummary();
    const status = result.source === "unavailable" && result.error ? 503 : 200;
    return NextResponse.json(
      {
        itemsRescued: result.summary.itemsRescued,
        moneySaved: result.summary.moneySaved,
        wasteKg: result.summary.wasteKg,
        co2eKg: result.summary.co2eKg,
        orderCount: result.summary.orderCount,
        source: result.source,
        hasCompletedOrders: result.hasCompletedOrders,
        error: result.error ?? null,
      },
      { status },
    );
  } catch (error) {
    console.error("Unexpected /api/impact error:", error);
    return NextResponse.json(
      {
        itemsRescued: 0,
        moneySaved: 0,
        wasteKg: 0,
        co2eKg: 0,
        orderCount: 0,
        source: "unavailable",
        hasCompletedOrders: false,
        error: "Unable to load platform impact right now.",
      },
      { status: 503 },
    );
  }
}
