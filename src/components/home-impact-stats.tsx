"use client";

import { useState } from "react";
import {
  IMPACT_ESTIMATE_CITATION,
  IMPACT_METHODOLOGY_SHORT,
  formatCo2eKg,
  formatImpactMoney,
  formatWasteKg,
  type ImpactSummary,
} from "@/lib/impact";

type ImpactPayload = ImpactSummary & {
  source: "orders" | "unavailable";
  hasCompletedOrders: boolean;
  error?: string | null;
};

function ImpactSkeleton() {
  return (
    <div className="impact-stats" aria-busy="true" aria-label="Loading impact statistics">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="impact-stat-skeleton" />
      ))}
    </div>
  );
}

function StatBlock({
  value,
  label,
}: {
  value: string;
  label: string;
}) {
  return (
    <div>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

export function HomeImpactStats({
  initial,
}: {
  initial: ImpactPayload;
}) {
  const [payload, setPayload] = useState(initial);
  const [loading, setLoading] = useState(false);

  async function retry() {
    setLoading(true);
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 10_000);
      const response = await fetch("/api/impact", {
        signal: controller.signal,
        cache: "no-store",
      });
      window.clearTimeout(timer);
      const data = await response.json() as ImpactPayload;
      setPayload({
        itemsRescued: Number(data.itemsRescued) || 0,
        moneySaved: Number(data.moneySaved) || 0,
        wasteKg: Number(data.wasteKg) || 0,
        co2eKg: Number(data.co2eKg) || 0,
        orderCount: Number(data.orderCount) || 0,
        source: data.source === "orders" ? "orders" : "unavailable",
        hasCompletedOrders: Boolean(data.hasCompletedOrders),
        error: data.error ?? (response.ok ? null : "Unable to load platform impact right now."),
      });
    } catch (caught) {
      console.error("Homepage impact retry failed:", caught);
      setPayload((current) => ({
        ...current,
        source: "unavailable",
        hasCompletedOrders: false,
        error:
          caught instanceof Error && caught.name === "AbortError"
            ? "The request timed out. Please try again."
            : "Unable to load platform impact right now.",
      }));
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return <ImpactSkeleton />;
  }

  if (payload.source === "unavailable" && payload.error) {
    return (
      <div className="impact-stats-message" role="alert">
        <strong>Impact stats unavailable</strong>
        <span>We could not load completed-order totals right now.</span>
        <button className="button button-secondary" type="button" onClick={() => void retry()}>
          Retry
        </button>
      </div>
    );
  }

  const empty = !payload.hasCompletedOrders;

  return (
    <div className="impact-stats-wrap">
      <div className="impact-stats">
        <StatBlock
          value={payload.itemsRescued.toLocaleString("en-BD")}
          label="units from completed orders"
        />
        <StatBlock
          value={formatImpactMoney(payload.moneySaved)}
          label="customer savings (est.)"
        />
        <StatBlock
          value={formatWasteKg(payload.wasteKg)}
          label="estimated food waste diverted"
        />
        <StatBlock
          value={formatCo2eKg(payload.co2eKg)}
          label="estimated food-waste CO₂e"
        />
      </div>
      {empty ? (
        <p className="impact-stats-footnote">
          No completed rescues are recorded yet. Totals update from confirmed and delivered orders only.
          Environmental figures are estimates, not certified measurements.
        </p>
      ) : (
        <p className="impact-stats-footnote">
          Based on confirmed and delivered orders only. {IMPACT_ESTIMATE_CITATION}{" "}
          {IMPACT_METHODOLOGY_SHORT}
        </p>
      )}
    </div>
  );
}

export function HomeImpactStatsSkeleton() {
  return <ImpactSkeleton />;
}
