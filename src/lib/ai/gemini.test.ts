import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractJsonObject, geminiStreamUrl, isGeminiConfigured } from "./gemini.ts";

describe("gemini helpers", () => {
  it("extracts JSON objects from plain and fenced text", () => {
    assert.deepEqual(extractJsonObject<{ a: number }>('{"a":1}'), { a: 1 });
    assert.deepEqual(
      extractJsonObject<{ hello: string }>("prefix ```json\n{\"hello\":\"world\"}\n``` trailing"),
      { hello: "world" },
    );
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
