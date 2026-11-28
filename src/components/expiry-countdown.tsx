"use client";

import { useEffect, useState } from "react";
import {
  countdownTone,
  daysUntilExpiry,
  formatCountdownLabel,
} from "@/lib/expiry";

export function ExpiryCountdown({
  expiryDate,
  className = "",
  compact = false,
}: {
  expiryDate?: string | null;
  className?: string;
  compact?: boolean;
}) {
  const [days, setDays] = useState(() => daysUntilExpiry(expiryDate));

  useEffect(() => {
    setDays(daysUntilExpiry(expiryDate));
    const timer = window.setInterval(() => {
      setDays(daysUntilExpiry(expiryDate));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [expiryDate]);

  const label = formatCountdownLabel(days);
  if (!expiryDate || !label) {
    if (!expiryDate) return null;
    const dateLabel = new Date(expiryDate).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
    });
    return (
      <span className={`expiry-countdown tone-ok ${className}`.trim()}>
        Best before {dateLabel}
      </span>
    );
  }

  const tone = countdownTone(days);
  const dateLabel = new Date(expiryDate).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });

  return (
    <span
      className={`expiry-countdown tone-${tone} ${className}`.trim()}
      aria-live="polite"
      title={`Best before ${dateLabel}`}
    >
      <span className="expiry-countdown-pulse" aria-hidden="true" />
      {compact ? label : `${label} · before ${dateLabel}`}
    </span>
  );
}
