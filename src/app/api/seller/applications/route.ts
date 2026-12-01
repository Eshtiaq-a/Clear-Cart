import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticated } from "@/lib/authz";
import { validateSellerApplicationInput } from "@/lib/seller-application";

export async function GET() {
  try {
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const { data, error } = await authz.supabase
      .from("seller_applications")
      .select("*")
      .eq("user_id", authz.user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) {
      console.error("Seller applications fetch error:", error);
      return NextResponse.json(
        { error: "Unable to load applications. Run migrations/008_admin_seller_applications.sql in Supabase." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      is_seller: authz.profile.is_seller,
      is_admin: authz.profile.is_admin,
      applications: data ?? [],
      latest: data?.[0] ?? null,
    });
  } catch (error) {
    console.error("Unexpected seller applications GET error:", error);
    return NextResponse.json({ error: "Unable to load applications" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authz = await requireAuthenticated();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    if (authz.profile.is_seller) {
      return NextResponse.json(
        { error: "You are already an approved seller." },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => null);
    const validated = validateSellerApplicationInput(body);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const { data: pending } = await authz.supabase
      .from("seller_applications")
      .select("id")
      .eq("user_id", authz.user.id)
      .eq("status", "pending")
      .maybeSingle();

    if (pending) {
      return NextResponse.json(
        { error: "You already have a pending seller application." },
        { status: 409 },
      );
    }

    const { data, error } = await authz.supabase
      .from("seller_applications")
      .insert({
        user_id: authz.user.id,
        ...validated.value,
        status: "pending",
      })
      .select("*")
      .single();

    if (error) {
      console.error("Seller application insert error:", error);
      return NextResponse.json(
        { error: error.message || "Unable to submit application" },
        { status: 500 },
      );
    }

    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    console.error("Unexpected seller application POST error:", error);
    return NextResponse.json({ error: "Unable to submit application" }, { status: 500 });
  }
}
