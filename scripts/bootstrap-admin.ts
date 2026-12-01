/**
 * One-time / ops script: promote an existing auth user to admin.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/bootstrap-admin.ts you@example.com
 *
 * Requires SUPABASE_SERVICE_ROLE_KEY. Never expose that key in the browser.
 */
import { createClient } from "@supabase/supabase-js";

async function main() {
  const email = process.argv[2]?.trim();
  if (!email) {
    console.error("Usage: npx tsx --env-file=.env.local scripts/bootstrap-admin.ts <email>");
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
    process.exit(1);
  }

  const supabase = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.rpc("bootstrap_admin_by_email", {
    p_email: email,
  });

  if (error) {
    console.error("Bootstrap failed:", error.message);
    process.exit(1);
  }

  console.log("Admin provisioned:", data);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
