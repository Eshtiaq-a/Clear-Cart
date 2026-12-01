import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient } from "@/lib/admin-data";
import { requireAdmin, requireSuperAdmin } from "@/lib/authz";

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

    const { client, source } = getAdminDataClient(authz.supabase);

    const { data: profile, error } = await client
      .from("profiles")
      .select("id, full_name, is_seller, is_admin, admin_role, account_status, admin_notes, flagged, flag_reason, created_at, status_updated_at, status_updated_by")
      .eq("id", id)
      .maybeSingle();

    if (error || !profile) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    let email: string | null = null;
    let lastSignInAt: string | null = null;
    if (source === "service_role") {
      const authUser = await client.auth.admin.getUserById(id);
      email = authUser.data.user?.email ?? null;
      lastSignInAt = authUser.data.user?.last_sign_in_at ?? null;
    }

    const [orders, applications, products, activity] = await Promise.all([
      client
        .from("orders")
        .select("id, total, status, created_at")
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .limit(20),
      client
        .from("seller_applications")
        .select("id, shop_name, status, created_at, rejection_reason, reviewed_at, phone")
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .limit(10),
      client
        .from("products")
        .select("id, name, stock, discounted_price, deleted_at, created_at")
        .eq("seller_id", id)
        .order("created_at", { ascending: false })
        .limit(20),
      client
        .from("admin_audit_logs")
        .select("id, action, target_type, target_id, created_at, metadata")
        .eq("target_id", id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    return NextResponse.json({
      profile: {
        ...profile,
        email,
        phone: applications.data?.[0]?.phone ?? null,
        last_sign_in_at: lastSignInAt,
      },
      orders: orders.data ?? [],
      applications: applications.data ?? [],
      products: products.data ?? [],
      activity: activity.data ?? [],
      reviews: [],
      reviews_note: "Product reviews are not part of the current marketplace schema yet.",
      source,
    });
  } catch (error) {
    console.error("Admin user detail error:", error);
    return NextResponse.json({ error: "Unable to load user" }, { status: 500 });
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
    const action = typeof body?.action === "string" ? body.action : "";

    if (action === "set_status") {
      const status = body?.status;
      if (status !== "active" && status !== "suspended" && status !== "banned") {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      }
      const { data, error } = await authz.supabase.rpc("admin_set_account_status", {
        p_user_id: id,
        p_status: status,
        p_note: typeof body?.note === "string" ? body.note : null,
      });
      if (error) {
        return NextResponse.json({ error: error.message || "Unable to update status" }, { status: 400 });
      }

      // Best-effort Auth ban/unban so sessions stop refreshing for restricted accounts.
      try {
        const { createSupabaseServiceClient } = await import("@/lib/supabase/admin");
        const service = createSupabaseServiceClient();
        if (status === "banned" || status === "suspended") {
          await service.auth.admin.updateUserById(id, {
            ban_duration: status === "banned" ? "876000h" : "720h",
          });
        } else if (status === "active") {
          await service.auth.admin.updateUserById(id, { ban_duration: "none" });
        }
      } catch (signOutError) {
        console.warn("Auth ban/session revoke skipped:", signOutError);
      }

      return NextResponse.json(data);
    }

    if (action === "update_flags") {
      const { data, error } = await authz.supabase.rpc("admin_update_user_flags", {
        p_user_id: id,
        p_flagged: Boolean(body?.flagged),
        p_flag_reason: typeof body?.flag_reason === "string" ? body.flag_reason : null,
        p_admin_notes: typeof body?.admin_notes === "string" ? body.admin_notes : null,
      });
      if (error) {
        return NextResponse.json({ error: error.message || "Unable to update flags" }, { status: 400 });
      }
      return NextResponse.json(data);
    }

    if (action === "set_admin_role") {
      const superAuthz = await requireSuperAdmin();
      if (!superAuthz.ok) {
        return NextResponse.json({ error: superAuthz.error }, { status: superAuthz.status });
      }
      const role = body?.role;
      if (role !== "none" && role !== "admin" && role !== "super_admin") {
        return NextResponse.json({ error: "Invalid admin role" }, { status: 400 });
      }
      const { data, error } = await superAuthz.supabase.rpc("admin_set_admin_role", {
        p_user_id: id,
        p_role: role,
      });
      if (error) {
        return NextResponse.json({ error: error.message || "Unable to update admin role" }, { status: 400 });
      }
      return NextResponse.json(data);
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error) {
    console.error("Admin user PATCH error:", error);
    return NextResponse.json({ error: "Unable to update user" }, { status: 500 });
  }
}
