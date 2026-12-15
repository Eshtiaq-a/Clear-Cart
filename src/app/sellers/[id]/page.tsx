import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { FollowSellerButton } from "@/components/follow-seller-button";
import { HorizontalProductCarousel } from "@/components/horizontal-product-carousel";
import { MarketplaceShell } from "@/components/page-shell";
import { mapProductRow, type ProductRow } from "@/lib/map-product";
import { isProductUuid } from "@/lib/product-id";
import { isPublicCatalogProduct } from "@/lib/public-catalog";
import { reviewAverage } from "@/lib/reviews";
import { isMissingSchema } from "@/lib/schema-availability";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

export const metadata: Metadata = {
  title: "Seller | Clear Cart",
};

export const instant = false;

const COLUMNS = "id, seller_id, name, description, category, original_price, discounted_price, stock, stock_unit, image_url, expiry_date, date_type, storage_instructions, product_condition, manufacturing_date, batch_code, demand_level, price_floor, created_at";

export default async function PublicSellerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isProductUuid(id)) notFound();

  let displayName = "Seller";
  let products: ReturnType<typeof mapProductRow>[] = [];
  let average: number | null = null;
  let reviewCount = 0;

  try {
    const { url, anonKey } = getPublicSupabaseConfig();
    const supabase = createClient(url, anonKey);
    const seller = await supabase.from("public_sellers").select("display_name").eq("id", id).maybeSingle();
    if (!seller.error && seller.data?.display_name) displayName = seller.data.display_name;

    const listed = await supabase
      .from("products")
      .select(COLUMNS)
      .eq("seller_id", id)
      .order("created_at", { ascending: false })
      .limit(24);
    if (!listed.error && listed.data) {
      products = (listed.data as ProductRow[])
        .map((row) => mapProductRow(row))
        .filter((product) => isPublicCatalogProduct(product) && product.status !== "sold-out" && product.remainingStock > 0);
    }

    const reviews = await supabase.from("product_reviews").select("rating").eq("seller_id", id).limit(200);
    if (!reviews.error && reviews.data) {
      const summary = reviewAverage(reviews.data.map((row) => Number(row.rating)));
      average = summary.average;
      reviewCount = summary.count;
    } else if (reviews.error && !isMissingSchema(reviews.error)) {
      console.warn("Seller rating skipped:", reviews.error.message);
    }
  } catch (error) {
    console.warn("Seller page skipped a lookup:", error);
  }

  return (
    <MarketplaceShell>
      <section className="container page-section">
        <p className="eyebrow">Seller</p>
        <h1>{displayName}</h1>
        <p>
          {reviewCount > 0 && average !== null
            ? `Average rating ${average} out of 5 from ${reviewCount} ${reviewCount === 1 ? "review" : "reviews"}.`
            : "No reviews yet."}
        </p>
        <FollowSellerButton sellerId={id} />
        <p><Link href="/">Back to the shop</Link></p>
        {products.length > 0 ? (
          <HorizontalProductCarousel
            eyebrow="Listed now"
            title="Sellable products"
            note="Expired and sold-out listings are not shown."
            products={products}
          />
        ) : (
          <p>No sellable listings from this seller right now.</p>
        )}
      </section>
    </MarketplaceShell>
  );
}
