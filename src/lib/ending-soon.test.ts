import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  endingSoonDeadline,
  formatEndingSoonRemaining,
  labelledDayEndUtc,
  selectEndingSoon,
  sellByDeadlineUtc,
} from "./ending-soon.ts";

const noonDhaka = new Date("2026-12-15T06:00:00.000Z");

describe("ending soon", () => {
  it("ends a labelled date at midnight Asia/Dhaka", () => {
    const end = labelledDayEndUtc("2026-12-16");
    assert.equal(end?.toISOString(), "2026-12-16T18:00:00.000Z");
  });

  it("keeps best-before items inside 48 hours and drops expired or distant dates", () => {
    const items = selectEndingSoon([
      { id: "today", name: "Milk", category: "Groceries & Food", expiryDate: "2026-12-15", dateType: "best_before", stock: 2 },
      { id: "tomorrow", name: "Bread", category: "Groceries & Food", expiryDate: "2026-12-16", dateType: "best_before", stock: 2 },
      { id: "use-by-tomorrow", name: "Yogurt", category: "Groceries & Food", expiryDate: "2026-12-16", dateType: "use_by", stock: 2 },
      { id: "past", name: "Juice", category: "Groceries & Food", expiryDate: "2026-12-14", dateType: "best_before", stock: 2 },
      { id: "later", name: "Rice", category: "Groceries & Food", expiryDate: "2026-12-20", dateType: "best_before", stock: 4 },
      { id: "phone", name: "Phone", category: "Smartphones", expiryDate: "2026-12-15", dateType: "best_before", stock: 1 },
      { id: "empty", name: "Biscuits", category: "Groceries & Food", expiryDate: "2026-12-15", dateType: "best_before", stock: 0 },
    ], noonDhaka);

    assert.deepEqual(items.map((entry) => entry.item.id), ["today", "tomorrow"]);
    assert.ok(items.every((entry) => entry.remainingMs > 0 && entry.remainingMs <= 48 * 60 * 60 * 1000));
    assert.match(items[0].label, /left/);
  });

  it("closes best-before at the next Dhaka midnight, not UTC midnight", () => {
    const end = sellByDeadlineUtc("2026-12-18", "best_before");
    assert.equal(end?.toISOString(), "2026-12-18T18:00:00.000Z");
    assert.equal(new Date("2026-12-19T00:00:00+06:00").toISOString(), end?.toISOString());

    const eveningDhaka = new Date("2026-12-18T12:00:00.000Z");
    const stillOpen = selectEndingSoon([
      { id: "milk", name: "Milk", category: "Groceries & Food", expiryDate: "2026-12-18", dateType: "best_before", stock: 1 },
    ], eveningDhaka);
    assert.equal(stillOpen.length, 1);
    assert.equal(stillOpen[0]?.remainingMs, 6 * 60 * 60 * 1000);
    assert.equal(stillOpen[0]?.endsAt, "2026-12-18T18:00:00.000Z");

    const lastSecond = new Date("2026-12-18T17:59:59.000Z");
    assert.equal(lastSecond.toISOString(), new Date("2026-12-18T23:59:59+06:00").toISOString());
    assert.equal(selectEndingSoon([
      { id: "milk", name: "Milk", category: "Groceries & Food", expiryDate: "2026-12-18", dateType: "best_before", stock: 1 },
    ], lastSecond).length, 1);

    const nextMidnight = new Date("2026-12-18T18:00:00.000Z");
    assert.equal(selectEndingSoon([
      { id: "milk", name: "Milk", category: "Groceries & Food", expiryDate: "2026-12-18", dateType: "best_before", stock: 1 },
    ], nextMidnight).length, 0);
  });

  it("closes use-by when the two-day delivery lead runs out, not at the labelled midnight", () => {
    const end = sellByDeadlineUtc("2026-12-18", "use_by");
    assert.equal(end?.toISOString(), "2026-12-16T18:00:00.000Z");
    assert.equal(new Date("2026-12-17T00:00:00+06:00").toISOString(), end?.toISOString());

    const stillTwoDays = new Date("2026-12-16T12:00:00.000Z");
    const open = selectEndingSoon([
      { id: "yogurt", name: "Yogurt", category: "Groceries & Food", expiryDate: "2026-12-18", dateType: "use_by", stock: 2 },
    ], stillTwoDays);
    assert.equal(open.length, 1);
    assert.equal(open[0]?.remainingMs, 6 * 60 * 60 * 1000);

    const leadElapsed = new Date("2026-12-16T18:00:00.000Z");
    assert.equal(selectEndingSoon([
      { id: "yogurt", name: "Yogurt", category: "Groceries & Food", expiryDate: "2026-12-18", dateType: "use_by", stock: 2 },
    ], leadElapsed).length, 0);
  });

  it("does not invent a duration outside the window", () => {
    assert.equal(formatEndingSoonRemaining(0), null);
    assert.equal(formatEndingSoonRemaining(-1), null);
    assert.equal(formatEndingSoonRemaining(49 * 60 * 60 * 1000), null);
    assert.equal(endingSoonDeadline("2026-12-14", noonDhaka), null);
  });
});
