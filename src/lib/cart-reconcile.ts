import type { Product } from "../data/products.ts";
import { assessExpiryTransparency } from "./expiry-transparency.ts";
import { mapProductRow } from "./map-product.ts";

export type ServerCartRow = {
  id: string;
  product_id: string;
  quantity: number | string;
  products: {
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
    date_type?: "best_before" | "use_by" | string | null;
    deleted_at?: string | null;
    demand_level?: "low" | "medium" | "high" | null;
    price_floor?: number | null;
    created_at?: string | null;
  } | null;
};

export function isServerCartRowSellable(row: ServerCartRow): {
  sellable: boolean;
  reason?: string;
  mappedProduct?: Product;
  clampedQuantity?: number;
} {
  const source = row.products;
  if (!source || !source.id || source.deleted_at) {
    return { sellable: false, reason: "missing_or_deleted" };
  }
  const stock = Number(source.stock ?? 0);
  const price = Number(source.discounted_price ?? 0);
  if (!Number.isFinite(stock) || stock <= 0 || !Number.isFinite(price) || price <= 0) {
    return { sellable: false, reason: "out_of_stock_or_invalid_price" };
  }

  const transparency = assessExpiryTransparency({
    name: source.name,
    description: source.description ?? "",
    category: source.category,
    expiry_date: source.expiry_date ?? null,
    date_type: source.date_type ?? null,
  });

  if (!transparency.isPurchasable) {
    return { sellable: false, reason: transparency.status };
  }

  const mapped = mapProductRow({
    ...source,
    date_type:
      source.date_type === "best_before" || source.date_type === "use_by"
        ? source.date_type
        : null,
  });
  const unit = source.stock_unit === "kg" ? "kg" : "piece";
  const rawQty = Number(row.quantity);
  const clampedQuantity =
    unit === "kg"
      ? Math.min(stock, Math.round(Math.max(0.01, rawQty || 0.01) * 100) / 100)
      : Math.max(1, Math.min(Math.floor(stock), Math.floor(rawQty || 1)));

  if (!(clampedQuantity > 0)) {
    return { sellable: false, reason: "zero_quantity" };
  }

  return {
    sellable: true,
    mappedProduct: mapped,
    clampedQuantity,
  };
}
