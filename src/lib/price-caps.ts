/**
 * Generous single-item ceilings in BDT. Above these, a discount is more
 * likely an inflated original price than a real clearance deal.
 * Shared by Price Fairness and the publish checklist.
 */
const ORIGINAL_PRICE_CAP: Record<string, number> = {
  "Groceries & Food": 20_000,
  "Beauty & Personal Care": 25_000,
  "Baby & Kids": 20_000,
  Electronics: 300_000,
  Smartphones: 250_000,
  "Laptops & Computers": 350_000,
  Accessories: 50_000,
  "Fashion & Clothing": 40_000,
  Shoes: 30_000,
  "Books & Stationery": 8_000,
  Furniture: 250_000,
  "Home & Living": 80_000,
  "Kitchen & Appliances": 150_000,
  Gaming: 120_000,
  "Sports & Fitness": 80_000,
  "Travel & Lifestyle": 80_000,
};

const DEFAULT_ORIGINAL_CAP = 200_000;

export function originalPriceCap(category?: string | null): number {
  const name = (category || "").trim();
  return ORIGINAL_PRICE_CAP[name] ?? DEFAULT_ORIGINAL_CAP;
}

export function isImplausibleOriginalPrice(category: string | null | undefined, original: number): boolean {
  return Number.isFinite(original) && original > originalPriceCap(category);
}
