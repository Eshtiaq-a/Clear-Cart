/** Estimated COD delivery lead time used for expiry safety checks. */
export const DELIVERY_LEAD_DAYS = 2;

/**
 * Marketplace calendar. Bangladesh has no DST; Asia/Dhaka is UTC+6 year-round.
 * Expiry dates are calendar dates in this zone, not UTC dates. Using UTC makes
 * "today" the previous day between 00:00 and 06:00 in Dhaka.
 */
export const MARKET_TIME_ZONE = "Asia/Dhaka";

export function parseExpiryDate(expiry?: string | null): Date | null {
  if (!expiry) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(expiry.trim());
  if (!match) {
    const fallback = new Date(expiry);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }
  const [, year, month, day] = match;
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
}

/** UTC calendar date of `now`. Prefer {@link marketToday} for sellability. */
export function utcToday(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** Calendar date in Asia/Dhaka, stored as UTC midnight of that civil date. */
export function marketToday(now = new Date()): Date {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: MARKET_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(formatted);
  if (!match) return utcToday(now);
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

export function formatMarketDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** ISO date `days` ahead of the Asia/Dhaka calendar date of `now`. */
export function shiftMarketDate(days: number, now = new Date()): string {
  const date = marketToday(now);
  date.setUTCDate(date.getUTCDate() + days);
  return formatMarketDate(date);
}

export function daysUntilExpiry(expiry?: string | null, from: Date = marketToday()): number | null {
  const expiryDate = parseExpiryDate(expiry);
  if (!expiryDate) return null;
  const fromDay = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  return Math.round((expiryDate.getTime() - fromDay.getTime()) / 86_400_000);
}

export function isExpired(expiry?: string | null, from: Date = utcToday()): boolean {
  const days = daysUntilExpiry(expiry, from);
  return days !== null && days < 0;
}

/** True when the item would expire before estimated delivery arrives. */
export function expiresBeforeDelivery(
  expiry?: string | null,
  leadDays: number = DELIVERY_LEAD_DAYS,
  from: Date = utcToday(),
): boolean {
  const days = daysUntilExpiry(expiry, from);
  if (days === null) return false;
  return days < leadDays;
}

export function formatCountdownLabel(days: number | null): string | null {
  if (days === null) return null;
  if (days < 0) return "Expired";
  if (days === 0) return "Expires today";
  if (days === 1) return "1 day left";
  if (days <= 7) return `${days} days left`;
  return null;
}

export function countdownTone(days: number | null): "critical" | "urgent" | "soon" | "ok" {
  if (days === null) return "ok";
  if (days < 0) return "critical";
  if (days <= 1) return "critical";
  if (days <= 3) return "urgent";
  if (days <= 7) return "soon";
  return "ok";
}
