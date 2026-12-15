import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Product } from "../data/products.ts";
import { isPublicCatalogProduct } from "./public-catalog-guards.ts";

function baseProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "p1",
    name: "Test item",
    description: "desc",
    category: "Groceries & Food",
    currentPrice: 100,
    originalPrice: 150,
    discountPercentage: 33,
    image: "https://example.com/a.jpg",
    brand: "Clear Cart seller",
    featured: true,
    remainingStock: 3,
    status: "active",
    keywords: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    expiryDate: "2099-01-01",
    expiry_date: "2099-01-01",
    ...overrides,
  };
}

describe("isPublicCatalogProduct", () => {
  it("accepts a valid active product", () => {
    assert.equal(isPublicCatalogProduct(baseProduct()), true);
  });

  it("rejects blank names and non-positive prices", () => {
    assert.equal(isPublicCatalogProduct(baseProduct({ name: "  " })), false);
    assert.equal(isPublicCatalogProduct(baseProduct({ currentPrice: 0 })), false);
    assert.equal(isPublicCatalogProduct(baseProduct({ originalPrice: 50, currentPrice: 80 })), false);
  });

  it("rejects expired use-by / legacy products", () => {
    assert.equal(
      isPublicCatalogProduct(baseProduct({
        expiry_date: "2020-01-01",
        expiryDate: "2020-01-01",
        date_type: "use_by",
      })),
      false,
    );
  });

  it("hides food after its best-before date and ignores dates on electronics", () => {
    assert.equal(
      isPublicCatalogProduct(baseProduct({
        expiry_date: "2020-01-01",
        expiryDate: "2020-01-01",
        date_type: "best_before",
        category: "Beauty & Personal Care",
      })),
      false,
    );
    assert.equal(
      isPublicCatalogProduct(baseProduct({
        name: "Desk lamp",
        category: "Electronics",
        expiry_date: "2028-12-31",
        expiryDate: "2028-12-31",
        date_type: "best_before",
      })),
      true,
    );
  });

  it("allows equal original and selling price (no discount)", () => {
    assert.equal(
      isPublicCatalogProduct(baseProduct({ originalPrice: 100, currentPrice: 100 })),
      true,
    );
  });
});
