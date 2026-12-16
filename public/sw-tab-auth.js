// Per-tab session isolation Service Worker for Clear Cart
// Maps each browser tab (clientId) to its assigned auth slot and forwards
// x-cc-auth-slot on same-origin navigations & requests when slot !== "default".

const slotsByClientId = new Map();

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  const data = event.data;
  const senderId = event.source && "id" in event.source ? event.source.id : null;
  if (!data || !senderId) return;
  if (data.type === "CC_SET_SLOT" && typeof data.slot === "string") {
    if (data.slot === "default") {
      slotsByClientId.delete(senderId);
    } else if (/^slot[1-5]$/.test(data.slot)) {
      slotsByClientId.set(senderId, data.slot);
    }
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Record explicit ?acct=slotN on navigation for the resulting client
  const acct = url.searchParams.get("acct");
  const clientId = event.clientId;
  let slot = clientId ? slotsByClientId.get(clientId) : null;

  if (acct && /^slot[1-5]$/.test(acct)) {
    slot = acct;
    if (clientId) {
      slotsByClientId.set(clientId, acct);
    }
  } else if (acct === "default" && clientId) {
    slotsByClientId.delete(clientId);
    slot = null;
  }

  if (!slot || req.headers.get("x-cc-auth-slot")) {
    return;
  }

  // Forward x-cc-auth-slot on same-origin requests from isolated tabs
  event.respondWith(
    (async () => {
      const headers = new Headers(req.headers);
      headers.set("x-cc-auth-slot", slot);
      const init = {
        method: req.method,
        headers,
        credentials: req.credentials,
        cache: req.cache,
        redirect: req.redirect,
        referrer: req.referrer,
        referrerPolicy: req.referrerPolicy,
      };
      if (req.method !== "GET" && req.method !== "HEAD") {
        init.body = await req.clone().arrayBuffer();
      }
      const cloned = new Request(req.url, init);
      return fetch(cloned);
    })(),
  );
});
