import { isCompletedOrderStatus, isFoodWasteCategory, lineItemSavingsBdt } from "./impact.ts";
import { MARKET_TIME_ZONE } from "./expiry.ts";

/**
 * Too Good To Go's published factor: rescuing 1 kg of food helps avoid 2.7 kg CO₂e
 * (Mérieux NutriSciences | Blonk, 2024). Used only when a food line's weight is known.
 * https://www.toogoodtogo.com/en-gb/about-us/our-impact-calculation
 */
export const TGTG_CO2E_PER_KG = 2.7;

export const RESCUE_CO2_NOTE =
  `Estimate only: ${TGTG_CO2E_PER_KG} kg CO₂e per kg of food, the Too Good To Go factor. Counted only for Groceries & Food sold by the kilogram. Piece-sized food is omitted because its weight is not known. Not a Bangladesh measurement and not a certification.`;

export type RescueLine = {
  category?: string | null;
  quantity: number;
  price: number;
  originalPrice?: number | null;
  stockUnit?: string | null;
};

export type RescueOrder = {
  status?: string | null;
  createdAt: string | Date;
  items: readonly RescueLine[];
};

export type RescueBadge = {
  id: string;
  label: string;
  detail: string;
};

export type RescueProfile = {
  itemsRescued: number;
  moneySavedBdt: number;
  knownFoodKg: number;
  /** Null when no food line had a known kilogram weight. */
  co2eKg: number | null;
  co2eNote: string;
  streakWeeks: number;
  streakActiveThisWeek: boolean;
  badges: RescueBadge[];
  completedOrders: number;
};

function dhakaCivilDate(instant: Date): Date {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: MARKET_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(formatted);
  if (!match) return new Date(Date.UTC(instant.getUTCFullYear(), instant.getUTCMonth(), instant.getUTCDate()));
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/** Monday (Asia/Dhaka) of the week containing `instant`, as YYYY-MM-DD. */
export function dhakaWeekStartKey(instant: Date): string {
  const civil = dhakaCivilDate(instant);
  const weekday = civil.getUTCDay();
  const delta = weekday === 0 ? 6 : weekday - 1;
  civil.setUTCDate(civil.getUTCDate() - delta);
  return civil.toISOString().slice(0, 10);
}

function previousWeekKey(weekStart: string): string {
  const date = new Date(`${weekStart}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 7);
  return date.toISOString().slice(0, 10);
}

/**
 * Consecutive Dhaka weeks with a completed order.
 * If this week has none yet, last week still counts until this week ends.
 * A missed week resets the streak. It is not padded.
 */
export function weeklyRescueStreak(orderInstants: readonly Date[], now = new Date()): {
  weeks: number;
  activeThisWeek: boolean;
} {
  const weeks = new Set(orderInstants.map((instant) => dhakaWeekStartKey(instant)));
  const current = dhakaWeekStartKey(now);
  const previous = previousWeekKey(current);
  const activeThisWeek = weeks.has(current);
  let cursor = activeThisWeek ? current : weeks.has(previous) ? previous : null;
  if (!cursor) return { weeks: 0, activeThisWeek: false };
  let count = 0;
  while (weeks.has(cursor)) {
    count += 1;
    cursor = previousWeekKey(cursor);
  }
  return { weeks: count, activeThisWeek };
}

export function buildRescueProfile(
  orders: readonly RescueOrder[],
  options?: { referralCount?: number; now?: Date },
): RescueProfile {
  const now = options?.now ?? new Date();
  let itemsRescued = 0;
  let moneySavedBdt = 0;
  let knownFoodKg = 0;
  let completedOrders = 0;
  const completedAt: Date[] = [];

  for (const order of orders) {
    if (!isCompletedOrderStatus(order.status)) continue;
    const created = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
    if (Number.isNaN(created.getTime())) continue;
    completedOrders += 1;
    completedAt.push(created);
    for (const item of order.items) {
      const quantity = Math.max(0, Number(item.quantity) || 0);
      if (!(quantity > 0)) continue;
      itemsRescued += quantity;
      moneySavedBdt += lineItemSavingsBdt({
        quantity,
        price: item.price,
        originalPrice: item.originalPrice,
      });
      if (isFoodWasteCategory(item.category) && item.stockUnit === "kg") {
        knownFoodKg += quantity;
      }
    }
  }

  const streak = weeklyRescueStreak(completedAt, now);
  const co2eKg = knownFoodKg > 0
    ? Math.round(knownFoodKg * TGTG_CO2E_PER_KG * 10) / 10
    : null;
  const referralCount = Math.max(0, options?.referralCount || 0);
  const badges: RescueBadge[] = [];
  if (completedOrders >= 1) {
    badges.push({
      id: "first-order",
      label: "First completed order",
      detail: "At least one confirmed or delivered order.",
    });
  }
  if (itemsRescued >= 5) {
    badges.push({
      id: "five-items",
      label: "Five items",
      detail: "Five or more units on completed orders.",
    });
  }
  if (streak.weeks >= 2) {
    badges.push({
      id: "streak-2",
      label: "Two-week streak",
      detail: "Completed orders in two consecutive Bangladesh weeks.",
    });
  }
  if (streak.weeks >= 4) {
    badges.push({
      id: "streak-4",
      label: "Four-week streak",
      detail: "Completed orders in four consecutive Bangladesh weeks.",
    });
  }
  if (referralCount >= 1) {
    badges.push({
      id: "referral",
      label: "Invited a shopper",
      detail: "Someone created an account with your code. No payment is attached.",
    });
  }

  return {
    itemsRescued,
    moneySavedBdt: Math.round(moneySavedBdt),
    knownFoodKg: Math.round(knownFoodKg * 10) / 10,
    co2eKg,
    co2eNote: RESCUE_CO2_NOTE,
    streakWeeks: streak.weeks,
    streakActiveThisWeek: streak.activeThisWeek,
    badges,
    completedOrders,
  };
}
