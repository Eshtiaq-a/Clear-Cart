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
    const status = request.nextUrl.searchParams.get("status")?.trim();
    const registeredFrom = request.nextUrl.searchParams.get("registered_from")?.trim();
    const registeredTo = request.nextUrl.searchParams.get("registered_to")?.trim();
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
      .select(
        "id, full_name, is_seller, is_admin, admin_role, account_status, flagged, created_at",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .range(from, to);

    if (role === "seller") query = query.eq("is_seller", true);
    if (role === "admin") query = query.eq("is_admin", true);
    if (role === "customer") query = query.eq("is_seller", false).eq("is_admin", false);
    if (status === "active" || status === "suspended" || status === "banned") {
      query = query.eq("account_status", status);
    }
    if (status === "flagged") query = query.eq("flagged", true);
    if (registeredFrom) {
      const start = new Date(registeredFrom);
      if (!Number.isNaN(start.getTime())) query = query.gte("created_at", start.toISOString());
    }
    if (registeredTo) {
      const end = new Date(registeredTo);
      if (!Number.isNaN(end.getTime())) {
        end.setUTCHours(23, 59, 59, 999);
        query = query.lte("created_at", end.toISOString());
      }
    }

    const { data, error, count } = await query;
    if (error) {
      // Fallback for schemas before migration 010.
      const fallback = await client
        .from("profiles")
        .select("id, full_name, is_seller, is_admin, created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);
      if (fallback.error) {
        return NextResponse.json({
          error: "Unable to load users. Run migrations/009 and 010, and set SUPABASE_SERVICE_ROLE_KEY.",
          detail: error.message,
        }, { status: 500 });
      }
      return NextResponse.json({
        items: (fallback.data ?? []).map((row) => ({
          ...row,
          admin_role: row.is_admin ? "admin" : null,
          account_status: "active",
          flagged: false,
          application_status: null,
          email: null,
        })),
        page,
        pageSize,
        total: fallback.count ?? 0,
        source,
      });
    }

    let rows = data ?? [];

    // Phone search uses seller application phone numbers (profiles have no phone column).
    if (q && /[0-9]/.test(q)) {
      const { data: phoneMatches } = await client
        .from("seller_applications")
        .select("user_id, phone, status, created_at")
        .ilike("phone", `%${q}%`)
        .limit(50);
      const phoneUserIds = [...new Set((phoneMatches ?? []).map((row) => row.user_id))];
      if (phoneUserIds.length) {
        const { data: extraProfiles } = await client
          .from("profiles")
          .select("id, full_name, is_seller, is_admin, admin_role, account_status, flagged, created_at")
          .in("id", phoneUserIds);
        const existing = new Set(rows.map((row) => row.id));
        for (const profile of extraProfiles ?? []) {
          if (!existing.has(profile.id)) rows = [...rows, profile];
        }
      }
    }

    const userIds = rows.map((row) => row.id);
    const { data: apps } = userIds.length
      ? await client
        .from("seller_applications")
        .select("user_id, status, created_at, phone")
        .in("user_id", userIds)
        .order("created_at", { ascending: false })
      : { data: [] as Array<{ user_id: string; status: string; created_at: string; phone: string | null }> };

    const latestAppByUser = new Map<string, { status: string; created_at: string; phone: string | null }>();
    for (const app of apps ?? []) {
      if (!latestAppByUser.has(app.user_id)) {
        latestAppByUser.set(app.user_id, {
          status: app.status,
          created_at: app.created_at,
          phone: app.phone ?? null,
        });
      }
    }

    const emailById = new Map<string, string>();
    if (source === "service_role" && userIds.length > 0) {
      const listed = await client.auth.admin.listUsers({ page: 1, perPage: 200 });
      for (const user of listed.data?.users ?? []) {
        if (user.email) emailById.set(user.id, user.email);
      }
    }

    let items = rows.map((row) => ({
      ...row,
      email: emailById.get(row.id) ?? null,
      phone: latestAppByUser.get(row.id)?.phone ?? null,
      application_status: latestAppByUser.get(row.id)?.status ?? null,
    }));

    if (q) {
      items = items.filter((row) => {
        const haystack = `${row.full_name || ""} ${row.email || ""} ${row.phone || ""} ${row.id}`.toLowerCase();
        return haystack.includes(q);
      });
    }

    return NextResponse.json({
      items,
      page,
      pageSize,
      total: count ?? items.length,
      source,
      viewer: {
        id: authz.user.id,
        admin_role: authz.profile.admin_role,
      },
      hint: source === "session"
        ? "Set SUPABASE_SERVICE_ROLE_KEY on the server for full user visibility."
        : undefined,
    });
  } catch (error) {
    console.error("Admin users GET error:", error);
    return NextResponse.json({ error: "Unable to load users" }, { status: 500 });
  }
}
