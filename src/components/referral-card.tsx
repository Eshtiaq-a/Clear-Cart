"use client";

import { useEffect, useState } from "react";

type ReferralState = {
  available: boolean;
  code?: string;
  path?: string;
  signupCount?: number;
};

export function ReferralCard() {
  const [state, setState] = useState<ReferralState | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/account/referral");
        const body = await response.json().catch(() => null);
        if (!cancelled) setState(body);
      } catch (error) {
        console.warn("Referral card skipped:", error);
        if (!cancelled) setState({ available: false });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!state?.available || !state.code || !state.path) return null;
  const sharePath = state.path;

  return (
    <section className="referral-card" aria-label="Referral code">
      <h2>Your referral code</h2>
      <p>
        Share <strong>{state.code}</strong>. People who sign up with it are counted here.
        There is no discount, credit, or payout.
      </p>
      <p>{state.signupCount || 0} {state.signupCount === 1 ? "signup" : "signups"} used this code.</p>
      <button
        className="button button-secondary"
        type="button"
        onClick={() => {
          const url = `${window.location.origin}${sharePath}`;
          void navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => setCopied(false));
        }}
      >
        {copied ? "Link copied" : "Copy signup link"}
      </button>
    </section>
  );
}
