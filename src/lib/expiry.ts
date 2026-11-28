/** Estimated COD delivery lead time used for expiry safety checks. */
export const DELIVERY_LEAD_DAYS = 2;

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

export function utcToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function daysUntilExpiry(expiry?: string | null, from: Date = utcToday()): number | null {
  const expiryDate = parseExpiryDate(expiry);
  if (!expiryDate) return null;
  return Math.ceil((expiryDate.getTime() - from.getTime()) / 86_400_000);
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
