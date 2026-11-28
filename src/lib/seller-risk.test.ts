import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessSellerInventory, assessSellerProductRisk } from "./seller-risk.ts";

describe("seller risk", () => {
  it("flags near-expiry high-stock products as at risk", () => {
    const tomorrow = new Date();
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const expiry = tomorrow.toISOString().slice(0, 10);

    const assessment = assessSellerProductRisk({
      id: "p1",
      name: "Yogurt",
      original_price: 500,
      stock: 25,
      expiry_date: expiry,
      demand_level: "low",
      price_floor: 100,
    });

    assert.equal(assessment.isAtRisk, true);
    assert.ok(["critical", "high"].includes(assessment.urgencyLevel));
    assert.ok(assessment.riskScore >= 60);
  });

  it("summarizes inventory risk counts", () => {
    const inTwoDays = new Date();
    inTwoDays.setUTCDate(inTwoDays.getUTCDate() + 2);
    const far = new Date();
    far.setUTCDate(far.getUTCDate() + 40);

    const summary = assessSellerInventory([
      {
        id: "a",
        name: "Bread",
        original_price: 200,
        stock: 30,
        expiry_date: inTwoDays.toISOString().slice(0, 10),
        demand_level: "low",
        price_floor: 50,
      },
      {
        id: "b",
        name: "Jacket",
        original_price: 3000,
        stock: 2,
        expiry_date: far.toISOString().slice(0, 10),
        demand_level: "high",
        price_floor: 1000,
      },
    ]);

    assert.ok(summary.atRiskCount >= 1);
    assert.equal(summary.assessments[0].productId, "a");
  });
});
