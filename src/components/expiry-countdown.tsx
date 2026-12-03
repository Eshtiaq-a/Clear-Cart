"use client";

import {
  assessExpiryTransparency,
  cardFreshnessLabel,
  formatExpiryDisplayDate,
  type ExpiryDateType,
} from "@/lib/expiry-transparency";

export function ExpiryCountdown({
  expiryDate,
  dateType = null,
  category = null,
  className = "",
  compact = false,
}: {
  expiryDate?: string | null;
  dateType?: ExpiryDateType | string | null;
  category?: string | null;
  className?: string;
  compact?: boolean;
}) {
  const assessment = assessExpiryTransparency({
    category,
    expiry_date: expiryDate,
    date_type: dateType,
  });

  const cardLabel = cardFreshnessLabel(assessment);
  if (!cardLabel) return null;

  const displayDate = formatExpiryDisplayDate(assessment.expiryDate);
  const title = displayDate
    ? `${assessment.dateTypeLabel}: ${displayDate}`
    : assessment.statusLabel;

  const body = compact
    ? cardLabel
    : assessment.missingExpiry
      ? cardLabel
      : `${assessment.remainingShelfLifeLabel}${displayDate ? ` · ${assessment.dateTypeLabel} ${displayDate}` : ""}`;

  return (
    <span
      className={`expiry-countdown tone-${assessment.freshnessTone} ${className}`.trim()}
      aria-live="polite"
      title={title}
    >
      <span className="expiry-countdown-pulse" aria-hidden="true" />
      {body}
    </span>
  );
}
