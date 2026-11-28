import { marketplaceCategories } from "../../data/categories.ts";
import { extractJsonObject, generateGeminiText, isGeminiConfigured } from "./gemini.ts";

export type ListingAssistInput = {
  name: string;
  category?: string;
  description?: string;
  original_price?: number;
  stock?: number;
  stock_unit?: "piece" | "kg";
  expiry_date?: string | null;
  demand_level?: string;
};

export type ListingAssistResult = {
  description: string;
  suggested_category: string;
  demand_level: "low" | "medium" | "high";
  listing_tips: string[];
  quality_flags: string[];
  source: "gemini" | "rules";
};

const categoryNames = marketplaceCategories
  .filter((category) => category.slug !== "all")
  .map((category) => category.name);

function normalizeDemand(value: unknown): "low" | "medium" | "high" {
  return value === "low" || value === "high" ? value : "medium";
}

function matchCategory(raw: string | undefined, fallbackName: string): string {
  const needle = (raw || "").trim().toLowerCase();
  if (!needle) {
    return guessCategoryFromName(fallbackName);
  }
  const exact = categoryNames.find((name) => name.toLowerCase() === needle);
  if (exact) return exact;
  const partial = categoryNames.find((name) =>
    name.toLowerCase().includes(needle) || needle.includes(name.toLowerCase()),
  );
  return partial || guessCategoryFromName(fallbackName);
}

function guessCategoryFromName(name: string): string {
  const lower = name.toLowerCase();
  if (/(yogurt|bread|milk|fruit|veg|rice|oil|egg|food|grocery|mango)/.test(lower)) {
    return "Groceries & Food";
  }
  if (/(shirt|jacket|pant|dress|fashion|cloth)/.test(lower)) {
    return "Fashion & Clothing";
  }
  if (/(shoe|sneaker|boot)/.test(lower)) return "Shoes";
  if (/(phone|iphone|samsung|mobile)/.test(lower)) return "Smartphones";
  if (/(laptop|computer|notebook)/.test(lower)) return "Laptops & Computers";
  if (/(serum|cream|beauty|lip|skin)/.test(lower)) return "Beauty & Personal Care";
  if (/(earbud|charger|accessor|lamp)/.test(lower)) return "Accessories";
  if (/(game|xbox|controller|console)/.test(lower)) return "Gaming";
  return "Home & Living";
}

function daysToExpiry(expiryDate?: string | null): number | null {
  if (!expiryDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(expiryDate.trim());
  if (!match) return null;
  const expiry = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.ceil((expiry - today) / 86_400_000);
}

export function buildRuleBasedListingAssist(input: ListingAssistInput): ListingAssistResult {
  const name = input.name.trim() || "Clearance product";
  const category = matchCategory(input.category, name);
  const days = daysToExpiry(input.expiry_date);
  const stock = Number(input.stock);
  const unit = input.stock_unit === "kg" ? "kg" : "pieces";
  const price = Number(input.original_price);

  const urgency =
    days === null
      ? "Surplus clearance stock ready for a second chance."
      : days <= 2
        ? `Best before soon — only ${days} day${days === 1 ? "" : "s"} left, still quality.`
        : days <= 7
          ? `Near-expiry deal with ${days} days left — great value if used promptly.`
          : `Fresh enough for everyday use, with ${days} days before expiry.`;

  const stockLine = Number.isFinite(stock) && stock > 0
    ? `Available now: ${stock} ${unit}.`
    : "Limited clearance quantity.";

  const priceLine = Number.isFinite(price) && price > 0
    ? `Listed from an original market price of ৳${Math.round(price)}.`
    : "";

  const description = [
    `${name} — surplus / near-expiry stock rescued for shoppers in Dhaka.`,
    urgency,
    stockLine,
    priceLine,
    "Inspected for sale on LastCall so good products get used instead of wasted.",
  ].filter(Boolean).join(" ");

  const quality_flags: string[] = [];
  if (!input.expiry_date) {
    quality_flags.push("Add an expiry or season-end date so pricing AI can discount on time.");
  }
  if (days !== null && days < 0) {
    quality_flags.push("Expiry date is already past — this listing should be blocked.");
  }
  if (!Number.isFinite(price) || price <= 0) {
    quality_flags.push("Set a clear original price for fair discounting.");
  }
  if (!Number.isFinite(stock) || stock <= 0) {
    quality_flags.push("Stock looks empty — buyers need a remaining quantity.");
  }
  if (name.length < 3) {
    quality_flags.push("Product name is too short for a trustworthy listing.");
  }

  const demand_level =
    days !== null && days <= 3
      ? "high"
      : Number.isFinite(stock) && stock > 20
        ? "low"
        : "medium";

  const listing_tips = [
    "Use a clear product photo of the actual item.",
    "Mention package condition and remaining shelf life honestly.",
    "Set a price floor so AI discounts never go below your minimum.",
  ];

  return {
    description,
    suggested_category: category,
    demand_level,
    listing_tips,
    quality_flags,
    source: "rules",
  };
}

export async function assistListing(input: ListingAssistInput): Promise<ListingAssistResult> {
  const fallback = buildRuleBasedListingAssist(input);
  if (!isGeminiConfigured()) {
    return fallback;
  }

  const prompt = `You are LastCall's AI listing assistant for a Bangladesh clearance marketplace (BDT, Dhaka-first).
Return ONLY valid JSON with keys:
description (string, 2-4 sentences, English, honest, no medical claims),
suggested_category (one of: ${categoryNames.join(" | ")}),
demand_level ("low"|"medium"|"high"),
listing_tips (array of 2-4 short tips),
quality_flags (array of short warnings; empty if listing looks solid).

Product draft:
name: ${input.name}
category: ${input.category || ""}
description: ${input.description || ""}
original_price_bdt: ${input.original_price ?? ""}
stock: ${input.stock ?? ""}
stock_unit: ${input.stock_unit || "piece"}
expiry_date: ${input.expiry_date || ""}
demand_level: ${input.demand_level || ""}
`;

  try {
    const text = await generateGeminiText(prompt, { temperature: 0.35 });
    if (!text) return fallback;
    const parsed = extractJsonObject<{
      description?: string;
      suggested_category?: string;
      demand_level?: string;
      listing_tips?: string[];
      quality_flags?: string[];
    }>(text);
    if (!parsed?.description?.trim()) return fallback;

    return {
      description: parsed.description.trim(),
      suggested_category: matchCategory(parsed.suggested_category, input.name),
      demand_level: normalizeDemand(parsed.demand_level),
      listing_tips: Array.isArray(parsed.listing_tips)
        ? parsed.listing_tips.map(String).filter(Boolean).slice(0, 4)
        : fallback.listing_tips,
      quality_flags: Array.isArray(parsed.quality_flags)
        ? parsed.quality_flags.map(String).filter(Boolean).slice(0, 5)
        : fallback.quality_flags,
      source: "gemini",
    };
  } catch (error) {
    console.warn("Gemini listing assist fell back to rules:", error);
    return fallback;
  }
}
