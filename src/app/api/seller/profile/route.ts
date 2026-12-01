import { NextResponse } from "next/server";
import { requireAuthenticated } from "@/lib/authz";

/** Read-only seller/application status. Self-serve is_seller promotion is disabled. */
export async function GET() {
  try {
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const { data: latest } = await authz.supabase
      .from("seller_applications")
      .select("id, status, rejection_reason, created_at, reviewed_at, shop_name")
      .eq("user_id", authz.user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    return NextResponse.json({
      id: authz.profile.id,
      full_name: authz.profile.full_name,
      is_seller: authz.profile.is_seller,
      is_admin: authz.profile.is_admin,
      application: latest ?? null,
    });
  } catch (error) {
    console.error("Seller profile GET error:", error);
    return NextResponse.json({ error: "Unable to load seller profile" }, { status: 500 });
  }
}

export async function PATCH() {
  return NextResponse.json(
    {
      error: "Self-serve seller activation is disabled. Submit a seller application for admin review.",
      code: "SELLER_APPLICATION_REQUIRED",
    },
    { status: 403 },
  );
}
