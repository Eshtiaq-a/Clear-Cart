"use client";

import { useEffect } from "react";
import {
  allocateFreshAuthSlot,
  AUTH_SLOT_QUERY_PARAM,
  getClientAuthSlot,
  installTabSlotFetchPatch,
  notifyServiceWorkerAuthSlot,
  startTabPresenceTracker,
} from "@/lib/auth-tab-slot";

if (typeof window !== "undefined") {
  installTabSlotFetchPatch();
}

export function AuthTabBridge() {
  useEffect(() => {
    installTabSlotFetchPatch();

    // Handle ?acct=new shortcut (e.g. "Open another account in new tab")
    const params = new URLSearchParams(window.location.search);
    if (params.get(AUTH_SLOT_QUERY_PARAM) === "new") {
      const fresh = allocateFreshAuthSlot();
      params.set(AUTH_SLOT_QUERY_PARAM, fresh);
      const nextUrl = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", nextUrl);
    }

    const syncUrlAndWorker = () => {
      const slot = getClientAuthSlot();
      notifyServiceWorkerAuthSlot(slot);
      if (slot !== "default") {
        const currentUrl = new URL(window.location.href);
        if (currentUrl.searchParams.get(AUTH_SLOT_QUERY_PARAM) !== slot) {
          currentUrl.searchParams.set(AUTH_SLOT_QUERY_PARAM, slot);
          window.history.replaceState(
            window.history.state,
            "",
            `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
          );
        }
      }
    };

    syncUrlAndWorker();

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register("/sw-tab-auth.js", { scope: "/" })
        .then((reg) => {
          const slot = getClientAuthSlot();
          reg.active?.postMessage({ type: "CC_SET_SLOT", slot });
          notifyServiceWorkerAuthSlot(slot);
        })
        .catch(() => {
          // Service Worker optional; URL ?acct= + fetch header patch still keep full isolation
        });
      navigator.serviceWorker.addEventListener("controllerchange", syncUrlAndWorker);
    }

    window.addEventListener("clearcart:auth-slot-changed", syncUrlAndWorker);
    window.addEventListener("popstate", syncUrlAndWorker);
    const urlSyncInterval = window.setInterval(syncUrlAndWorker, 1200);
    const stopPresence = startTabPresenceTracker();

    return () => {
      stopPresence();
      window.clearInterval(urlSyncInterval);
      window.removeEventListener("clearcart:auth-slot-changed", syncUrlAndWorker);
      window.removeEventListener("popstate", syncUrlAndWorker);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", syncUrlAndWorker);
      }
    };
  }, []);

  return null;
}
