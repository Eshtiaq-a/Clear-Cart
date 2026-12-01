import { NextResponse } from "next/server";
import { getAdminDataClient, syncMissingProfiles } from "@/lib/admin-data";
import { requireAdmin } from "@/lib/authz";

export async function GET() {
  try {
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const { client, source } = getAdminDataClient(authz.supabase);
    if (source === "service_role") {
      await syncMissingProfiles(client);
    }

    const [
      users,
      sellers,
      pendingApps,
      products,
      activeProducts,
      orders,
      recentApps,
      recentAudit,
    ] = await Promise.all([
      client.from("profiles").select("id", { count: "exact", head: true }),
      client.from("profiles").select("id", { count: "exact", head: true }).eq("is_seller", true),
      client.from("seller_applications").select("id", { count: "exact", head: true }).eq("status", "pending"),
      client.from("products").select("id", { count: "exact", head: true }),
      client.from("products").select("id", { count: "exact", head: true }).is("deleted_at", null).gt("stock", 0),
      client.from("orders").select("id", { count: "exact", head: true }),
      client
        .from("seller_applications")
        .select("id, full_name, shop_name, email, status, created_at")
        .order("created_at", { ascending: false })
        .limit(8),
      client
        .from("admin_audit_logs")
        .select("id, action, target_type, target_id, created_at, metadata")
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    return NextResponse.json({
      metrics: {
        total_users: users.count ?? 0,
        approved_sellers: sellers.count ?? 0,
        pending_applications: pendingApps.count ?? 0,
        total_products: products.count ?? 0,
        active_products: activeProducts.count ?? 0,
        total_orders: orders.count ?? 0,
      },
      recent_applications: recentApps.data ?? [],
      recent_activity: recentAudit.data ?? [],
      source,
      warnings: [
        users.error?.message,
        sellers.error?.message,
        pendingApps.error?.message,
        products.error?.message,
        activeProducts.error?.message,
        orders.error?.message,
        recentApps.error?.message,
        recentAudit.error?.message,
      ].filter(Boolean),
      hint: source === "session"
        ? "Set SUPABASE_SERVICE_ROLE_KEY and run migrations/009_admin_profiles_read.sql so admin counts include every user."
        : undefined,
    });
  } catch (error) {
    console.error("Admin overview error:", error);
    return NextResponse.json({ error: "Unable to load admin overview" }, { status: 500 });
  }
}
