"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  GENERIC_RECOVERY_SENT_MESSAGE,
  buildPasswordRecoveryRedirectTo,
  canRequestRecovery,
  isValidEmailFormat,
  normalizeEmail,
  resolveBrowserSiteOrigin,
  userFacingAuthError,
} from "@/lib/auth-recovery";

const LAST_REQUEST_KEY = "clearcart.recovery.lastRequestAt";

function readLastRequestAt(): number | null {
  try {
    const raw = sessionStorage.getItem(LAST_REQUEST_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function writeLastRequestAt(at: number) {
  try {
    sessionStorage.setItem(LAST_REQUEST_KEY, String(at));
  } catch {
    // Ignore storage failures (private mode, etc.)
  }
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const normalized = normalizeEmail(email);
    if (!isValidEmailFormat(normalized)) {
      setError("Enter a valid email address.");
      return;
    }

    const gate = canRequestRecovery(readLastRequestAt());
    if (!gate.allowed) {
      setError(`Please wait ${gate.retryAfterSeconds}s before requesting another link.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const origin = resolveBrowserSiteOrigin(process.env, window.location.origin);
      const redirectTo = buildPasswordRecoveryRedirectTo(origin);
      const supabase = createSupabaseBrowserClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalized, {
        redirectTo,
      });

      // Always show the same confirmation — do not reveal whether the email exists.
      writeLastRequestAt(Date.now());
      if (resetError) {
        console.error("Password recovery request error:", resetError.message);
        // Rate-limit / network issues: still avoid enumeration; only surface retry guidance when needed.
        if (/rate|limit|too many/i.test(resetError.message)) {
          setError("Too many requests. Please wait a minute and try again.");
          return;
        }
      }
      setSent(true);
    } catch (caughtError) {
      console.error("Unexpected password recovery error:", caughtError);
      setError(
        userFacingAuthError(
          caughtError instanceof Error ? caughtError.message : "Unable to send reset link.",
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <p className="eyebrow">Account recovery</p>
        <h1>Forgot your password?</h1>
        <p className="auth-description">
          Enter the email address associated with your Clear Cart account. We&apos;ll send you
          instructions to reset your password.
        </p>

        {sent ? (
          <>
            <p className="auth-success" role="status">
              {GENERIC_RECOVERY_SENT_MESSAGE}
            </p>
            <p className="auth-switch">
              <Link href="/login">Back to log in</Link>
            </p>
          </>
        ) : (
          <>
            <form className="auth-form" onSubmit={handleSubmit}>
              <label>
                Email address
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  placeholder="you@example.com"
                />
              </label>
              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}
              <button
                className="button button-secondary auth-submit"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting ? "Sending…" : "Send Reset Link"}
              </button>
            </form>
            <p className="auth-switch">
              Remembered it? <Link href="/login">Log in</Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
