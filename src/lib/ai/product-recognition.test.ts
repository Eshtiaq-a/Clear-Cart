import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildRuleBasedProductRecognition,
  recognitionLooksUncertain,
  sanitizeRecognitionNotes,
  suggestCategoryOnly,
} from "./product-recognition.ts";

describe("product recognition rules fallback", () => {
  it("guesses category from text without inventing visual claims", () => {
    const result = buildRuleBasedProductRecognition({
      name: "Fresh Mango Box",
    });
    assert.equal(result.source, "rules");
    assert.equal(result.suggested_category, "Groceries & Food");
    assert.equal(result.visible_characteristics.length, 0);
    assert.ok(result.image_quality_warnings.some((item) => /no product image/i.test(item)));
    assert.ok(result.confidence_notes.some((item) => /never invents expiry/i.test(item)));
  });

  it("keeps suggestions inside the existing taxonomy", () => {
    assert.equal(suggestCategoryOnly("MacBook Pro 14"), "Laptops & Computers");
    assert.equal(suggestCategoryOnly("Running shoes"), "Shoes");
  });

  it("strips invented expiry and food-safety claims from model notes", () => {
    const cleaned = sanitizeRecognitionNotes([
      "Blue carton visible",
      "Expires 12/2027",
      "Looks safe to eat",
      "Best before next week",
    ], 6);
    assert.deepEqual(cleaned, ["Blue carton visible"]);
  });

  it("treats unrelated images as not a product", () => {
    assert.equal(recognitionLooksUncertain({
      not_a_product: true,
      suggested_name: "Home decor",
    }), true);
    assert.equal(recognitionLooksUncertain({
      suggested_name: null,
      confidence_notes: ["This does not look like a product"],
    }), true);
    assert.equal(recognitionLooksUncertain({
      suggested_name: "Mango juice carton",
      confidence_notes: ["Label is partly readable"],
    }), false);
  });
});
