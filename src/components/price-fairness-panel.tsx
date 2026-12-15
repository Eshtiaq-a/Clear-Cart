"use client";

import { AiProvenancePill, type AiProvenanceInfo } from "@/components/ai-provenance-pill";
import type { PriceFairnessResult } from "@/lib/ai/price-fairness";

const LABELS: Record<PriceFairnessResult["label"], string> = {
  fair: "Fair price",
  "good-deal": "Good deal",
  aggressive: "A bit high",
  "too-high": "Too high for expiry",
  blocked: "Pricing blocked",
};

export function PriceFairnessPanel({
  fairness,
  formatCurrency,
  onUseSuggested,
}: {
  fairness: PriceFairnessResult & { provenance?: AiProvenanceInfo };
  formatCurrency?: (value: number) => string;
  onUseSuggested?: (price: number) => void;
}) {
  const money =
    formatCurrency ?? ((value: number) => `৳${Math.round(value).toLocaleString("en-BD")}`);

  const provenance: AiProvenanceInfo = fairness.provenance ?? {
    source: fairness.source,
    deterministicGuard: true,
  };

  return (
    <div className={`price-fairness-panel tone-${fairness.label}`} aria-live="polite">
      <div className="price-fairness-head">
        <p className="eyebrow">Price fairness check</p>
        <strong>
          {LABELS[fairness.label]} · {fairness.score}/100
        </strong>
      </div>
      <p className="price-fairness-basis">
        Heuristic recommendation (expiry, stock, demand) — not live market comparisons. Suggested
        prices are never applied automatically.
      </p>
      <p>{fairness.summary}</p>
      <ul>
        {fairness.reasons.slice(0, 4).map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div className="price-fairness-meta">
        {fairness.suggestedPrice > 0 ? (
          <span>Suggested {money(fairness.suggestedPrice)}</span>
        ) : (
          <span>No suggested price</span>
        )}
        <small>
          {fairness.source === "nvidia"
            ? "NVIDIA NIM narrative + pricing engine"
            : fairness.source === "gemini"
              ? "Gemini narrative + pricing engine"
              : "Expiry pricing engine"}{" "}
          · seller confirmation required
        </small>
      </div>
      {onUseSuggested && fairness.label !== "blocked" && fairness.suggestedPrice > 0 && (
        <button
          className="button button-secondary"
          type="button"
          onClick={() => onUseSuggested(fairness.suggestedPrice)}
        >
          Use suggested price
        </button>
      )}
      <AiProvenancePill provenance={provenance} />
    </div>
  );
}
