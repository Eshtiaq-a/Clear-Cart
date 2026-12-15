import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAiCacheKey,
  clearAiResponseCache,
  withAiResponseCache,
} from "./response-cache.ts";

describe("AI deterministic response cache", () => {
  it("normalizes whitespace and key order into identical hashes on the same Dhaka day", () => {
    const day = new Date("2026-12-15T06:00:00.000Z");
    const keyA = buildAiCacheKey("price-fairness", { name: "  Greek Yogurt ", original_price: 200, stock: 5 }, day);
    const keyB = buildAiCacheKey("price-fairness", { stock: 5, original_price: 200, name: "Greek Yogurt" }, day);
    assert.equal(keyA, keyB);
  });

  it("rotates keys automatically when the Asia/Dhaka calendar day advances", () => {
    const day1 = new Date("2026-12-15T10:00:00.000Z");
    const day2 = new Date("2026-12-16T10:00:00.000Z");
    assert.notEqual(
      buildAiCacheKey("price-fairness", { name: "Milk" }, day1),
      buildAiCacheKey("price-fairness", { name: "Milk" }, day2),
    );
  });

  it("memoizes expensive model calls and expires entries cleanly", async () => {
    clearAiResponseCache();
    let calls = 0;
    const now = new Date("2026-12-15T10:00:00.000Z");

    const first = await withAiResponseCache({
      namespace: "listing-assist:nvidia",
      payload: { name: "Artisan Bread", stock: 8 },
      now,
      ttlMs: 5_000,
      compute: async () => {
        calls += 1;
        return { suggestedCategory: "Groceries & Food", calls };
      },
    });
    assert.equal(first.cached, false);
    assert.equal(calls, 1);

    const second = await withAiResponseCache({
      namespace: "listing-assist:nvidia",
      payload: { stock: 8, name: " Artisan Bread " },
      now: new Date("2026-12-15T10:00:02.000Z"),
      ttlMs: 5_000,
      compute: async () => {
        calls += 1;
        return { suggestedCategory: "Groceries & Food", calls };
      },
    });
    assert.equal(second.cached, true);
    assert.equal(calls, 1);
    assert.equal(second.value.calls, 1);

    const expired = await withAiResponseCache({
      namespace: "listing-assist:nvidia",
      payload: { name: "Artisan Bread", stock: 8 },
      now: new Date("2026-12-15T10:00:10.000Z"),
      ttlMs: 5_000,
      compute: async () => {
        calls += 1;
        return { suggestedCategory: "Groceries & Food", calls };
      },
    });
    assert.equal(expired.cached, false);
    assert.equal(calls, 2);
  });
});
