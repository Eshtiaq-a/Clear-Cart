import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Product } from "../data/products.ts";
import {
  calculateCartTotals,
  ESTIMATED_DELIVERY_FEE,
  formatPickupDeliveryAddress,
  generatePickupVerificationCode,
} from "./cart.ts";

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "p1",
    name: "Greek Yogurt",
    description: "Dairy",
    category: "Groceries & Food",
    currentPrice: 180,
    originalPrice: 260,
    discountPercentage: 31,
    image: "https://placehold.co/400x300",
    brand: "Dhaka Dairy",
    sellerId: "seller-1",
    featured: false,
    remainingStock: 10,
    status: "active",
    keywords: [],
    createdAt: "2026-12-10T00:00:00.000Z",
    ...overrides,
  };
}

describe("cart bundling & store pickup unit economics", () => {
  it("charges courier fee on small single-item COD orders but drops to 0 on Store Pickup", () => {
    const items = [{ id: "p1", quantity: 1, product: makeProduct({ currentPrice: 180 }) }];
    const cod = calculateCartTotals(items, "cod");
    assert.equal(cod.delivery, ESTIMATED_DELIVERY_FEE);

    const pickup = calculateCartTotals(items, "pickup");
    assert.equal(pickup.delivery, 0);
    assert.equal(pickup.estimatedTotal, 180);
  });

  it("unlocks free bundled COD when bundling >=3 items or >=৳600 from the same seller", () => {
    const items = [
      { id: "p1", quantity: 2, product: makeProduct({ id: "p1", currentPrice: 180 }) },
      { id: "p2", quantity: 1, product: makeProduct({ id: "p2", name: "Brown Bread", currentPrice: 110 }) },
    ];
    const totals = calculateCartTotals(items, "cod");
    assert.equal(totals.allBundledSingleSeller, true);
    assert.equal(totals.delivery, 0);
  });

  it("formats deterministic pickup verification codes compatible with seller order parsing", () => {
    const code = generatePickupVerificationCode("9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d");
    assert.equal(code, "PU-9B1DEB");
    const addr = formatPickupDeliveryAddress(code, "Collect by 8pm");
    assert.ok(addr.startsWith("[STORE PICKUP · CODE PU-9B1DEB]"));
  });
});
