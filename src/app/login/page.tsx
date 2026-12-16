"use client";

import Link from "next/link";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  allocateFreshAuthSlot,
  AUTH_SLOT_QUERY_PARAM,
  getClientAuthSlot,
  isCurrentSlotSharedWithAnotherTab,
  withAuthSlotQuery,
} from "@/lib/auth-tab-slot";
import { safeAppPath } from "@/lib/safe-redirect";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [existingEmail, setExistingEmail] = useState("");
  const [isolateThisTab, setIsolateThisTab] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        if (searchParams.get(AUTH_SLOT_QUERY_PARAM) === "new") {
          allocateFreshAuthSlot();
        }
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!cancelled && user?.email) {
          setExistingEmail(user.email);
          setIsolateThisTab(true);
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      let targetSlot = getClientAuthSlot();
      const shouldAllocateFresh =
        isolateThisTab &&
        (Boolean(existingEmail) ||
          isCurrentSlotSharedWithAnotherTab() ||
          searchParams.get(AUTH_SLOT_QUERY_PARAM) === "new");

      if (shouldAllocateFresh) {
        targetSlot = allocateFreshAuthSlot();
      }

      const supabase = createSupabaseBrowserClient(targetSlot);
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (loginError) {
        console.error("Supabase login error:", loginError);
        setError(loginError.message);
        return;
      }

      window.dispatchEvent(new Event("clearcart:auth-changed"));
      const destination = withAuthSlotQuery(
        safeAppPath(searchParams.get("next")),
        targetSlot,
      );
      router.replace(destination);
      router.refresh();
    } catch (caughtError) {
      console.error("Unexpected login error:", caughtError);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Login failed. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <p className="eyebrow">Account</p>
      <h1>Log in</h1>
      <p className="auth-description">Access your cart, orders, and seller tools.</p>

      {existingEmail && (
        <div className="auth-tab-banner" role="status">
          <strong>Active session detected ({existingEmail})</strong>
          <span>
            Logging in below will keep this tab isolated by default so your other open tabs stay signed in.
          </span>
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit}>
        <label>
          Email
          <input
            required
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
          />
        </label>
        <label>
          Password
          <input
            required
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>

        <label className="auth-isolation-toggle">
          <input
            type="checkbox"
            checked={isolateThisTab}
            onChange={(event) => setIsolateThisTab(event.target.checked)}
          />
          <span>
            Isolate this login to this tab (keep other accounts signed in across other tabs)
          </span>
        </label>

        <p className="auth-forgot-link">
          <Link href="/forgot-password">Forgot password?</Link>
        </p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="button button-secondary auth-submit" disabled={isSubmitting} type="submit">
          {isSubmitting ? "Logging in..." : "Log in"}
        </button>
      </form>
      <p className="auth-note">
        Multi-account tabs enabled: You can log into separate Buyer, Seller, and Admin accounts
        simultaneously in different tabs of the same browser.
      </p>
      <p className="auth-switch">
        Don&apos;t have an account? <Link href="/signup">Create a new account</Link>
      </p>
    </>
  );
}

export default function LoginPage() {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Suspense fallback={<p className="auth-description">Loading…</p>}>
          <LoginForm />
        </Suspense>
      </section>
    </main>
  );
}
