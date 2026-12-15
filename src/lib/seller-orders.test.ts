import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aggregateSellerOrders, derivePickupCode } from "./seller-orders.ts";

describe("seller orders fulfillment", () => {
  it("detects store pickup markers and verification codes cleanly", () => {
    const pickup = derivePickupCode(
      "abcdef12-3456-4000-8000-000000000001",
      "[STORE PICKUP · CODE PU-91A2B3] Collect at Dhanmondi outlet",
    );
    assert.equal(pickup.mode, "pickup");
    assert.equal(pickup.code, "PU-91A2B3");
    assert.equal(pickup.cleanAddress, "Collect at Dhanmondi outlet");

    const cod = derivePickupCode(
      "abcdef12-3456-4000-8000-000000000002",
      "House 12, Road 5, Dhanmondi, Dhaka",
    );
    assert.equal(cod.mode, "cod");
    assert.equal(cod.code, null);
  });

  it("aggregates seller lines, revenue, and multi-seller status safety", () => {
    const { orders, summary } = aggregateSellerOrders([
      {
        id: "li-1",
        order_id: "11111111-1111-4111-8111-111111111111",
        product_id: "p1",
        product_name: "Greek Yogurt",
        stock_unit: "piece",
        quantity: 2,
        price: 120,
        order_status: "pending",
        order_created_at: "2026-12-15T10:00:00.000Z",
        delivery_name: "Rahim",
        delivery_phone: "01711112222",
        delivery_address: "[STORE PICKUP · CODE PU-778899] Gulshan counter",
        total_order_lines: 1,
      },
      {
        id: "li-2",
        order_id: "22222222-2222-4222-8222-222222222222",
        product_id: "p2",
        product_name: "Brown Bread",
        stock_unit: "piece",
        quantity: 1,
        price: 90,
        order_status: "delivered",
        order_created_at: "2026-12-14T10:00:00.000Z",
        delivery_name: "Karim",
        delivery_phone: "01811112222",
        delivery_address: "Banani, Dhaka",
        total_order_lines: 3, // shared multi-seller order
      },
    ]);

    assert.equal(orders.length, 2);
    assert.equal(orders[0]?.fulfillmentMode, "pickup");
    assert.equal(orders[0]?.canUpdateStatus, true);
    assert.equal(orders[1]?.canUpdateStatus, false);
    assert.equal(summary.pendingCount, 1);
    assert.equal(summary.deliveredCount, 1);
    assert.equal(summary.grossRevenue, 90);
  });
});
