import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DELIVERY_LEAD_DAYS,
  daysUntilExpiry,
  expiresBeforeDelivery,
  formatCountdownLabel,
  isExpired,
} from "./expiry.ts";

describe("expiry helpers", () => {
  const from = new Date(Date.UTC(2026, 10, 28)); // 28 Nov 2026

  it("computes days until expiry", () => {
    assert.equal(daysUntilExpiry("2026-11-28", from), 0);
    assert.equal(daysUntilExpiry("2026-11-30", from), 2);
    assert.equal(daysUntilExpiry("2026-11-27", from), -1);
  });

  it("detects expired and delivery-unsafe items", () => {
    assert.equal(isExpired("2026-11-27", from), true);
    assert.equal(isExpired("2026-11-28", from), false);
    assert.equal(expiresBeforeDelivery("2026-11-29", DELIVERY_LEAD_DAYS, from), true);
    assert.equal(expiresBeforeDelivery("2026-11-30", DELIVERY_LEAD_DAYS, from), false);
  });

  it("formats countdown labels", () => {
    assert.equal(formatCountdownLabel(-1), "Expired");
    assert.equal(formatCountdownLabel(0), "Expires today");
    assert.equal(formatCountdownLabel(1), "1 day left");
    assert.equal(formatCountdownLabel(4), "4 days left");
    assert.equal(formatCountdownLabel(10), null);
  });
});
