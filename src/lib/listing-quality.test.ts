import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessListingQuality } from "./listing-quality.ts";

describe("listing quality checklist", () => {
  it("blocks publish when required food expiry is missing", () => {
    const report = assessListingQuality({
      name: "Greek Yogurt",
      description: "Surplus yogurt packs ready for clearance shoppers in Dhaka.",
      category: "Groceries & Food",
      original_price: 200,
      discounted_price: 150,
      stock: 8,
      stock_unit: "piece",
      image_url: "https://example.com/a.jpg",
    });
    assert.equal(report.readyToPublish, false);
    assert.ok(report.items.some((item) => item.id === "expiry" && !item.ok && item.severity === "required"));
  });

  it("marks a complete electronics listing ready without forcing expiry", () => {
    const report = assessListingQuality({
      name: "USB-C Hub",
      description: "Open-box USB-C hub with cable included. Surplus clearance stock.",
      category: "Accessories",
      original_price: 2500,
      discounted_price: 1800,
      stock: 3,
      stock_unit: "piece",
      image_url: "https://example.com/hub.jpg",
      product_condition: "like_new",
    });
    assert.equal(report.readyToPublish, true);
    assert.match(report.summary, /Ready to publish/);
  });

  it("blocks an implausible grocery original price", () => {
    const report = assessListingQuality({
      name: "Biscuits",
      description: "Sealed biscuit packs, surplus stock, best before printed on the pack.",
      category: "Groceries & Food",
      original_price: 100_000,
      discounted_price: 80_000,
      stock: 4,
      stock_unit: "piece",
      expiry_date: "2099-01-01",
      date_type: "best_before",
      image_url: "https://example.com/biscuits.jpg",
    });
    assert.equal(report.readyToPublish, false);
    const price = report.items.find((item) => item.id === "plausible_price");
    assert.equal(price?.ok, false);
    assert.equal(price?.severity, "required");
    assert.match(report.summary, /required checks passed/);
    assert.doesNotMatch(report.summary, /Ready to publish/);
  });

  it("flags invalid selling price above original", () => {
    const report = assessListingQuality({
      name: "Bread",
      description: "Fresh bakery surplus bread for same-day pickup.",
      category: "Groceries & Food",
      original_price: 80,
      discounted_price: 100,
      stock: 4,
      expiry_date: "2099-01-01",
      date_type: "use_by",
    });
    assert.equal(report.readyToPublish, false);
    assert.ok(report.items.some((item) => item.id === "discounted_price" && !item.ok));
  });

  it("flags unsupported certification claims without inventing a score", () => {
    const report = assessListingQuality({
      name: "Miracle Juice",
      description: "Doctor recommended juice that cures fatigue. Organic certified surplus stock for clearance.",
      category: "Groceries & Food",
      original_price: 300,
      discounted_price: 180,
      stock: 6,
      expiry_date: "2099-06-01",
      date_type: "best_before",
      image_url: "https://example.com/juice.jpg",
    });
    assert.equal(report.readyToPublish, false);
    assert.ok(report.items.some((item) => item.id === "unsupported_claims" && !item.ok && item.severity === "required"));
    assert.equal("score" in report, false);
  });

  it("separates required gaps from optional recommendations", () => {
    const report = assessListingQuality({
      name: "AB",
      description: "Too short",
      category: "Not A Real Category",
      original_price: "",
      discounted_price: "",
      stock: "",
    });
    assert.equal(report.readyToPublish, false);
    assert.ok(report.requiredPassed < report.requiredTotal);
    assert.ok(report.items.some((item) => item.severity === "recommended"));
    assert.ok(report.items.every((item) => typeof item.ok === "boolean" && item.detail.length > 0));
  });
});
