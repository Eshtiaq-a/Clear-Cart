import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isOrderRlsRecursionError } from "./order-rls.ts";

describe("buyer order RLS helpers", () => {
  it("detects Postgres infinite-recursion policy errors", () => {
    assert.equal(
      isOrderRlsRecursionError({
        code: "42P17",
        message: "infinite recursion detected in policy for relation \"order_items\"",
      }),
      true,
    );
    assert.equal(
      isOrderRlsRecursionError({
        message: "infinite recursion detected in policy for relation \"orders\"",
      }),
      true,
    );
    assert.equal(
      isOrderRlsRecursionError({
        code: "42501",
        message: "permission denied",
      }),
      false,
    );
  });
});
