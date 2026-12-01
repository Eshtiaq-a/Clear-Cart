import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { enumerateUtcDays, resolveAdminDateRange } from "./admin-range.ts";

describe("admin date range", () => {
  it("resolves last 7 days inclusively", () => {
    const now = new Date("2026-12-01T12:00:00.000Z");
    const range = resolveAdminDateRange({ range: "7d", now });
    assert.equal(range.from.toISOString().slice(0, 10), "2026-11-25");
    assert.equal(enumerateUtcDays(range.from, range.to).length, 7);
  });

  it("supports custom ranges", () => {
    const range = resolveAdminDateRange({
      range: "custom",
      from: "2026-11-01",
      to: "2026-11-03",
    });
    assert.equal(range.key, "custom");
    assert.equal(enumerateUtcDays(range.from, range.to).length, 3);
  });
});
