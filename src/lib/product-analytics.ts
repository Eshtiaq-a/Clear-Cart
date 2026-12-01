export type ProductAnalyticsRange = 7 | 30 | 90;

export type ProductAnalyticsResult = {
  product: {
    id: string;
    name: string;
    category: string;
    image_url: string;
  };
  range_days: ProductAnalyticsRange;
  visits: number;
  unique_visitors: number;
  cart_adds: number;
  unique_cart_adds: number;
  units_sold: number;
  revenue: number;
  orders: number;
  source: "rpc" | "query" | "empty";
  hint?: string;
};

export function normalizeAnalyticsRange(value: unknown): ProductAnalyticsRange {
  const numeric = Number(value);
  if (numeric === 7 || numeric === 90) return numeric;
  return 30;
}

export function emptyProductAnalytics(
  product: ProductAnalyticsResult["product"],
  rangeDays: ProductAnalyticsRange = 30,
  hint?: string,
): ProductAnalyticsResult {
  return {
    product,
    range_days: rangeDays,
    visits: 0,
    unique_visitors: 0,
    cart_adds: 0,
    unique_cart_adds: 0,
    units_sold: 0,
    revenue: 0,
    orders: 0,
    source: "empty",
    hint,
  };
}

export function getOrCreateVisitorKey(): string {
  if (typeof window === "undefined") return "server";
  const storageKey = "lastcall-visitor-id";
  try {
    const existing = window.localStorage.getItem(storageKey);
    if (existing && existing.trim()) return existing.trim();
    const created = crypto.randomUUID();
    window.localStorage.setItem(storageKey, created);
    return created;
  } catch {
    return `anon-${Date.now()}`;
  }
}

export async function trackProductEvent(
  productId: string,
  eventType: "view" | "cart_add",
): Promise<void> {
  if (!productId) return;
  try {
    await fetch("/api/product-events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: productId,
        event_type: eventType,
        visitor_key: getOrCreateVisitorKey(),
      }),
      keepalive: true,
    });
  } catch (error) {
    console.warn("Product event tracking skipped:", error);
  }
}
