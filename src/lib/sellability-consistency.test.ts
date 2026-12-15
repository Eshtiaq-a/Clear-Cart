import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { marketToday } from "./expiry.ts";
import { assessExpiryTransparency } from "./expiry-transparency.ts";
import { assessListingQuality } from "./listing-quality.ts";
import { computeSuggestedPrice } from "./pricing.ts";
import { assessRescueProduct } from "./smart-rescue.ts";
import { assessSellerProductRisk } from "./seller-risk.ts";

/**
 * One input must get the same sell / block answer from every module.
 * SQL `listing_is_sellable` and `place_cod_order` in migrations/014 implement
 * the same cases. Dates are Asia/Dhaka calendar dates.
 */
const cases = [
  {
    name: "past best-before food",
    input: { category: "Groceries & Food", date_type: "best_before" as const, dayOffset: -3 },
    sellable: false,
  },
  {
    name: "best-before tomorrow",
    input: { category: "Groceries & Food", date_type: "best_before" as const, dayOffset: 1 },
    sellable: true,
  },
  {
    name: "use-by tomorrow",
    input: { category: "Groceries & Food", date_type: "use_by" as const, dayOffset: 1 },
    sellable: false,
  },
  {
    name: "use-by yesterday",
    input: { category: "Groceries & Food", date_type: "use_by" as const, dayOffset: -1 },
    sellable: false,
  },
  {
    name: "phone with a placeholder best-before",
    input: { category: "Smartphones", date_type: "best_before" as const, dayOffset: 700, productName: "Samsung Galaxy A15" },
    sellable: true,
    ignoreExpiryDiscount: true,
  },
];

function iso(days: number): string {
  const date = marketToday();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe("cross-module sellability", () => {
  for (const item of cases) {
    it(item.name, () => {
      const expiry = iso(item.input.dayOffset);
      const productName = item.input.productName || "Pran Mango Juice";
      const transparency = assessExpiryTransparency({
        name: productName,
        category: item.input.category,
        expiry_date: expiry,
        date_type: item.input.date_type,
      });
      const pricing = computeSuggestedPrice({
        name: productName,
        category: item.input.category,
        original_price: 100,
        expiry_date: expiry,
        date_type: item.input.date_type,
        stock: 10,
        demand_level: "medium",
      });
      const rescue = assessRescueProduct({
        id: "p",
        name: productName,
        category: item.input.category,
        original_price: 100,
        discounted_price: 80,
        stock: 10,
        expiry_date: expiry,
        date_type: item.input.date_type,
      });
      const risk = assessSellerProductRisk({
        id: "p",
        name: productName,
        category: item.input.category,
        original_price: 100,
        stock: 10,
        expiry_date: expiry,
        date_type: item.input.date_type,
      });
      const quality = assessListingQuality({
        name: productName,
        description: "Clearance stock with an honest description for shoppers.",
        category: item.input.category,
        original_price: 100,
        discounted_price: 80,
        stock: 10,
        expiry_date: expiry,
        date_type: item.input.date_type,
        image_url: "https://images.unsplash.com/photo-1",
      });

      assert.equal(transparency.isPurchasable, item.sellable);
      assert.equal(pricing.blocked, !item.sellable);
      if (!item.sellable) {
        assert.equal(pricing.suggestedPrice, 0);
        assert.equal(rescue.eligibility, "expired");
        assert.equal(rescue.suggestedPrice, 0);
        assert.equal(rescue.canApplyDiscount, false);
        assert.equal(quality.readyToPublish, false);
      } else {
        assert.ok(pricing.suggestedPrice > 0);
        assert.notEqual(rescue.eligibility, "expired");
      }
      assert.equal(risk.blocked, !item.sellable);
      if (item.ignoreExpiryDiscount) {
        assert.equal(pricing.reasons.some((reason) => /days to expiry/i.test(reason)), false);
      }
    });
  }

  it("treats 20:00 UTC as the next Dhaka calendar day", () => {
    const eveningUtc = new Date("2026-12-15T20:00:00.000Z");
    assert.equal(marketToday(eveningUtc).toISOString().slice(0, 10), "2026-12-16");
    const result = assessExpiryTransparency({
      category: "Groceries & Food",
      expiry_date: "2026-12-15",
      date_type: "best_before",
    }, eveningUtc);
    assert.equal(result.daysRemaining, -1);
    assert.equal(result.isPurchasable, false);
  });

  it("does not let an electronics category drop expiry for a food name", () => {
    const result = assessExpiryTransparency({
      name: "Deshi murgir dim",
      category: "Electronics",
      expiry_date: null,
      date_type: null,
    });
    assert.equal(result.isPurchasable, false);
    assert.equal(result.missingExpiry, true);
  });
});
