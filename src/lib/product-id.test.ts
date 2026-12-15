import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isInvalidUuidError, isProductUuid } from "./product-id.ts";

describe("product ids", () => {
  it("accepts a uuid and rejects route words and integers", () => {
    assert.equal(isProductUuid("550e8400-e29b-41d4-a716-446655440000"), true);
    assert.equal(isProductUuid("price-fairness"), false);
    assert.equal(isProductUuid("1"), false);
    assert.equal(isProductUuid("LC-001"), false);
  });

  it("recognizes the Postgres uuid cast error", () => {
    assert.equal(isInvalidUuidError({ code: "22P02", message: "invalid input syntax for type uuid" }), true);
    assert.equal(isInvalidUuidError({ message: "column does not exist" }), false);
  });
});
