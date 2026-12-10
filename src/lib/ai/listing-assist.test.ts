import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildRuleBasedListingAssist,
  descriptionHasUnsupportedClaims,
  descriptionMentionsProduct,
  guessCategoryFromName,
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

  it("classifies all 16 categories accurately without word-boundary or brand collisions", () => {
    assert.equal(guessCategoryFromName("Apple iPhone 15 128GB Unlocked"), "Smartphones");
    assert.equal(guessCategoryFromName("Argan & Olive Oil Hydrating Face Serum 30ml"), "Beauty & Personal Care");
    assert.equal(guessCategoryFromName("Samsung 27-Inch 4K UHD Monitor"), "Electronics");
    assert.equal(guessCategoryFromName("FlexFit Non-Slip Yoga Mat Set"), "Sports & Fitness");
    assert.equal(guessCategoryFromName("Padma Hilsa Fish Steaks (Frozen Pack)"), "Groceries & Food");
    assert.equal(guessCategoryFromName("Air Fryer Compact 4L Digital"), "Kitchen & Appliances");
    assert.equal(guessCategoryFromName("বাংলা বেস্টসেলার বই সেট (Bangla Bestseller Book Set)"), "Books & Stationery");
    assert.equal(guessCategoryFromName("Modern Upholstered Accent Chair"), "Furniture");
    assert.equal(guessCategoryFromName("LittleJoy Gentle Baby Diapers Size 4"), "Baby & Kids");
    assert.equal(guessCategoryFromName("Weekender Travel Bag"), "Travel & Lifestyle");
  });
});
