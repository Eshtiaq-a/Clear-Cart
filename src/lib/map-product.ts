import type { Product } from "../data/products.ts";
import {
  assessExpiryTransparency,
  normalizeExpiryDateType,
  normalizeProductCondition,
} from "./expiry-transparency.ts";
import { normalizeStockUnit } from "./stock-unit.ts";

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
  date_type?: string | null;
  storage_instructions?: string | null;
  product_condition?: string | null;
  manufacturing_date?: string | null;
  batch_code?: string | null;
  demand_level?: "low" | "medium" | "high" | null;
  price_floor?: number | null;
  created_at?: string | null;
  seller_id?: string | null;
};

/** Single mapper from Supabase product rows → marketplace Product. */
export function mapProductRow(row: ProductRow, now = new Date()): Product {
  const originalPrice = Number(row.original_price ?? 0);
  const currentPrice = Number(row.discounted_price ?? row.original_price ?? 0);
  const stock = Math.max(0, Number(row.stock ?? 0));
  const stockUnit = normalizeStockUnit(row.stock_unit);
  const dateType = normalizeExpiryDateType(row.date_type);
  const condition = normalizeProductCondition(row.product_condition);
  const transparency = assessExpiryTransparency({
    name: row.name,
    description: row.description,
    category: row.category,
    expiry_date: row.expiry_date,
    date_type: dateType,
    storage_instructions: row.storage_instructions,
    product_condition: condition,
    manufacturing_date: row.manufacturing_date,
    batch_code: row.batch_code,
  }, now);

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
    status: stock > 0 && transparency.isPurchasable ? "active" : "sold-out",
    keywords: [],
    createdAt: row.created_at ?? new Date().toISOString(),
    expiryDate: row.expiry_date ?? undefined,
    expiry_date: row.expiry_date ?? null,
    date_type: dateType,
    storage_instructions: transparency.storageInstructions,
    product_condition: condition,
    manufacturing_date: transparency.manufacturingDate,
    batch_code: transparency.batchCode,
    demand_level: row.demand_level ?? null,
    price_floor: row.price_floor ?? null,
    condition: transparency.productConditionLabel ?? undefined,
    sellerId: row.seller_id ?? undefined,
  };
}
