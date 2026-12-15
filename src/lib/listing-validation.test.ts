import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shiftMarketDate } from "./expiry.ts";
import { validatePublishableListing } from "./listing-validation.ts";

const image = "https://images.unsplash.com/photo-1";

describe("validatePublishableListing", () => {
  it("accepts a complete food listing", () => {
    const result = validatePublishableListing({
      name: "Pran mango juice",
      description: "One litre carton, surplus stock, best before the printed date.",
      category: "Groceries & Food",
      original_price: 120,
      discounted_price: 95,
      stock: 6,
      stock_unit: "piece",
      expiry_date: shiftMarketDate(10),
      date_type: "use_by",
      image_url: image,
    });
    assert.equal(result.ok, true);
  });

  it("rejects a food listing with no expiry and a steered electronics category", () => {
    const missing = validatePublishableListing({
      name: "Deshi murgir dim",
      description: "Farm eggs packed for clearance shoppers in Dhaka today.",
      category: "Electronics",
      original_price: 180,
      discounted_price: 150,
      stock: 12,
      image_url: image,
    });
    assert.equal(missing.ok, false);

    const confirmed = validatePublishableListing({
      name: "USB cable",
      description: "Spare USB cable, open box, tested to charge a phone.",
      category: "Accessories",
      original_price: 400,
      discounted_price: 250,
      stock: 3,
      image_url: image,
    });
    assert.equal(confirmed.ok, true);
  });

  it("rejects an implausible grocery original price on publish", () => {
    const result = validatePublishableListing({
      name: "Biscuits",
      description: "Sealed biscuit packs, surplus stock, best before printed on the pack.",
      category: "Groceries & Food",
      original_price: 100_000,
      discounted_price: 80_000,
      stock: 4,
      stock_unit: "piece",
      expiry_date: shiftMarketDate(20),
      date_type: "best_before",
      image_url: image,
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, /implausible/i);
  });

  it("rejects zero price, fractional pieces, and remote image hosts", () => {
    const zero = validatePublishableListing({
      name: "Bread loaf",
      description: "Bakery surplus loaf for shoppers who can collect it soon.",
      category: "Groceries & Food",
      original_price: 80,
      discounted_price: 0,
      stock: 4,
      expiry_date: shiftMarketDate(4),
      date_type: "best_before",
      image_url: image,
    });
    assert.equal(zero.ok, false);

    const fraction = validatePublishableListing({
      name: "Cotton shirt",
      description: "Surplus cotton shirt in a regular fit, unworn with tags.",
      category: "Fashion & Clothing",
      original_price: 1200,
      discounted_price: 700,
      stock: 1.5,
      stock_unit: "piece",
      image_url: image,
    });
    assert.equal(fraction.ok, false);

    const remote = validatePublishableListing({
      name: "Cotton shirt",
      description: "Surplus cotton shirt in a regular fit, unworn with tags.",
      category: "Fashion & Clothing",
      original_price: 1200,
      discounted_price: 700,
      stock: 2,
      stock_unit: "piece",
      image_url: "https://evil.example/shirt.jpg",
    });
    assert.equal(remote.ok, false);
  });
});
