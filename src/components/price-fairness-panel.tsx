"use client";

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
  fairness: PriceFairnessResult;
  formatCurrency?: (value: number) => string;
  onUseSuggested?: (price: number) => void;
}) {
  const money = formatCurrency
    ?? ((value: number) => `৳${Math.round(value).toLocaleString("en-BD")}`);

  return (
    <div className={`price-fairness-panel tone-${fairness.label}`} aria-live="polite">
      <div className="price-fairness-head">
        <p className="eyebrow">AI price fairness</p>
        <strong>{LABELS[fairness.label]} · {fairness.score}/100</strong>
      </div>
      <p>{fairness.summary}</p>
      <ul>
        {fairness.reasons.slice(0, 4).map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <div className="price-fairness-meta">
        <span>AI suggested {money(fairness.suggestedPrice)}</span>
        <small>{fairness.source === "gemini" ? "Gemini + pricing engine" : "Expiry pricing engine"}</small>
      </div>
      {onUseSuggested && fairness.label !== "blocked" && (
        <button
          className="button button-secondary"
          type="button"
          onClick={() => onUseSuggested(fairness.suggestedPrice)}
        >
          Use AI suggested price
        </button>
      )}
    </div>
  );
}
