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
  date_type?: "best_before" | "use_by" | string | null;
  demand_level?: string;
};

export type ListingAssistResult = {
  description: string;
  suggested_category: string;
  demand_level: "low" | "medium" | "high";
  listing_tips: string[];
  quality_flags: string[];
  source: "gemini" | "rules";
  /** Why Gemini was not used, when source is rules. */
  fallbackReason?: string;
};

const categoryNames = marketplaceCategories
  .filter((category) => category.slug !== "all")
  .map((category) => category.name);

const FOOD_CATEGORIES = new Set(["Groceries & Food"]);

function normalizeDemand(value: unknown): "low" | "medium" | "high" {
  return value === "low" || value === "high" ? value : "medium";
}

export function matchCategory(raw: string | undefined, fallbackName: string): string {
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

export function guessCategoryFromName(name: string): string {
  const lower = name.toLowerCase();

  // 1. Specific electronics & computing devices before brand/food tokens (e.g. "Apple iPhone", "Samsung Monitor")
  if (/\b(macbook|laptop|ideapad|thinkpad|chromebook|imac|desktop\s+pc|gaming\s+pc)\b/.test(lower)) {
    return "Laptops & Computers";
  }
  if (/\b(iphone|smartphone|galaxy\s+[asm]\d+|pixel\s+\d+|redmi|oneplus|xiaomi|vivo|oppo|realme|mobile\s+phone|cell\s*phone)\b/.test(lower)) {
    return "Smartphones";
  }
  if (/\b(tv|television|monitor|uhd|4k|oled|camera|dslr|headphones?|speaker|projector|ups|smart-ups|router|printer|tablet|ipad)\b/.test(lower)) {
    return "Electronics";
  }
  if (/\b(xbox|playstation|ps5|ps4|nintendo|gaming|game\s+console|controller|joystick)\b/.test(lower)) {
    return "Gaming";
  }
  if (/\b(earbuds?|airpods|charger|power\s*bank|usb-c|cable|adapter|phone\s+case|tripod)\b/.test(lower)) {
    return "Accessories";
  }

  // 2. Cosmetics & baby care before food ingredients (e.g. "Olive Oil Hydrating Face Serum")
  if (/\b(face\s+serum|serum|lip\s+balm|lipstick|cleanser|moisturizer|sunscreen|shampoo|conditioner|lotion|face\s+wash|skincare|skin\s+care|cosmetic|perfume|beauty|personal\s+care)\b/.test(lower)) {
    return "Beauty & Personal Care";
  }
  if (/\b(baby|diapers?|pampers|stroller|pacifier|infant|toddler|kids?)\b/.test(lower)) {
    return "Baby & Kids";
  }

  // 3. Kitchen appliances, footwear, apparel, sports, books, furniture, travel
  if (/\b(air\s+fryer|blender|mixer|kettle|rice\s+cooker|pour-over|coffee\s+set|dripper|espresso|toaster|microwave|cookware|frying\s+pan|saucepan|kitchen)\b/.test(lower)) {
    return "Kitchen & Appliances";
  }
  if (/\b(shoes?|sneakers?|boots?|sandals?|loafers?|heels?|footwear|trainers?)\b/.test(lower)) {
    return "Shoes";
  }
  if (/\b(t-?shirts?|shirts?|jackets?|pants?|jeans|trousers?|dresses?|saree|kurti|panjabi|hoodies?|sweaters?|clothing|apparel)\b/.test(lower)) {
    return "Fashion & Clothing";
  }
  if (/\b(yoga\s+mat|dumbbell|barbell|treadmill|gym|fitness|sports?|cricket|football|badminton|racket|bicycle)\b/.test(lower)) {
    return "Sports & Fitness";
  }
  if (/\b(books?|novels?|textbooks?|stationery|pens?|pencils?|markers?|diaries|diary|journal)\b/.test(lower) || /বই|উপন্যাস/.test(name)) {
    return "Books & Stationery";
  }
  if (/\b(chairs?|armchairs?|sofas?|couches?|wardrobes?|bookshel(?:f|ves)|dining\s+tables?|coffee\s+tables?|office\s+desks?|furniture)\b/.test(lower)) {
    return "Furniture";
  }
  if (/\b(luggage|suitcases?|duffels?|travel\s+bags?|weekender|backpacks?|camping|tents?)\b/.test(lower)) {
    return "Travel & Lifestyle";
  }

  // 4. Groceries & Food (with Bangladesh-specific staples and word boundaries)
  if (/\b(yogurt|curd|doi|bread|loaf|milk|cheese|butter|ghee|fruit|fruits|mango|banana|apple|strawberr(?:y|ies)|berries|veg|vegetable|vegetables|rice|chal|dal|lentils?|oil|egg|eggs|fish|hilsa|ilish|rui|meat|chicken|beef|mutton|honey|tea|chocolate|cocoa|biscuits?|snacks?|noodles|spice|spices|masala|food|grocery|groceries|punnet)\b/.test(lower)) {
    return "Groceries & Food";
  }

  // 5. Broad electronics/phone fallbacks when no specific item matched above
  if (/\b(phone|mobile)\b/.test(lower)) return "Smartphones";
  if (/\b(lamp|desk\s+lamp|electronics|computer|notebook|surface|samsung)\b/.test(lower)) {
    return "Electronics";
  }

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

function isFoodCategory(category: string): boolean {
  return FOOD_CATEGORIES.has(category);
}

/** Reject Gemini copy that does not mention the product name (Unicode/Bangla-aware). */
export function descriptionMentionsProduct(description: string, name: string): boolean {
  const cleanedName = name.trim().toLowerCase();
  if (!cleanedName) return false;
  const desc = description.toLowerCase();
  if (desc.includes(cleanedName)) return true;
  const tokens = cleanedName.split(/[^\p{L}\p{N}]+/u).filter((token) => token.length >= 2);
  if (tokens.length === 0) return false;
  const hits = tokens.filter((token) => desc.includes(token)).length;
  return hits >= Math.min(2, tokens.length);
}

/**
 * Block common invented marketing/certification claims unless the seller already
 * typed them into name or notes. Does not invent replacements — falls back to rules.
 */
export function descriptionHasUnsupportedClaims(
  description: string,
  sellerText: string,
): boolean {
  const patterns = [
    /\borganic certified\b/i,
    /\bfda[- ]approved\b/i,
    /\biso[- ]certified\b/i,
    /\bclinically proven\b/i,
    /\bhalal certified\b/i,
    /\bexport quality guaranteed\b/i,
    /\b100%\s*natural cure\b/i,
    /\bdoctor recommended\b/i,
    /\bnutritional facts?\b/i,
    /\bingredients?:\b/i,
  ];
  const seller = sellerText.toLowerCase();
  for (const pattern of patterns) {
    if (pattern.test(description) && !pattern.test(seller)) {
      return true;
    }
  }
  return false;
}

export function sanitizeListingAssistResult(
  input: ListingAssistInput,
  candidate: Omit<ListingAssistResult, "source" | "fallbackReason">,
): ListingAssistResult | null {
  const description = candidate.description.trim();
  if (!description) return null;
  if (!descriptionMentionsProduct(description, input.name)) return null;
  const sellerText = `${input.name} ${input.description || ""}`;
  if (descriptionHasUnsupportedClaims(description, sellerText)) return null;

  return {
    description,
    suggested_category: matchCategory(candidate.suggested_category, input.name),
    demand_level: normalizeDemand(candidate.demand_level),
    listing_tips: Array.isArray(candidate.listing_tips)
      ? candidate.listing_tips.map(String).filter(Boolean).slice(0, 4)
      : [
        "Use a clear product photo of the actual item.",
        "Set a price floor so AI discounts never go below your minimum.",
      ],
    quality_flags: Array.isArray(candidate.quality_flags)
      ? candidate.quality_flags.map(String).filter(Boolean).slice(0, 5)
      : [],
    source: "gemini",
  };
}

const ELECTRONICS_CATEGORIES = new Set([
  "Electronics",
  "Smartphones",
  "Laptops & Computers",
  "Accessories",
  "Gaming",
]);

function categoryCloser(category: string): string {
  if (isFoodCategory(category)) {
    return "Inspected for sale on Clear Cart so good products get used instead of wasted.";
  }
  if (ELECTRONICS_CATEGORIES.has(category)) {
    return "Listed on Clear Cart so surplus electronics and devices get a second chance instead of sitting unsold.";
  }
  if (category === "Fashion & Clothing" || category === "Shoes") {
    return "Listed on Clear Cart so surplus apparel and footwear reach shoppers at clearance value.";
  }
  if (category === "Books & Stationery") {
    return "Listed on Clear Cart so surplus books and stationery reach readers at clearance value.";
  }
  if (category === "Furniture" || category === "Home & Living" || category === "Kitchen & Appliances") {
    return "Listed on Clear Cart so surplus home and living essentials reach households at clearance value.";
  }
  return "Listed on Clear Cart so surplus stock reaches shoppers at clearance value.";
}

export function buildRuleBasedListingAssist(
  input: ListingAssistInput,
  fallbackReason?: string,
): ListingAssistResult {
  const rawName = input.name.trim();
  const category = matchCategory(input.category, rawName || "product");
  const days = daysToExpiry(input.expiry_date);
  const stock = Number(input.stock);
  const unit = input.stock_unit === "kg" ? "kg" : "pieces";
  const price = Number(input.original_price);
  const food = isFoodCategory(category);
  const isPastBestBefore = days !== null && days < 0 && input.date_type === "best_before";
  const isHardExpired = days !== null && days < 0 && !isPastBestBefore;

  const quality_flags: string[] = [];
  if (!input.expiry_date) {
    quality_flags.push(
      food
        ? "Add an expiry date so pricing AI can discount on time."
        : "Add a season-end / listing end date so pricing AI can discount on time.",
    );
  }
  if (isHardExpired) {
    quality_flags.push("Expiry/listing end date is already past — this listing should be blocked.");
  } else if (isPastBestBefore) {
    quality_flags.push("Past best-before date — list only with a clear quality notice.");
  }
  if (!Number.isFinite(price) || price <= 0) {
    quality_flags.push("Set a clear original price for fair discounting.");
  }
  if (!Number.isFinite(stock) || stock <= 0) {
    quality_flags.push("Stock looks empty — buyers need a remaining quantity.");
  }
  if (rawName.length < 3) {
    quality_flags.push("Product name is too short for a trustworthy listing.");
  }
  if (fallbackReason) {
    quality_flags.unshift(fallbackReason);
  }

  const listing_tips = food
    ? [
      "Use a clear product photo of the actual item.",
      "Mention package condition and remaining shelf life honestly.",
      "Set a price floor so AI discounts never go below your minimum.",
    ]
    : [
      "Use a clear photo of the actual item/box.",
      "Mention condition (new / open-box / used), warranty, and accessories included.",
      "Set a price floor so AI discounts never go below your minimum.",
    ];

  // Empty/whitespace product names must not fabricate a synthetic marketplace pitch.
  if (!rawName) {
    return {
      description: "Incomplete listing: enter a clear product title, price, and available stock before publishing.",
      suggested_category: category,
      demand_level: "low",
      listing_tips,
      quality_flags,
      source: "rules",
      fallbackReason,
    };
  }

  const urgency = (() => {
    if (isHardExpired) {
      const pastDays = Math.abs(days!);
      return `Expired (${pastDays} day${pastDays === 1 ? "" : "s"} past labelled date) — not eligible for sale.`;
    }
    if (isPastBestBefore) {
      const pastDays = Math.abs(days!);
      return `Past best-before date (${pastDays} day${pastDays === 1 ? "" : "s"} past) — review item quality before purchase.`;
    }
    if (food) {
      if (days === null) return "Surplus clearance stock ready for a second chance.";
      if (days <= 2) return `Best before soon — only ${days} day${days === 1 ? "" : "s"} left.`;
      if (days <= 7) return `Near-expiry deal with ${days} days left — great value if used promptly.`;
      return `Still good for everyday use, with ${days} days before expiry.`;
    }
    if (days === null) return "Surplus / open-box clearance stock from a verified seller channel.";
    return `Clearance window open for ${days} more day${days === 1 ? "" : "s"} — priced to move before the listing ends.`;
  })();

  const stockLine = Number.isFinite(stock) && stock > 0
    ? `Available now: ${stock} ${unit}.`
    : "Currently out of stock.";

  const priceLine = Number.isFinite(price) && price > 0
    ? `Listed from an original market price of ৳${Math.round(price)}.`
    : "";

  const opener = isHardExpired
    ? `${rawName} — expired listing (blocked from sale).`
    : food
      ? `${rawName} — surplus / near-expiry stock rescued for shoppers in Dhaka.`
      : `${rawName} — surplus clearance listing for shoppers in Dhaka.`;

  const closer = isHardExpired ? "" : categoryCloser(category);

  const description = [opener, urgency, stockLine, priceLine, closer]
    .filter(Boolean)
    .join(" ");

  const demand_level =
    days !== null && days <= 3
      ? "high"
      : Number.isFinite(stock) && stock > 20
        ? "low"
        : "medium";

  return {
    description,
    suggested_category: category,
    demand_level,
    listing_tips,
    quality_flags,
    source: "rules",
    fallbackReason,
  };
}

export async function assistListing(input: ListingAssistInput): Promise<ListingAssistResult> {
  if (!isGeminiConfigured()) {
    return buildRuleBasedListingAssist(
      input,
      "Gemini is not connected. Add GEMINI_API_KEY in Vercel Environment Variables (Production) and redeploy.",
    );
  }

  const prompt = `Clear Cart clearance marketplace (Bangladesh, BDT). Return ONLY JSON:
{"description":"2 short English sentences that include the product name","suggested_category":"one of: ${categoryNames.join(" | ")}","demand_level":"low|medium|high","listing_tips":["tip1","tip2"],"quality_flags":[]}
Rules:
- Use only facts supplied below. Do not invent ingredients, certifications, brand claims, nutritional facts, health benefits, origin, or expiry dates.
- Do not invent storage claims or safety guarantees.
- For electronics / non-food, do not use food-expiry wording.
- Keep the product name visible in the description.
- suggested_category must be one of the listed taxonomy names.
Seller notes (optional, may be empty): ${input.description || ""}
Product: name=${input.name}; category=${input.category || ""}; price=${input.original_price ?? ""}; stock=${input.stock ?? ""} ${input.stock_unit || "piece"}; expiry=${input.expiry_date || ""}; demand=${input.demand_level || ""}`;

  try {
    const text = await generateGeminiText(prompt, {
      temperature: 0.3,
      model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    });
    if (!text) {
      return buildRuleBasedListingAssist(input, "Gemini returned an empty response.");
    }
    const parsed = extractJsonObject<{
      description?: string;
      suggested_category?: string;
      demand_level?: string;
      listing_tips?: string[];
      quality_flags?: string[];
    }>(text);
    if (!parsed?.description?.trim()) {
      return buildRuleBasedListingAssist(input, "Gemini response could not be parsed as listing JSON.");
    }

    const sanitized = sanitizeListingAssistResult(input, {
      description: parsed.description,
      suggested_category: parsed.suggested_category || "",
      demand_level: normalizeDemand(parsed.demand_level),
      listing_tips: Array.isArray(parsed.listing_tips) ? parsed.listing_tips.map(String) : [],
      quality_flags: Array.isArray(parsed.quality_flags) ? parsed.quality_flags.map(String) : [],
    });
    if (!sanitized) {
      return buildRuleBasedListingAssist(
        input,
        "Gemini draft looked ungrounded or invented unsupported claims — used the local draft instead.",
      );
    }
    return sanitized;
  } catch (error) {
    console.warn("Gemini listing assist fell back to rules:", error);
    return buildRuleBasedListingAssist(
      input,
      "Gemini is busy right now — filled a local draft instead. Try Generate with AI again in a moment.",
    );
  }
}
