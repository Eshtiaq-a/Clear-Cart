import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MarketplaceShell } from "@/components/page-shell";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Account | Clear Cart",
  robots: { index: false, follow: false },
};

export default async function AccountPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, is_seller, is_admin, admin_role, account_status")
    .eq("id", user.id)
    .maybeSingle();

  const name = profile?.full_name?.trim()
    || user.user_metadata?.full_name
    || "Clear Cart user";
  const accountStatus = ("account_status" in (profile || {})
    ? (profile as { account_status?: string }).account_status
    : "active") || "active";
  const isRestricted = accountStatus === "suspended" || accountStatus === "banned";

  return (
    <MarketplaceShell>
      <section className="container page-section">
        <div className="page-intro">
          <p className="eyebrow">Your account</p>
          <h1>Welcome, {name}.</h1>
        </div>
        {isRestricted && (
          <p className="auth-error" role="alert">
            {accountStatus === "banned"
              ? "This account has been banned. Purchases and seller tools are disabled. Contact support if you believe this is a mistake."
              : "This account is suspended. New purchases and seller activity are temporarily disabled."}
          </p>
        )}
        <div className="empty-state">
          <strong>{name}</strong>
          <span>{user.email}</span>
          <span>Status: {accountStatus}</span>
        </div>
        <div className="account-links">
          <Link href="/account/orders"><strong>My Orders</strong><span>View your order history</span></Link>
          <Link href="/wishlist"><strong>Wishlist</strong><span>View your saved products</span></Link>
          <Link href="/account/impact"><strong>My Impact</strong><span>Savings, rescued products, and purchase impact</span></Link>
          <Link href="/account/settings"><strong>Settings</strong><span>Manage account preferences</span></Link>
          {!isRestricted && profile?.is_seller === true ? (
            <Link href="/seller"><strong>Seller Dashboard</strong><span>Manage your products</span></Link>
          ) : !isRestricted ? (
            <Link href="/seller"><strong>Apply to sell</strong><span>Submit a seller application</span></Link>
          ) : null}
          {!isRestricted && profile?.is_admin === true && (
            <Link href="/admin">
              <strong>
                {("admin_role" in (profile || {}) && (profile as { admin_role?: string | null }).admin_role === "super_admin")
                  ? "Super Admin Dashboard"
                  : "Admin Dashboard"}
              </strong>
              <span>Manage marketplace, users, and sellers</span>
            </Link>
          )}
        </div>
      </section>
    </MarketplaceShell>
  );
}
