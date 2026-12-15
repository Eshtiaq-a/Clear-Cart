import { connection, NextResponse } from "next/server";
import { normalizeReferralCode, referralSignupPath } from "@/lib/referrals";
import { isMissingSchema } from "@/lib/schema-availability";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    await connection();
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ available: false, signedIn: false });
    const profile = await supabase.from("profiles").select("referral_code").eq("id", user.id).maybeSingle();
    if (profile.error) {
      if (!isMissingSchema(profile.error)) console.warn("Referral code skipped:", profile.error.message);
      return NextResponse.json({ available: false, signedIn: true });
    }
    const code = normalizeReferralCode(profile.data?.referral_code);
    if (!code) return NextResponse.json({ available: false, signedIn: true });
    const redemptions = await supabase
      .from("referral_redemptions")
      .select("referred_id", { count: "exact", head: true })
      .eq("referrer_id", user.id);
    if (redemptions.error && !isMissingSchema(redemptions.error)) {
      console.warn("Referral count skipped:", redemptions.error.message);
    }
    return NextResponse.json({
      available: !redemptions.error,
      signedIn: true,
      code,
      path: referralSignupPath(code),
      signupCount: redemptions.count || 0,
    });
  } catch (error) {
    console.warn("Referral read failed:", error);
    return NextResponse.json({ available: false, signedIn: false });
  }
}

export async function POST(request: Request) {
  try {
    await connection();
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ ok: false, reason: "signed_out" }, { status: 401 });
    const body = await request.json().catch(() => null);
    const code = normalizeReferralCode(body?.code);
    if (!code) return NextResponse.json({ ok: false, reason: "invalid" }, { status: 400 });
    const { data, error } = await supabase.rpc("claim_referral", { p_code: code });
    if (error) {
      if (isMissingSchema(error) || /claim_referral/i.test(error.message || "")) {
        return NextResponse.json({ ok: false, available: false, reason: "unavailable" });
      }
      console.warn("Referral claim skipped:", error.message);
      return NextResponse.json({ ok: false, reason: "invalid" }, { status: 400 });
    }
    return NextResponse.json(data ?? { ok: false, reason: "invalid" });
  } catch (error) {
    console.warn("Referral claim failed:", error);
    return NextResponse.json({ ok: false, available: false, reason: "unavailable" });
  }
}
