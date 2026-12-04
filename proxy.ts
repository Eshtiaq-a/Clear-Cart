import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicSupabaseConfig } from "@/lib/supabase/config";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, anonKey } = getPublicSupabaseConfig();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const pathname = request.nextUrl.pathname;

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
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (status === "suspended" && !pathname.startsWith("/account")) {
    // Suspended accounts may view their account area; block checkout/seller/admin.
    if (
      pathname.startsWith("/checkout") ||
      pathname.startsWith("/seller") ||
      pathname.startsWith("/admin")
    ) {
      return NextResponse.redirect(new URL("/account", request.url));
    }
  }

  if (pathname.startsWith("/admin")) {
    if (profile?.is_admin !== true) {
      return NextResponse.redirect(new URL("/account", request.url));
    }
  }

  if (pathname.startsWith("/seller")) {
    // Non-sellers may visit /seller to apply; product APIs remain server-guarded.
    return response;
  }

  return response;
}

export const config = {
  // Include exact roots — `/checkout/:path*` alone does not match `/checkout` in this runtime.
  matcher: [
    "/account",
    "/account/:path*",
    "/seller",
    "/seller/:path*",
    "/checkout",
    "/checkout/:path*",
    "/admin",
    "/admin/:path*",
  ],
};
