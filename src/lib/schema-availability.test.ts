import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isMissingSchema } from "./schema-availability.ts";

describe("schema availability", () => {
  it("recognises a migration that has not been applied", () => {
    assert.equal(isMissingSchema({ code: "PGRST205", message: "Could not find the table public.seller_follows" }), true);
    assert.equal(isMissingSchema({ code: "42703", message: "column referral_code does not exist" }), true);
    assert.equal(isMissingSchema({ code: "42501", message: "permission denied" }), false);
    assert.equal(isMissingSchema(null), false);
  });
});
