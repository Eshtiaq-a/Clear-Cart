import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MarketplaceShell } from "@/components/page-shell";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Account | LastCall",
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
    .select("full_name, is_seller, is_admin")
    .eq("id", user.id)
    .maybeSingle();

  const name = profile?.full_name?.trim()
    || user.user_metadata?.full_name
    || "LastCall user";

  return (
    <MarketplaceShell>
      <section className="container page-section">
        <div className="page-intro">
          <p className="eyebrow">Your account</p>
          <h1>Welcome, {name}.</h1>
        </div>
        <div className="empty-state">
          <strong>{name}</strong>
          <span>{user.email}</span>
        </div>
        <div className="account-links">
          <Link href="/account/orders"><strong>My Orders</strong><span>View your order history</span></Link>
          <Link href="/wishlist"><strong>Wishlist</strong><span>View your saved products</span></Link>
          <Link href="/account/impact"><strong>Your Impact</strong><span>View your marketplace impact</span></Link>
          <Link href="/account/settings"><strong>Settings</strong><span>Manage account preferences</span></Link>
          {profile?.is_seller === true ? (
            <Link href="/seller"><strong>Seller Dashboard</strong><span>Manage your products</span></Link>
          ) : (
            <Link href="/seller"><strong>Apply to sell</strong><span>Submit a seller application</span></Link>
          )}
          {profile?.is_admin === true && (
            <Link href="/admin"><strong>Admin Dashboard</strong><span>Review sellers and catalog</span></Link>
          )}
        </div>
      </section>
    </MarketplaceShell>
  );
}
