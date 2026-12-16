import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  AUTH_SLOT_HEADER,
  AUTH_SLOT_QUERY_PARAM,
  cookieNameForAuthSlot,
  normalizeAuthSlot,
  withAuthSlotQuery,
} from "@/lib/auth-tab-slot";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

export async function proxy(request: NextRequest) {
  const rawSlot =
    request.headers.get(AUTH_SLOT_HEADER) ??
    request.nextUrl.searchParams.get(AUTH_SLOT_QUERY_PARAM);
  const slot = normalizeAuthSlot(rawSlot);
  const customCookieName = cookieNameForAuthSlot(slot);

  const requestHeaders = new Headers(request.headers);
  if (slot !== "default") {
    requestHeaders.set(AUTH_SLOT_HEADER, slot);
  }

  let response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  const { url, anonKey } = getPublicSupabaseConfig();

  const supabase = createServerClient(url, anonKey, {
    ...(customCookieName ? { cookieOptions: { name: customCookieName } } : {}),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({
          request: { headers: requestHeaders },
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const pathname = request.nextUrl.pathname;
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // /orders/* does its own page-level redirect, so just forward x-cc-auth-slot & refreshed cookies
  if (pathname.startsWith("/orders")) {
    return response;
  }

  if (!user) {
    const loginPath = withAuthSlotQuery(
      `/login?next=${encodeURIComponent(pathname)}`,
      slot,
    );
    return NextResponse.redirect(new URL(loginPath, request.url));
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin, account_status")
    .eq("id", user.id)
    .maybeSingle();

  const status =
    profile && "account_status" in profile
      ? (profile as { account_status?: string | null }).account_status
      : "active";

  if (status === "banned") {
    return NextResponse.redirect(new URL(withAuthSlotQuery("/login", slot), request.url));
  }

  if (status === "suspended" && !pathname.startsWith("/account")) {
    if (
      pathname.startsWith("/checkout") ||
      pathname.startsWith("/seller") ||
      pathname.startsWith("/admin")
    ) {
      return NextResponse.redirect(new URL(withAuthSlotQuery("/account", slot), request.url));
    }
  }

  if (pathname.startsWith("/admin")) {
    if (profile?.is_admin !== true) {
      return NextResponse.redirect(new URL(withAuthSlotQuery("/account", slot), request.url));
    }
  }

  if (pathname.startsWith("/seller")) {
    return response;
  }

  return response;
}

export const config = {
  matcher: [
    "/account",
    "/account/:path*",
    "/seller",
    "/seller/:path*",
    "/checkout",
    "/checkout/:path*",
    "/admin",
    "/admin/:path*",
    "/orders",
    "/orders/:path*",
  ],
};
