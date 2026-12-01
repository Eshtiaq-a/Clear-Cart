import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateSellerApplicationInput } from "./seller-application.ts";

describe("seller application validation", () => {
  it("accepts a complete application", () => {
    const result = validateSellerApplicationInput({
      full_name: "Eshtiaq Ahmad",
      email: "seller@example.com",
      phone: "+8801712345678",
      shop_name: "Fresh Mart",
      business_description: "We sell surplus groceries from local suppliers every week.",
      product_categories: "Groceries & Food",
      products_plan: "Near-expiry dairy, produce, and packaged snacks from our warehouse.",
      address: "Banani, Dhaka 1213",
    });
    assert.equal(result.ok, true);
  });

  it("rejects short business descriptions", () => {
    const result = validateSellerApplicationInput({
      full_name: "Eshtiaq Ahmad",
      email: "seller@example.com",
      phone: "+8801712345678",
      shop_name: "Fresh Mart",
      business_description: "Too short",
      product_categories: "Groceries & Food",
      products_plan: "Near-expiry dairy, produce, and packaged snacks from our warehouse.",
      address: "Banani, Dhaka 1213",
    });
    assert.equal(result.ok, false);
  });
});
