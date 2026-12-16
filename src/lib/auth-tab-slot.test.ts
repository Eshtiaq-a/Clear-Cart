import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cookieNameForAuthSlot,
  normalizeAuthSlot,
  pickNextExtraSlot,
  withAuthSlotQuery,
} from "./auth-tab-slot.ts";

describe("multi-tab auth slot isolation", () => {
  it("normalizes valid tab slots and defaults unknown values safely", () => {
    assert.equal(normalizeAuthSlot(null), "default");
    assert.equal(normalizeAuthSlot("SLOT2"), "slot2");
    assert.equal(normalizeAuthSlot("slot5"), "slot5");
    assert.equal(normalizeAuthSlot("evil-cookie"), "default");
    assert.equal(cookieNameForAuthSlot("default"), undefined);
    assert.equal(cookieNameForAuthSlot("slot2"), "sb-cc-auth-slot2");
  });

  it("propagates ?acct=slotN on internal routes without touching external or default paths", () => {
    assert.equal(withAuthSlotQuery("/seller", "default"), "/seller");
    assert.equal(withAuthSlotQuery("/seller?acct=slot2", "default"), "/seller");
    assert.equal(withAuthSlotQuery("/seller", "slot2"), "/seller?acct=slot2");
    assert.equal(
      withAuthSlotQuery("/admin/users?role=seller#top", "slot3"),
      "/admin/users?role=seller&acct=slot3#top",
    );
  });

  it("allocates a clean slot that avoids active peer tabs and existing slot cookies", () => {
    const picked = pickNextExtraSlot({
      currentSlot: "default",
      activePeerSlots: new Set(["slot1"]),
      cookieNames: ["sb-cc-auth-slot2.0"],
    });
    assert.equal(picked, "slot3");
  });
});
