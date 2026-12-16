import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  invalidateInstantCachePrefix,
  readInstantCache,
  writeInstantCache,
} from "./instant-cache.ts";

describe("instant SWR memory cache", () => {
  it("stores, reads, and prefix-invalidates view payloads synchronously", () => {
    writeInstantCache("/api/admin/users?", { items: [{ id: "u1" }] });
    assert.deepEqual(readInstantCache("/api/admin/users?"), {
      items: [{ id: "u1" }],
    });

    invalidateInstantCachePrefix("/api/admin/users");
    assert.equal(readInstantCache("/api/admin/users?"), null);
  });
});
