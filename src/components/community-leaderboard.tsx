"use client";

import { useEffect, useState } from "react";
import type { LeaderboardEntry } from "@/lib/leaderboard";

export function CommunityLeaderboard() {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/leaderboard?limit=8");
        const body = (await res.json()) as { entries?: LeaderboardEntry[] };
        if (active) setEntries(body.entries ?? []);
      } catch {
        if (active) setEntries([]);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="sim-card" aria-label="Community rescue leaderboard">
      <p className="eyebrow">Community Impact</p>
      <h2>Top Food Rescuers</h2>
      {entries === null ? (
        <p>Loading leaderboard…</p>
      ) : entries.length === 0 ? (
        <p>No completed rescues yet. Be the first on the board!</p>
      ) : (
        <ol className="leaderboard-list">
          {entries.map((e) => (
            <li key={e.rankPosition}>
              <span>
                #{e.rankPosition} {e.tierBadge} <strong>{e.alias}</strong>
              </span>
              <span>
                {e.xp} XP · {e.rescuedUnits} units · {e.co2eKg} kg CO₂e
              </span>
            </li>
          ))}
        </ol>
      )}
      <small>Names are masked for privacy. Figures are estimates from confirmed or delivered orders.</small>
    </section>
  );
}
