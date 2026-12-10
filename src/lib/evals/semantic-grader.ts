import fs from "node:fs";
import path from "node:path";

export type SemanticMatchResult = {
  similarity: number;
  matched: boolean;
  method: "exact" | "normalized_exact" | "offline_hybrid" | "xenova_minilm";
  polarityConflict: boolean;
};

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "of",
  "for",
  "to",
  "in",
  "on",
  "at",
  "is",
  "are",
  "was",
  "were",
  "with",
  "from",
  "by",
  "this",
  "that",
  "as",
]);

const NEGATION_TOKENS = new Set([
  "not",
  "no",
  "never",
  "none",
  "cannot",
  "cant",
  "ineligible",
  "invalid",
  "blocked",
  "unsafe",
  "expired",
  "missing",
  "without",
  "unverified",
  "unsupported",
]);

const DOMAIN_SYNONYMS: ReadonlyArray< readonly [RegExp, string] > = [
  [/৳/g, " bdt "],
  [/\btaka\b/gi, "bdt"],
  [/\bpcs?\b/gi, "pieces"],
  [/\bpiece\b/gi, "pieces"],
  [/\bkgs?\b/gi, "kg"],
  [/\bbest[- ]before\b/gi, "best_before"],
  [/\buse[- ]by\b/gi, "use_by"],
  [/\bdays?\s+left\b/gi, "days_remaining"],
  [/\bdays?\s+remaining\b/gi, "days_remaining"],
  [/\bleft\b/gi, "remaining"],
  [/\bout[- ]of[- ]stock\b/gi, "out_of_stock"],
  [/\bsold[- ]out\b/gi, "out_of_stock"],
  [/\bnear[- ]expiry\b/gi, "near_expiry"],
];

export function normalizeSemanticText(raw: string): string {
  let text = raw.trim().toLowerCase();
  for (const [pattern, replacement] of DOMAIN_SYNONYMS) {
    text = text.replace(pattern, replacement);
  }
  // Preserve Unicode letters/digits (including Bangla script) while normalizing punctuation.
  text = text.replace(/[^\p{L}\p{N}_]+/gu, " ").trim();
  return text.replace(/\s+/g, " ");
}

export function tokenizeSemantic(raw: string): string[] {
  const normalized = normalizeSemanticText(raw);
  if (!normalized) return [];
  return normalized
    .split(" ")
    .filter((token) => token.length > 0 && !STOP_WORDS.has(token));
}

function hasNegationPolarity(tokens: readonly string[]): boolean {
  let negCount = 0;
  for (const token of tokens) {
    if (NEGATION_TOKENS.has(token) || token.startsWith("non") || token.startsWith("un")) {
      negCount += 1;
    }
  }
  return negCount % 2 === 1;
}

function charTrigrams(text: string): Map<string, number> {
  const padded = `  ${text}  `;
  const counts = new Map<string, number>();
  if (padded.length < 3) return counts;
  for (let index = 0; index <= padded.length - 3; index += 1) {
    const gram = padded.slice(index, index + 3);
    counts.set(gram, (counts.get(gram) ?? 0) + 1);
  }
  return counts;
}

function mapCosineSimilarity(left: Map<string, number>, right: Map<string, number>): number {
  if (left.size === 0 || right.size === 0) return 0;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;

  for (const [key, value] of left) {
    leftNorm += value * value;
    const other = right.get(key);
    if (other !== undefined) {
      dot += value * other;
    }
  }
  for (const value of right.values()) {
    rightNorm += value * value;
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

function vectorCosineSimilarity(left: readonly number[], right: readonly number[]): number {
  if (left.length === 0 || left.length !== right.length) return 0;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let i = 0; i < left.length; i += 1) {
    dot += left[i] * right[i];
    leftNorm += left[i] * left[i];
    rightNorm += right[i] * right[i];
  }
  if (leftNorm === 0 || rightNorm === 0) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

/**
 * Check whether the Xenova MiniLM ONNX model weights already exist locally so we never
 * silently download ~90MB during offline evaluation without explicit opt-in.
 */
export function isLocalXenovaModelCached(workspaceRoot = process.cwd()): boolean {
  const cacheDir = path.join(
    workspaceRoot,
    "node_modules",
    "@xenova",
    "transformers",
    ".cache",
    "Xenova",
    "all-MiniLM-L6-v2",
  );
  return fs.existsSync(cacheDir);
}

/**
 * Offline deterministic+lexical-semantic similarity that combines:
 * 1. Domain-synonym normalized token cosine similarity (0.55)
 * 2. Character 3-gram cosine similarity for morphological robustness (0.30)
 * 3. Content-token recall coverage (0.15)
 * 4. Strict negation/antonym polarity guard so opposite claims ("safe" vs "not safe")
 *    are penalized heavily despite high word overlap.
 */
export function computeOfflineSemanticSimilarity(
  candidate: string,
  reference: string,
): { similarity: number; polarityConflict: boolean; method: "exact" | "normalized_exact" | "offline_hybrid" } {
  const trimmedA = candidate.trim();
  const trimmedB = reference.trim();
  if (!trimmedA || !trimmedB) {
    return { similarity: 0, polarityConflict: false, method: "offline_hybrid" };
  }
  if (trimmedA.toLowerCase() === trimmedB.toLowerCase()) {
    return { similarity: 1, polarityConflict: false, method: "exact" };
  }

  const normA = normalizeSemanticText(trimmedA);
  const normB = normalizeSemanticText(trimmedB);
  if (normA && normA === normB) {
    return { similarity: 1, polarityConflict: false, method: "normalized_exact" };
  }

  const tokensA = tokenizeSemantic(trimmedA);
  const tokensB = tokenizeSemantic(trimmedB);
  const polarityConflict =
    tokensA.length > 0
    && tokensB.length > 0
    && hasNegationPolarity(tokensA) !== hasNegationPolarity(tokensB);

  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();
  for (const tok of tokensA) freqA.set(tok, (freqA.get(tok) ?? 0) + 1);
  for (const tok of tokensB) freqB.set(tok, (freqB.get(tok) ?? 0) + 1);

  const tokenCos = mapCosineSimilarity(freqA, freqB);
  const gramCos = mapCosineSimilarity(charTrigrams(normA), charTrigrams(normB));

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let overlap = 0;
  for (const tok of setB) {
    if (setA.has(tok)) overlap += 1;
  }
  const recallB = setB.size > 0 ? overlap / setB.size : 0;

  // Substring containment boost ONLY when there is no polarity flip and reference has >= 4 chars.
  const containmentBoost =
    !polarityConflict && normB.length >= 4 && normA.includes(normB)
      ? 0.88
      : 0;

  let raw = Math.max(
    containmentBoost,
    0.55 * tokenCos + 0.30 * gramCos + 0.15 * recallB,
  );

  // Numeric mismatch guard: if both strings specify numbers (e.g. "8 pieces" vs "45 pieces"),
  // penalize when none of the numbers match so similar unit words don't spoof quantity accuracy.
  const numsA: string[] = normA.match(/\d+(?:\.\d+)?/g) ?? [];
  const numsB: string[] = normB.match(/\d+(?:\.\d+)?/g) ?? [];
  if (numsA.length > 0 && numsB.length > 0) {
    const sharedNum = numsB.some((num) => numsA.includes(num));
    if (!sharedNum) {
      raw *= 0.35;
    }
  }

  if (polarityConflict) {
    raw *= 0.15;
  }

  return {
    similarity: Math.max(0, Math.min(1, Number(raw.toFixed(4)))),
    polarityConflict,
    method: "offline_hybrid",
  };
}

export class HybridSemanticGrader {
  private readonly mode: "offline-hybrid" | "xenova-minilm";
  private readonly threshold: number;
  private readonly embeddingCache = new Map<string, number[]>();
  private effectiveMode: "offline-hybrid" | "xenova-minilm";
  private fallbackNotice: string | null = null;

  constructor(options?: {
    mode?: "offline-hybrid" | "xenova-minilm";
    threshold?: number;
  }) {
    this.mode = options?.mode ?? "offline-hybrid";
    this.threshold = options?.threshold ?? 0.72;
    this.effectiveMode = this.mode;

    if (
      this.mode === "xenova-minilm"
      && !isLocalXenovaModelCached()
      && process.env.EVAL_ALLOW_MODEL_DOWNLOAD !== "1"
    ) {
      this.effectiveMode = "offline-hybrid";
      this.fallbackNotice =
        "Xenova/all-MiniLM-L6-v2 weights are not cached locally; fell back to offline-hybrid semantic grader (set EVAL_ALLOW_MODEL_DOWNLOAD=1 to permit model download).";
    }
  }

  getActiveDescription(): string {
    if (this.effectiveMode === "xenova-minilm") {
      return "xenova-minilm (Xenova/all-MiniLM-L6-v2 384d embeddings + polarity/number guards)";
    }
    return this.fallbackNotice
      ? `offline-hybrid (${this.fallbackNotice})`
      : "offline-hybrid (domain-synonym token cosine + char-3gram cosine + polarity/numeric guards)";
  }

  private async getXenovaVector(text: string): Promise<number[]> {
    const cached = this.embeddingCache.get(text);
    if (cached) return cached;
    const { generateEmbedding } = await import("../embeddings.ts");
    const vector = await generateEmbedding(text);
    this.embeddingCache.set(text, vector);
    return vector;
  }

  async compare(
    candidate: string,
    reference: string,
    acceptableVariants: readonly string[] = [],
  ): Promise<SemanticMatchResult> {
    const targets = [reference, ...acceptableVariants].filter(Boolean);
    let best: SemanticMatchResult = {
      similarity: 0,
      matched: false,
      method: "offline_hybrid",
      polarityConflict: false,
    };

    for (const target of targets) {
      const offline = computeOfflineSemanticSimilarity(candidate, target);
      if (offline.method === "exact" || offline.method === "normalized_exact") {
        return {
          similarity: 1,
          matched: true,
          method: offline.method,
          polarityConflict: false,
        };
      }

      let similarity = offline.similarity;
      let method: SemanticMatchResult["method"] = offline.method;

      if (this.effectiveMode === "xenova-minilm" && !offline.polarityConflict) {
        try {
          const [vecA, vecB] = await Promise.all([
            this.getXenovaVector(candidate),
            this.getXenovaVector(target),
          ]);
          const embSim = Math.max(0, vectorCosineSimilarity(vecA, vecB));
          similarity = Number((0.6 * embSim + 0.4 * offline.similarity).toFixed(4));
          method = "xenova_minilm";
        } catch {
          this.effectiveMode = "offline-hybrid";
        }
      }

      const matched = similarity >= this.threshold && !offline.polarityConflict;
      if (similarity > best.similarity) {
        best = {
          similarity,
          matched,
          method,
          polarityConflict: offline.polarityConflict,
        };
      }
    }

    return best;
  }
}
