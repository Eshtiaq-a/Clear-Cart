import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSellerAnalytics, normalizeAnalyticsRange } from "./seller-analytics.ts";

describe("seller analytics", () => {
  it("aggregates revenue, units, and daily series for a range", () => {
    const now = new Date("2026-11-28T12:00:00.000Z");
    const result = buildSellerAnalytics([
      {
        orderId: "o1",
        productId: "p1",
        productName: "Milk",
        category: "Groceries & Food",
        quantity: 2,
        unitPrice: 100,
        soldAt: "2026-11-27T10:00:00.000Z",
      },
      {
        orderId: "o1",
        productId: "p2",
        productName: "Soap",
        category: "Beauty & Personal Care",
        quantity: 1,
        unitPrice: 50,
        soldAt: "2026-11-27T10:00:00.000Z",
      },
      {
        orderId: "o2",
        productId: "p1",
        productName: "Milk",
        category: "Groceries & Food",
        quantity: 3,
        unitPrice: 90,
        soldAt: "2026-11-28T08:00:00.000Z",
      },
      {
        orderId: "old",
        productId: "p1",
        productName: "Milk",
        category: "Groceries & Food",
        quantity: 10,
        unitPrice: 80,
        soldAt: "2026-10-01T08:00:00.000Z",
      },
    ], 7, now);

    assert.equal(result.totals.revenue, 520);
    assert.equal(result.totals.units, 6);
    assert.equal(result.totals.orders, 2);
    assert.equal(result.totals.avg_order_value, 260);
    assert.equal(result.series.length, 7);
    assert.equal(result.top_products[0]?.name, "Milk");
    assert.equal(result.by_category[0]?.category, "Groceries & Food");
  });

  it("normalizes range query values", () => {
    assert.equal(normalizeAnalyticsRange("7"), 7);
    assert.equal(normalizeAnalyticsRange(90), 90);
    assert.equal(normalizeAnalyticsRange("nope"), 30);
  });
});
