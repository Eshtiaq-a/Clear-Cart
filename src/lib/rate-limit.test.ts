import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rateLimit } from "./rate-limit.ts";

describe("rateLimit", () => {
  it("allows a burst and then blocks until the window resets", () => {
    const key = `test-${Date.now()}`;
    assert.equal(rateLimit(key, 2, 1_000, 1_000).ok, true);
    assert.equal(rateLimit(key, 2, 1_000, 1_100).ok, true);
    const blocked = rateLimit(key, 2, 1_000, 1_200);
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.ok(blocked.retryAfterSec >= 1);
    assert.equal(rateLimit(key, 2, 1_000, 2_100).ok, true);
  });
});
