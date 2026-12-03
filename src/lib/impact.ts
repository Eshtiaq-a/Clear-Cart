export type ImpactOrderItem = {
  quantity: number;
  price: number;
  originalPrice?: number | null;
  category?: string | null;
  stockUnit?: "piece" | "kg" | null;
};

export type ImpactSummary = {
  itemsRescued: number;
  moneySaved: number;
  wasteKg: number;
  /** FAO food-waste CO₂e (kg), only from food categories. */
  co2eKg: number;
  orderCount: number;
};

/**
 * FAO-aligned benchmark used for verified food-waste climate impact:
 * 1 kg of food waste avoided ≈ 2.5 kg CO₂e.
 */
export const FAO_FOOD_WASTE_CO2E_PER_KG = 2.5;

export const FAO_CO2_CITATION =
  "FAO benchmark: 1 kg of food waste avoided ≈ 2.5 kg CO₂e";

const CATEGORY_WEIGHT_KG: Record<string, number> = {
  "Groceries & Food": 0.5,
  "Beauty & Personal Care": 0.2,
  "Fashion & Clothing": 0.35,
  Shoes: 0.4,
  Electronics: 0.3,
  Smartphones: 0.25,
  "Laptops & Computers": 1.2,
  Accessories: 0.15,
  "Home & Living": 0.45,
  "Kitchen & Appliances": 0.8,
  Gaming: 0.3,
  "Sports & Fitness": 0.4,
  "Books & Stationery": 0.25,
  Furniture: 2.5,
  "Baby & Kids": 0.35,
  "Travel & Lifestyle": 0.3,
};

const FOOD_WASTE_CATEGORIES = new Set([
  "Groceries & Food",
]);

export function isFoodWasteCategory(category?: string | null): boolean {
  if (!category) return false;
  return FOOD_WASTE_CATEGORIES.has(category);
}

export function weightForCategory(category?: string | null): number {
  if (!category) return 0.35;
  return CATEGORY_WEIGHT_KG[category] ?? 0.35;
}

/** Estimated kg diverted for one line item / listing unit. */
export function wasteKgForQuantity(
  quantity: number,
  category?: string | null,
  stockUnit?: "piece" | "kg" | null,
): number {
  const qty = Math.max(0, Number(quantity) || 0);
  if (qty <= 0) return 0;
  if (stockUnit === "kg") return qty;
  return qty * weightForCategory(category);
}

export function co2eFromFoodWasteKg(wasteKg: number): number {
  const kg = Math.max(0, Number(wasteKg) || 0);
  return Math.round(kg * FAO_FOOD_WASTE_CO2E_PER_KG * 10) / 10;
}

export function estimateProductImpact(input: {
  quantity?: number;
  category?: string | null;
  stockUnit?: "piece" | "kg" | null;
}): { wasteKg: number; co2eKg: number; isFood: boolean } {
  const quantity = Math.max(0, Number(input.quantity) || 0);
  const wasteKg = wasteKgForQuantity(quantity, input.category, input.stockUnit);
  const isFood = isFoodWasteCategory(input.category);
  return {
    wasteKg: Math.round(wasteKg * 10) / 10,
    co2eKg: isFood ? co2eFromFoodWasteKg(wasteKg) : 0,
    isFood,
  };
}

/** Order statuses that represent completed marketplace purchases (COD). */
export const COMPLETED_ORDER_STATUSES = ["confirmed", "delivered"] as const;

export type CompletedOrderStatus = (typeof COMPLETED_ORDER_STATUSES)[number];

export function isCompletedOrderStatus(status: unknown): status is CompletedOrderStatus {
  return status === "confirmed" || status === "delivered";
}

/** Statuses that must never contribute to public impact totals. */
export function isExcludedOrderStatus(status: unknown): boolean {
  const value = String(status || "").toLowerCase();
  return (
    value === "cancelled"
    || value === "canceled"
    || value === "refunded"
    || value === "partially_refunded"
    || value === "pending"
    || value === "pending_payment"
    || value === "failed"
  );
}

/**
 * Savings only when a real original price exceeds the paid unit price.
 * Missing, zero, or invalid originals contribute 0 savings (units may still count).
 */
export function lineItemSavingsBdt(input: {
  quantity: number;
  price: number;
  originalPrice?: number | null;
}): number {
  const quantity = Math.max(0, Number(input.quantity) || 0);
  const paid = Number(input.price);
  const original = Number(input.originalPrice);
  if (!(quantity > 0) || !Number.isFinite(paid) || paid < 0) return 0;
  if (!Number.isFinite(original) || original <= paid || original <= 0) return 0;
  return (original - paid) * quantity;
}

export function computeOrderImpact(
  items: readonly ImpactOrderItem[],
  orderCount = 0,
): ImpactSummary {
  let itemsRescued = 0;
  let moneySaved = 0;
  let wasteKg = 0;
  let foodWasteKg = 0;

  for (const item of items) {
    const quantity = Math.max(0, Number(item.quantity) || 0);
    const paid = Math.max(0, Number(item.price) || 0);
    const lineWaste = wasteKgForQuantity(quantity, item.category, item.stockUnit);
    itemsRescued += quantity;
    moneySaved += lineItemSavingsBdt({
      quantity,
      price: paid,
      originalPrice: item.originalPrice,
    });
    wasteKg += lineWaste;
    if (isFoodWasteCategory(item.category)) {
      foodWasteKg += lineWaste;
    }
  }

  return {
    itemsRescued,
    moneySaved: Math.round(moneySaved),
    wasteKg: Math.round(wasteKg * 10) / 10,
    co2eKg: co2eFromFoodWasteKg(foodWasteKg),
    orderCount,
  };
}

export type PlatformImpactOrder = {
  status?: string | null;
  order_items?: Array<{
    quantity?: number | null;
    price?: number | null;
    original_price?: number | null;
    products?: {
      category?: string | null;
      stock_unit?: string | null;
      original_price?: number | null;
    } | Array<{
      category?: string | null;
      stock_unit?: string | null;
      original_price?: number | null;
    }> | null;
  }> | null;
};

/**
 * Platform homepage impact from completed orders only.
 * Pending, cancelled, refunded, and failed orders are excluded.
 */
export function computePlatformImpactFromOrders(
  orders: readonly PlatformImpactOrder[],
): ImpactSummary {
  const completed = orders.filter((order) => isCompletedOrderStatus(order.status));
  const items: ImpactOrderItem[] = [];

  for (const order of completed) {
    const rows = Array.isArray(order.order_items) ? order.order_items : [];
    for (const row of rows) {
      const product = Array.isArray(row.products) ? row.products[0] : row.products;
      const stockUnit = product?.stock_unit === "kg" ? "kg" : "piece";
      const paid = Number(row.price) || 0;
      const originalRaw = row.original_price ?? product?.original_price ?? null;
      items.push({
        quantity: Number(row.quantity) || 0,
        price: paid,
        originalPrice: originalRaw == null ? null : Number(originalRaw),
        category: product?.category ?? null,
        stockUnit,
      });
    }
  }

  return computeOrderImpact(items, completed.length);
}

export type CatalogImpactInput = {
  remainingStock: number;
  originalPrice: number;
  currentPrice: number;
  category?: string | null;
  expiryDate?: string | null;
  stockUnit?: "piece" | "kg" | null;
};

/** Marketplace pulse from currently listed catalog. */
export function computeCatalogImpact(products: readonly CatalogImpactInput[]): ImpactSummary {
  let itemsRescued = 0;
  let moneySaved = 0;
  let wasteKg = 0;
  let foodWasteKg = 0;

  for (const product of products) {
    const stock = Math.max(0, Number(product.remainingStock) || 0);
    if (stock <= 0) continue;
    const original = Math.max(0, Number(product.originalPrice) || 0);
    const current = Math.max(0, Number(product.currentPrice) || 0);
    itemsRescued += stock;
    moneySaved += Math.max(0, original - current) * stock;
    if (product.expiryDate) {
      const lineWaste = wasteKgForQuantity(stock, product.category, product.stockUnit);
      wasteKg += lineWaste;
      if (isFoodWasteCategory(product.category)) {
        foodWasteKg += lineWaste;
      }
    }
  }

  return {
    itemsRescued,
    moneySaved: Math.round(moneySaved),
    wasteKg: Math.round(wasteKg * 10) / 10,
    co2eKg: co2eFromFoodWasteKg(foodWasteKg),
    orderCount: 0,
  };
}

export function formatImpactMoney(value: number): string {
  if (value >= 1_000_000) return `৳${(value / 1_000_000).toFixed(1)}m`;
  if (value >= 10_000) return `৳${Math.round(value / 1000)}k`;
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatWasteKg(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}t`;
  return `${value}kg`;
}

export function formatCo2eKg(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(1)}t CO₂e`;
  return `${value} kg CO₂e`;
}
