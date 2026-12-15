import { NextRequest, NextResponse } from "next/server";
import { loadBuyerOrdersForImpact } from "@/lib/buyer-orders";
import {
  buildPersonalImpactReport,
  normalizePersonalImpactRange,
} from "@/lib/personal-impact";
import { computeRescueRank } from "@/lib/rescue-rank";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rangeDays = normalizePersonalImpactRange(
      request.nextUrl.searchParams.get("days"),
    );
    const { orders, error } = await loadBuyerOrdersForImpact(supabase, user.id);
    if (error) {
      return NextResponse.json({ error }, { status: 500 });
    }

    const report = buildPersonalImpactReport(orders as Parameters<typeof buildPersonalImpactReport>[0], rangeDays);
    const computedRank = computeRescueRank({
      unitsRescued: report.totals.unitsRescued,
      co2eKg: report.totals.co2eKg,
      completedOrders: report.totals.completedOrders,
    });

    // Also read persisted SQL gamification columns when Migration 017 is applied.
    const profileRank = await supabase
      .from("profiles")
      .select("rescue_xp, rescue_tier")
      .eq("id", user.id)
      .maybeSingle();

    const sqlBacked = !profileRank.error && typeof profileRank.data?.rescue_xp === "number";

    return NextResponse.json({
      ...report,
      gamification: {
        ...computedRank,
        sqlPersisted: sqlBacked,
        persistedXp: sqlBacked ? profileRank.data?.rescue_xp : null,
        persistedTier: sqlBacked ? profileRank.data?.rescue_tier : null,
      },
    });
  } catch (error) {
    console.error("Personal impact API error:", error);
    return NextResponse.json({ error: "Unable to load personal impact" }, { status: 500 });
  }
}
