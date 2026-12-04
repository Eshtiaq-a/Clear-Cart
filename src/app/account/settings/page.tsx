"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { MarketplaceShell } from "@/components/page-shell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function SettingsPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          window.location.href = "/login?next=/account/settings";
          return;
        }
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name")
          .eq("id", user.id)
          .maybeSingle();
        if (!active) return;
        setEmail(user.email ?? "");
        setFullName(
          profile?.full_name?.trim()
            || (typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "")
            || "",
        );
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Unable to load settings");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        window.location.href = "/login?next=/account/settings";
        return;
      }
      const nextName = fullName.trim();
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ full_name: nextName || null })
        .eq("id", user.id);
      if (profileError) throw profileError;
      await supabase.auth.updateUser({ data: { full_name: nextName } });
      setMessage("Name updated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <MarketplaceShell>
      <section className="container page-section narrow-page">
        <nav className="breadcrumb-row" aria-label="Breadcrumb">
          <Link href="/account">Account</Link>
          <span aria-hidden="true">/</span>
          <span>Settings</span>
        </nav>
        <div className="page-intro">
          <p className="eyebrow">Account</p>
          <h1>Settings</h1>
          <p>Update your display name. Email changes use the password recovery flow if needed.</p>
        </div>
        {loading ? (
          <div className="empty-state"><strong>Loading settings…</strong></div>
        ) : (
          <form className="checkout-card" onSubmit={handleSave}>
            <label>
              Full name
              <input
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                placeholder="Your name"
              />
            </label>
            <label>
              Email address
              <input value={email} readOnly disabled aria-readonly="true" />
            </label>
            <p className="settings-help">
              Need a different email or password?{" "}
              <Link href="/forgot-password">Use account recovery</Link>.
            </p>
            {error && <p className="auth-error" role="alert">{error}</p>}
            {message && <p className="cart-confirmation" role="status">{message}</p>}
            <button className="button button-primary" type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save name"}
            </button>
          </form>
        )}
      </section>
    </MarketplaceShell>
  );
}
