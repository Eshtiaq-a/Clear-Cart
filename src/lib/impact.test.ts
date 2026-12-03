import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  co2eFromFoodWasteKg,
  computeCatalogImpact,
  computeOrderImpact,
  estimateProductImpact,
  FAO_FOOD_WASTE_CO2E_PER_KG,
  lineItemSavingsBdt,
} from "./impact.ts";

describe("impact helpers", () => {
  it("computes order impact from paid vs original prices", () => {
    const summary = computeOrderImpact([
      { quantity: 2, price: 100, originalPrice: 200, category: "Groceries & Food" },
      { quantity: 1, price: 50, originalPrice: 80, category: "Beauty & Personal Care" },
    ], 1);
    assert.equal(summary.itemsRescued, 3);
    assert.equal(summary.moneySaved, 230);
    assert.equal(summary.wasteKg, 1.2);
    // Only food lines use FAO CO₂e: 2 * 0.5kg * 2.5 = 2.5
    assert.equal(summary.co2eKg, 2.5);
    assert.equal(summary.orderCount, 1);
  });

  it("does not invent savings from missing or invalid original prices", () => {
    const summary = computeOrderImpact([
      { quantity: 2, price: 100, originalPrice: null, category: "Groceries & Food" },
      { quantity: 1, price: 50, originalPrice: 40, category: "Groceries & Food" },
    ], 1);
    assert.equal(summary.itemsRescued, 3);
    assert.equal(summary.moneySaved, 0);
    assert.equal(lineItemSavingsBdt({ quantity: 3, price: 20, originalPrice: 0 }), 0);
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
    assert.equal(summary.co2eKg, 5);
  });

  it("applies FAO 2.5 kg CO₂e per kg food waste", () => {
    assert.equal(FAO_FOOD_WASTE_CO2E_PER_KG, 2.5);
    assert.equal(co2eFromFoodWasteKg(1), 2.5);
    assert.equal(co2eFromFoodWasteKg(2), 5);
  });

  it("uses kg stock directly for food product estimates", () => {
    const impact = estimateProductImpact({
      quantity: 2,
      category: "Groceries & Food",
      stockUnit: "kg",
    });
    assert.equal(impact.wasteKg, 2);
    assert.equal(impact.co2eKg, 5);
    assert.equal(impact.isFood, true);
  });
});
