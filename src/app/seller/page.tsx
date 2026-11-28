import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarketplaceShell } from "@/components/page-shell";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SellerWorkspace } from "@/components/seller-workspace";

export const metadata: Metadata = {
  title: "Seller workspace | LastCall",
  robots: { index: false, follow: false },
};

export const instant = false;

export default async function SellerPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_seller")
    .eq("id", user.id)
    .maybeSingle();

  const isSeller = profile?.is_seller === true;
  let initialProducts: Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    original_price: number;
    discounted_price: number;
    stock: number;
    stock_unit?: "piece" | "kg" | null;
    image_url: string;
    expiry_date: string | null;
    demand_level: "low" | "medium" | "high" | null;
    price_floor: number | null;
  }> = [];

  if (isSeller) {
    const { data, error: productsError } = await supabase
      .from("products")
      .select("id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, demand_level, price_floor")
      .eq("seller_id", user.id)
      .order("created_at", { ascending: false });

    if (productsError) {
      const fallback = await supabase
        .from("products")
        .select("id, name, description, category, original_price, discounted_price, stock, image_url, expiry_date, demand_level, price_floor")
        .eq("seller_id", user.id)
        .order("created_at", { ascending: false });
      initialProducts = (fallback.data ?? []).map((row) => ({
        ...row,
        stock_unit: "piece" as const,
      }));
    } else {
      initialProducts = (data ?? []).map((row) => ({
        ...row,
        stock_unit: row.stock_unit === "kg" ? "kg" : "piece",
      }));
    }
  }

  return (
    <MarketplaceShell>
      <SellerWorkspace isSeller={isSeller} initialProducts={initialProducts} />
    </MarketplaceShell>
  );
}
