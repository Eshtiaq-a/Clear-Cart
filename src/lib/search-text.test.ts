import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { textMatchesQuery } from "./search-text.ts";

describe("search text", () => {
  const catalog = "Basmati rice 5kg premium";

  it("matches Banglish and common typos", () => {
    assert.equal(textMatchesQuery("chal", catalog), true);
    assert.equal(textMatchesQuery("rice", catalog), true);
    assert.equal(textMatchesQuery("dim", "Farm eggs 12 pcs"), true);
    assert.equal(textMatchesQuery("dudh", "Liquid milk 1L"), true);
    assert.equal(textMatchesQuery("biscut", "Chocolate cookies family pack"), true);
    assert.equal(textMatchesQuery("biscuit", "Chocolate cookies family pack"), true);
  });

  it("does not match an unrelated query", () => {
    assert.equal(textMatchesQuery("xyzzyplugh", catalog), false);
  });
});
