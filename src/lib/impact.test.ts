import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeCatalogImpact, computeOrderImpact } from "./impact.ts";

describe("impact helpers", () => {
  it("computes order impact from paid vs original prices", () => {
    const summary = computeOrderImpact([
      { quantity: 2, price: 100, originalPrice: 200, category: "Groceries & Food" },
      { quantity: 1, price: 50, originalPrice: 80, category: "Beauty & Personal Care" },
    ], 1);
    assert.equal(summary.itemsRescued, 3);
    assert.equal(summary.moneySaved, 230);
    assert.equal(summary.wasteKg, 1.2);
    assert.equal(summary.orderCount, 1);
  });

  it("computes catalog pulse from listed stock", () => {
    const summary = computeCatalogImpact([
      {
        remainingStock: 4,
        originalPrice: 500,
        currentPrice: 300,
        category: "Groceries & Food",
        expiryDate: "2026-12-01",
      },
    ]);
    assert.equal(summary.itemsRescued, 4);
    assert.equal(summary.moneySaved, 800);
    assert.equal(summary.wasteKg, 2);
  });
});
