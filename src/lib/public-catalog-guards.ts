import type { Product } from "@/data/products";

function utcTodayKey(now = new Date()): string {
  return [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, "0"),
    String(now.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

/** Public-storefront eligibility: named, priced, not expired. */
export function isPublicCatalogProduct(product: Product, now = new Date()): boolean {
  const name = product.name?.trim();
  if (!name) return false;
  if (!(product.currentPrice > 0)) return false;
  if (!(product.originalPrice > 0)) return false;
  if (product.originalPrice < product.currentPrice) return false;

  const expiry = product.expiry_date ?? product.expiryDate ?? null;
  if (expiry && expiry < utcTodayKey(now)) return false;

  return true;
}
