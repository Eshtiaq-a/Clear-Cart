import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatStockAmount,
  formatStockAvailability,
  isValidStockQuantity,
} from "./stock-unit.ts";

describe("stock unit helpers", () => {
  it("formats piece and kg amounts", () => {
    assert.equal(formatStockAmount(1, "piece"), "1 piece");
    assert.equal(formatStockAmount(8, "piece"), "8 pieces");
    assert.equal(formatStockAmount(2.5, "kg"), "2.5 kg");
  });

  it("validates stock by unit", () => {
    assert.equal(isValidStockQuantity(3, "piece"), true);
    assert.equal(isValidStockQuantity(3.2, "piece"), false);
    assert.equal(isValidStockQuantity(1.25, "kg"), true);
    assert.equal(isValidStockQuantity(-1, "kg"), false);
  });

  it("builds availability labels", () => {
    assert.equal(formatStockAvailability(0, "kg"), "Sold out");
    assert.equal(formatStockAvailability(1.5, "kg"), "Only 1.5 kg left");
    assert.equal(formatStockAvailability(12, "piece"), "12 pieces available");
  });
});
