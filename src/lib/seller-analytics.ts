export type SellerAnalyticsRange = 7 | 30 | 90;

export type SellerSaleLine = {
  orderId: string;
  productId: string;
  productName: string;
  category: string;
  quantity: number;
  unitPrice: number;
  soldAt: string;
};

export type SellerAnalyticsPoint = {
  date: string;
  revenue: number;
  units: number;
  orders: number;
};

export type SellerAnalyticsProduct = {
  product_id: string;
  name: string;
  revenue: number;
  units: number;
};

export type SellerAnalyticsCategory = {
  category: string;
  revenue: number;
  units: number;
};

export type SellerAnalyticsResult = {
  range_days: SellerAnalyticsRange;
  totals: {
    revenue: number;
    units: number;
    orders: number;
    avg_order_value: number;
  };
  series: SellerAnalyticsPoint[];
  top_products: SellerAnalyticsProduct[];
  by_category: SellerAnalyticsCategory[];
  source: "rpc" | "query" | "empty";
  hint?: string;
};

function toDateKey(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function startDateKey(rangeDays: number, now = new Date()): string {
  const start = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  ));
  start.setUTCDate(start.getUTCDate() - (rangeDays - 1));
  return start.toISOString().slice(0, 10);
}

function enumerateDays(fromKey: string, toKey: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${fromKey}T00:00:00.000Z`);
  const end = new Date(`${toKey}T00:00:00.000Z`);
  while (cursor <= end) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

export function emptySellerAnalytics(
  rangeDays: SellerAnalyticsRange = 30,
  hint?: string,
): SellerAnalyticsResult {
  const today = new Date().toISOString().slice(0, 10);
  const from = startDateKey(rangeDays);
  return {
    range_days: rangeDays,
    totals: { revenue: 0, units: 0, orders: 0, avg_order_value: 0 },
    series: enumerateDays(from, today).map((date) => ({
      date,
      revenue: 0,
      units: 0,
      orders: 0,
    })),
    top_products: [],
    by_category: [],
    source: "empty",
    hint,
  };
}

export function buildSellerAnalytics(
  lines: SellerSaleLine[],
  rangeDays: SellerAnalyticsRange = 30,
  now = new Date(),
): SellerAnalyticsResult {
  const from = startDateKey(rangeDays, now);
  const today = toDateKey(now);
  const filtered = lines.filter((line) => {
    const key = toDateKey(line.soldAt);
    return key && key >= from && key <= today;
  });

  const seriesMap = new Map<string, { revenue: number; units: number; orderIds: Set<string> }>();
  for (const day of enumerateDays(from, today)) {
    seriesMap.set(day, { revenue: 0, units: 0, orderIds: new Set() });
  }

  const productMap = new Map<string, SellerAnalyticsProduct>();
  const categoryMap = new Map<string, SellerAnalyticsCategory>();
  const orderIds = new Set<string>();
  let revenue = 0;
  let units = 0;

  for (const line of filtered) {
    const day = toDateKey(line.soldAt);
    const lineRevenue = Number(line.unitPrice || 0) * Number(line.quantity || 0);
    const qty = Number(line.quantity || 0);
    revenue += lineRevenue;
    units += qty;
    orderIds.add(line.orderId);

    const point = seriesMap.get(day);
    if (point) {
      point.revenue += lineRevenue;
      point.units += qty;
      point.orderIds.add(line.orderId);
    }

    const existingProduct = productMap.get(line.productId) || {
      product_id: line.productId,
      name: line.productName || "Product",
      revenue: 0,
      units: 0,
    };
    existingProduct.revenue += lineRevenue;
    existingProduct.units += qty;
    productMap.set(line.productId, existingProduct);

    const category = line.category?.trim() || "Uncategorized";
    const existingCategory = categoryMap.get(category) || {
      category,
      revenue: 0,
      units: 0,
    };
    existingCategory.revenue += lineRevenue;
    existingCategory.units += qty;
    categoryMap.set(category, existingCategory);
  }

  const orders = orderIds.size;
  return {
    range_days: rangeDays,
    totals: {
      revenue,
      units,
      orders,
      avg_order_value: orders > 0 ? Number((revenue / orders).toFixed(2)) : 0,
    },
    series: [...seriesMap.entries()].map(([date, value]) => ({
      date,
      revenue: value.revenue,
      units: value.units,
      orders: value.orderIds.size,
    })),
    top_products: [...productMap.values()]
      .sort((a, b) => b.revenue - a.revenue || b.units - a.units)
      .slice(0, 5),
    by_category: [...categoryMap.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6),
    source: "query",
  };
}

export function normalizeAnalyticsRange(value: unknown): SellerAnalyticsRange {
  const numeric = Number(value);
  if (numeric === 7 || numeric === 90) return numeric;
  return 30;
}
