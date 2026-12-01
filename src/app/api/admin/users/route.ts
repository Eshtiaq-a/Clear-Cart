import { NextRequest, NextResponse } from "next/server";
import { getAdminDataClient, syncMissingProfiles } from "@/lib/admin-data";
import { requireAdmin } from "@/lib/authz";

export async function GET(request: NextRequest) {
  try {
    const authz = await requireAdmin();
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";
    const role = request.nextUrl.searchParams.get("role")?.trim();
    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
    const pageSize = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("pageSize") || 20)));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const { client, source } = getAdminDataClient(authz.supabase);

    if (source === "service_role") {
      await syncMissingProfiles(client);
    }

    let query = client
      .from("profiles")
      .select("id, full_name, is_seller, is_admin, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (role === "seller") query = query.eq("is_seller", true);
    if (role === "admin") query = query.eq("is_admin", true);
    if (role === "customer") query = query.eq("is_seller", false).eq("is_admin", false);

    const { data, error, count } = await query;
    if (error) {
      console.error("Admin users list error:", error);
      return NextResponse.json({
        error: "Unable to load users. Run migrations/009_admin_profiles_read.sql and set SUPABASE_SERVICE_ROLE_KEY.",
        detail: error.message,
      }, { status: 500 });
    }

    const userIds = (data ?? []).map((row) => row.id);
    const { data: apps } = userIds.length
      ? await client
        .from("seller_applications")
        .select("user_id, status, created_at")
        .in("user_id", userIds)
        .order("created_at", { ascending: false })
      : { data: [] as Array<{ user_id: string; status: string; created_at: string }> };

    const latestAppByUser = new Map<string, { status: string; created_at: string }>();
    for (const app of apps ?? []) {
      if (!latestAppByUser.has(app.user_id)) {
        latestAppByUser.set(app.user_id, { status: app.status, created_at: app.created_at });
      }
    }

    // Enrich with auth emails when service role is available.
    const emailById = new Map<string, string>();
    if (source === "service_role" && userIds.length > 0) {
      const listed = await client.auth.admin.listUsers({ page: 1, perPage: 200 });
      for (const user of listed.data?.users ?? []) {
        if (user.email) emailById.set(user.id, user.email);
      }
    }

    let items = (data ?? []).map((row) => ({
      ...row,
      email: emailById.get(row.id) ?? null,
      application_status: latestAppByUser.get(row.id)?.status ?? null,
    }));

    if (q) {
      items = items.filter((row) => {
        const haystack = `${row.full_name || ""} ${row.email || ""} ${row.id}`.toLowerCase();
        return haystack.includes(q);
      });
    }

    return NextResponse.json({
      items,
      page,
      pageSize,
      total: count ?? items.length,
      source,
      hint: source === "session"
        ? "Set SUPABASE_SERVICE_ROLE_KEY on the server for full user visibility, or run migrations/009_admin_profiles_read.sql."
        : undefined,
    });
  } catch (error) {
    console.error("Admin users GET error:", error);
    return NextResponse.json({ error: "Unable to load users" }, { status: 500 });
  }
}
