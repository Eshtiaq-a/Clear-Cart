import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractJsonObject, firstJsonObjectSlice, geminiStreamUrl, isGeminiConfigured } from "./gemini.ts";

describe("gemini helpers", () => {
  it("extracts JSON objects from plain and fenced text", () => {
    assert.deepEqual(extractJsonObject<{ a: number }>('{"a":1}'), { a: 1 });
    assert.deepEqual(
      extractJsonObject<{ hello: string }>("prefix ```json\n{\"hello\":\"world\"}\n``` trailing"),
      { hello: "world" },
    );
  });

  it("takes the first object when the model wraps JSON in prose", () => {
    const text = [
      "Here is the listing you asked for:",
      "```json",
      '{"description":"Olympic biscuits surplus packs","suggested_category":"Groceries & Food","note":"ok {inside}"}',
      "```",
      "Hope that helps {\"ignore\":true}",
    ].join("\n");
    const parsed = extractJsonObject<{ description: string; note: string }>(text);
    assert.equal(parsed?.description, "Olympic biscuits surplus packs");
    assert.equal(parsed?.note, "ok {inside}");
    const first = firstJsonObjectSlice(text.replace(/```(?:json)?/gi, ""));
    assert.ok(first?.startsWith("{"));
    assert.ok(first?.endsWith("}"));
    assert.equal(first?.includes("ignore"), false);
  });

  it("rejects arrays and unbalanced text", () => {
    assert.equal(extractJsonObject("[1,2,3]"), null);
    assert.deepEqual(extractJsonObject('[1,{"a":1}]'), { a: 1 });
    assert.equal(extractJsonObject("prefix {\"a\": "), null);
  });

  it("returns null for non-JSON payloads", () => {
    assert.equal(extractJsonObject("no braces here"), null);
    assert.equal(extractJsonObject("{not-json"), null);
  });

  it("keeps the API key out of the request URL", () => {
    const url = geminiStreamUrl("gemini-3.5-flash-lite");
    assert.equal(url.includes("key="), false);
    assert.match(url, /streamGenerateContent\?alt=sse$/);
  });

  it("reports configuration from environment without throwing", () => {
    assert.equal(typeof isGeminiConfigured(), "boolean");
  });
});
