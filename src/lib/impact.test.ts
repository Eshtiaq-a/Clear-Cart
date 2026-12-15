import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  co2eFromFoodWasteKg,
  computeCatalogImpact,
  computeOrderImpact,
  estimateProductImpact,
  FOOD_WASTE_CO2E_PER_KG,
  IMPACT_ESTIMATE_CITATION,
  lineItemSavingsBdt,
  parseFoodPackageWeightKg,
  wasteKgForQuantity,
} from "./impact.ts";

describe("impact helpers", () => {
  it("computes order impact from paid vs original prices", () => {
    const summary = computeOrderImpact([
      { quantity: 2, price: 100, originalPrice: 200, category: "Groceries & Food" },
      { quantity: 1, price: 50, originalPrice: 80, category: "Beauty & Personal Care" },
    ], 1);
    assert.equal(summary.itemsRescued, 3);
    assert.equal(summary.moneySaved, 230);
    // Food waste only: 2 grocery pieces × 0.5kg = 1.0kg (beauty excluded)
    assert.equal(summary.wasteKg, 1);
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

  it("computes catalog pulse from listed stock as potential only", () => {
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

  it("applies illustrative 2.5 kg CO₂e per kg food waste", () => {
    assert.equal(FOOD_WASTE_CO2E_PER_KG, 2.5);
    assert.equal(co2eFromFoodWasteKg(1), 2.5);
    assert.equal(co2eFromFoodWasteKg(2), 5);
    assert.match(IMPACT_ESTIMATE_CITATION, /Not independently verified/i);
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

  it("does not invent waste mass for non-food categories", () => {
    assert.equal(wasteKgForQuantity(3, "Electronics", "piece"), 0);
    assert.equal(
      estimateProductImpact({ quantity: 2, category: "Smartphones", stockUnit: "piece" }).co2eKg,
      0,
    );
  });

  it("parses explicit package weights from grocery titles before falling back to 0.5kg", () => {
    assert.equal(parseFoodPackageWeightKg("Miniket Rice Bag 5kg"), 5);
    assert.equal(parseFoodPackageWeightKg("Turmeric Spice Sachet 100g"), 0.1);
    assert.equal(parseFoodPackageWeightKg("Greek Yogurt 2 x 250g Pack"), 0.5);
    assert.equal(parseFoodPackageWeightKg("Artisan Brown Bread"), null);

    const rice = estimateProductImpact({
      quantity: 1,
      category: "Groceries & Food",
      stockUnit: "piece",
      productName: "Miniket Rice Bag 5kg",
    });
    assert.equal(rice.wasteKg, 5);
    assert.equal(rice.co2eKg, 12.5);
  });
});
