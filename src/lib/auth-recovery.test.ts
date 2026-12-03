import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GENERIC_RECOVERY_SENT_MESSAGE,
  PUBLIC_PRODUCTION_ORIGIN,
  buildPasswordRecoveryRedirectTo,
  canRequestRecovery,
  getSiteOrigin,
  isProtectedVercelDeploymentHost,
  isValidEmailFormat,
  mapRecoveryLinkError,
  normalizeEmail,
  resolveBrowserSiteOrigin,
  safeAuthNextPath,
  validateNewPassword,
} from "./auth-recovery.ts";

describe("auth recovery helpers", () => {
  it("validates email format without revealing account existence", () => {
    assert.equal(isValidEmailFormat("buyer@example.com"), true);
    assert.equal(isValidEmailFormat("not-an-email"), false);
    assert.equal(normalizeEmail("  Buyer@Example.COM "), "buyer@example.com");
    assert.ok(GENERIC_RECOVERY_SENT_MESSAGE.toLowerCase().includes("if an account exists"));
  });

  it("builds a fixed recovery redirect through auth callback", () => {
    assert.equal(
      buildPasswordRecoveryRedirectTo("https://clear-cut-seven.vercel.app"),
      "https://clear-cut-seven.vercel.app/auth/callback?next=%2Freset-password",
    );
  });

  it("rejects open redirects in auth callback next paths", () => {
    assert.equal(safeAuthNextPath("/reset-password"), "/reset-password");
    assert.equal(safeAuthNextPath("/login"), "/login");
    assert.equal(safeAuthNextPath("//evil.example"), "/reset-password");
    assert.equal(safeAuthNextPath("https://evil.example"), "/reset-password");
    assert.equal(safeAuthNextPath("/account"), "/reset-password");
    assert.equal(safeAuthNextPath(null), "/reset-password");
  });

  it("resolves site origin from env or public production fallback", () => {
    assert.equal(
      getSiteOrigin({ NEXT_PUBLIC_SITE_URL: "https://clear-cut-seven.vercel.app/" }),
      "https://clear-cut-seven.vercel.app",
    );
    assert.equal(getSiteOrigin({}), PUBLIC_PRODUCTION_ORIGIN);
    assert.equal(
      resolveBrowserSiteOrigin({}, "http://localhost:3000"),
      "http://localhost:3000",
    );
  });

  it("never uses protected Vercel project hosts for recovery redirects", () => {
    const protectedHost = "https://clear-cart-eshtiaq-as-projects.vercel.app";
    assert.equal(isProtectedVercelDeploymentHost(protectedHost), true);
    assert.equal(isProtectedVercelDeploymentHost(PUBLIC_PRODUCTION_ORIGIN), false);
    assert.equal(
      resolveBrowserSiteOrigin({}, protectedHost),
      PUBLIC_PRODUCTION_ORIGIN,
    );
    assert.equal(
      resolveBrowserSiteOrigin(
        { NEXT_PUBLIC_SITE_URL: protectedHost },
        "http://localhost:3000",
      ),
      "http://localhost:3000",
    );
    assert.equal(
      buildPasswordRecoveryRedirectTo(protectedHost),
      `${PUBLIC_PRODUCTION_ORIGIN}/auth/callback?next=%2Freset-password`,
    );
    assert.equal(
      getSiteOrigin({ NEXT_PUBLIC_SITE_URL: protectedHost }),
      PUBLIC_PRODUCTION_ORIGIN,
    );
  });

  it("enforces password rules consistent with signup", () => {
    assert.deepEqual(validateNewPassword("12345", "12345"), {
      ok: false,
      error: "Password must be at least 6 characters.",
    });
    assert.deepEqual(validateNewPassword("secret1", "secret2"), {
      ok: false,
      error: "Passwords do not match.",
    });
    assert.deepEqual(validateNewPassword("secret1", "secret1"), { ok: true });
  });

  it("applies recovery request cooldown", () => {
    const now = 1_000_000;
    assert.deepEqual(canRequestRecovery(null, now), { allowed: true });
    assert.deepEqual(canRequestRecovery(now - 10_000, now), {
      allowed: false,
      retryAfterSeconds: 50,
    });
    assert.deepEqual(canRequestRecovery(now - 60_000, now), { allowed: true });
  });

  it("classifies recovery link failures", () => {
    assert.equal(mapRecoveryLinkError("otp_expired"), "expired");
    assert.equal(mapRecoveryLinkError("Email link is invalid or has expired"), "expired");
    assert.equal(mapRecoveryLinkError("invalid flow state"), "invalid");
    assert.equal(mapRecoveryLinkError("something else"), "unknown");
  });

  it("sanitizes user-facing auth errors", async () => {
    const { userFacingAuthError } = await import("./auth-recovery.ts");
    assert.equal(userFacingAuthError("Password should be at least 6 characters"), "Password should be at least 6 characters");
    assert.equal(userFacingAuthError("Fatal exception stack sql jwt secret"), "Something went wrong. Please try again.");
    assert.equal(userFacingAuthError(""), "Something went wrong. Please try again.");
    assert.equal(userFacingAuthError("a".repeat(200)), "Something went wrong. Please try again.");
  });
});
