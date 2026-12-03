import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computePlatformImpactFromOrders,
  isCompletedOrderStatus,
  isExcludedOrderStatus,
  lineItemSavingsBdt,
} from "./impact.ts";

describe("platform impact eligibility", () => {
  it("treats confirmed and delivered as completed", () => {
    assert.equal(isCompletedOrderStatus("confirmed"), true);
    assert.equal(isCompletedOrderStatus("delivered"), true);
    assert.equal(isCompletedOrderStatus("pending"), false);
    assert.equal(isExcludedOrderStatus("cancelled"), true);
    assert.equal(isExcludedOrderStatus("pending"), true);
    assert.equal(isExcludedOrderStatus("refunded"), true);
  });

  it("ignores invalid originals when calculating savings", () => {
    assert.equal(lineItemSavingsBdt({ quantity: 2, price: 100, originalPrice: 100 }), 0);
    assert.equal(lineItemSavingsBdt({ quantity: 2, price: 100, originalPrice: 80 }), 0);
    assert.equal(lineItemSavingsBdt({ quantity: 2, price: 100, originalPrice: null }), 0);
    assert.equal(lineItemSavingsBdt({ quantity: 2, price: 100, originalPrice: 150 }), 100);
  });

  it("aggregates only completed orders and skips cancelled or pending", () => {
    const summary = computePlatformImpactFromOrders([
      {
        status: "delivered",
        order_items: [
          {
            quantity: 2,
            price: 100,
            original_price: 200,
            products: { category: "Groceries & Food", stock_unit: "piece" },
          },
        ],
      },
      {
        status: "pending",
        order_items: [
          {
            quantity: 9,
            price: 50,
            original_price: 90,
            products: { category: "Groceries & Food", stock_unit: "piece" },
          },
        ],
      },
      {
        status: "cancelled",
        order_items: [
          {
            quantity: 4,
            price: 10,
            original_price: 40,
            products: { category: "Groceries & Food", stock_unit: "piece" },
          },
        ],
      },
      {
        status: "confirmed",
        order_items: [
          {
            quantity: 1,
            price: 70,
            original_price: 100,
            products: { category: "Beauty & Personal Care", stock_unit: "piece" },
          },
        ],
      },
    ]);

    assert.equal(summary.orderCount, 2);
    assert.equal(summary.itemsRescued, 3);
    assert.equal(summary.moneySaved, 230);
    // Food waste only from the delivered grocery line: 2 * 0.5kg (beauty excluded from waste)
    assert.equal(summary.wasteKg, 1);
    assert.equal(summary.co2eKg, 2.5);
  });
});
