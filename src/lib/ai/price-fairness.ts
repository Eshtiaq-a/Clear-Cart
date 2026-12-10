import { computeSuggestedPrice } from "../pricing.ts";
import { extractJsonObject, generateGeminiText, isGeminiConfigured } from "./gemini.ts";

export type PriceFairnessInput = {
  name: string;
  category?: string;
  original_price: number;
  discounted_price: number;
  expiry_date?: string | null;
  date_type?: string | null;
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
  /** Always heuristic — never a live competitor market feed. */
  recommendationBasis: "heuristic";
  requiresSellerConfirmation: true;
};

const FAIRNESS_LABELS = new Set<PriceFairnessResult["label"]>([
  "fair",
  "good-deal",
  "aggressive",
  "too-high",
  "blocked",
]);

export function normalizeFairnessLabel(value: unknown): PriceFairnessResult["label"] | null {
  return typeof value === "string" && FAIRNESS_LABELS.has(value as PriceFairnessResult["label"])
    ? (value as PriceFairnessResult["label"])
    : null;
}

export function buildRuleBasedPriceFairness(input: PriceFairnessInput): PriceFairnessResult {
  const pricing = computeSuggestedPrice({
    original_price: input.original_price,
    expiry_date: input.expiry_date,
    date_type: input.date_type ?? null,
    demand_level: input.demand_level,
    stock: input.stock,
    price_floor: input.price_floor,
    category: input.category,
  });

  if (pricing.blocked) {
    return {
      score: 0,
      label: "blocked",
      summary: pricing.blockedReason || "Pricing is blocked for this product.",
      reasons: [
        ...pricing.reasons,
        "Heuristic rule engine — not a live market price feed.",
      ],
      suggestedPrice: pricing.suggestedPrice,
      source: "rules",
      recommendationBasis: "heuristic",
      requiresSellerConfirmation: true,
    };
  }

  const discounted = Number(input.discounted_price);
  if (Number.isFinite(discounted) && discounted > input.original_price) {
    return {
      score: 0,
      label: "too-high",
      summary: "Listed selling price exceeds the original price — cannot be rated as a clearance deal.",
      reasons: [
        ...pricing.reasons,
        `Listed at ৳${Math.round(discounted)} above original ৳${Math.round(input.original_price)}.`,
        "Heuristic rule engine — not a live market price feed.",
      ],
      suggestedPrice: pricing.suggestedPrice,
      source: "rules",
      recommendationBasis: "heuristic",
      requiresSellerConfirmation: true,
    };
  }
  const suggested = pricing.suggestedPrice;
  const deltaPct = suggested > 0
    ? ((discounted - suggested) / suggested) * 100
    : 0;

  let label: PriceFairnessResult["label"] = "fair";
  let summary = "This discounted price aligns with Clear Cart's expiry-aware pricing heuristic (not live market data).";
  let score = 82;

  if (deltaPct > 18) {
    label = "too-high";
    score = 42;
    summary = "Price looks high for the remaining shelf life — shoppers may wait or skip.";
  } else if (deltaPct > 8) {
    label = "aggressive";
    score = 60;
    summary = "A bit above the heuristic suggestion; still sellable, but urgency is weaker.";
  } else if (deltaPct < -12) {
    label = "good-deal";
    score = 92;
    summary = "Strong deal versus the rule-based suggestion — likely to clear stock before expiry.";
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
      `Rule-based suggestion around ৳${suggested}; listed at ৳${Math.round(discounted)}.`,
      "This is an expiry/stock heuristic, not a scraped competitor market comparison.",
    ],
    suggestedPrice: suggested,
    source: "rules",
    recommendationBasis: "heuristic",
    requiresSellerConfirmation: true,
  };
}

export async function assessPriceFairness(input: PriceFairnessInput): Promise<PriceFairnessResult> {
  const fallback = buildRuleBasedPriceFairness(input);
  // Mandatory eligibility & safety blocks cannot be overridden by Gemini.
  if (fallback.label === "blocked" || !isGeminiConfigured()) {
    return fallback;
  }

  const prompt = `You are Clear Cart's price-fairness checker for near-expiry clearance in Bangladesh (BDT).
Return ONLY JSON with keys: score (0-100 number), label ("fair"|"good-deal"|"aggressive"|"too-high"|"blocked"), summary (1 sentence), reasons (array of short strings).
Compare the listed discounted price to the rule-engine suggested price.
Do not invent competitor market prices or claim live market data. Keep suggestedPrice narrative aligned with the rule engine figure.
Product: ${JSON.stringify(input)}
Rule engine suggestion: ${JSON.stringify(fallback)}
`;

  try {
    const text = await generateGeminiText(prompt, { temperature: 0.2 });
    if (!text) return fallback;
    const parsed = extractJsonObject<{
      score?: number;
      label?: string;
      summary?: string;
      reasons?: string[];
    }>(text);
    const label = normalizeFairnessLabel(parsed?.label);
    if (!parsed?.summary || !label) return fallback;

    const reasons = Array.isArray(parsed.reasons)
      ? parsed.reasons.map(String).filter(Boolean).slice(0, 4)
      : fallback.reasons.slice(0, 4);
    if (!reasons.some((reason) => /heuristic|not .*market/i.test(reason))) {
      reasons.push("Heuristic recommendation only — not live competitor market data.");
    }

    return {
      score: Number.isFinite(Number(parsed.score))
        ? Math.max(0, Math.min(100, Math.round(Number(parsed.score))))
        : fallback.score,
      label,
      summary: parsed.summary.trim(),
      reasons,
      // Always keep the deterministic engine price — Gemini narrates only.
      suggestedPrice: fallback.suggestedPrice,
      source: "gemini",
      recommendationBasis: "heuristic",
      requiresSellerConfirmation: true,
    };
  } catch (error) {
    console.warn("Gemini price fairness fell back to rules:", error);
    return fallback;
  }
}
