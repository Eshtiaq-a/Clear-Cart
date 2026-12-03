import { NextRequest, NextResponse } from "next/server";
import { loadBuyerOrdersForImpact } from "@/lib/buyer-orders";
import {
  buildPersonalImpactReport,
  normalizePersonalImpactRange,
} from "@/lib/personal-impact";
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
    return NextResponse.json(report);
  } catch (error) {
    console.error("Personal impact API error:", error);
    return NextResponse.json({ error: "Unable to load personal impact" }, { status: 500 });
  }
}
