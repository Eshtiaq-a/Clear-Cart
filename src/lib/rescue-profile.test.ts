import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FOOD_WASTE_CO2E_PER_KG } from "./impact.ts";
import { buildRescueProfile, dhakaWeekStartKey } from "./rescue-profile.ts";

describe("rescue profile", () => {
  it("counts completed orders, skips pending, and estimates piece food at the shared weight", () => {
    const profile = buildRescueProfile([
      {
        status: "pending",
        createdAt: "2026-12-10T04:00:00.000Z",
        items: [{ category: "Groceries & Food", quantity: 2, price: 50, originalPrice: 80, stockUnit: "kg" }],
      },
      {
        status: "delivered",
        createdAt: "2026-12-11T04:00:00.000Z",
        items: [
          { category: "Groceries & Food", quantity: 3, price: 40, originalPrice: 70, stockUnit: "piece" },
          { category: "Smartphones", quantity: 1, price: 1000, originalPrice: 1500, stockUnit: "piece" },
        ],
      },
    ], { now: new Date("2026-12-15T06:00:00.000Z") });

    assert.equal(profile.completedOrders, 1);
    assert.equal(profile.itemsRescued, 4);
    assert.equal(profile.moneySavedBdt, 3 * 30 + 500);
    assert.equal(profile.estimatedFoodKg, 1.5);
    assert.equal(profile.co2eKg, 3.8);
    assert.match(profile.co2eNote, /2\.5/);
    assert.doesNotMatch(profile.co2eNote, /Too Good To Go factor/);
    assert.equal(profile.badges.some((badge) => badge.id === "first-order"), true);
  });

  it("uses the shared 2.5 kg CO2e factor for listed kilograms and builds a real weekly streak", () => {
    const profile = buildRescueProfile([
      {
        status: "confirmed",
        createdAt: "2026-12-02T04:00:00.000Z",
        items: [{ category: "Groceries & Food", quantity: 2, price: 100, originalPrice: 120, stockUnit: "kg" }],
      },
      {
        status: "delivered",
        createdAt: "2026-12-09T04:00:00.000Z",
        items: [{ category: "Groceries & Food", quantity: 1, price: 50, originalPrice: 80, stockUnit: "kg" }],
      },
    ], { now: new Date("2026-12-15T06:00:00.000Z"), referralCount: 1 });

    assert.equal(profile.estimatedFoodKg, 3);
    assert.equal(profile.co2eKg, Math.round(3 * FOOD_WASTE_CO2E_PER_KG * 10) / 10);
    assert.equal(FOOD_WASTE_CO2E_PER_KG, 2.5);
    assert.equal(profile.streakWeeks, 2);
    assert.equal(profile.streakActiveThisWeek, false);
    assert.equal(dhakaWeekStartKey(new Date("2026-12-15T06:00:00.000Z")), "2026-12-14");
    assert.ok(profile.badges.some((badge) => badge.id === "referral"));
    assert.ok(profile.badges.some((badge) => badge.id === "streak-2"));
  });

  it("resets the streak after a missed week", () => {
    const profile = buildRescueProfile([
      {
        status: "delivered",
        createdAt: "2026-11-20T04:00:00.000Z",
        items: [{ category: "Fashion & Clothing", quantity: 1, price: 400, originalPrice: 700, stockUnit: "piece" }],
      },
    ], { now: new Date("2026-12-15T06:00:00.000Z") });
    assert.equal(profile.streakWeeks, 0);
    assert.equal(profile.co2eKg, null);
  });
});
