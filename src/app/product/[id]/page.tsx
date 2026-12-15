import { notFound } from "next/navigation";
import { MarketplaceShell } from "@/components/page-shell";
import { ProductDetail } from "@/components/product-detail";
import { buildRuleBasedPriceFairness } from "@/lib/ai/price-fairness";
import {
  getCachedProductById,
  getCachedSimilarProducts,
} from "@/lib/cached-marketplace";

export const instant = false;

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [{ product }, related] = await Promise.all([
    getCachedProductById(id),
    getCachedSimilarProducts(id),
  ]);

  if (!product) {
    notFound();
  }

  const initialFairness = buildRuleBasedPriceFairness({
    name: product.name,
    category: product.category,
    original_price: product.originalPrice,
    discounted_price: product.currentPrice,
    expiry_date: product.expiry_date ?? product.expiryDate ?? null,
    date_type: product.date_type ?? null,
    demand_level: product.demand_level ?? "medium",
    stock: product.remainingStock,
    price_floor: product.price_floor ?? 0,
  });

  return (
    <MarketplaceShell>
      <ProductDetail
        key={id}
        product={product}
        related={related}
        initialFairness={initialFairness}
      />
    </MarketplaceShell>
  );
}
