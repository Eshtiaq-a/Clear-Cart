import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildRuleBasedListingAssist,
  descriptionHasUnsupportedClaims,
  descriptionMentionsProduct,
  sanitizeListingAssistResult,
} from "./listing-assist.ts";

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

  it("classifies MacBook as laptops and avoids food-expiry wording", () => {
    const result = buildRuleBasedListingAssist({
      name: "MacBook Air M5",
      original_price: 120000,
      stock: 2,
      stock_unit: "piece",
    });

    assert.equal(result.suggested_category, "Laptops & Computers");
    assert.match(result.description, /MacBook Air M5/);
    assert.doesNotMatch(result.description, /near-expiry stock rescued/);
  });

  it("flags missing end date and empty stock", () => {
    const result = buildRuleBasedListingAssist({
      name: "Shirt",
      stock: 0,
    });

    assert.ok(result.quality_flags.some((flag) => /date/i.test(flag)));
    assert.ok(result.quality_flags.some((flag) => /stock/i.test(flag)));
  });

  it("rejects ungrounded or claim-inventing Gemini drafts", () => {
    assert.equal(descriptionMentionsProduct("Fresh dairy deal today", "Greek Yogurt 500g"), false);
    assert.equal(descriptionMentionsProduct("Greek Yogurt 500g clearance deal", "Greek Yogurt 500g"), true);
    assert.equal(
      descriptionHasUnsupportedClaims("FDA-approved miracle yogurt", "Greek Yogurt"),
      true,
    );
    assert.equal(
      sanitizeListingAssistResult(
        { name: "Greek Yogurt 500g" },
        {
          description: "FDA-approved miracle yogurt with secret ingredients:",
          suggested_category: "Groceries & Food",
          demand_level: "medium",
          listing_tips: [],
          quality_flags: [],
        },
      ),
      null,
    );
  });
});
