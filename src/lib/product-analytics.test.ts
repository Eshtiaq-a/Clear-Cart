import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyProductAnalytics, normalizeAnalyticsRange } from "./product-analytics.ts";

describe("product analytics helpers", () => {
  it("normalizes range values", () => {
    assert.equal(normalizeAnalyticsRange("7"), 7);
    assert.equal(normalizeAnalyticsRange(90), 90);
    assert.equal(normalizeAnalyticsRange("x"), 30);
  });

  it("builds an empty analytics payload", () => {
    const result = emptyProductAnalytics({
      id: "p1",
      name: "orange",
      category: "Groceries & Food",
      image_url: "",
    }, 7, "hint");
    assert.equal(result.unique_visitors, 0);
    assert.equal(result.revenue, 0);
    assert.equal(result.hint, "hint");
    assert.equal(result.product.name, "orange");
  });
});
