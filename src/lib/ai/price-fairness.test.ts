import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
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
    assert.equal(markup.score, 0);
  });
});
