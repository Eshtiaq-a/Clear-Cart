export type RescueRankTier = {
  id: "seedling" | "ranger" | "champion" | "legend";
  title: string;
  badge: string;
  minXp: number;
};

export const RESCUE_TIERS: readonly RescueRankTier[] = [
  { id: "seedling", title: "Surplus Seedling", badge: "🌱", minXp: 0 },
  { id: "ranger", title: "Food Rescue Ranger", badge: "🛡️", minXp: 150 },
  { id: "champion", title: "Surplus Champion", badge: "🏆", minXp: 500 },
  { id: "legend", title: "Zero-Waste Legend", badge: "🌟", minXp: 1200 },
];

export type RescueRankSummary = {
  xp: number;
  tier: RescueRankTier;
  nextTier: RescueRankTier | null;
  progressPct: number;
  xpToNext: number;
};

export function computeRescueRank(input: {
  unitsRescued: number;
  co2eKg: number;
  completedOrders: number;
}): RescueRankSummary {
  const units = Math.max(0, Number(input.unitsRescued) || 0);
  const co2 = Math.max(0, Number(input.co2eKg) || 0);
  const orders = Math.max(0, Number(input.completedOrders) || 0);
  const xp = Math.round(units * 25 + co2 * 10 + orders * 30);

  let current = RESCUE_TIERS[0]!;
  let next: RescueRankTier | null = RESCUE_TIERS[1] ?? null;

  for (let i = 0; i < RESCUE_TIERS.length; i += 1) {
    const candidate = RESCUE_TIERS[i]!;
    if (xp >= candidate.minXp) {
      current = candidate;
      next = RESCUE_TIERS[i + 1] ?? null;
    }
  }

  if (!next) {
    return {
      xp,
      tier: current,
      nextTier: null,
      progressPct: 100,
      xpToNext: 0,
    };
  }

  const span = Math.max(1, next.minXp - current.minXp);
  const progressPct = Math.min(100, Math.max(0, Math.round(((xp - current.minXp) / span) * 100)));

  return {
    xp,
    tier: current,
    nextTier: next,
    progressPct,
    xpToNext: Math.max(0, next.minXp - xp),
  };
}
