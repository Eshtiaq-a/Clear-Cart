"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type AuthSlot,
  cookieNameForAuthSlot,
  getClientAuthSlot,
  installTabSlotFetchPatch,
} from "@/lib/auth-tab-slot";
import { getPublicSupabaseConfig } from "./config";

if (typeof window !== "undefined") {
  installTabSlotFetchPatch();
}

const clientsBySlot = new Map<AuthSlot, SupabaseClient>();

export function resetSupabaseBrowserClient(slot?: AuthSlot) {
  if (slot) {
    clientsBySlot.delete(slot);
  } else {
    clientsBySlot.clear();
  }
}

export function createSupabaseBrowserClient(explicitSlot?: AuthSlot) {
  const { url, anonKey } = getPublicSupabaseConfig();
  const slot = explicitSlot ?? getClientAuthSlot();
  const cached = clientsBySlot.get(slot);
  if (cached) return cached;

  const customCookieName = cookieNameForAuthSlot(slot);
  const client = createBrowserClient(url, anonKey, {
    isSingleton: false,
    ...(customCookieName ? { cookieOptions: { name: customCookieName } } : {}),
  });

  if (typeof window !== "undefined") {
    clientsBySlot.set(slot, client);
  }
  return client;
}
