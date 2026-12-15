import { FOOD_WASTE_CO2E_PER_KG, isCompletedOrderStatus, wasteKgForQuantity } from "./impact.ts";
import { computeRescueRank, type RescueRankTier } from "./rescue-rank.ts";

export type LeaderboardEntry = {
  rankPosition: number;
  alias: string;
  xp: number;
  tierId: RescueRankTier["id"];
  tierTitle: string;
  tierBadge: string;
  rescuedUnits: number;
  co2eKg: number;
};

export function maskDisplayAlias(fullName?: string | null, fallbackSeed = "0001"): string {
  const trimmed = (fullName ?? "").trim();
  if (!trimmed) {
    const shortHash = fallbackSeed.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "0001";
    return `Dhaka Rescuer #${shortHash}`;
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  const first = parts[0]!;
  const secondInitial = parts[1]?.[0] ? ` ${parts[1][0].toUpperCase()}.` : "";
  return `${first}${secondInitial}`;
}

export type RawLeaderboardOrder = {
  id: string;
  user_id?: string | null;
  delivery_name?: string | null;
  status?: string | null;
  order_items?: Array<{
    quantity?: number | null;
    products?:
      | { name?: string | null; category?: string | null; stock_unit?: string | null }
      | Array<{ name?: string | null; category?: string | null; stock_unit?: string | null }>
      | null;
  }> | null;
};

export function buildLeaderboardFromOrders(
  orders: readonly RawLeaderboardOrder[],
  profileNamesById?: ReadonlyMap<string, string>,
  limit = 10,
): LeaderboardEntry[] {
  const byUser = new Map<
    string,
    { orders: number; units: number; wasteKg: number; nameHint: string }
  >();

  for (const order of orders) {
    if (!order.user_id || !isCompletedOrderStatus(order.status)) continue;
    const current = byUser.get(order.user_id) ?? {
      orders: 0,
      units: 0,
      wasteKg: 0,
      nameHint:
        profileNamesById?.get(order.user_id) ||
        (order.delivery_name ?? "").trim() ||
        "",
    };
    current.orders += 1;
    for (const item of order.order_items ?? []) {
      const qty = Math.max(0, Number(item.quantity) || 0);
      const prod = Array.isArray(item.products) ? item.products[0] : item.products;
      const unit = prod?.stock_unit === "kg" ? "kg" : "piece";
      current.units += qty;
      current.wasteKg += wasteKgForQuantity(qty, prod?.category ?? null, unit, prod?.name ?? null);
    }
    byUser.set(order.user_id, current);
  }

  const entries: LeaderboardEntry[] = [];
  for (const [userId, agg] of byUser.entries()) {
    const co2eKg = Math.round(agg.wasteKg * FOOD_WASTE_CO2E_PER_KG * 10) / 10;
    const rank = computeRescueRank({
      unitsRescued: agg.units,
      co2eKg,
      completedOrders: agg.orders,
    });
    if (rank.xp <= 0) continue;
    entries.push({
      rankPosition: 0,
      alias: maskDisplayAlias(agg.nameHint, userId),
      xp: rank.xp,
      tierId: rank.tier.id,
      tierTitle: rank.tier.title,
      tierBadge: rank.tier.badge,
      rescuedUnits: Math.round(agg.units * 100) / 100,
      co2eKg,
    });
  }

  entries.sort((a, b) => b.xp - a.xp || b.rescuedUnits - a.rescuedUnits);
  return entries.slice(0, Math.max(1, Math.min(25, limit))).map((entry, index) => ({
    ...entry,
    rankPosition: index + 1,
  }));
}
