import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ReferralCard } from "@/components/referral-card";
import { MarketplaceShell } from "@/components/page-shell";
import { loadBuyerOrdersForImpact } from "@/lib/buyer-orders";
import { buildRescueProfile, type RescueOrder } from "@/lib/rescue-profile";
import { isMissingSchema } from "@/lib/schema-availability";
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
    { href: "/account/following", title: "Sellers you follow", description: "New listings, shown here only" },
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
        <AccountRescue userId={user.id} />
        <ReferralCard />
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

async function AccountRescue({ userId }: { userId: string }) {
  const profile = await loadRescueProfile(userId);
  if (!profile) return null;
  return (
      <section className="rescue-profile" aria-label="Rescue profile">
        <h2>Rescue profile</h2>
        <p>From confirmed and delivered orders. Pending and cancelled orders are not included.</p>
        <dl>
          <div><dt>Items</dt><dd>{profile.itemsRescued}</dd></div>
          <div><dt>Saved versus original price</dt><dd>৳{profile.moneySavedBdt.toLocaleString("en-US")}</dd></div>
          <div>
            <dt>Weekly streak</dt>
            <dd>
              {profile.streakWeeks} {profile.streakWeeks === 1 ? "week" : "weeks"}
              {profile.streakWeeks > 0 && !profile.streakActiveThisWeek ? " · none yet this week" : ""}
            </dd>
          </div>
          {profile.co2eKg !== null && (
            <div>
              <dt>Estimated CO₂e avoided</dt>
              <dd>~{profile.co2eKg} kg</dd>
            </div>
          )}
        </dl>
        <p>{profile.co2eNote}</p>
        {profile.badges.length > 0 ? (
          <ul className="rescue-badges">
            {profile.badges.map((badge) => (
              <li key={badge.id}><strong>{badge.label}</strong><span>{badge.detail}</span></li>
            ))}
          </ul>
        ) : (
          <p>Badges appear after a confirmed or delivered order. None yet.</p>
        )}
      </section>
  );
}

async function loadRescueProfile(userId: string) {
  try {
    const supabase = await createSupabaseServerClient();
    const orders = await loadBuyerOrdersForImpact(supabase, userId);
    if (orders.error) return null;
    let referralCount: number | undefined;
    const redemptions = await supabase
      .from("referral_redemptions")
      .select("referred_id", { count: "exact", head: true })
      .eq("referrer_id", userId);
    if (!redemptions.error) referralCount = redemptions.count || 0;
    else if (!isMissingSchema(redemptions.error)) console.warn("Referral count skipped:", redemptions.error.message);

    return buildRescueProfile(orders.orders.map((order): RescueOrder => ({
      status: order.status,
      createdAt: order.created_at,
      items: (order.order_items || []).map((item) => {
        const product = Array.isArray(item.products) ? item.products[0] : item.products;
        return {
          category: product?.category,
          quantity: Number(item.quantity) || 0,
          price: Number(item.price) || 0,
          originalPrice: item.original_price ?? product?.original_price,
          stockUnit: product?.stock_unit,
        };
      }),
    })), { referralCount });
  } catch (error) {
    console.warn("Rescue profile skipped:", error);
    return null;
  }
}
