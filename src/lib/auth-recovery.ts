/** Shared helpers for Clear Cart password recovery (Supabase Auth). */

export const MIN_PASSWORD_LENGTH = 6;

export const RECOVERY_REQUEST_COOLDOWN_MS = 60_000;

export const GENERIC_RECOVERY_SENT_MESSAGE =
  "If an account exists with this email address, you'll receive a password reset link shortly. Please check your inbox.";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Fixed in-app destinations allowed after auth callback. */
const ALLOWED_AUTH_NEXT_PATHS = new Set(["/reset-password", "/login", "/"]);

export function isValidEmailFormat(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Public site origin for recovery redirects.
 * Prefer NEXT_PUBLIC_SITE_URL in production; fall back to window / localhost for local.
 */
type EnvLike = {
  NEXT_PUBLIC_SITE_URL?: string | undefined;
  [key: string]: string | undefined;
};

export function getSiteOrigin(env: EnvLike = process.env): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "http:" || url.protocol === "https:") {
        return url.origin;
      }
    } catch {
      // fall through
    }
  }
  return "http://localhost:3000";
}

/** Browser-only origin when env is unset (dev). */
export function resolveBrowserSiteOrigin(
  env: EnvLike = process.env,
  locationOrigin?: string,
): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through
    }
  }
  if (locationOrigin) {
    try {
      return new URL(locationOrigin).origin;
    } catch {
      // fall through
    }
  }
  return getSiteOrigin(env);
}

/**
 * Build the only redirectTo we send to Supabase for recovery emails.
 * Always lands on /auth/callback then /reset-password — never user-controlled.
 */
export function buildPasswordRecoveryRedirectTo(origin: string): string {
  const base = origin.replace(/\/$/, "");
  return `${base}/auth/callback?next=${encodeURIComponent("/reset-password")}`;
}

/** Reject open redirects from the auth callback `next` param. */
export function safeAuthNextPath(raw: string | null | undefined): string {
  if (!raw) return "/reset-password";
  const path = raw.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("://")) {
    return "/reset-password";
  }
  const pathname = path.split("?")[0]?.split("#")[0] ?? "";
  if (ALLOWED_AUTH_NEXT_PATHS.has(pathname)) {
    return pathname;
  }
  return "/reset-password";
}

export type PasswordValidation =
  | { ok: true }
  | { ok: false; error: string };

export function validateNewPassword(
  password: string,
  confirmPassword: string,
): PasswordValidation {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  if (password !== confirmPassword) {
    return { ok: false, error: "Passwords do not match." };
  }
  return { ok: true };
}

/** Client-side cooldown to reduce accidental spam (provider also rate-limits). */
export function canRequestRecovery(
  lastRequestedAt: number | null,
  now = Date.now(),
  cooldownMs = RECOVERY_REQUEST_COOLDOWN_MS,
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  if (lastRequestedAt == null) return { allowed: true };
  const elapsed = now - lastRequestedAt;
  if (elapsed >= cooldownMs) return { allowed: true };
  return {
    allowed: false,
    retryAfterSeconds: Math.ceil((cooldownMs - elapsed) / 1000),
  };
}

export function mapRecoveryLinkError(
  message: string | null | undefined,
): "expired" | "invalid" | "unknown" {
  const text = (message ?? "").toLowerCase();
  if (!text) return "invalid";
  if (text.includes("expired") || text.includes("otp_expired")) return "expired";
  if (
    text.includes("invalid") ||
    text.includes("already been used") ||
    text.includes("flow state") ||
    text.includes("not found") ||
    text.includes("pkce")
  ) {
    return "invalid";
  }
  return "unknown";
}

export function userFacingAuthError(message: string | null | undefined): string {
  const text = (message ?? "").trim();
  if (!text) return "Something went wrong. Please try again.";
  // Never echo raw provider payloads that might leak internals.
  if (text.length > 180 || /stack|exception|sql|jwt secret/i.test(text)) {
    return "Something went wrong. Please try again.";
  }
  return text;
}
