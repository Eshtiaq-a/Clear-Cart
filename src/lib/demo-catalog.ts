import { seedProducts } from "@/data/seed-products";
import type { Product } from "@/data/products";
import { utcToday } from "@/lib/expiry";

/** ISO date string N days from UTC today — keeps demo countdown fresh for judges. */
export function daysFromToday(days: number): string {
  const date = utcToday();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Demo catalogue with near-expiry dates tuned for the countdown UX.
 * Used when Supabase is empty, misconfigured, or unreachable.
 */
export function getDemoCatalog(): Product[] {
  const nearExpiryById: Record<string, number> = {
    "LC-001": 5, // yogurt
    "LC-002": 2, // bread — urgent
    "LC-003": 1, // strawberries — critical
    "LC-006": 14, // serum — outside 7-day pulse
    "LC-007": 4, // lip balm
  };

  return seedProducts.map((product) => {
    const offset = nearExpiryById[product.id];
    const expiryDate =
      offset === undefined ? product.expiryDate : daysFromToday(offset);

    const stockUnit =
      product.stockUnit
      ?? product.stock_unit
      ?? (product.category === "Groceries & Food" ? "kg" : "piece");

    return {
      ...product,
      expiryDate,
      expiry_date: expiryDate ?? null,
      // Short demo windows stay purchasable: best-before is not blocked by the COD lead.
      date_type: expiryDate ? "best_before" : null,
      stockUnit,
      stock_unit: stockUnit,
      demand_level: product.demand_level ?? (product.expiryDate ? "medium" : "high"),
      price_floor:
        product.price_floor ??
        Math.round(product.currentPrice * 0.7 * 100) / 100,
    };
  });
}

export function getDemoProductById(id: string): Product | undefined {
  return getDemoCatalog().find((product) => product.id === id);
}

export function getDemoProductsByCategory(category: string): Product[] {
  if (!category || category === "All" || category === "All Deals") {
    return getDemoCatalog();
  }
  return getDemoCatalog().filter((product) => product.category === category);
}
