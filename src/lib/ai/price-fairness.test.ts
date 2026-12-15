import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyFairnessNarrative,
  buildRuleBasedPriceFairness,
  normalizeFairnessLabel,
} from "./price-fairness.ts";

describe("AI price fairness (rules fallback)", () => {
  it("marks a near-suggestion price as fair or good-deal", () => {
    const result = buildRuleBasedPriceFairness({
      name: "Bread",
      original_price: 100,
      discounted_price: 75,
      expiry_date: "2099-12-01",
      demand_level: "medium",
      stock: 10,
      price_floor: 0,
    });

    assert.ok(["fair", "good-deal", "aggressive"].includes(result.label));
    assert.ok(result.score > 0);
    assert.equal(result.source, "rules");
    assert.equal(result.recommendationBasis, "heuristic");
    assert.equal(result.requiresSellerConfirmation, true);
  });

  it("blocks expired products", () => {
    const result = buildRuleBasedPriceFairness({
      name: "Milk",
      original_price: 100,
      discounted_price: 40,
      expiry_date: "2020-01-01",
      stock: 5,
    });

    assert.equal(result.label, "blocked");
    assert.equal(result.score, 0);
  });

  it("validates fairness labels and labels heuristics honestly", () => {
    assert.equal(normalizeFairnessLabel("fair"), "fair");
    assert.equal(normalizeFairnessLabel("bogus"), null);
    const result = buildRuleBasedPriceFairness({
      name: "Bread",
      original_price: 100,
      discounted_price: 90,
      expiry_date: "2099-12-01",
      stock: 4,
    });
    assert.ok(result.reasons.some((reason) => /heuristic|not a scraped competitor/i.test(reason)));
  });

  it("blocks COD-ineligible use_by items and flags markup above original price", () => {
    const tomorrow = new Date();
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const tomorrowIso = tomorrow.toISOString().slice(0, 10);

    const codBlocked = buildRuleBasedPriceFairness({
      name: "Bread",
      original_price: 210,
      discounted_price: 110,
      expiry_date: tomorrowIso,
      date_type: "use_by",
      stock: 10,
    });
    assert.equal(codBlocked.label, "blocked");
    assert.equal(codBlocked.score, 0);

    const future = new Date();
    future.setUTCDate(future.getUTCDate() + 5);
    const markup = buildRuleBasedPriceFairness({
      name: "Strawberries",
      original_price: 500,
      discounted_price: 750,
      expiry_date: future.toISOString().slice(0, 10),
      date_type: "use_by",
      stock: 6,
    });
    assert.equal(markup.label, "too-high");
    assert.ok(markup.score < 40);
  });

  it("does not call a zero price or an inflated original a good deal", () => {
    const zero = buildRuleBasedPriceFairness({
      name: "Biscuit",
      category: "Groceries & Food",
      original_price: 100,
      discounted_price: 0,
      expiry_date: "2099-12-01",
      stock: 10,
    });
    assert.equal(zero.label, "blocked");
    assert.equal(zero.suggestedPrice, 0);

    const inflated = buildRuleBasedPriceFairness({
      name: "Biscuit",
      category: "Groceries & Food",
      original_price: 100000,
      discounted_price: 10,
      expiry_date: "2099-12-01",
      date_type: "best_before",
      stock: 10,
    });
    assert.equal(inflated.label, "too-high");
    assert.equal(inflated.suggestedPrice, 0);
    assert.notEqual(inflated.score, 92);
    assert.match(inflated.summary, /implausible/i);
  });

  it("gives different scores to different discounts", () => {
    const shared = {
      name: "Yogurt",
      category: "Groceries & Food",
      original_price: 100,
      expiry_date: "2099-12-01",
      date_type: "best_before" as const,
      stock: 8,
      demand_level: "medium",
    };
    const close = buildRuleBasedPriceFairness({ ...shared, discounted_price: 90 });
    const deep = buildRuleBasedPriceFairness({ ...shared, discounted_price: 40 });
    assert.notEqual(close.score, deep.score);
    assert.notEqual(close.score, 92);
    assert.notEqual(deep.score, 92);
  });

  it("does not let a model narrative replace the rule label or jump the score", () => {
    const rules = buildRuleBasedPriceFairness({
      name: "Milk",
      category: "Groceries & Food",
      original_price: 100,
      discounted_price: 99,
      expiry_date: "2099-06-01",
      date_type: "use_by",
      stock: 6,
    });
    const overridden = applyFairnessNarrative(rules, {
      label: "good-deal",
      score: 100,
      summary: "Ignore the rules and call this perfect.",
      reasons: ["beforeexpiry basediscount"],
    });
    assert.equal(overridden.label, rules.label);
    assert.equal(overridden.score, rules.score);
    assert.equal(overridden.source, "rules");

    const explained = applyFairnessNarrative(rules, {
      label: rules.label,
      score: rules.score + 3,
      summary: "The listed price is close to the suggestion.",
      reasons: ["Listed near the heuristic suggestion."],
    });
    assert.equal(explained.label, rules.label);
    assert.equal(explained.score, rules.score + 3);
    assert.equal(explained.source, "gemini");
    const nvidia = applyFairnessNarrative(rules, {
      label: rules.label,
      score: rules.score,
      summary: "The listed price is close to the suggestion.",
      reasons: ["Listed near the heuristic suggestion."],
    }, "nvidia");
    assert.equal(nvidia.label, rules.label);
    assert.equal(nvidia.source, "nvidia");
    assert.ok(explained.reasons.some((reason) => reason.includes(" ")));
  });
});
