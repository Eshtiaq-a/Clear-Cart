import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildRuleBasedListingAssist } from "./listing-assist.ts";

describe("AI listing assist (rules fallback)", () => {
  it("builds a clearance description and category guess", () => {
    const result = buildRuleBasedListingAssist({
      name: "Greek Yogurt 500g",
      original_price: 450,
      stock: 8,
      stock_unit: "piece",
      expiry_date: "2099-01-15",
    });

    assert.equal(result.source, "rules");
    assert.match(result.description, /Greek Yogurt 500g/);
    assert.equal(result.suggested_category, "Groceries & Food");
    assert.ok(result.listing_tips.length >= 2);
  });

  it("flags missing expiry and empty stock", () => {
    const result = buildRuleBasedListingAssist({
      name: "Shirt",
      stock: 0,
    });

    assert.ok(result.quality_flags.some((flag) => /expiry/i.test(flag)));
    assert.ok(result.quality_flags.some((flag) => /stock/i.test(flag)));
  });
});
