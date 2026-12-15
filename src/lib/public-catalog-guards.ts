import type { Product } from "../data/products.ts";
import { assessExpiryTransparency } from "./expiry-transparency.ts";

/** Public-storefront eligibility: named, priced, and purchasable under expiry policy. */
export function isPublicCatalogProduct(product: Product, now = new Date()): boolean {
  const name = product.name?.trim();
  if (!name) return false;
  if (name.toLowerCase().includes("smoke test")) return false;
  if (!(product.currentPrice > 0)) return false;
  if (!(product.originalPrice > 0)) return false;
  if (product.originalPrice < product.currentPrice) return false;

  const transparency = assessExpiryTransparency({
    name: product.name,
    description: product.description,
    category: product.category,
    expiry_date: product.expiry_date ?? product.expiryDate ?? null,
    date_type: product.date_type ?? null,
    storage_instructions: product.storage_instructions ?? null,
    product_condition: product.product_condition ?? null,
    manufacturing_date: product.manufacturing_date ?? null,
    batch_code: product.batch_code ?? null,
  }, now);

  return transparency.isPurchasable;
}
