import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatDisplayPrice, localizedProductName, normalizeCurrency, normalizeLocale, t } from "./i18n.ts";
import { getActiveRegion, REGION_PRESETS } from "./region-config.ts";

describe("i18n and region scalability config", () => {
  it("normalizes locale values and translates Bangla strings", () => {
    assert.equal(normalizeLocale("bn"), "bn");
    assert.equal(normalizeLocale("en"), "en");
    assert.equal(normalizeLocale("invalid"), "en");
    assert.equal(t("bn", "addToCart"), "ব্যাগে যোগ করুন");
    assert.equal(t("en", "addToCart"), "Add to cart");
    it("converts display prices cleanly across global currencies", () => {
    assert.equal(normalizeCurrency("usd"), "USD");
    assert.equal(normalizeCurrency("unknown"), "BDT");
    assert.equal(formatDisplayPrice(1200, "BDT"), "৳1,200");
    assert.equal(formatDisplayPrice(1200, "USD"), "$10.00");
  });
});

  it("prefers nameBn in Bangla mode and falls back cleanly when absent", () => {
    assert.equal(
      localizedProductName({ name: "Greek Yogurt", nameBn: "গ্রিক দই" }, "bn"),
      "গ্রিক দই",
    );
    assert.equal(
      localizedProductName({ name: "Greek Yogurt", nameBn: "" }, "bn"),
      "Greek Yogurt",
    );
    assert.equal(
      localizedProductName({ name: "Greek Yogurt", nameBn: "গ্রিক দই" }, "en"),
      "Greek Yogurt",
    );
    it("converts display prices cleanly across global currencies", () => {
    assert.equal(normalizeCurrency("usd"), "USD");
    assert.equal(normalizeCurrency("unknown"), "BDT");
    assert.equal(formatDisplayPrice(1200, "BDT"), "৳1,200");
    assert.equal(formatDisplayPrice(1200, "USD"), "$10.00");
  });
});

  it("defaults region to Bangladesh (Asia/Dhaka, BDT) and defines global presets", () => {
    const active = getActiveRegion();
    assert.equal(active.code, "BD");
    assert.equal(active.currency, "BDT");
    assert.equal(active.timezone, "Asia/Dhaka");
    assert.equal(REGION_PRESETS.SG.currency, "SGD");
    assert.equal(REGION_PRESETS.GB.currency, "GBP");
    it("converts display prices cleanly across global currencies", () => {
    assert.equal(normalizeCurrency("usd"), "USD");
    assert.equal(normalizeCurrency("unknown"), "BDT");
    assert.equal(formatDisplayPrice(1200, "BDT"), "৳1,200");
    assert.equal(formatDisplayPrice(1200, "USD"), "$10.00");
  });
});
  it("converts display prices cleanly across global currencies", () => {
    assert.equal(normalizeCurrency("usd"), "USD");
    assert.equal(normalizeCurrency("unknown"), "BDT");
    assert.equal(formatDisplayPrice(1200, "BDT"), "৳1,200");
    assert.equal(formatDisplayPrice(1200, "USD"), "$10.00");
  });
});
