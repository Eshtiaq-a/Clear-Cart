export type AdminRangeKey = "today" | "7d" | "30d" | "90d" | "year" | "custom";

export type AdminDateRange = {
  key: AdminRangeKey;
  from: Date;
  to: Date;
  label: string;
};

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function endOfUtcDay(date: Date): Date {
  const value = startOfUtcDay(date);
  value.setUTCDate(value.getUTCDate() + 1);
  value.setUTCMilliseconds(-1);
  return value;
}

export function resolveAdminDateRange(input: {
  range?: string | null;
  from?: string | null;
  to?: string | null;
  now?: Date;
}): AdminDateRange {
  const now = input.now ?? new Date();
  const to = endOfUtcDay(now);
  const key = (input.range || "30d") as AdminRangeKey;

  if (key === "custom" && input.from && input.to) {
    const fromDate = new Date(input.from);
    const toDate = new Date(input.to);
    if (!Number.isNaN(fromDate.getTime()) && !Number.isNaN(toDate.getTime())) {
      return {
        key: "custom",
        from: startOfUtcDay(fromDate),
        to: endOfUtcDay(toDate),
        label: "Custom range",
      };
    }
  }

  if (key === "today") {
    return { key, from: startOfUtcDay(now), to, label: "Today" };
  }
  if (key === "7d") {
    const from = startOfUtcDay(now);
    from.setUTCDate(from.getUTCDate() - 6);
    return { key, from, to, label: "Last 7 days" };
  }
  if (key === "90d") {
    const from = startOfUtcDay(now);
    from.setUTCDate(from.getUTCDate() - 89);
    return { key, from, to, label: "Last 90 days" };
  }
  if (key === "year") {
    return {
      key,
      from: new Date(Date.UTC(now.getUTCFullYear(), 0, 1)),
      to,
      label: "This year",
    };
  }

  const from = startOfUtcDay(now);
  from.setUTCDate(from.getUTCDate() - 29);
  return { key: "30d", from, to, label: "Last 30 days" };
}

export function enumerateUtcDays(from: Date, to: Date): string[] {
  const days: string[] = [];
  const cursor = startOfUtcDay(from);
  const end = startOfUtcDay(to);
  while (cursor <= end) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}
