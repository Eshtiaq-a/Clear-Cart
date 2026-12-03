"use client";

import Link from "next/link";
import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (loginError) {
        console.error("Supabase login error:", loginError);
        setError(loginError.message);
        return;
      }

      router.replace(safeNextPath(searchParams.get("next")));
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
      <p className="eyebrow">Welcome back</p>
      <h1>Log in to Clear Cart</h1>
      <p className="auth-description">Pick up where you left off.</p>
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
        <p className="auth-forgot-link">
          <Link href="/forgot-password">Forgot password?</Link>
        </p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="button button-secondary auth-submit" disabled={isSubmitting} type="submit">
          {isSubmitting ? "Logging in..." : "Log in"}
        </button>
      </form>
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
