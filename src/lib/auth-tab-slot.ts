export const AUTH_SLOT_HEADER = "x-cc-auth-slot";
export const AUTH_SLOT_QUERY_PARAM = "acct";
export const AUTH_SLOT_STORAGE_KEY = "cc.auth.slot";

export const EXTRA_AUTH_SLOTS = [
  "slot1",
  "slot2",
  "slot3",
  "slot4",
  "slot5",
] as const;

export type ExtraAuthSlot = (typeof EXTRA_AUTH_SLOTS)[number];
export type AuthSlot = "default" | ExtraAuthSlot;

const EXTRA_SLOT_SET = new Set<string>(EXTRA_AUTH_SLOTS);

export function normalizeAuthSlot(raw: string | null | undefined): AuthSlot {
  if (typeof raw !== "string") return "default";
  const trimmed = raw.trim().toLowerCase();
  if (EXTRA_SLOT_SET.has(trimmed)) {
    return trimmed as ExtraAuthSlot;
  }
  return "default";
}

export function cookieNameForAuthSlot(slot: AuthSlot): string | undefined {
  if (slot === "default") return undefined;
  return `sb-cc-auth-${slot}`;
}

export function withAuthSlotQuery(path: string, slot: AuthSlot): string {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  try {
    const parsed = new URL(path, "http://clearcart.local");
    if (slot === "default") {
      parsed.searchParams.delete(AUTH_SLOT_QUERY_PARAM);
    } else {
      parsed.searchParams.set(AUTH_SLOT_QUERY_PARAM, slot);
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return path;
  }
}

// ---- Browser-side multi-tab slot tracking ----

type PeerPresence = {
  slot: AuthSlot;
  seenAt: number;
};

const PEER_TTL_MS = 12_000;
let runtimeTabId = "";
const peerTabs = new Map<string, PeerPresence>();
let presenceChannel: BroadcastChannel | null = null;
let fetchPatched = false;

function getRuntimeTabId(): string {
  if (!runtimeTabId) {
    runtimeTabId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  return runtimeTabId;
}

function prunePeers(now = Date.now()) {
  for (const [id, info] of peerTabs.entries()) {
    if (now - info.seenAt > PEER_TTL_MS) {
      peerTabs.delete(id);
    }
  }
}

export function notifyServiceWorkerAuthSlot(slot: AuthSlot) {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    navigator.serviceWorker.controller?.postMessage({
      type: "CC_SET_SLOT",
      slot,
    });
  } catch {
    // Non-fatal
  }
}

export function getClientAuthSlot(): AuthSlot {
  if (typeof window === "undefined") return "default";
  try {
    const urlParam = new URLSearchParams(window.location.search).get(AUTH_SLOT_QUERY_PARAM);
    if (urlParam && (EXTRA_SLOT_SET.has(urlParam.trim().toLowerCase()) || urlParam.trim().toLowerCase() === "default")) {
      const normalized = normalizeAuthSlot(urlParam);
      window.sessionStorage.setItem(AUTH_SLOT_STORAGE_KEY, normalized);
      return normalized;
    }
    const stored = window.sessionStorage.getItem(AUTH_SLOT_STORAGE_KEY);
    return normalizeAuthSlot(stored);
  } catch {
    return "default";
  }
}

export function setClientAuthSlot(slot: AuthSlot) {
  if (typeof window === "undefined") return;
  const normalized = normalizeAuthSlot(slot);
  try {
    window.sessionStorage.setItem(AUTH_SLOT_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage quota errors
  }
  notifyServiceWorkerAuthSlot(normalized);
  broadcastCurrentTabPresence();
  window.dispatchEvent(
    new CustomEvent("clearcart:auth-slot-changed", { detail: { slot: normalized } }),
  );
  window.dispatchEvent(new Event("clearcart:auth-changed"));
  window.dispatchEvent(new Event("lastcall-cart-updated"));
  window.dispatchEvent(new Event("lastcall-wishlist-updated"));
}

export function clearSlotCookiesInBrowser(slot: AuthSlot) {
  if (typeof document === "undefined" || slot === "default") return;
  const prefix = `sb-cc-auth-${slot}`;
  const rawCookies = document.cookie ? document.cookie.split(";") : [];
  for (const entry of rawCookies) {
    const eqIdx = entry.indexOf("=");
    const name = (eqIdx >= 0 ? entry.slice(0, eqIdx) : entry).trim();
    if (name === prefix || name.startsWith(`${prefix}.`) || name.startsWith(`${prefix}-`)) {
      document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
    }
  }
}

export function getActivePeerSlots(): Set<AuthSlot> {
  prunePeers();
  const active = new Set<AuthSlot>();
  for (const info of peerTabs.values()) {
    active.add(info.slot);
  }
  return active;
}

export function isCurrentSlotSharedWithAnotherTab(): boolean {
  const current = getClientAuthSlot();
  prunePeers();
  for (const info of peerTabs.values()) {
    if (info.slot === current) return true;
  }
  return false;
}

export function pickNextExtraSlot(options: {
  currentSlot: AuthSlot;
  activePeerSlots: ReadonlySet<string>;
  cookieNames: readonly string[];
}): ExtraAuthSlot {
  const { currentSlot, activePeerSlots, cookieNames } = options;
  const hasCookieFor = (slot: ExtraAuthSlot) => {
    const prefix = `sb-cc-auth-${slot}`;
    return cookieNames.some(
      (name) => name === prefix || name.startsWith(`${prefix}.`) || name.startsWith(`${prefix}-`),
    );
  };

  // 1. Prefer a completely clean slot not used by another tab and without cookies
  for (const candidate of EXTRA_AUTH_SLOTS) {
    if (
      candidate !== currentSlot &&
      !activePeerSlots.has(candidate) &&
      !hasCookieFor(candidate)
    ) {
      return candidate;
    }
  }

  // 2. Any slot not actively claimed by another open tab
  for (const candidate of EXTRA_AUTH_SLOTS) {
    if (candidate !== currentSlot && !activePeerSlots.has(candidate)) {
      return candidate;
    }
  }

  // 3. Fallback: next distinct slot
  for (const candidate of EXTRA_AUTH_SLOTS) {
    if (candidate !== currentSlot) return candidate;
  }
  return "slot1";
}

export function allocateFreshAuthSlot(): ExtraAuthSlot {
  const currentSlot = getClientAuthSlot();
  const activePeerSlots = getActivePeerSlots();
  const cookieNames =
    typeof document !== "undefined" && document.cookie
      ? document.cookie
          .split(";")
          .map((part) => {
            const idx = part.indexOf("=");
            return (idx >= 0 ? part.slice(0, idx) : part).trim();
          })
          .filter(Boolean)
      : [];

  const nextSlot = pickNextExtraSlot({
    currentSlot,
    activePeerSlots,
    cookieNames,
  });
  clearSlotCookiesInBrowser(nextSlot);
  setClientAuthSlot(nextSlot);
  return nextSlot;
}

export function broadcastCurrentTabPresence() {
  if (typeof window === "undefined" || !presenceChannel) return;
  try {
    presenceChannel.postMessage({
      type: "HEARTBEAT",
      tabId: getRuntimeTabId(),
      slot: getClientAuthSlot(),
    });
  } catch {
    // Channel closed
  }
}

export function startTabPresenceTracker(): () => void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return () => {};
  }
  const myId = getRuntimeTabId();
  if (!presenceChannel) {
    presenceChannel = new BroadcastChannel("clearcart:tab-presence");
    presenceChannel.onmessage = (event: MessageEvent) => {
      const msg = event.data as {
        type?: string;
        tabId?: string;
        slot?: string;
      } | null;
      if (!msg || typeof msg.tabId !== "string" || msg.tabId === myId) return;
      if (msg.type === "BYE") {
        peerTabs.delete(msg.tabId);
        return;
      }
      if (msg.type === "WHO_IS_HERE") {
        broadcastCurrentTabPresence();
        return;
      }
      if (msg.type === "HEARTBEAT") {
        peerTabs.set(msg.tabId, {
          slot: normalizeAuthSlot(msg.slot),
          seenAt: Date.now(),
        });
      }
    };
  }

  try {
    presenceChannel.postMessage({ type: "WHO_IS_HERE", tabId: myId });
  } catch {
    // Ignore
  }
  broadcastCurrentTabPresence();

  const timer = window.setInterval(() => {
    prunePeers();
    broadcastCurrentTabPresence();
  }, 4_000);

  const onUnload = () => {
    try {
      presenceChannel?.postMessage({ type: "BYE", tabId: myId });
    } catch {
      // Ignore
    }
  };
  window.addEventListener("pagehide", onUnload);

  return () => {
    window.clearInterval(timer);
    window.removeEventListener("pagehide", onUnload);
  };
}

export function installTabSlotFetchPatch() {
  if (typeof window === "undefined" || fetchPatched) return;
  fetchPatched = true;
  const originalFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const slot = getClientAuthSlot();
      if (slot !== "default") {
        const rawUrl =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        const resolved = new URL(rawUrl, window.location.origin);
        if (resolved.origin === window.location.origin) {
          const mergedHeaders = new Headers(
            init?.headers ?? (input instanceof Request ? input.headers : undefined),
          );
          if (!mergedHeaders.has(AUTH_SLOT_HEADER)) {
            mergedHeaders.set(AUTH_SLOT_HEADER, slot);
          }
          return originalFetch(input, {
            ...init,
            headers: mergedHeaders,
          });
        }
      }
    } catch {
      // Fall back to unmodified fetch
    }
    return originalFetch(input, init);
  };
}
