import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

/** Prefer service-role for admin reads so RLS owner-only policies cannot hide rows. */
export function getAdminDataClient(sessionClient: SupabaseClient): {
  client: SupabaseClient;
  source: "service_role" | "session";
} {
  try {
    return {
      client: createSupabaseServiceClient(),
      source: "service_role",
    };
  } catch {
    return {
      client: sessionClient,
      source: "session",
    };
  }
}

/** Ensure every auth user has a profiles row (older accounts may be missing). */
export async function syncMissingProfiles(serviceClient: SupabaseClient): Promise<number> {
  const { data, error } = await serviceClient.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (error || !data?.users?.length) return 0;

  const rows = data.users.map((user) => ({
    id: user.id,
    full_name:
      (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim())
      || user.email?.split("@")[0]
      || null,
    is_seller: false,
    is_admin: false,
  }));

  // Upsert without clobbering existing seller/admin flags: only insert missing ids.
  const { data: existing } = await serviceClient
    .from("profiles")
    .select("id")
    .in("id", rows.map((row) => row.id));

  const existingIds = new Set((existing ?? []).map((row) => row.id));
  const missing = rows.filter((row) => !existingIds.has(row.id));
  if (missing.length === 0) return 0;

  const { error: insertError } = await serviceClient
    .from("profiles")
    .insert(missing);

  if (insertError) {
    console.warn("Profile backfill skipped:", insertError.message);
    return 0;
  }
  return missing.length;
}
