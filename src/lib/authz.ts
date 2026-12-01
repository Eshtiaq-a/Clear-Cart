import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AdminRole = "admin" | "super_admin";
export type AccountStatus = "active" | "suspended" | "banned";

export type ProfileAuthz = {
  id: string;
  full_name: string | null;
  is_seller: boolean;
  is_admin: boolean;
  admin_role: AdminRole | null;
  account_status: AccountStatus;
  flagged: boolean;
};

export type AuthzResult =
  | { ok: true; user: User; profile: ProfileAuthz; supabase: Awaited<ReturnType<typeof createSupabaseServerClient>> }
  | { ok: false; status: number; error: string };

function normalizeStatus(value: unknown): AccountStatus {
  if (value === "suspended" || value === "banned") return value;
  return "active";
}

function normalizeAdminRole(isAdmin: boolean, role: unknown): AdminRole | null {
  if (!isAdmin) return null;
  if (role === "super_admin" || role === "admin") return role;
  return "admin";
}

async function loadProfile(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
): Promise<ProfileAuthz | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, is_seller, is_admin, admin_role, account_status, flagged")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    const fallback = await supabase
      .from("profiles")
      .select("id, full_name, is_seller, is_admin")
      .eq("id", userId)
      .maybeSingle();
    if (fallback.error || !fallback.data) return null;
    return {
      id: fallback.data.id,
      full_name: fallback.data.full_name ?? null,
      is_seller: fallback.data.is_seller === true,
      is_admin: fallback.data.is_admin === true,
      admin_role: fallback.data.is_admin === true ? "admin" : null,
      account_status: "active",
      flagged: false,
    };
  }

  if (!data) return null;
  const isAdmin = data.is_admin === true;
  return {
    id: data.id,
    full_name: data.full_name ?? null,
    is_seller: data.is_seller === true,
    is_admin: isAdmin,
    admin_role: normalizeAdminRole(isAdmin, data.admin_role),
    account_status: normalizeStatus(data.account_status),
    flagged: data.flagged === true,
  };
}

export async function requireAuthenticated(options?: {
  allowSuspendedRead?: boolean;
}): Promise<AuthzResult> {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  let profile = await loadProfile(supabase, user.id);
  if (!profile) {
    const metadataName =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : null;
    await supabase.from("profiles").upsert({
      id: user.id,
      full_name: metadataName,
    }, { onConflict: "id" });
    profile = await loadProfile(supabase, user.id);
  }

  if (!profile) {
    return { ok: false, status: 500, error: "Unable to load profile" };
  }

  if (profile.account_status === "banned") {
    return { ok: false, status: 403, error: "This account has been banned." };
  }

  if (profile.account_status === "suspended" && !options?.allowSuspendedRead) {
    return { ok: false, status: 403, error: "This account is suspended." };
  }

  return { ok: true, user, profile, supabase };
}

export async function requireAdmin(): Promise<AuthzResult> {
  const result = await requireAuthenticated({ allowSuspendedRead: false });
  if (!result.ok) return result;
  if (!result.profile.is_admin || !result.profile.admin_role) {
    return { ok: false, status: 403, error: "Admin access required" };
  }
  if (result.profile.account_status !== "active") {
    return { ok: false, status: 403, error: "Admin account is not active" };
  }
  return result;
}

export async function requireSuperAdmin(): Promise<AuthzResult> {
  const result = await requireAdmin();
  if (!result.ok) return result;
  if (result.profile.admin_role !== "super_admin") {
    return { ok: false, status: 403, error: "Super admin access required" };
  }
  return result;
}

export async function requireApprovedSeller(): Promise<AuthzResult> {
  const result = await requireAuthenticated();
  if (!result.ok) return result;
  if (!result.profile.is_seller && !result.profile.is_admin) {
    return { ok: false, status: 403, error: "Approved seller access required" };
  }
  if (result.profile.account_status !== "active" && !result.profile.is_admin) {
    return { ok: false, status: 403, error: "Seller account is not active" };
  }
  return result;
}

export type SellerApplicationStatus = "pending" | "approved" | "rejected";

export type SellerApplication = {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  shop_name: string;
  business_description: string;
  product_categories: string;
  products_plan: string;
  address: string;
  status: SellerApplicationStatus;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};
