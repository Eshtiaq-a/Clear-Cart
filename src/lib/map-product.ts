import type { Product } from "@/data/products";
import { normalizeStockUnit } from "@/lib/stock-unit";

export type ProductRow = {
  id: string;
  name: string | null;
  description?: string | null;
  category: string | null;
  original_price: number | null;
  discounted_price: number | null;
  stock: number | null;
  stock_unit?: string | null;
  image_url: string | null;
  expiry_date?: string | null;
  demand_level?: "low" | "medium" | "high" | null;
  price_floor?: number | null;
  created_at?: string | null;
};

function todayKey(now = new Date()): string {
  return [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, "0"),
    String(now.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

/** Single mapper from Supabase product rows → marketplace Product. */
export function mapProductRow(row: ProductRow, now = new Date()): Product {
  const originalPrice = Number(row.original_price ?? 0);
  const currentPrice = Number(row.discounted_price ?? row.original_price ?? 0);
  const stock = Math.max(0, Number(row.stock ?? 0));
  const stockUnit = normalizeStockUnit(row.stock_unit);
  const expired = Boolean(row.expiry_date && row.expiry_date < todayKey(now));

  return {
    id: row.id,
    name: row.name ?? "Unnamed product",
    description: row.description ?? "",
    category: (row.category ?? "Electronics") as Product["category"],
    currentPrice,
    originalPrice,
    discountPercentage: originalPrice > 0
      ? Math.max(0, Math.round(((originalPrice - currentPrice) / originalPrice) * 100))
      : 0,
    image: row.image_url ?? "",
    brand: "Clear Cart seller",
    featured: true,
    remainingStock: stock,
    stockUnit,
    stock_unit: stockUnit,
    status: stock > 0 && !expired ? "active" : "sold-out",
    keywords: [],
    createdAt: row.created_at ?? new Date().toISOString(),
    expiryDate: row.expiry_date ?? undefined,
    expiry_date: row.expiry_date ?? null,
    demand_level: row.demand_level ?? null,
    price_floor: row.price_floor ?? null,
  };
}
