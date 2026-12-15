"use client";

import { useState } from "react";
import { formatCo2eKg, formatWasteKg } from "@/lib/impact";
import { computeRescueRank } from "@/lib/rescue-rank";

export function ImpactCertificateCard({
  unitsRescued,
  moneySaved,
  wasteKg,
  co2eKg,
  completedOrders,
}: {
  unitsRescued: number;
  moneySaved: number;
  wasteKg: number;
  co2eKg: number;
  completedOrders: number;
}) {
  const [copied, setCopied] = useState(false);
  const rank = computeRescueRank({ unitsRescued, co2eKg, completedOrders });

  async function copyShareSummary() {
    const text = `🌿 Clear Cart Rescue Certificate — ${rank.tier.badge} ${rank.tier.title} (${rank.xp} XP)\n• Rescued: ${unitsRescued} surplus units across ${completedOrders} verified orders\n• Saved: ৳${Math.round(moneySaved).toLocaleString("en-BD")}\n• Est. Food Waste Diverted: ${formatWasteKg(wasteKg)} (~${formatCo2eKg(co2eKg)})\nJoin the zero-waste rescue at https://www.clearcart.live`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Ignore clipboard permission denials in headless contexts.
    }
  }

  return (
    <section className="pid-panel pid-cert-card" aria-label="Rescue Rank & Shareable Impact Certificate">
      <div className="pid-cert-head">
        <div>
          <p className="pid-estimate-badge">
            {rank.tier.badge} {rank.tier.title} · {rank.xp} XP
          </p>
          <h2>Your Clear Cart Rescue Rank</h2>
          <p>
            Earn XP on every confirmed or delivered surplus rescue (+25 XP/unit, +30 XP/order, +10
            XP per kg CO₂e est. avoided).
          </p>
        </div>
        <div className="pid-cert-actions">
          <button type="button" className="button button-secondary" onClick={() => void copyShareSummary()}>
            {copied ? "✓ Copied share card" : "Share impact summary"}
          </button>
          <button type="button" className="button button-primary" onClick={() => window.print()}>
            Print certificate
          </button>
        </div>
      </div>

      <div className="pid-xp-bar-wrap" aria-label="Progress to next rescue rank">
        <div className="pid-xp-bar-track">
          <div className="pid-xp-bar-fill" style={{ width: `${rank.progressPct}%` }} />
        </div>
        <small>
          {rank.nextTier
            ? `${rank.xpToNext} XP to reach ${rank.nextTier.badge} ${rank.nextTier.title} (${rank.progressPct}%)`
            : "Maximum rank achieved — Zero-Waste Legend!"}
        </small>
      </div>
    </section>
  );
}
