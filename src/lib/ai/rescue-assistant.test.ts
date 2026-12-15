import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Product } from "../../data/products.ts";
import {
  answerRescueChat,
  buildSmartRescueBasket,
  parseBudgetBdt,
} from "./rescue-assistant.ts";

function sampleProduct(overrides: Partial<Product>): Product {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Premium Greek Yogurt",
    nameBn: "প্রিমিয়াম গ্রিক দই",
    description: "Chilled dairy cup",
    category: "Groceries & Food",
    currentPrice: 120,
    originalPrice: 200,
    discountPercentage: 40,
    image: "https://placehold.co/400x300",
    brand: "Dhaka Dairy",
    featured: true,
    remainingStock: 6,
    status: "active",
    keywords: ["yogurt", "dairy"],
    createdAt: "2026-12-10T00:00:00.000Z",
    expiryDate: "2099-12-30",
    expiry_date: "2099-12-30",
    date_type: "best_before",
    ...overrides,
  };
}

const CATALOG: Product[] = [
  sampleProduct({
    id: "00000000-0000-4000-8000-000000000001",
    name: "Premium Greek Yogurt",
    currentPrice: 120,
    originalPrice: 200,
  }),
  sampleProduct({
    id: "00000000-0000-4000-8000-000000000002",
    name: "Artisan Brown Bread",
    nameBn: "আর্টিজান ব্রাউন রুটি",
    currentPrice: 80,
    originalPrice: 140,
  }),
  sampleProduct({
    id: "00000000-0000-4000-8000-000000000003",
    name: "Expired Farm Milk",
    currentPrice: 60,
    originalPrice: 110,
    expiryDate: "2020-01-01",
    expiry_date: "2020-01-01",
    date_type: "use_by",
  }),
];

describe("Rescue AI Chatbot & Smart Basket Builder", () => {
  it("parses BDT budgets in English and Bangla digits", () => {
    assert.equal(parseBudgetBdt("Build a ৳400 grocery basket"), 400);
    assert.equal(parseBudgetBdt("৳৪৫০ বাজেটে খাবার দাও"), 450);
    assert.equal(parseBudgetBdt("under 350 taka"), 350);
  });

  it("builds an optimal basket within budget and strictly excludes expired items", () => {
    const plan = buildSmartRescueBasket(CATALOG, { budgetBdt: 250 });
    assert.ok(plan.lines.length >= 2);
    assert.ok(plan.totalPrice <= 250);
    assert.ok(plan.totalSavings > 0);
    assert.equal(
      plan.lines.some((line) => line.product.name.includes("Expired")),
      false,
    );
  });

  it("answers policy and product queries with zero-token deterministic safety", async () => {
    const policy = await answerRescueChat({
      message: "How does expiry safety work?",
      catalog: CATALOG,
      locale: "en",
      allowModelNarration: false,
    });
    assert.equal(policy.intent, "policy_expiry");
    assert.equal(policy.provenance.tokenMode, "zero-token-rules");

    const banglaBasket = await answerRescueChat({
      message: "৳৩০০ বাজেটে গ্রোসারি বাস্কেট সাজিয়ে দাও",
      catalog: CATALOG,
      locale: "bn",
      allowModelNarration: false,
    });
    assert.equal(banglaBasket.intent, "basket");
    assert.ok(banglaBasket.basket);
    assert.ok(banglaBasket.basket.totalPrice <= 300);
  });
});
