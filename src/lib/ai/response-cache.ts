import { createHash } from "node:crypto";

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
  createdAt: number;
};

const MAX_ENTRIES = 500;
const DEFAULT_TTL_MS = 30 * 60 * 1000; // 30 minutes

const store = new Map<string, CacheEntry<unknown>>();

export function dhakaCalendarDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function canonicalize(input: unknown): unknown {
  if (input === null || input === undefined) return null;
  if (typeof input === "string") return input.trim();
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  if (typeof input === "boolean") return input;
  if (Array.isArray(input)) return input.map((item) => canonicalize(item));
  if (typeof input === "object") {
    const record = input as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = canonicalize(record[key]);
    }
    return sorted;
  }
  return String(input);
}

export function buildAiCacheKey(
  namespace: string,
  payload: Record<string, unknown>,
  now: Date = new Date(),
): string {
  const normalized = canonicalize({
    ns: namespace,
    day: dhakaCalendarDate(now),
    payload,
  });
  return createHash("sha256")
    .update(JSON.stringify(normalized))
    .digest("hex")
    .slice(0, 32);
}

export async function withAiResponseCache<T>(options: {
  namespace: string;
  payload: Record<string, unknown>;
  ttlMs?: number;
  now?: Date;
  compute: () => Promise<T> | T;
}): Promise<{ value: T; cached: boolean; cacheKey: string; latencyMs: number }> {
  const started = performance.now();
  const nowDate = options.now ?? new Date();
  const nowMs = nowDate.getTime();
  const cacheKey = buildAiCacheKey(options.namespace, options.payload, nowDate);

  const existing = store.get(cacheKey);
  if (existing && existing.expiresAt > nowMs) {
    // Refresh LRU order
    store.delete(cacheKey);
    store.set(cacheKey, existing);
    return {
      value: existing.value as T,
      cached: true,
      cacheKey,
      latencyMs: Math.round((performance.now() - started) * 100) / 100,
    };
  }

  if (existing) {
    store.delete(cacheKey);
  }

  const value = await options.compute();
  if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
  store.set(cacheKey, {
    value,
    createdAt: nowMs,
    expiresAt: nowMs + (options.ttlMs ?? DEFAULT_TTL_MS),
  });

  return {
    value,
    cached: false,
    cacheKey,
    latencyMs: Math.round((performance.now() - started) * 100) / 100,
  };
}

export function clearAiResponseCache(): void {
  store.clear();
}
