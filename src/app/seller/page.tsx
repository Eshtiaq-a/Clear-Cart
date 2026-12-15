import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { MarketplaceShell } from "@/components/page-shell";
import { SellerApplicationGate } from "@/components/seller-application-gate";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Seller workspace | Clear Cart",
  robots: { index: false, follow: false },
};

export const instant = false;

export default async function SellerPage() {
  await connection();
  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch (error) {
    console.error("Seller page could not open a session:", error);
    redirect("/login");
  }
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_seller, is_admin, full_name")
    .eq("id", user.id)
    .maybeSingle();

  const isSeller = profile?.is_seller === true || profile?.is_admin === true;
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
    date_type?: "best_before" | "use_by" | null;
    storage_instructions?: string | null;
    product_condition?: string | null;
    manufacturing_date?: string | null;
    batch_code?: string | null;
    demand_level: "low" | "medium" | "high" | null;
    price_floor: number | null;
  }> = [];

  if (isSeller) {
    const { data, error: productsError } = await supabase
      .from("products")
      .select("id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, demand_level, price_floor, deleted_at")
      .eq("seller_id", user.id)
      .is("deleted_at", null)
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

  const { data: applications } = await supabase
    .from("seller_applications")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1);

  return (
    <MarketplaceShell>
      <SellerApplicationGate
        isSeller={isSeller}
        initialProducts={initialProducts}
        latestApplication={applications?.[0] ?? null}
      />
    </MarketplaceShell>
  );
}
