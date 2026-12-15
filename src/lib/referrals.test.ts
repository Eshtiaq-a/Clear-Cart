import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canClaimReferral, normalizeReferralCode, referralSignupPath } from "./referrals.ts";

describe("referrals", () => {
  it("accepts an 8-character code and rejects ambiguous characters", () => {
    assert.equal(normalizeReferralCode(" ab23cd4e "), "AB23CD4E");
    assert.equal(normalizeReferralCode("ab23cd4ef"), null);
    assert.equal(normalizeReferralCode("AB23CD4O"), null);
    assert.equal(referralSignupPath("ab23cd4e"), "/signup?ref=AB23CD4E");
  });

  it("blocks self-referral and a second claim, and records a valid one", () => {
    assert.deepEqual(canClaimReferral({ code: "AB23CD4E", ownCode: "AB23CD4E", alreadyClaimed: false }), {
      ok: false,
      reason: "self",
    });
    assert.deepEqual(canClaimReferral({ code: "AB23CD4E", ownCode: "ZZ22YY33", alreadyClaimed: true }), {
      ok: false,
      reason: "already",
    });
    assert.deepEqual(canClaimReferral({ code: null, ownCode: null, alreadyClaimed: false }), {
      ok: false,
      reason: "invalid",
    });
    assert.deepEqual(canClaimReferral({ code: "AB23CD4E", ownCode: "ZZ22YY33", alreadyClaimed: false }), { ok: true });
  });
});
