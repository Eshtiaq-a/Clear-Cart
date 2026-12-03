import { computeSuggestedPrice } from "../pricing.ts";
import { extractJsonObject, generateGeminiText, isGeminiConfigured } from "./gemini.ts";

export type PriceFairnessInput = {
  name: string;
  category?: string;
  original_price: number;
  discounted_price: number;
  expiry_date?: string | null;
  demand_level?: string | null;
  stock?: number | null;
  price_floor?: number | null;
};

export type PriceFairnessResult = {
  score: number;
  label: "fair" | "good-deal" | "aggressive" | "too-high" | "blocked";
  summary: string;
  reasons: string[];
  suggestedPrice: number;
  source: "gemini" | "rules";
};

export function buildRuleBasedPriceFairness(input: PriceFairnessInput): PriceFairnessResult {
  const pricing = computeSuggestedPrice({
    original_price: input.original_price,
    expiry_date: input.expiry_date,
    demand_level: input.demand_level,
    stock: input.stock,
    price_floor: input.price_floor,
  });

  if (pricing.blocked) {
    return {
      score: 0,
      label: "blocked",
      summary: pricing.blockedReason || "Pricing is blocked for this product.",
      reasons: pricing.reasons,
      suggestedPrice: pricing.suggestedPrice,
      source: "rules",
    };
  }

  const discounted = Number(input.discounted_price);
  const suggested = pricing.suggestedPrice;
  const deltaPct = suggested > 0
    ? ((discounted - suggested) / suggested) * 100
    : 0;

  let label: PriceFairnessResult["label"] = "fair";
  let summary = "This discounted price aligns with Clear Cart's expiry-aware AI pricing curve.";
  let score = 82;

  if (deltaPct > 18) {
    label = "too-high";
    score = 42;
    summary = "Price looks high for the remaining shelf life — shoppers may wait or skip.";
  } else if (deltaPct > 8) {
    label = "aggressive";
    score = 60;
    summary = "A bit above the AI suggestion; still sellable, but urgency is weaker.";
  } else if (deltaPct < -12) {
    label = "good-deal";
    score = 92;
    summary = "Strong deal versus the AI suggestion — likely to clear stock before expiry.";
  } else if (deltaPct < -4) {
    label = "good-deal";
    score = 88;
    summary = "Attractive clearance price relative to expiry risk and stock pressure.";
  }

  return {
    score,
    label,
    summary,
    reasons: [
      ...pricing.reasons,
      `AI suggested around ৳${suggested}; listed at ৳${Math.round(discounted)}.`,
    ],
    suggestedPrice: suggested,
    source: "rules",
  };
}

export async function assessPriceFairness(input: PriceFairnessInput): Promise<PriceFairnessResult> {
  const fallback = buildRuleBasedPriceFairness(input);
  if (!isGeminiConfigured()) {
    return fallback;
  }

  const prompt = `You are Clear Cart's price-fairness checker for near-expiry clearance in Bangladesh (BDT).
Return ONLY JSON with keys: score (0-100 number), label ("fair"|"good-deal"|"aggressive"|"too-high"|"blocked"), summary (1 sentence), reasons (array of short strings).
Compare the listed discounted price to an expiry-aware fair price.

Product: ${JSON.stringify(input)}
Rule engine suggestion: ${JSON.stringify(fallback)}
`;

  try {
    const text = await generateGeminiText(prompt, { temperature: 0.2 });
    if (!text) return fallback;
    const parsed = extractJsonObject<{
      score?: number;
      label?: PriceFairnessResult["label"];
      summary?: string;
      reasons?: string[];
    }>(text);
    if (!parsed?.summary || !parsed.label) return fallback;

    return {
      score: Number.isFinite(Number(parsed.score))
        ? Math.max(0, Math.min(100, Math.round(Number(parsed.score))))
        : fallback.score,
      label: parsed.label,
      summary: parsed.summary.trim(),
      reasons: Array.isArray(parsed.reasons)
        ? parsed.reasons.map(String).filter(Boolean).slice(0, 5)
        : fallback.reasons,
      suggestedPrice: fallback.suggestedPrice,
      source: "gemini",
    };
  } catch (error) {
    console.warn("Gemini price fairness fell back to rules:", error);
    return fallback;
  }
}
