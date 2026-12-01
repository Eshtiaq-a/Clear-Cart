import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient } from "@/lib/admin-data";
import { requirePermission } from "@/lib/admin-permissions";
import { requireAdmin, requireSuperAdmin } from "@/lib/authz";

export async function GET() {
  try {
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const { client, source } = getAdminDataClient(authz.supabase);
    const { data, error } = await client
      .from("profiles")
      .select("id, full_name, is_admin, admin_role, account_status, created_at")
      .eq("is_admin", true)
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message || "Unable to load admins" }, { status: 500 });
    }

    const emailById = new Map<string, string>();
    if (source === "service_role") {
      const listed = await client.auth.admin.listUsers({ page: 1, perPage: 200 });
      for (const user of listed.data?.users ?? []) {
        if (user.email) emailById.set(user.id, user.email);
      }
    }

    return NextResponse.json({
      items: (data ?? []).map((row) => ({
        ...row,
        email: emailById.get(row.id) ?? null,
        admin_role: row.admin_role || "admin",
      })),
      viewer: {
        id: authz.user.id,
        admin_role: authz.profile.admin_role,
      },
      source,
    });
  } catch (error) {
    console.error("Admin list error:", error);
    return NextResponse.json({ error: "Unable to load admins" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authz = await requireSuperAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }
    const permitted = requirePermission(authz.profile.admin_role, "admin_management");
    if (!permitted.ok) {
      return NextResponse.json({ error: permitted.error }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const role = body?.role === "super_admin" ? "super_admin" : "admin";

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "A valid email is required" }, { status: 400 });
    }

    const { client, source } = getAdminDataClient(authz.supabase);
    if (source !== "service_role") {
      return NextResponse.json({
        error: "SUPABASE_SERVICE_ROLE_KEY is required to add admins by email.",
      }, { status: 400 });
    }

    let match: { id: string; email?: string } | null = null;
    for (let page = 1; page <= 10 && !match; page += 1) {
      const listed = await client.auth.admin.listUsers({ page, perPage: 200 });
      const users = listed.data?.users ?? [];
      match = users.find((user) => (user.email || "").toLowerCase() === email) ?? null;
      if (users.length < 200) break;
    }

    if (!match) {
      return NextResponse.json({
        error: "No registered user found with that email. They must sign up first.",
      }, { status: 404 });
    }

    const { data, error } = await authz.supabase.rpc("admin_set_admin_role", {
      p_user_id: match.id,
      p_role: role,
    });

    if (error) {
      return NextResponse.json({ error: error.message || "Unable to add admin" }, { status: 400 });
    }

    return NextResponse.json({
      ...((data && typeof data === "object") ? data : {}),
      email,
      user_id: match.id,
    }, { status: 201 });
  } catch (error) {
    console.error("Add admin error:", error);
    return NextResponse.json({ error: "Unable to add admin" }, { status: 500 });
  }
}
