import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scoreSearchMatch, textMatchesQuery } from "./search-text.ts";

describe("search text", () => {
  it("matches Banglish, Bangla script, and common typos", () => {
    assert.equal(textMatchesQuery("chal", "Miniket Rice 5kg"), true);
    assert.equal(textMatchesQuery("চাল", "Miniket Rice 5kg"), true);
    assert.equal(textMatchesQuery("দই", "Premium Greek Yogurt"), true);
    assert.equal(textMatchesQuery("পাউরুটি", "Artisan Brown Bread"), true);
    assert.equal(textMatchesQuery("biskut", "Digestive Cookies Pack"), true);
    assert.equal(textMatchesQuery("strawberies", "Organic Fresh Strawberries"), true);
  });

  it("ranks hybrid natural-language intent queries above weaker matches", () => {
    assert.equal(textMatchesQuery("cheap breakfast deal", "Premium Greek Yogurt Breakfast Cup"), true);
    const yogurtScore = scoreSearchMatch("দই সকালের নাস্তা", "Premium Greek Yogurt Groceries & Food");
    const laptopScore = scoreSearchMatch("দই সকালের নাস্তা", "Business Laptop 14 inch Electronics");
    assert.ok(yogurtScore > 0.5);
    assert.equal(laptopScore, 0);
  });

  it("does not match an unrelated query", () => {
    assert.equal(textMatchesQuery("refrigerator", "Organic Fresh Strawberries"), false);
  });
});
