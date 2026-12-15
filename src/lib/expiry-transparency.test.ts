import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shiftMarketDate } from "./expiry.ts";
import {
  assessExpiryTransparency,
  getCategoryExpiryPolicy,
  validateExpiryTransparencyFields,
} from "./expiry-transparency.ts";

function dateFromToday(days: number): string {
  return shiftMarketDate(days);
}

describe("getCategoryExpiryPolicy", () => {
  it("requires dated labels for food and personal care", () => {
    assert.equal(getCategoryExpiryPolicy("Groceries & Food").expiryRequiredOnCreate, true);
    assert.equal(getCategoryExpiryPolicy("Beauty & Personal Care").expiryRequiredOnCreate, true);
    assert.equal(getCategoryExpiryPolicy("Electronics").expiryRequiredOnCreate, false);
  });
});

describe("assessExpiryTransparency", () => {
  it("marks sufficient shelf life as fresh", () => {
    const result = assessExpiryTransparency({
      category: "Groceries & Food",
      expiry_date: dateFromToday(20),
      date_type: "use_by",
    });
    assert.equal(result.status, "fresh");
    assert.equal(result.isPurchasable, true);
  });

  it("marks near-labelled dates using category bands", () => {
    const food = assessExpiryTransparency({
      category: "Groceries & Food",
      expiry_date: dateFromToday(2),
      date_type: "use_by",
    });
    assert.equal(food.status, "near_expiry");

    const beauty = assessExpiryTransparency({
      category: "Beauty & Personal Care",
      expiry_date: dateFromToday(10),
      date_type: "best_before",
    });
    assert.equal(beauty.status, "approaching");
  });

  it("blocks unsafe use-by / legacy past dates from purchase", () => {
    const useBy = assessExpiryTransparency({
      category: "Groceries & Food",
      expiry_date: dateFromToday(-1),
      date_type: "use_by",
    });
    assert.equal(useBy.status, "expired");
    assert.equal(useBy.isPurchasable, false);
    assert.equal(useBy.isRescueEligible, false);

    const legacy = assessExpiryTransparency({
      category: "Groceries & Food",
      expiry_date: dateFromToday(-1),
      date_type: null,
    });
    assert.equal(legacy.status, "expired");
    assert.equal(legacy.isPurchasable, false);
  });

  it("does not sell food after a best-before date, and still sells best-before inside the COD window", () => {
    const past = assessExpiryTransparency({
      category: "Beauty & Personal Care",
      expiry_date: dateFromToday(-2),
      date_type: "best_before",
      storage_instructions: "Store cool and dry",
    });
    assert.equal(past.status, "past_best_before");
    assert.equal(past.isPurchasable, false);
    assert.match(past.safetyNote, /not available for purchase/i);

    const tomorrow = assessExpiryTransparency({
      category: "Groceries & Food",
      expiry_date: dateFromToday(1),
      date_type: "best_before",
    });
    assert.equal(tomorrow.isPurchasable, true);

    const useByTomorrow = assessExpiryTransparency({
      category: "Groceries & Food",
      expiry_date: dateFromToday(1),
      date_type: "use_by",
    });
    assert.equal(useByTomorrow.isPurchasable, false);
    assert.equal(useByTomorrow.status, "expired");
  });

  it("identifies missing expiry without inventing dates", () => {
    const result = assessExpiryTransparency({
      category: "Groceries & Food",
      expiry_date: null,
    });
    assert.equal(result.status, "missing_expiry");
    assert.equal(result.missingExpiry, true);
    assert.equal(result.expiryDate, null);
    assert.equal(result.isPurchasable, false);
  });
});

describe("validateExpiryTransparencyFields", () => {
  it("accepts a valid future use-by date", () => {
    const result = validateExpiryTransparencyFields({
      category: "Groceries & Food",
      expiry_date: dateFromToday(5),
      date_type: "use_by",
      storage_instructions: "Keep refrigerated",
      product_condition: "good",
    });
    assert.equal(result.ok, true);
  });

  it("rejects invalid dates", () => {
    const result = validateExpiryTransparencyFields({
      category: "Groceries & Food",
      expiry_date: "not-a-date",
      date_type: "use_by",
    });
    assert.equal(result.ok, false);
  });

  it("rejects manufacturing date after expiry", () => {
    const result = validateExpiryTransparencyFields({
      category: "Groceries & Food",
      expiry_date: dateFromToday(3),
      manufacturing_date: dateFromToday(5),
      date_type: "use_by",
    });
    assert.equal(result.ok, false);
  });

  it("requires expiry for food categories on create", () => {
    const result = validateExpiryTransparencyFields({
      category: "Groceries & Food",
      expiry_date: null,
      requireExpiry: true,
    });
    assert.equal(result.ok, false);
  });

  it("rejects past use-by updates", () => {
    const result = validateExpiryTransparencyFields({
      category: "Groceries & Food",
      expiry_date: dateFromToday(-1),
      date_type: "use_by",
    });
    assert.equal(result.ok, false);
  });
});
