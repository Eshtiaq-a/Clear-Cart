"use client";

import { Badge, Icon } from "@/components/ui";
import {
  estimateProductImpact,
  FOOD_WASTE_CO2E_PER_KG,
  IMPACT_ESTIMATE_CITATION,
  IMPACT_METHODOLOGY_SHORT,
  formatCo2eKg,
  formatWasteKg,
} from "@/lib/impact";
import type { StockUnit } from "@/lib/stock-unit";

/** Product-level *potential* food-waste estimate — not a verified measurement. */
export function EstimatedCo2Impact({
  category,
  quantity = 1,
  stockUnit,
  productName,
  compact = false,
}: {
  category?: string | null;
  quantity?: number;
  stockUnit?: StockUnit | null;
  productName?: string | null;
  compact?: boolean;
}) {
  const impact = estimateProductImpact({ quantity, category, stockUnit, productName });
  if (!impact.isFood || impact.wasteKg <= 0) return null;

  if (compact) {
    return (
      <span
        className="co2-impact-chip"
        title={`Estimated potential CO₂e if purchased. ${IMPACT_ESTIMATE_CITATION}`}
      >
        <Icon name="leaf" size={14} />
        ~{formatCo2eKg(impact.co2eKg)} est.
      </span>
    );
  }

  return (
    <aside className="verified-co2-panel" aria-label="Estimated food-waste impact">
      <div className="verified-co2-panel-head">
        <Badge tone="mint"><Icon name="leaf" size={14} /> Estimated impact</Badge>
      </div>
      <strong>If purchased, this could avoid ~{formatCo2eKg(impact.co2eKg)}</strong>
      <p>
        Estimated food waste diverted: <b>{formatWasteKg(impact.wasteKg)}</b>
        {impact.parsedUnitKg ? ` (parsed ${impact.parsedUnitKg} kg package weight)` : ""}.
        {" "}This uses an illustrative factor of ~{FOOD_WASTE_CO2E_PER_KG} kg CO₂e per kg
        estimated food waste. It is a potential estimate for this listing, not a measured
        or certified result.
      </p>
      <small>{IMPACT_METHODOLOGY_SHORT}</small>
    </aside>
  );
}

/** Prefer this name in new code; alias kept for existing imports. */
/** @deprecated Use EstimatedCo2Impact. The figure is an estimate, not a verified measurement. */
export const VerifiedCo2Impact = EstimatedCo2Impact;
