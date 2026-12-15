import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeRescueRank } from "./rescue-rank.ts";

describe("Shopper Rescue Rank & Gamification XP", () => {
  it("starts new shoppers at Surplus Seedling and advances tiers deterministically", () => {
    const start = computeRescueRank({ unitsRescued: 0, co2eKg: 0, completedOrders: 0 });
    assert.equal(start.tier.id, "seedling");
    assert.equal(start.xp, 0);
    assert.equal(start.nextTier?.id, "ranger");

    const ranger = computeRescueRank({ unitsRescued: 4, co2eKg: 5, completedOrders: 2 });
    assert.equal(ranger.tier.id, "ranger");
    assert.ok(ranger.xp >= 150);

    const legend = computeRescueRank({ unitsRescued: 40, co2eKg: 30, completedOrders: 10 });
    assert.equal(legend.tier.id, "legend");
    assert.equal(legend.progressPct, 100);
    assert.equal(legend.xpToNext, 0);
  });
});
