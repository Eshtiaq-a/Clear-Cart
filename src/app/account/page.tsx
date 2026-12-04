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
  const isSuperAdmin = ("admin_role" in (profile || {})
    && (profile as { admin_role?: string | null }).admin_role === "super_admin");

  const links = [
    { href: "/account/orders", title: "Orders", description: "Track past and current purchases" },
    { href: "/wishlist", title: "Saved products", description: "Items you bookmarked while browsing" },
    { href: "/cart", title: "Cart", description: "Review items ready for checkout" },
    { href: "/account/impact", title: "Your impact", description: "Savings and rescued food from your orders" },
    { href: "/account/settings", title: "Settings", description: "Update your display name" },
    !isRestricted && profile?.is_seller === true
      ? { href: "/seller", title: "Seller hub", description: "Manage listings, pricing, and orders" }
      : !isRestricted
        ? { href: "/seller", title: "Apply to sell", description: "List surplus stock after admin review" }
        : null,
    !isRestricted && profile?.is_admin === true
      ? {
          href: "/admin",
          title: isSuperAdmin ? "Super admin" : "Admin",
          description: "Marketplace operations console",
        }
      : null,
  ].filter(Boolean) as Array<{ href: string; title: string; description: string }>;

  return (
    <MarketplaceShell>
      <section className="container page-section">
        <div className="page-intro">
          <p className="eyebrow">Account</p>
          <h1>{name}</h1>
          <p>{user.email}</p>
        </div>
        {isRestricted && (
          <p className="auth-error" role="alert">
            {accountStatus === "banned"
              ? "This account has been banned. Purchases and seller tools are disabled. Contact support if you believe this is a mistake."
              : "This account is suspended. New purchases and seller activity are temporarily disabled."}
          </p>
        )}
        <div className="account-status-row">
          <span>Account status</span>
          <strong className={`account-status-pill status-${accountStatus}`}>{accountStatus}</strong>
        </div>
        <nav className="account-links" aria-label="Account sections">
          {links.map((link) => (
            <Link href={link.href} key={link.href + link.title}>
              <strong>{link.title}</strong>
              <span>{link.description}</span>
            </Link>
          ))}
        </nav>
      </section>
    </MarketplaceShell>
  );
}
