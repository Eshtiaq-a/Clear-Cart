import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { suggestZeroWasteRecipes } from "./zero-waste-chef.ts";

describe("Zero-Waste Chef", () => {
  it("suggests recipes grounded only in items the shopper owns", () => {
    const recipes = suggestZeroWasteRecipes([
      { name: "Greek Yogurt 500g", category: "Groceries & Food" },
      { name: "Artisan Brown Bread", category: "Groceries & Food" },
    ]);
    assert.ok(recipes.some((r) => r.id === "yogurt-bread-parfait"));
    assert.ok(recipes.every((r) => r.uses.length > 0));
  });

  it("ignores non-food items and returns nothing for empty food carts", () => {
    assert.deepEqual(
      suggestZeroWasteRecipes([{ name: "Cotton T-Shirt", category: "Fashion & Clothing" }]),
      [],
    );
    assert.deepEqual(suggestZeroWasteRecipes([]), []);
  });
});
