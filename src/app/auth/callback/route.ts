import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapRecoveryLinkError, safeAuthNextPath } from "@/lib/auth-recovery";

/**
 * Exchanges a Supabase Auth code (PKCE) for a session, then redirects
 * to a fixed allowlisted path (password recovery → /reset-password).
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const next = safeAuthNextPath(url.searchParams.get("next"));
  const errorDescription =
    url.searchParams.get("error_description") ??
    url.searchParams.get("error") ??
    null;

  if (errorDescription) {
    const kind = mapRecoveryLinkError(errorDescription);
    const dest = new URL("/reset-password", url.origin);
    dest.searchParams.set("error", kind);
    return NextResponse.redirect(dest);
  }

  if (!code) {
    const dest = new URL("/reset-password", url.origin);
    dest.searchParams.set("error", "invalid");
    return NextResponse.redirect(dest);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("Auth callback exchange failed:", error.message);
      const dest = new URL("/reset-password", url.origin);
      dest.searchParams.set("error", mapRecoveryLinkError(error.message));
      return NextResponse.redirect(dest);
    }
  } catch (caught) {
    console.error("Auth callback unexpected error:", caught);
    const dest = new URL("/reset-password", url.origin);
    dest.searchParams.set("error", "invalid");
    return NextResponse.redirect(dest);
  }

  const response = NextResponse.redirect(new URL(next, url.origin));
  // Marks this browser as having completed a recovery callback (checked client-side).
  // Not a secret — the server session cookie is the real authorization.
  if (next === "/reset-password") {
    response.cookies.set("cc_pw_recovery", "1", {
      httpOnly: false,
      sameSite: "lax",
      secure: url.protocol === "https:",
      path: "/",
      maxAge: 60 * 10,
    });
  }
  return response;
}
