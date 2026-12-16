import { getClientAuthSlot } from "./auth-tab-slot.ts";

type CacheEntry = {
  value: unknown;
  updatedAt: number;
};

const memoryCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const FRESH_PREFETCH_TTL_MS = 25_000;

function slotScopedKey(key: string): string {
  const slot = typeof window !== "undefined" ? getClientAuthSlot() : "default";
  return `${slot}::${key}`;
}

export function readInstantCache<T>(key: string): T | null {
  const entry = memoryCache.get(slotScopedKey(key));
  if (!entry) return null;
  return entry.value as T;
}

export function writeInstantCache<T>(key: string, value: T): void {
  memoryCache.set(slotScopedKey(key), {
    value,
    updatedAt: Date.now(),
  });
}

export function invalidateInstantCachePrefix(prefix: string): void {
  const slotPrefix = `${typeof window !== "undefined" ? getClientAuthSlot() : "default"}::${prefix}`;
  for (const key of memoryCache.keys()) {
    if (key.startsWith(slotPrefix)) {
      memoryCache.delete(key);
    }
  }
}

export async function fetchInstantJson<T>(
  url: string,
  options?: { force?: boolean },
): Promise<T> {
  const scoped = slotScopedKey(url);
  if (!options?.force) {
    const pending = inFlightRequests.get(scoped);
    if (pending) {
      return (await pending) as T;
    }
  }

  const requestPromise = (async () => {
    const response = await fetch(url, { cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(
        (body && typeof body === "object" && "error" in body && typeof body.error === "string"
          ? body.error
          : null) || `Request failed (${response.status})`,
      );
    }
    writeInstantCache(url, body);
    return body as T;
  })();

  inFlightRequests.set(scoped, requestPromise);
  try {
    return await requestPromise;
  } finally {
    if (inFlightRequests.get(scoped) === requestPromise) {
      inFlightRequests.delete(scoped);
    }
  }
}

export function prefetchInstantJson(urls: readonly string[]): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  for (const url of urls) {
    const scoped = slotScopedKey(url);
    const existing = memoryCache.get(scoped);
    if (existing && now - existing.updatedAt < FRESH_PREFETCH_TTL_MS) {
      continue;
    }
    if (inFlightRequests.has(scoped)) {
      continue;
    }
    void fetchInstantJson(url).catch(() => {
      // Silent background warm-up; active view handles any real error display
    });
  }
}
