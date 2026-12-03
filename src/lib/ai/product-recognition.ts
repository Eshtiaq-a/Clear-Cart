import { marketplaceCategories } from "../../data/categories.ts";
import {
  extractJsonObject,
  generateGeminiText,
  isGeminiConfigured,
  type GeminiImageInput,
} from "./gemini.ts";
import { guessCategoryFromName, matchCategory } from "./listing-assist.ts";

export type ProductRecognitionInput = {
  name?: string;
  category?: string;
  image?: GeminiImageInput | null;
};

export type ProductRecognitionResult = {
  suggested_name: string | null;
  suggested_category: string;
  visible_characteristics: string[];
  packaging_notes: string[];
  image_quality_warnings: string[];
  confidence_notes: string[];
  source: "gemini" | "rules";
  fallbackReason?: string;
};

const categoryNames = marketplaceCategories
  .filter((category) => category.slug !== "all")
  .map((category) => category.name);

export function buildRuleBasedProductRecognition(
  input: ProductRecognitionInput,
  fallbackReason?: string,
): ProductRecognitionResult {
  const name = input.name?.trim() || "";
  const suggested_category = matchCategory(input.category, name || "product");
  const warnings: string[] = [];
  if (!input.image) {
    warnings.push("No product image was provided for visual analysis.");
  }
  if (!name) {
    warnings.push("Add a product name so category suggestions can use text cues.");
  }

  return {
    suggested_name: name || null,
    suggested_category,
    visible_characteristics: [],
    packaging_notes: [],
    image_quality_warnings: warnings,
    confidence_notes: [
      "Text/rules fallback only — no visual claims were invented.",
      fallbackReason || "Gemini vision was not used for this suggestion.",
      ...SAFETY_DISCLAIMERS,
    ].filter(Boolean),
    source: "rules",
    fallbackReason,
  };
}

const EXPIRY_CLAIM_PATTERN =
  /\b(expir(?:y|es|ed)|best[- ]?before|use[- ]?by|sell[- ]?by|shelf[- ]?life|bb\s*\d|exp\.?\s*\d)\b/i;
const SAFETY_CLAIM_PATTERN =
  /\b(safe to eat|food[- ]?safe|spoiled|contaminat\w*|freshness guaranteed)\b/i;

/** Drop invented expiry/safety claims from model text. */
export function sanitizeRecognitionNotes(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(String)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item) => !EXPIRY_CLAIM_PATTERN.test(item) && !SAFETY_CLAIM_PATTERN.test(item))
    .slice(0, limit);
}

function cleanStringList(value: unknown, limit: number): string[] {
  return sanitizeRecognitionNotes(value, limit);
}

const SAFETY_DISCLAIMERS = [
  "AI never invents expiry / best-before / use-by dates — enter those from the package label.",
  "Visual analysis does not certify food safety.",
] as const;

export async function recognizeProduct(
  input: ProductRecognitionInput,
): Promise<ProductRecognitionResult> {
  if (!input.image?.base64) {
    return buildRuleBasedProductRecognition(
      input,
      "Image analysis needs a product photo. Category was guessed from text only.",
    );
  }

  if (!isGeminiConfigured()) {
    return buildRuleBasedProductRecognition(
      input,
      "Gemini is not connected. Add GEMINI_API_KEY to enable image recognition.",
    );
  }

  const prompt = `You analyze one Clear Cart seller product photo for listing help in Bangladesh.
Return ONLY JSON:
{"suggested_name":"short product name or null","suggested_category":"one of: ${categoryNames.join(" | ")}","visible_characteristics":["what is visibly present"],"packaging_notes":["readable packaging text only if clearly visible"],"image_quality_warnings":["blurry/dark/cropped issues"],"confidence_notes":["what you are uncertain about"]}
Hard rules:
- Never invent expiry / best-before / use-by dates.
- Never invent ingredients, certifications, nutrition, brand claims, or food safety conclusions.
- Only describe what is visibly supported by the image.
- If packaging text is unreadable, say so in confidence_notes instead of guessing.
- suggested_category MUST be one of the taxonomy names listed above.
Seller-provided name (may be empty): ${input.name || ""}
Seller-provided category (may be empty): ${input.category || ""}`;

  try {
    const text = await generateGeminiText(prompt, {
      temperature: 0.2,
      image: input.image,
      maxOutputTokens: 512,
      model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    });
    if (!text) {
      return buildRuleBasedProductRecognition(input, "Gemini returned an empty vision response.");
    }

    const parsed = extractJsonObject<{
      suggested_name?: string | null;
      suggested_category?: string;
      visible_characteristics?: string[];
      packaging_notes?: string[];
      image_quality_warnings?: string[];
      confidence_notes?: string[];
    }>(text);

    if (!parsed) {
      return buildRuleBasedProductRecognition(
        input,
        "Gemini vision response could not be parsed as JSON.",
      );
    }

    const suggestedName = typeof parsed.suggested_name === "string" && parsed.suggested_name.trim()
      ? parsed.suggested_name.trim().slice(0, 120)
      : (input.name?.trim() || null);

    const confidence = cleanStringList(parsed.confidence_notes, 4);
    for (const disclaimer of SAFETY_DISCLAIMERS) {
      if (!confidence.some((item) => item.includes(disclaimer.slice(0, 24)))) {
        confidence.push(disclaimer);
      }
    }

    return {
      suggested_name: suggestedName,
      suggested_category: matchCategory(
        parsed.suggested_category,
        suggestedName || input.name || "product",
      ),
      visible_characteristics: cleanStringList(parsed.visible_characteristics, 6),
      packaging_notes: cleanStringList(parsed.packaging_notes, 4),
      image_quality_warnings: cleanStringList(parsed.image_quality_warnings, 4),
      confidence_notes: confidence.slice(0, 6),
      source: "gemini",
    };
  } catch (error) {
    console.warn("Gemini product recognition fell back to rules:", error);
    return buildRuleBasedProductRecognition(
      input,
      "Gemini vision is busy right now — used text/rules category suggestion instead.",
    );
  }
}

export function suggestCategoryOnly(name: string, category?: string): string {
  if (category?.trim()) return matchCategory(category, name);
  return guessCategoryFromName(name);
}
