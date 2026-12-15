import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assessRescueProduct,
  buildSmartRescueReport,
  classifyRescueRisk,
  validateRescueDiscountApply,
} from "./smart-rescue.ts";

function dateFromToday(days: number): string {
  // Match production: sellability uses the Asia/Dhaka calendar day.
  const dhakaToday = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [y, m, d] = dhakaToday.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d! + days));
  return date.toISOString().slice(0, 10);
}

describe("classifyRescueRisk", () => {
  it("marks near-expiry stock as critical/high", () => {
    assert.equal(classifyRescueRisk({ daysToExpiry: 0, stock: 5 }), "critical");
    assert.equal(classifyRescueRisk({ daysToExpiry: 1, stock: 5 }), "critical");
    assert.equal(classifyRescueRisk({ daysToExpiry: 3, stock: 5 }), "high");
  });

  it("marks sufficient shelf life as lower risk", () => {
    assert.equal(classifyRescueRisk({ daysToExpiry: 5, stock: 5 }), "medium");
    assert.equal(classifyRescueRisk({ daysToExpiry: 20, stock: 2 }), "low");
  });

  it("marks missing expiry as insufficient data", () => {
    assert.equal(classifyRescueRisk({ daysToExpiry: null, stock: 8 }), "insufficient_data");
  });
});

describe("assessRescueProduct", () => {
  it("classifies near-expiry inventory as high/critical with a discount review action", () => {
    const result = assessRescueProduct({
      id: "p-near",
      name: "Yogurt",
      original_price: 500,
      discounted_price: 400,
      stock: 12,
      expiry_date: dateFromToday(2),
      demand_level: "low",
      price_floor: 100,
    });
    assert.ok(["critical", "high"].includes(result.riskLevel));
    assert.equal(result.eligibility, "eligible");
    assert.equal(result.canApplyDiscount, true);
    assert.ok(result.suggestedPrice < 400);
    assert.ok(result.suggestedPrice >= 100);
    assert.match(result.explanation, /rescue priority/i);
    assert.ok(result.dataPoints.some((point) => point.includes("Remaining shelf life")));
  });

  it("keeps long shelf-life products at low risk", () => {
    const result = assessRescueProduct({
      id: "p-far",
      name: "Rice",
      original_price: 200,
      discounted_price: 180,
      stock: 4,
      expiry_date: dateFromToday(40),
      demand_level: "high",
      price_floor: 50,
    });
    assert.equal(result.riskLevel, "low");
  });

  it("does not offer rescue discounts for expired products", () => {
    const result = assessRescueProduct({
      id: "p-old",
      name: "Milk",
      original_price: 120,
      discounted_price: 90,
      stock: 3,
      expiry_date: dateFromToday(-1),
      demand_level: "medium",
      price_floor: 40,
    });
    assert.equal(result.eligibility, "expired");
    assert.equal(result.canApplyDiscount, false);
    assert.match(result.explanation, /not available for purchase|already passed/i);
  });

  it("marks missing expiry as insufficient data and still returns a report row", () => {
    const result = assessRescueProduct({
      id: "p-no-expiry",
      name: "Jacket",
      original_price: 3000,
      discounted_price: 2500,
      stock: 2,
      expiry_date: null,
      demand_level: "medium",
      price_floor: 1000,
    });
    assert.equal(result.riskLevel, "insufficient_data");
    assert.match(result.explanation, /Insufficient expiry data/i);
  });

  it("skips rescue recommendations when stock is zero", () => {
    const result = assessRescueProduct({
      id: "p-empty",
      name: "Bread",
      original_price: 80,
      discounted_price: 60,
      stock: 0,
      expiry_date: dateFromToday(1),
      demand_level: "low",
      price_floor: 20,
    });
    assert.equal(result.eligibility, "out_of_stock");
    assert.equal(result.canApplyDiscount, false);
  });

  it("rejects invalid prices", () => {
    const result = assessRescueProduct({
      id: "p-bad",
      name: "Broken",
      original_price: 0,
      discounted_price: 10,
      stock: 5,
      expiry_date: dateFromToday(2),
    });
    assert.equal(result.eligibility, "invalid_price");
    assert.equal(result.canApplyDiscount, false);
  });

  it("still works when historical sales are missing", () => {
    const result = assessRescueProduct({
      id: "p-no-sales",
      name: "Curd",
      original_price: 150,
      discounted_price: 140,
      stock: 10,
      expiry_date: dateFromToday(2),
      demand_level: "medium",
      price_floor: 50,
    });
    assert.equal(result.salesVelocity, null);
    assert.ok(result.dataPoints.some((point) => /Sales velocity: unavailable/.test(point)));
    assert.ok(result.riskLevel === "high" || result.riskLevel === "critical");
  });

  it("does not recommend selling below the price floor", () => {
    const result = assessRescueProduct({
      id: "p-floor",
      name: "Cheese",
      category: "Groceries & Food",
      original_price: 500,
      discounted_price: 480,
      stock: 30,
      expiry_date: dateFromToday(1),
      date_type: "best_before",
      demand_level: "low",
      price_floor: 450,
    });
    assert.ok(result.suggestedPrice >= 450);
    if (result.canApplyDiscount) {
      assert.ok(result.suggestedPrice < 480);
    }
  });
});

describe("validateRescueDiscountApply", () => {
  it("accepts a valid further discount", () => {
    const result = validateRescueDiscountApply({
      originalPrice: 500,
      currentPrice: 400,
      suggestedPrice: 300,
      priceFloor: 100,
    });
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.nextPrice, 300);
  });

  it("rejects discounts below the floor", () => {
    const result = validateRescueDiscountApply({
      originalPrice: 500,
      currentPrice: 400,
      suggestedPrice: 80,
      priceFloor: 100,
    });
    assert.equal(result.ok, false);
  });

  it("rejects non-further discounts", () => {
    const result = validateRescueDiscountApply({
      originalPrice: 500,
      currentPrice: 300,
      suggestedPrice: 320,
      priceFloor: 100,
    });
    assert.equal(result.ok, false);
  });
});

describe("buildSmartRescueReport", () => {
  it("aggregates truthful overview counts", () => {
    const report = buildSmartRescueReport([
      {
        id: "a",
        name: "Near",
        original_price: 200,
        discounted_price: 180,
        stock: 8,
        expiry_date: dateFromToday(1),
        demand_level: "low",
        price_floor: 50,
      },
      {
        id: "b",
        name: "No expiry",
        original_price: 200,
        discounted_price: 180,
        stock: 3,
        expiry_date: null,
      },
      {
        id: "c",
        name: "Empty",
        original_price: 200,
        discounted_price: 180,
        stock: 0,
        expiry_date: dateFromToday(2),
      },
    ]);

    assert.equal(report.overview.totalProducts, 3);
    assert.ok(report.overview.criticalCount >= 1);
    assert.equal(report.overview.insufficientDataCount, 1);
    assert.ok(report.overview.inventoryValueAtRisk >= 0);
    assert.match(report.methodology, /Rule-based/);
  });
});
