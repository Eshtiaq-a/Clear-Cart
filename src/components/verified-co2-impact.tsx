"use client";

import { Badge, Icon } from "@/components/ui";
import {
  estimateProductImpact,
  FAO_CO2_CITATION,
  FAO_FOOD_WASTE_CO2E_PER_KG,
  formatCo2eKg,
  formatWasteKg,
} from "@/lib/impact";
import type { StockUnit } from "@/lib/stock-unit";

export function VerifiedCo2Impact({
  category,
  quantity = 1,
  stockUnit,
  compact = false,
}: {
  category?: string | null;
  quantity?: number;
  stockUnit?: StockUnit | null;
  compact?: boolean;
}) {
  const impact = estimateProductImpact({ quantity, category, stockUnit });
  if (!impact.isFood || impact.wasteKg <= 0) return null;

  if (compact) {
    return (
      <span className="co2-impact-chip" title={FAO_CO2_CITATION}>
        <Icon name="leaf" size={14} />
        ~{formatCo2eKg(impact.co2eKg)}
      </span>
    );
  }

  return (
    <aside className="verified-co2-panel" aria-label="Verified CO₂ impact">
      <div className="verified-co2-panel-head">
        <Badge tone="mint"><Icon name="leaf" size={14} /> Verified CO₂ impact</Badge>
      </div>
      <strong>Buying this can avoid ~{formatCo2eKg(impact.co2eKg)}</strong>
      <p>
        Estimated food waste diverted: <b>{formatWasteKg(impact.wasteKg)}</b>.
        {" "}We use the FAO benchmark — 1 kg of food waste avoided ≈ {FAO_FOOD_WASTE_CO2E_PER_KG} kg CO₂e —
        so every receipt stays scientifically defensible.
      </p>
      <small>{FAO_CO2_CITATION}</small>
    </aside>
  );
}
