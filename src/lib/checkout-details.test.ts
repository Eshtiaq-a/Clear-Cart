import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeBangladeshPhone, validateDeliveryDetails } from "./checkout-details.ts";

describe("delivery details", () => {
  it("accepts local and +880 mobile numbers", () => {
    assert.equal(normalizeBangladeshPhone("01712345678"), "01712345678");
    assert.equal(normalizeBangladeshPhone("+880 1712-345678"), "01712345678");
    assert.equal(normalizeBangladeshPhone("01234567890"), null);
    assert.equal(normalizeBangladeshPhone("12345"), null);
  });

  it("requires a name, phone, and address", () => {
    const missing = validateDeliveryDetails({ name: "A", phone: "017", address: "Dhaka" });
    assert.equal(missing.ok, false);
    const ok = validateDeliveryDetails({
      name: "Test User",
      phone: "01812345678",
      address: "House 12, Road 4, Dhanmondi, Dhaka",
    });
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.value.phone, "01812345678");
  });
});
