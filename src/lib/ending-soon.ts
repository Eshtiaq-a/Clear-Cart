import { assessExpiryTransparency } from "./expiry-transparency.ts";
import { DELIVERY_LEAD_DAYS, MARKET_TIME_ZONE, parseExpiryDate } from "./expiry.ts";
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
 * 00:00 on a civil date in Asia/Dhaka (UTC+6, no DST), as a UTC instant.
 * Date.UTC normalizes a negative hour, so hour -6 is 18:00 UTC the previous day.
 */
export function dhakaMidnightUtc(year: number, monthIndex: number, day: number): Date {
  return new Date(Date.UTC(year, monthIndex, day, -6, 0, 0, 0));
}

/**
 * When this listing stops being sellable, using the same calendar rules as
 * assessExpiryTransparency (commit 508b14f).
 *
 * Best before stays sellable through the labelled Dhaka day, so the window
 * closes at 00:00 the next day (2026-12-18 ends at 2026-12-19T00:00:00+06:00,
 * which is 2026-12-18T18:00:00.000Z). That is not UTC midnight: UTC midnight
 * on the labelled date is 06:00 in Dhaka.
 *
 * Use-by and legacy dates need DELIVERY_LEAD_DAYS (2) remaining. They stop
 * being sellable at 00:00 Asia/Dhaka on the day that count drops below 2,
 * which is the start of the day before the label.
 */
export function sellByDeadlineUtc(expiry?: string | null, dateType?: string | null): Date | null {
  const parsed = parseExpiryDate(expiry);
  if (!parsed) return null;
  const year = parsed.getUTCFullYear();
  const month = parsed.getUTCMonth();
  const day = parsed.getUTCDate();
  if (dateType === "best_before") {
    return dhakaMidnightUtc(year, month, day + 1);
  }
  return dhakaMidnightUtc(year, month, day - (DELIVERY_LEAD_DAYS - 1));
}

/** End of a best-before labelled day: the next Asia/Dhaka midnight. */
export function labelledDayEndUtc(expiry?: string | null): Date | null {
  return sellByDeadlineUtc(expiry, "best_before");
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
  dateType?: string | null,
): { endsAt: string; remainingMs: number; label: string } | null {
  const end = sellByDeadlineUtc(expiry, dateType);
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
    const deadline = endingSoonDeadline(item.expiryDate, now, item.dateType);
    if (!deadline) continue;
    selected.push({ item, ...deadline });
  }
  selected.sort((a, b) => a.remainingMs - b.remainingMs);
  return selected;
}
