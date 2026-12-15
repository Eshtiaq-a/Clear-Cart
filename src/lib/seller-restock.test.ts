import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeRestockedAmount } from "./seller-restock.ts";

describe("seller restock / add more to existing listing", () => {
  it("adds whole pieces and fractional kg accurately onto existing stock", () => {
    const pieces = computeRestockedAmount({
      currentStock: 4,
      addStock: 6,
      stockUnit: "piece",
    });
    assert.equal(pieces.ok, true);
    if (pieces.ok) {
      assert.equal(pieces.previousStock, 4);
      assert.equal(pieces.added, 6);
      assert.equal(pieces.nextStock, 10);
    }

    const mangosKg = computeRestockedAmount({
      currentStock: 1.25,
      addStock: 3.5,
      stockUnit: "kg",
    });
    assert.equal(mangosKg.ok, true);
    if (mangosKg.ok) {
      assert.equal(mangosKg.nextStock, 4.75);
    }
  });

  it("allows restocking a sold-out (0 stock) listing back into active inventory", () => {
    const revived = computeRestockedAmount({
      currentStock: 0,
      addStock: 8,
      stockUnit: "piece",
    });
    assert.equal(revived.ok, true);
    if (revived.ok) {
      assert.equal(revived.nextStock, 8);
    }
  });

  it("rejects zero, negative, fractional pieces, and excessive restock quantities", () => {
    assert.equal(
      computeRestockedAmount({ currentStock: 2, addStock: 0, stockUnit: "piece" }).ok,
      false,
    );
    assert.equal(
      computeRestockedAmount({ currentStock: 2, addStock: -3, stockUnit: "kg" }).ok,
      false,
    );
    assert.equal(
      computeRestockedAmount({ currentStock: 2, addStock: 1.5, stockUnit: "piece" }).ok,
      false,
    );
    assert.equal(
      computeRestockedAmount({ currentStock: 2, addStock: 25_000, stockUnit: "piece" }).ok,
      false,
    );
  });
});
