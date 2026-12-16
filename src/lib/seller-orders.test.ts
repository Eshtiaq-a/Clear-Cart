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

  it("aggregates seller lines, buyer address details, and full dispatch permissions", () => {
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
        delivery_name: "Rahim Uddin",
        delivery_phone: "01711112222",
        delivery_address: "[STORE PICKUP · CODE PU-778899] Gulshan counter",
        total_order_lines: 2,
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
        delivery_name: "Karim Mia",
        delivery_phone: "01811112222",
        delivery_address: "House 14, Road 7, Banani, Dhaka",
        total_order_lines: 1,
      },
      {
        id: "li-3",
        order_id: "33333333-3333-4333-8333-333333333333",
        product_id: "p3",
        product_name: "Mango Juice 1L",
        stock_unit: "piece",
        quantity: 1,
        price: 110,
        order_status: "cancelled",
        order_created_at: "2026-12-13T10:00:00.000Z",
        delivery_name: "Nadia",
        delivery_phone: "01911112222",
        delivery_address: "Uttara Sector 7, Dhaka",
        total_order_lines: 1,
      },
    ]);

    assert.equal(orders.length, 3);
    assert.equal(orders[0]?.fulfillmentMode, "pickup");
    assert.equal(orders[0]?.isMultiSeller, true);
    assert.equal(orders[0]?.canUpdateStatus, true);
    assert.equal(orders[0]?.recipientName, "Rahim Uddin");
    assert.equal(orders[1]?.canUpdateStatus, false);
    assert.equal(orders[1]?.deliverySummary, "House 14, Road 7, Banani, Dhaka");
    assert.equal(summary.pendingCount, 1);
    assert.equal(summary.deliveredCount, 1);
    assert.equal(summary.cancelledCount, 1);
    assert.equal(summary.grossRevenue, 90);
  });
});
