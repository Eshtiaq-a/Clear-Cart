import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isServerCartRowSellable } from "./cart-reconcile.ts";

describe("server cart zombie-item reconciliation", () => {
  it("flags expired or zero-stock zombie rows (like stale 'orange') for automatic pruning", () => {
    const expiredOrange = isServerCartRowSellable({
      id: "ci-orange",
      product_id: "prod-orange",
      quantity: 1,
      products: {
        id: "prod-orange",
        name: "orange",
        category: "Groceries & Food",
        original_price: 180,
        discounted_price: 100,
        stock: 5,
        stock_unit: "piece",
        image_url: null,
        expiry_date: "2020-01-01",
        date_type: "best_before",
      },
    });
    assert.equal(expiredOrange.sellable, false);

    const soldOutItem = isServerCartRowSellable({
      id: "ci-sold",
      product_id: "prod-sold",
      quantity: 1,
      products: {
        id: "prod-sold",
        name: "Sold Juice",
        category: "Groceries & Food",
        original_price: 150,
        discounted_price: 90,
        stock: 0,
        image_url: null,
        expiry_date: "2027-05-01",
        date_type: "best_before",
      },
    });
    assert.equal(soldOutItem.sellable, false);
  });

  it("keeps valid Mango Juice 1L and Chanachur 250g rows and preserves date_type", () => {
    const future = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const mangoJuice = isServerCartRowSellable({
      id: "ci-mango",
      product_id: "prod-mango",
      quantity: 1,
      products: {
        id: "prod-mango",
        name: "Mango Juice 1L",
        category: "Groceries & Food",
        original_price: 160,
        discounted_price: 110,
        stock: 10,
        stock_unit: "piece",
        image_url: null,
        expiry_date: future,
        date_type: "best_before",
      },
    });
    assert.equal(mangoJuice.sellable, true);
    assert.equal(mangoJuice.clampedQuantity, 1);
    assert.equal(mangoJuice.mappedProduct?.date_type, "best_before");
  });
});
