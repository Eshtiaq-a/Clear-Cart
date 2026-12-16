import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import {
  AUTH_SLOT_HEADER,
  cookieNameForAuthSlot,
  normalizeAuthSlot,
} from "@/lib/auth-tab-slot";
import { getPublicSupabaseConfig } from "./config";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  let slotHeader: string | null = null;
  try {
    const headerStore = await headers();
    slotHeader = headerStore.get(AUTH_SLOT_HEADER);
  } catch {
    slotHeader = null;
  }
  const slot = normalizeAuthSlot(slotHeader);
  const customCookieName = cookieNameForAuthSlot(slot);
  const { url, anonKey } = getPublicSupabaseConfig();

  return createServerClient(url, anonKey, {
    ...(customCookieName ? { cookieOptions: { name: customCookieName } } : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Server Components cannot set cookies. Route Handlers/Middleware can.
        }
      },
    },
  });
}
