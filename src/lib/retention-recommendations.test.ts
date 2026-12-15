import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buyAgainProducts, rankForYou, recentlyViewedProducts } from "./retention-recommendations.ts";

const catalog = [
  { id: "milk", category: "Groceries & Food", createdAt: "2026-12-01", status: "active", remainingStock: 3 },
  { id: "bread", category: "Groceries & Food", createdAt: "2026-12-10", status: "active", remainingStock: 1 },
  { id: "phone", category: "Smartphones", createdAt: "2026-12-11", status: "active", remainingStock: 2 },
  { id: "gone", category: "Groceries & Food", createdAt: "2026-12-12", status: "sold-out", remainingStock: 0 },
];

describe("retention recommendations", () => {
  it("returns nothing personal when the shopper has no history", () => {
    assert.deepEqual(rankForYou(catalog, { viewedCategories: [], purchasedCategories: [] }), []);
  });

  it("ranks purchased categories ahead of viewed ones and skips unsellable items", () => {
    const ranked = rankForYou(catalog, {
      viewedCategories: ["Smartphones", "Groceries & Food"],
      purchasedCategories: ["Smartphones"],
    });
    assert.equal(ranked[0]?.id, "phone");
    assert.ok(ranked.some((product) => product.id === "bread"));
    assert.equal(ranked.some((product) => product.id === "gone"), false);
  });

  it("keeps recently viewed and buy-again in order and only if still sellable", () => {
    assert.deepEqual(
      recentlyViewedProducts(["gone", "bread", "bread", "missing", "phone"], catalog).map((product) => product.id),
      ["bread", "phone"],
    );
    assert.deepEqual(
      buyAgainProducts(["milk", "gone"], catalog).map((product) => product.id),
      ["milk"],
    );
  });
});
