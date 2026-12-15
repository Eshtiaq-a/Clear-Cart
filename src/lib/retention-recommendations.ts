export type RecommendationProduct = {
  id: string;
  category: string;
  createdAt: string;
  status?: string;
  remainingStock?: number;
};

export type CategorySignal = {
  category: string;
  /** Purchases weigh more than views. */
  weight: number;
};

const PURCHASE_WEIGHT = 3;
const VIEW_WEIGHT = 1;

export function categorySignals(input: {
  viewedCategories: readonly string[];
  purchasedCategories: readonly string[];
}): CategorySignal[] {
  const weights = new Map<string, number>();
  for (const category of input.purchasedCategories) {
    const name = category.trim();
    if (!name) continue;
    weights.set(name, (weights.get(name) || 0) + PURCHASE_WEIGHT);
  }
  for (const category of input.viewedCategories) {
    const name = category.trim();
    if (!name) continue;
    weights.set(name, (weights.get(name) || 0) + VIEW_WEIGHT);
  }
  return [...weights.entries()]
    .map(([category, weight]) => ({ category, weight }))
    .sort((a, b) => b.weight - a.weight || a.category.localeCompare(b.category));
}

/**
 * Deterministic picks from categories the shopper viewed or bought.
 * An empty signal list returns nothing — the homepage does not invent a "for you" row.
 */
export function rankForYou<T extends RecommendationProduct>(
  products: readonly T[],
  input: {
    viewedCategories: readonly string[];
    purchasedCategories: readonly string[];
    excludeIds?: readonly string[];
  },
  limit = 12,
): T[] {
  const signals = categorySignals(input);
  if (signals.length === 0) return [];
  const weight = new Map(signals.map((signal) => [signal.category, signal.weight]));
  const excluded = new Set(input.excludeIds || []);
  return products
    .filter((product) => {
      if (excluded.has(product.id)) return false;
      if (product.status === "sold-out") return false;
      if (product.remainingStock !== undefined && product.remainingStock <= 0) return false;
      return weight.has(product.category);
    })
    .sort((a, b) => {
      const score = (weight.get(b.category) || 0) - (weight.get(a.category) || 0);
      if (score !== 0) return score;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, limit);
}

/** Keep the newest view of each still-sellable product, in view order. */
export function recentlyViewedProducts<T extends RecommendationProduct>(
  viewedIdsNewestFirst: readonly string[],
  products: readonly T[],
  limit = 12,
): T[] {
  const byId = new Map(products.map((product) => [product.id, product]));
  const seen = new Set<string>();
  const result: T[] = [];
  for (const id of viewedIdsNewestFirst) {
    if (seen.has(id)) continue;
    seen.add(id);
    const product = byId.get(id);
    if (!product) continue;
    if (product.status === "sold-out") continue;
    if (product.remainingStock !== undefined && product.remainingStock <= 0) continue;
    result.push(product);
    if (result.length >= limit) break;
  }
  return result;
}

/** Past purchases that are still listed and sellable, newest order first. */
export function buyAgainProducts<T extends RecommendationProduct>(
  purchasedIdsNewestFirst: readonly string[],
  products: readonly T[],
  limit = 12,
): T[] {
  return recentlyViewedProducts(purchasedIdsNewestFirst, products, limit);
}
