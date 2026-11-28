export type ImpactOrderItem = {
  quantity: number;
  price: number;
  originalPrice?: number | null;
  category?: string | null;
};

export type ImpactSummary = {
  itemsRescued: number;
  moneySaved: number;
  wasteKg: number;
  orderCount: number;
};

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

export function weightForCategory(category?: string | null): number {
  if (!category) return 0.35;
  return CATEGORY_WEIGHT_KG[category] ?? 0.35;
}

export function computeOrderImpact(
  items: readonly ImpactOrderItem[],
  orderCount = 0,
): ImpactSummary {
  let itemsRescued = 0;
  let moneySaved = 0;
  let wasteKg = 0;

  for (const item of items) {
    const quantity = Math.max(0, Number(item.quantity) || 0);
    const paid = Math.max(0, Number(item.price) || 0);
    const original = Math.max(paid, Number(item.originalPrice) || paid);
    itemsRescued += quantity;
    moneySaved += Math.max(0, original - paid) * quantity;
    wasteKg += quantity * weightForCategory(item.category);
  }

  return {
    itemsRescued,
    moneySaved: Math.round(moneySaved),
    wasteKg: Math.round(wasteKg * 10) / 10,
    orderCount,
  };
}

export type CatalogImpactInput = {
  remainingStock: number;
  originalPrice: number;
  currentPrice: number;
  category?: string | null;
  expiryDate?: string | null;
};

/** Marketplace pulse from currently listed catalog. */
export function computeCatalogImpact(products: readonly CatalogImpactInput[]): ImpactSummary {
  let itemsRescued = 0;
  let moneySaved = 0;
  let wasteKg = 0;

  for (const product of products) {
    const stock = Math.max(0, Number(product.remainingStock) || 0);
    if (stock <= 0) continue;
    const original = Math.max(0, Number(product.originalPrice) || 0);
    const current = Math.max(0, Number(product.currentPrice) || 0);
    itemsRescued += stock;
    moneySaved += Math.max(0, original - current) * stock;
    if (product.expiryDate) {
      wasteKg += stock * weightForCategory(product.category);
    }
  }

  return {
    itemsRescued,
    moneySaved: Math.round(moneySaved),
    wasteKg: Math.round(wasteKg * 10) / 10,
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
