import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeRating, reviewAverage, sanitizeReviewBody } from "./reviews.ts";

describe("reviews", () => {
  it("strips tags and rejects markup, short text, and ratings outside 1–5", () => {
    const clean = sanitizeReviewBody("  Fresh bread arrived today.  ");
    assert.equal(clean.ok && clean.body, "Fresh bread arrived today.");
    assert.equal(sanitizeReviewBody("<b>Fresh bread</b> arrived today.").ok, false);
    assert.equal(sanitizeReviewBody("<script>alert(1)</script>").ok, false);
    assert.equal(sanitizeReviewBody("short").ok, false);
    assert.equal(sanitizeReviewBody("x".repeat(801)).ok, false);
    assert.equal(normalizeRating(5), 5);
    assert.equal(normalizeRating(0), null);
    assert.equal(normalizeRating(3.5), null);
  });

  it("averages only valid ratings", () => {
    assert.deepEqual(reviewAverage([5, 4, 4]), { average: 4.3, count: 3 });
    assert.deepEqual(reviewAverage([]), { average: null, count: 0 });
  });
});
