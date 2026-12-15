export type ImpactOrderItem = {
  quantity: number;
  price: number;
  originalPrice?: number | null;
  category?: string | null;
  stockUnit?: "piece" | "kg" | null;
  productName?: string | null;
};

export type ImpactSummary = {
  itemsRescued: number;
  moneySaved: number;
  /** Estimated food waste diverted (kg). Non-food categories are excluded. */
  wasteKg: number;
  /** Estimated food-waste CO₂e (kg). Derived only from food wasteKg. */
  co2eKg: number;
  orderCount: number;
};

/**
 * Approximate CO₂e intensity used for *illustrative* food-waste estimates.
 * This is not an official FAO certification of Clear Cart, and Clear Cart does
 * not claim independent scientific verification of these numbers.
 */
export const FOOD_WASTE_CO2E_PER_KG = 2.5;

/** @deprecated Use FOOD_WASTE_CO2E_PER_KG — kept for older imports/tests. */
export const FAO_FOOD_WASTE_CO2E_PER_KG = FOOD_WASTE_CO2E_PER_KG;

/**
 * Approximate mass assumed for one grocery "piece" when stock is not sold by kg.
 * Documented as an estimate — not measured product weight.
 */
export const ESTIMATED_FOOD_PIECE_KG = 0.5;

export const IMPACT_ESTIMATE_CITATION =
  `Illustrative estimate: ~${FOOD_WASTE_CO2E_PER_KG} kg CO₂e per kg estimated food waste, in the range of FAO's global food-wastage footprint (about 2.5 kg CO₂e/kg) and below Too Good To Go's 2.7 kg factor. Not a Bangladesh-specific measurement and not independently verified.`;

/** @deprecated Prefer IMPACT_ESTIMATE_CITATION — does not claim FAO verification. */
export const FAO_CO2_CITATION = IMPACT_ESTIMATE_CITATION;

export const IMPACT_METHODOLOGY_SHORT =
  "Environmental figures are estimates for Groceries & Food only. "
  + `Kg-sold items use listed weight; piece items assume ~${ESTIMATED_FOOD_PIECE_KG} kg each. `
  + `CO₂e ≈ food waste kg × ${FOOD_WASTE_CO2E_PER_KG}. `
  + "These are not measured emissions and are not certified by FAO or any auditor.";

const FOOD_WASTE_CATEGORIES = new Set([
  "Groceries & Food",
]);

export function isFoodWasteCategory(category?: string | null): boolean {
  if (!category) return false;
  return FOOD_WASTE_CATEGORIES.has(category);
}

/**
 * Extracts explicit net package weight/volume from a food product title when sold by piece
 * (e.g. "5kg Miniket Rice" -> 5, "250g Spice Sachet" -> 0.25, "2 x 500ml Milk" -> 1.0).
 * Returns null when no explicit mass/volume cue is present so callers fall back to ESTIMATED_FOOD_PIECE_KG.
 */
export function parseFoodPackageWeightKg(productName?: string | null): number | null {
  if (!productName) return null;
  const text = productName.toLowerCase();

  const multiMatch = text.match(
    /\b(\d{1,2})\s*[x×]\s*(\d+(?:\.\d+)?)\s*(kg|kilogram|kilograms|g|gm|gms|gram|grams|l|lt|ltr|liter|litre|ml)\b/i,
  );
  if (multiMatch) {
    const count = Number(multiMatch[1]);
    const amount = Number(multiMatch[2]);
    const unit = multiMatch[3]!.toLowerCase();
    const factor = unit.startsWith("k") || (unit.startsWith("l") && unit !== "ml") ? 1 : 0.001;
    const kg = count * amount * factor;
    if (Number.isFinite(kg) && kg >= 0.01 && kg <= 50) {
      return Math.round(kg * 1000) / 1000;
    }
  }

  const singleMatch = text.match(
    /(?:^|[\s(/-])(\d+(?:\.\d+)?)\s*(kg|kilogram|kilograms|g|gm|gms|gram|grams|l|lt|ltr|liter|litre|ml)\b/i,
  );
  if (singleMatch) {
    const amount = Number(singleMatch[1]);
    const unit = singleMatch[2]!.toLowerCase();
    const factor = unit.startsWith("k") || (unit.startsWith("l") && unit !== "ml") ? 1 : 0.001;
    const kg = amount * factor;
    if (Number.isFinite(kg) && kg >= 0.01 && kg <= 50) {
      return Math.round(kg * 1000) / 1000;
    }
  }

  return null;
}

/**
 * Estimated mass for food lines only.
 * - stockUnit "kg": quantity is treated as kilograms.
 * - piece with explicit package weight in title (e.g., "250g", "5kg"): quantity × parsed kg.
 * - otherwise: quantity × ESTIMATED_FOOD_PIECE_KG.
 * Non-food categories return 0 (no invented electronics/fashion waste mass).
 */
export function wasteKgForQuantity(
  quantity: number,
  category?: string | null,
  stockUnit?: "piece" | "kg" | null,
  productName?: string | null,
): number {
  if (!isFoodWasteCategory(category)) return 0;
  const qty = Math.max(0, Number(quantity) || 0);
  if (qty <= 0) return 0;
  if (stockUnit === "kg") return qty;
  const parsedKg = parseFoodPackageWeightKg(productName);
  return qty * (parsedKg ?? ESTIMATED_FOOD_PIECE_KG);
}

/** @deprecated Non-food category weights were removed as undocumented inventions. */
export function weightForCategory(category?: string | null): number {
  if (!isFoodWasteCategory(category)) return 0;
  return ESTIMATED_FOOD_PIECE_KG;
}

export function co2eFromFoodWasteKg(wasteKg: number): number {
  const kg = Math.max(0, Number(wasteKg) || 0);
  return Math.round(kg * FOOD_WASTE_CO2E_PER_KG * 10) / 10;
}

export function estimateProductImpact(input: {
  quantity?: number;
  category?: string | null;
  stockUnit?: "piece" | "kg" | null;
  productName?: string | null;
}): { wasteKg: number; co2eKg: number; isFood: boolean; parsedUnitKg: number | null } {
  const quantity = Math.max(0, Number(input.quantity) || 0);
  const isFood = isFoodWasteCategory(input.category);
  const parsedUnitKg = input.stockUnit === "kg" ? null : parseFoodPackageWeightKg(input.productName);
  const wasteKg = wasteKgForQuantity(quantity, input.category, input.stockUnit, input.productName);
  return {
    wasteKg: Math.round(wasteKg * 100) / 100,
    co2eKg: isFood ? co2eFromFoodWasteKg(wasteKg) : 0,
    isFood,
    parsedUnitKg,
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
  let foodWasteKg = 0;

  for (const item of items) {
    const quantity = Math.max(0, Number(item.quantity) || 0);
    const paid = Math.max(0, Number(item.price) || 0);
    itemsRescued += quantity;
    moneySaved += lineItemSavingsBdt({
      quantity,
      price: paid,
      originalPrice: item.originalPrice,
    });
    foodWasteKg += wasteKgForQuantity(quantity, item.category, item.stockUnit, item.productName);
  }

  return {
    itemsRescued,
    moneySaved: Math.round(moneySaved),
    wasteKg: Math.round(foodWasteKg * 10) / 10,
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

/**
 * Potential catalog pulse from listed stock (not achieved impact).
 * Do not present these totals as completed rescues on customer-facing surfaces.
 */
export function computeCatalogImpact(products: readonly CatalogImpactInput[]): ImpactSummary {
  let itemsRescued = 0;
  let moneySaved = 0;
  let foodWasteKg = 0;

  for (const product of products) {
    const stock = Math.max(0, Number(product.remainingStock) || 0);
    if (stock <= 0) continue;
    const original = Math.max(0, Number(product.originalPrice) || 0);
    const current = Math.max(0, Number(product.currentPrice) || 0);
    itemsRescued += stock;
    moneySaved += Math.max(0, original - current) * stock;
    if (product.expiryDate) {
      foodWasteKg += wasteKgForQuantity(stock, product.category, product.stockUnit);
    }
  }

  return {
    itemsRescued,
    moneySaved: Math.round(moneySaved),
    wasteKg: Math.round(foodWasteKg * 10) / 10,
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
