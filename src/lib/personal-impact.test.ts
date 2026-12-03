import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildPersonalImpactReport,
  normalizePersonalImpactRange,
} from "./personal-impact.ts";

const NOW = Date.parse("2026-12-03T12:00:00.000Z");

describe("personal impact calculations", () => {
  it("counts savings and units only for confirmed/delivered orders", () => {
    const report = buildPersonalImpactReport([
      {
        id: "o1",
        status: "delivered",
        created_at: "2026-11-20T10:00:00.000Z",
        order_items: [{
          id: "i1",
          quantity: 2,
          price: 80,
          original_price: 100,
          products: { name: "Yogurt", category: "Groceries & Food", stock_unit: "piece" },
        }],
      },
      {
        id: "o2",
        status: "pending",
        created_at: "2026-11-21T10:00:00.000Z",
        order_items: [{
          id: "i2",
          quantity: 5,
          price: 50,
          original_price: 90,
          products: { name: "Bread", category: "Groceries & Food", stock_unit: "piece" },
        }],
      },
      {
        id: "o3",
        status: "cancelled",
        created_at: "2026-11-22T10:00:00.000Z",
        order_items: [{
          id: "i3",
          quantity: 3,
          price: 40,
          original_price: 70,
          products: { name: "Milk", category: "Groceries & Food", stock_unit: "piece" },
        }],
      },
      {
        id: "o4",
        status: "refunded",
        created_at: "2026-11-23T10:00:00.000Z",
        order_items: [{
          id: "i4",
          quantity: 1,
          price: 200,
          original_price: 300,
          products: { name: "Hub", category: "Accessories", stock_unit: "piece" },
        }],
      },
    ], 90, NOW);

    assert.equal(report.totals.completedOrders, 1);
    assert.equal(report.totals.unitsRescued, 2);
    assert.equal(report.totals.moneySaved, 40);
    assert.equal(report.totals.amountPaid, 160);
    assert.equal(report.totals.originalValue, 200);
    assert.ok(report.history.length === 4);
    assert.equal(report.history.find((row) => row.orderId === "o2")?.eligible, false);
  });

  it("excludes savings when original price snapshot is missing", () => {
    const report = buildPersonalImpactReport([
      {
        id: "o5",
        status: "confirmed",
        created_at: "2026-11-10T08:00:00.000Z",
        order_items: [{
          id: "i5",
          quantity: 4,
          price: 25,
          original_price: null,
          products: { name: "Soap", category: "Beauty & Personal Care", stock_unit: "piece" },
        }],
      },
    ], 90, NOW);

    assert.equal(report.totals.unitsRescued, 4);
    assert.equal(report.totals.moneySaved, 0);
    assert.equal(report.totals.linesMissingOriginal, 1);
    assert.equal(report.totals.wasteKg, 0);
  });

  it("aggregates monthly series and respects time range", () => {
    const report = buildPersonalImpactReport([
      {
        id: "old",
        status: "delivered",
        created_at: "2025-01-01T00:00:00.000Z",
        order_items: [{
          id: "old-i",
          quantity: 10,
          price: 10,
          original_price: 20,
          products: { name: "Old", category: "Accessories", stock_unit: "piece" },
        }],
      },
      {
        id: "nov",
        status: "delivered",
        created_at: "2026-11-15T00:00:00.000Z",
        order_items: [{
          id: "nov-i",
          quantity: 1,
          price: 70,
          original_price: 100,
          products: { name: "Nov", category: "Accessories", stock_unit: "piece" },
        }],
      },
      {
        id: "dec",
        status: "confirmed",
        created_at: "2026-12-01T00:00:00.000Z",
        order_items: [{
          id: "dec-i",
          quantity: 3,
          price: 40,
          original_price: 50,
          products: { name: "Dec", category: "Accessories", stock_unit: "piece" },
        }],
      },
    ], 30, NOW);

    assert.equal(report.totals.completedOrders, 2);
    assert.equal(report.totals.unitsRescued, 4);
    assert.equal(report.totals.moneySaved, 60);
    assert.deepEqual(
      report.series.map((point) => point.month),
      ["2026-11", "2026-12"],
    );
  });

  it("estimates food waste only for groceries using documented factors", () => {
    const report = buildPersonalImpactReport([
      {
        id: "food",
        status: "delivered",
        created_at: "2026-11-01T00:00:00.000Z",
        order_items: [{
          id: "food-i",
          quantity: 2,
          price: 90,
          original_price: 120,
          products: { name: "Rice", category: "Groceries & Food", stock_unit: "kg" },
        }],
      },
    ], 0, NOW);

    assert.equal(report.totals.wasteKg, 2);
    assert.equal(report.totals.co2eKg, 5);
    assert.equal(report.totals.foodUnitsRescued, 2);
    assert.match(report.methodology.environmental, /Groceries & Food only/i);
  });

  it("normalizes range filters", () => {
    assert.equal(normalizePersonalImpactRange("30"), 30);
    assert.equal(normalizePersonalImpactRange("180"), 180);
    assert.equal(normalizePersonalImpactRange("0"), 0);
    assert.equal(normalizePersonalImpactRange("nope"), 90);
  });
});
