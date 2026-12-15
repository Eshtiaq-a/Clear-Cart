"use client";

import { useEffect, useState } from "react";
import { formatEndingSoonRemaining } from "@/lib/ending-soon";

export function EndingSoonLabel({
  endsAt,
  initialLabel,
}: {
  endsAt: string;
  initialLabel: string;
}) {
  const [label, setLabel] = useState(initialLabel);

  useEffect(() => {
    function tick() {
      const remaining = new Date(endsAt).getTime() - Date.now();
      const duration = formatEndingSoonRemaining(remaining);
      setLabel(duration ? `Until the end of the labelled date · ${duration}` : "The labelled date has passed.");
    }
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  return <span>{label}</span>;
}
