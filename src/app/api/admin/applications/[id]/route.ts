import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authz";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const { data, error } = await authz.supabase
      .from("seller_applications")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) {
      console.error("Admin application detail error:", error);
      return NextResponse.json({ error: "Unable to load application" }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Application not found" }, { status: 404 });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Unexpected admin application GET error:", error);
    return NextResponse.json({ error: "Unable to load application" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const body = await request.json().catch(() => null);
    const decision = body?.decision === "approved" || body?.decision === "rejected"
      ? body.decision
      : null;
    const rejectionReason = typeof body?.rejection_reason === "string"
      ? body.rejection_reason
      : null;

    if (!decision) {
      return NextResponse.json({ error: "decision must be approved or rejected" }, { status: 400 });
    }

    const { data, error } = await authz.supabase.rpc("admin_review_seller_application", {
      p_application_id: id,
      p_decision: decision,
      p_rejection_reason: rejectionReason,
    });

    if (error) {
      console.error("Admin review RPC error:", error);
      return NextResponse.json(
        { error: error.message || "Unable to review application" },
        { status: 400 },
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Unexpected admin application PATCH error:", error);
    return NextResponse.json({ error: "Unable to review application" }, { status: 500 });
  }
}
