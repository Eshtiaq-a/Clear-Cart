import { assessExpiryTransparency } from "./expiry-transparency.ts";
import { MARKET_TIME_ZONE, parseExpiryDate } from "./expiry.ts";
import { decideExpiryRequirement } from "./food-signals.ts";

/** Real window: time left until the end of the labelled calendar day in Asia/Dhaka. */
export const ENDING_SOON_WINDOW_MS = 48 * 60 * 60 * 1000;

export type EndingSoonCandidate = {
  id: string;
  name?: string | null;
  category?: string | null;
  description?: string | null;
  expiryDate?: string | null;
  dateType?: string | null;
  stock: number;
};

export type EndingSoonEntry<T> = {
  item: T;
  endsAt: string;
  remainingMs: number;
  label: string;
};

/**
 * The labelled date has no clock time. Treat it as ending at midnight at the
 * close of that Asia/Dhaka civil day (UTC+6, no DST).
 */
export function labelledDayEndUtc(expiry?: string | null): Date | null {
  const parsed = parseExpiryDate(expiry);
  if (!parsed) return null;
  return new Date(Date.UTC(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate(),
    18,
    0,
    0,
    0,
  ));
}

export function formatEndingSoonRemaining(remainingMs: number): string | null {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return null;
  if (remainingMs > ENDING_SOON_WINDOW_MS) return null;
  const totalMinutes = Math.floor(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 1) {
    return minutes > 0 ? `${hours}h ${minutes}m left` : `${hours}h left`;
  }
  if (totalMinutes >= 1) return `${totalMinutes}m left`;
  return "Under a minute left";
}

export function endingSoonDeadline(
  expiry: string | null | undefined,
  now = new Date(),
): { endsAt: string; remainingMs: number; label: string } | null {
  const end = labelledDayEndUtc(expiry);
  if (!end) return null;
  const remainingMs = end.getTime() - now.getTime();
  const duration = formatEndingSoonRemaining(remainingMs);
  if (!duration) return null;
  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: MARKET_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(end.getTime() - 1);
  return {
    endsAt: end.toISOString(),
    remainingMs,
    label: `Labelled ${dateLabel} · ${duration}`,
  };
}

export function selectEndingSoon<T extends EndingSoonCandidate>(
  items: readonly T[],
  now = new Date(),
): Array<EndingSoonEntry<T>> {
  const selected: Array<EndingSoonEntry<T>> = [];
  for (const item of items) {
    if (!(item.stock > 0) || !item.expiryDate) continue;
    const requirement = decideExpiryRequirement({
      name: item.name,
      description: item.description,
      category: item.category,
    });
    if (!requirement.expiryRequired) continue;
    const transparency = assessExpiryTransparency({
      name: item.name,
      description: item.description,
      category: item.category,
      expiry_date: item.expiryDate,
      date_type: item.dateType,
    }, now);
    if (!transparency.isPurchasable) continue;
    const deadline = endingSoonDeadline(item.expiryDate, now);
    if (!deadline) continue;
    selected.push({ item, ...deadline });
  }
  selected.sort((a, b) => a.remainingMs - b.remainingMs);
  return selected;
}
