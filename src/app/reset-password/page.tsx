"use client";

import Link from "next/link";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  MIN_PASSWORD_LENGTH,
  mapRecoveryLinkError,
  userFacingAuthError,
  validateNewPassword,
} from "@/lib/auth-recovery";

type RecoveryState =
  | { status: "checking" }
  | { status: "ready" }
  | { status: "expired" }
  | { status: "invalid" }
  | { status: "success" };

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label htmlFor={id}>
      {label}
      <span className="auth-password-field">
        <input
          id={id}
          required
          minLength={MIN_PASSWORD_LENGTH}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
        />
        <button
          type="button"
          className="auth-password-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </span>
    </label>
  );
}

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [state, setState] = useState<RecoveryState>({ status: "checking" });
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const supabase = createSupabaseBrowserClient();
    const queryError = searchParams.get("error");

    if (queryError === "expired" || queryError === "invalid") {
      const timer = window.setTimeout(() => {
        setState({ status: queryError === "expired" ? "expired" : "invalid" });
      }, 0);
      return () => window.clearTimeout(timer);
    }

    async function establishRecoverySession() {
      // Legacy hash tokens from some email clients / template configs.
      // Prefer recovery-typed tokens so a normal signed-in session alone is not enough.
      if (typeof window !== "undefined" && window.location.hash.includes("access_token")) {
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const access_token = hash.get("access_token");
        const refresh_token = hash.get("refresh_token");
        const type = hash.get("type");
        if (access_token && refresh_token && type === "recovery") {
          const { error: sessionError } = await supabase.auth.setSession({
            access_token,
            refresh_token,
          });
          if (cancelled) return;
          if (sessionError) {
            console.error("Recovery setSession failed:", sessionError.message);
            setState({
              status: mapRecoveryLinkError(sessionError.message) === "expired" ? "expired" : "invalid",
            });
            return;
          }
          window.history.replaceState(null, "", window.location.pathname);
          setState({ status: "ready" });
          return;
        }
      }

      // PKCE recovery: /auth/callback exchanges the code and sets cc_pw_recovery.
      const recoveryCookie = document.cookie
        .split(";")
        .map((part) => part.trim())
        .some((part) => part === "cc_pw_recovery=1");
      let recoveryFlag = recoveryCookie;
      try {
        if (sessionStorage.getItem("clearcart.recovery.authorized") === "1") {
          recoveryFlag = true;
        }
      } catch {
        // sessionStorage unavailable
      }

      if (recoveryFlag) {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (cancelled) return;
        if (userData.user && !userError) {
          try {
            sessionStorage.setItem("clearcart.recovery.authorized", "1");
          } catch {
            // ignore
          }
          setState({ status: "ready" });
          return;
        }
        try {
          sessionStorage.removeItem("clearcart.recovery.authorized");
        } catch {
          // ignore
        }
      }

      setState({ status: "invalid" });
    }

    void establishRecoverySession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      if (cancelled) return;
      if (event === "PASSWORD_RECOVERY" && session) {
        try {
          sessionStorage.setItem("clearcart.recovery.authorized", "1");
        } catch {
          // ignore
        }
        setState({ status: "ready" });
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [searchParams]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const validation = validateNewPassword(password, confirmPassword);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        setState({ status: "invalid" });
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        console.error("Password update failed:", updateError.message);
        const kind = mapRecoveryLinkError(updateError.message);
        if (kind === "expired") {
          setState({ status: "expired" });
          return;
        }
        setError(userFacingAuthError(updateError.message));
        return;
      }

      // End the recovery session so the customer signs in with the new password.
      try {
        sessionStorage.removeItem("clearcart.recovery.authorized");
      } catch {
        // ignore
      }
      document.cookie = "cc_pw_recovery=; Max-Age=0; path=/; SameSite=Lax";
      await supabase.auth.signOut();
      setState({ status: "success" });
      window.setTimeout(() => {
        router.replace("/login");
        router.refresh();
      }, 1600);
    } catch (caughtError) {
      console.error("Unexpected password update error:", caughtError);
      setError(
        userFacingAuthError(
          caughtError instanceof Error ? caughtError.message : "Unable to update password.",
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (state.status === "checking") {
    return <p className="auth-description">Verifying your recovery link…</p>;
  }

  if (state.status === "expired") {
    return (
      <>
        <p className="eyebrow">Link expired</p>
        <h1>Create a new password</h1>
        <p className="auth-error" role="alert">
          This password reset link has expired. Request a new one to continue.
        </p>
        <Link className="button button-secondary auth-submit" href="/forgot-password">
          Request a new link
        </Link>
        <p className="auth-switch">
          <Link href="/login">Back to log in</Link>
        </p>
      </>
    );
  }

  if (state.status === "invalid") {
    return (
      <>
        <p className="eyebrow">Link unavailable</p>
        <h1>Create a new password</h1>
        <p className="auth-error" role="alert">
          This recovery link is invalid or has already been used.
        </p>
        <Link className="button button-secondary auth-submit" href="/forgot-password">
          Request a new link
        </Link>
        <p className="auth-switch">
          <Link href="/login">Back to log in</Link>
        </p>
      </>
    );
  }

  if (state.status === "success") {
    return (
      <>
        <p className="eyebrow">Password updated</p>
        <h1>Create a new password</h1>
        <p className="auth-success" role="status">
          Your password has been updated. You can now sign in with your new password.
        </p>
        <Link className="button button-secondary auth-submit" href="/login">
          Go to sign in
        </Link>
      </>
    );
  }

  return (
    <>
      <p className="eyebrow">Account recovery</p>
      <h1>Create a new password</h1>
      <p className="auth-description">
        Choose a new password for your Clear Cart account. Use at least {MIN_PASSWORD_LENGTH}{" "}
        characters.
      </p>
      <form className="auth-form" onSubmit={handleSubmit}>
        <PasswordField
          id="new-password"
          label="New password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
        />
        <PasswordField
          id="confirm-password"
          label="Confirm new password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
        />
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <button className="button button-secondary auth-submit" disabled={isSubmitting} type="submit">
          {isSubmitting ? "Updating…" : "Update Password"}
        </button>
      </form>
      <p className="auth-switch">
        <Link href="/login">Back to log in</Link>
      </p>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Suspense fallback={<p className="auth-description">Loading…</p>}>
          <ResetPasswordForm />
        </Suspense>
      </section>
    </main>
  );
}
