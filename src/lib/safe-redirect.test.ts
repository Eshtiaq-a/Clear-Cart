import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeAppPath } from "./safe-redirect.ts";

describe("safeAppPath", () => {
  it("allows relative in-app paths", () => {
    assert.equal(safeAppPath("/checkout"), "/checkout");
    assert.equal(safeAppPath("/product/abc?x=1"), "/product/abc?x=1");
  });

  it("rejects open redirects", () => {
    assert.equal(safeAppPath("//evil.example"), "/");
    assert.equal(safeAppPath("/\\evil.example"), "/");
    assert.equal(safeAppPath("https://evil.example"), "/");
    assert.equal(safeAppPath("/account\n@evil"), "/");
    assert.equal(safeAppPath(null, "/login"), "/login");
  });
});
