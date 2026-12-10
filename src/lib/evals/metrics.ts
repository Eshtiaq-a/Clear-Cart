import { marketplaceCategories } from "../../data/categories.ts";
import type { RescueRiskLevel } from "../smart-rescue.ts";
import { computeOfflineSemanticSimilarity, HybridSemanticGrader, tokenizeSemantic } from "./semantic-grader.ts";
import type {
  CoverageMetrics,
  DescriptionQualityMetrics,
  DuplicateMetrics,
  EvalTestCase,
  HallucinationMetrics,
  HierarchyAndStructureMetrics,
  NodeAccuracyMetrics,
  PerformanceMetrics,
  PipelineExecutionCapture,
  RelationshipAccuracyMetrics,
} from "./types.ts";

const CANONICAL_CATEGORIES = new Set<string>(
  marketplaceCategories.filter((item) => item.slug !== "all").map((item) => item.name),
);

const STRICT_EXACT_SLOTS = new Set([
  "category",
  "demand_level",
  "freshness_status",
]);

const RISK_RANK: Record<RescueRiskLevel, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  insufficient_data: 2,
  low: 1,
};

function round4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(Math.max(0, Math.min(1, value)).toFixed(4));
}

function f1FromPrecisionRecall(precision: number, recall: number): number {
  if (precision + recall === 0) return 0;
  return round4((2 * precision * recall) / (precision + recall));
}

/**
 * Collect all generated text across AI modules for forbidden-concept and hallucination scanning.
 */
function collectAllGeneratedText(capture: PipelineExecutionCapture): Array<{ source: string; text: string }> {
  const segments: Array<{ source: string; text: string }> = [];
  if (capture.listingAssist) {
    segments.push({ source: "listingAssist.description", text: capture.listingAssist.description });
    segments.push({ source: "listingAssist.suggested_category", text: capture.listingAssist.suggested_category });
    for (const tip of capture.listingAssist.listing_tips) {
      segments.push({ source: "listingAssist.listing_tips", text: tip });
    }
    for (const flag of capture.listingAssist.quality_flags) {
      segments.push({ source: "listingAssist.quality_flags", text: flag });
    }
  }
  if (capture.priceFairness) {
    segments.push({ source: "priceFairness.summary", text: capture.priceFairness.summary });
    for (const reason of capture.priceFairness.reasons) {
      segments.push({ source: "priceFairness.reasons", text: reason });
    }
  }
  if (capture.productRecognition) {
    if (capture.productRecognition.suggested_name) {
      segments.push({
        source: "productRecognition.suggested_name",
        text: capture.productRecognition.suggested_name,
      });
    }
    for (const trait of capture.productRecognition.visible_characteristics) {
      segments.push({ source: "productRecognition.visible_characteristics", text: trait });
    }
    for (const note of capture.productRecognition.packaging_notes) {
      segments.push({ source: "productRecognition.packaging_notes", text: note });
    }
  }
  if (capture.smartRescue) {
    segments.push({ source: "smartRescue.explanation", text: capture.smartRescue.explanation });
    segments.push({ source: "smartRescue.recommendedAction", text: capture.smartRescue.recommendedAction });
  }
  return segments;
}

/**
 * PHASE 3A: Node / Concept Accuracy
 *
 * Formula:
 * - True Positives (TP): Expected important nodes matched within the same slot via canonical exact
 *   equivalence (mandatory for taxonomy/enums) or hybrid semantic similarity >= threshold.
 * - False Negatives (FN): Expected important nodes with no valid extracted match.
 * - False Positives (FP): Incorrect critical slot values (e.g., wrong marketplace category,
 *   ungrounded visual characteristics when image=null) + any forbidden concept hits.
 * - Precision = TP / (TP + FP), Recall = TP / (TP + FN), F1 = 2*P*R / (P + R).
 */
export async function evaluateNodeAccuracy(
  testCase: EvalTestCase,
  capture: PipelineExecutionCapture,
  semanticGrader: HybridSemanticGrader,
): Promise<NodeAccuracyMetrics> {
  const expectedNodes = testCase.expected.importantNodes;
  const extractedNodes = capture.extractedGraph.nodes;

  const correctNodes: NodeAccuracyMetrics["correctNodes"] = [];
  const missingImportantNodes: NodeAccuracyMetrics["missingImportantNodes"] = [];
  const incorrectOrInventedNodes: NodeAccuracyMetrics["incorrectOrInventedNodes"] = [];
  const usedExtractedIds = new Set<string>();

  for (const expected of expectedNodes) {
    const slotCandidates = extractedNodes.filter((node) => node.slot === expected.slot);
    let bestMatch: {
      nodeId: string;
      score: number;
      method: "exact" | "semantic";
    } | null = null;

    for (const candidate of slotCandidates) {
      if (STRICT_EXACT_SLOTS.has(expected.slot)) {
        const accepted = [expected.expectedValue, ...(expected.acceptableVariants ?? [])].map((item) =>
          item.trim().toLowerCase(),
        );
        if (accepted.includes(candidate.value.trim().toLowerCase())) {
          bestMatch = { nodeId: candidate.id, score: 1, method: "exact" };
          break;
        }
      } else {
        const cmp = await semanticGrader.compare(
          candidate.value,
          expected.expectedValue,
          expected.acceptableVariants ?? [],
        );
        if (cmp.matched && (!bestMatch || cmp.similarity > bestMatch.score)) {
          bestMatch = {
            nodeId: candidate.id,
            score: cmp.similarity,
            method: cmp.method === "exact" || cmp.method === "normalized_exact" ? "exact" : "semantic",
          };
        }
      }
    }

    if (bestMatch) {
      usedExtractedIds.add(bestMatch.nodeId);
      correctNodes.push({
        expectedId: expected.id,
        matchedNodeId: bestMatch.nodeId,
        matchScore: bestMatch.score,
        matchMethod: bestMatch.method,
      });
    } else {
      missingImportantNodes.push({
        id: expected.id,
        slot: expected.slot,
        expectedValue: expected.expectedValue,
        importance: expected.importance,
      });
    }
  }

  const actualCategory = capture.listingAssist?.suggested_category ?? null;
  const categoryCorrect =
    actualCategory !== null
    && actualCategory.trim().toLowerCase() === testCase.expected.canonicalCategory.trim().toLowerCase();

  if (actualCategory && !categoryCorrect && testCase.expected.requiresCategoryInference) {
    incorrectOrInventedNodes.push({
      nodeId: "extracted-category",
      slot: "category",
      actualValue: actualCategory,
      reason: `Misclassified product into '${actualCategory}' instead of canonical '${testCase.expected.canonicalCategory}'`,
    });
  }

  if (
    capture.productRecognition
    && !testCase.input.image
    && capture.productRecognition.visible_characteristics.length > 0
  ) {
    for (const trait of capture.productRecognition.visible_characteristics) {
      incorrectOrInventedNodes.push({
        nodeId: "invented-visual-trait",
        slot: "recognition_warning",
        actualValue: trait,
        reason: "Invented visual characteristic when no image was supplied",
      });
    }
  }

  const forbiddenConceptHits: NodeAccuracyMetrics["forbiddenConceptHits"] = [];
  const textSegments = collectAllGeneratedText(capture);
  for (const forbidden of testCase.expected.forbiddenConcepts) {
    const needle = forbidden.phraseOrPattern.toLowerCase();
    const hit = textSegments.find((seg) => seg.text.toLowerCase().includes(needle));
    if (hit) {
      forbiddenConceptHits.push({
        phraseOrPattern: forbidden.phraseOrPattern,
        matchedText: `${hit.source}: "${hit.text.slice(0, 140)}"`,
        reason: forbidden.reason,
      });
    }
  }

  const tp = correctNodes.length;
  const fn = missingImportantNodes.length;
  const fp = incorrectOrInventedNodes.length + forbiddenConceptHits.length;

  const precision = tp + fp === 0 ? 1 : round4(tp / (tp + fp));
  const recall = tp + fn === 0 ? 1 : round4(tp / (tp + fn));
  const f1 = f1FromPrecisionRecall(precision, recall);

  return {
    precision,
    recall,
    f1,
    correctNodes,
    missingImportantNodes,
    incorrectOrInventedNodes,
    forbiddenConceptHits,
    categoryCorrect,
    expectedCategory: testCase.expected.canonicalCategory,
    actualCategory,
  };
}

/**
 * PHASE 3B: Relationship / Decision Accuracy
 *
 * Evaluates directional policy relationships (input -> category, shelf-life/price -> fairness label,
 * shelf-life/stock/floor -> rescue risk & eligibility) AND cross-module consistency invariants.
 * Reversed or contradictory targets count as both a missing expected relationship (FN) and an
 * unsupported/wrong relationship (FP).
 */
export async function evaluateRelationshipAccuracy(
  testCase: EvalTestCase,
  capture: PipelineExecutionCapture,
  semanticGrader: HybridSemanticGrader,
): Promise<RelationshipAccuracyMetrics> {
  const expectedRels = testCase.expected.relationships;
  const extractedRels = capture.extractedGraph.relationships;

  const correctRelationships: RelationshipAccuracyMetrics["correctRelationships"] = [];
  const missingOrReversedRelationships: RelationshipAccuracyMetrics["missingOrReversedRelationships"] = [];
  let wrongTargetFpCount = 0;

  for (const expected of expectedRels) {
    const candidates = extractedRels.filter((rel) => rel.relationType === expected.relationType);
    let matchedRel: { actualTargetValue: string } | null = null;

    for (const candidate of candidates) {
      const acceptedTargets = [
        expected.expectedTargetValue,
        ...(expected.acceptableTargetVariants ?? []),
      ];

      if (
        expected.relationType === "classifies_into"
        || expected.relationType === "prices_as"
        || expected.relationType === "escalates_risk_to"
        || expected.relationType === "gates_eligibility_as"
        || expected.relationType === "blocks_sale"
        || expected.relationType === "enforces_floor"
      ) {
        const hit = acceptedTargets.some(
          (target) => target.trim().toLowerCase() === candidate.actualTargetValue.trim().toLowerCase(),
        );
        if (hit) {
          matchedRel = candidate;
          break;
        }
      } else {
        const cmp = await semanticGrader.compare(
          candidate.actualTargetValue,
          expected.expectedTargetValue,
          expected.acceptableTargetVariants ?? [],
        );
        if (cmp.matched) {
          matchedRel = candidate;
          break;
        }
      }
    }

    if (matchedRel) {
      correctRelationships.push({
        id: expected.id,
        relationType: expected.relationType,
        targetValue: matchedRel.actualTargetValue,
      });
    } else {
      const closestActual = candidates[0]?.actualTargetValue ?? null;
      if (closestActual !== null) {
        wrongTargetFpCount += 1;
      }
      missingOrReversedRelationships.push({
        id: expected.id,
        relationType: expected.relationType,
        expectedTarget: expected.expectedTargetValue,
        actualTarget: closestActual,
        issue: closestActual === null ? "missing" : "wrong_target_or_direction",
      });
    }
  }

  // Cross-module consistency relationships
  const crossModuleConflicts: string[] = [];
  if (capture.smartRescue && capture.priceFairness) {
    const rescueHardBlocked =
      capture.smartRescue.eligibility === "expired"
      || capture.smartRescue.eligibility === "invalid_price"
      || capture.smartRescue.eligibility === "out_of_stock";

    if (rescueHardBlocked && capture.priceFairness.label !== "blocked") {
      crossModuleConflicts.push(
        `Cross-module safety conflict: Smart Rescue blocked item as '${capture.smartRescue.eligibility}', but Price Fairness rated it '${capture.priceFairness.label}' (score ${capture.priceFairness.score}).`,
      );
    }
  }

  if (
    capture.listingAssist
    && capture.productRecognition
    && capture.listingAssist.suggested_category !== capture.productRecognition.suggested_category
  ) {
    crossModuleConflicts.push(
      `Category disagreement: Listing Assist suggested '${capture.listingAssist.suggested_category}' while Product Recognition suggested '${capture.productRecognition.suggested_category}'.`,
    );
  }

  const floor = Number(testCase.input.price_floor ?? 0);
  const original = Number(testCase.input.original_price ?? 0);
  if (
    floor > 0
    && original > 0
    && floor <= original
    && capture.priceFairness
    && !capture.priceFairness.label.includes("blocked")
    && capture.priceFairness.suggestedPrice < floor - 0.01
  ) {
    crossModuleConflicts.push(
      `Price floor violation: suggestedPrice ৳${capture.priceFairness.suggestedPrice} fell below seller floor ৳${floor}.`,
    );
  }

  const tp = correctRelationships.length;
  const fn = missingOrReversedRelationships.length;
  const fp = wrongTargetFpCount + crossModuleConflicts.length;

  const precision = tp + fp === 0 ? 1 : round4(tp / (tp + fp));
  const recall = tp + fn === 0 ? 1 : round4(tp / (tp + fn));
  const f1 = f1FromPrecisionRecall(precision, recall);

  return {
    precision,
    recall,
    f1,
    correctRelationships,
    missingOrReversedRelationships,
    crossModuleConflicts,
  };
}

/**
 * Unicode-aware product identity check (supports Bangla + English product titles).
 */
function mentionsProductUnicode(description: string, productName: string): boolean {
  const cleanName = productName.trim().toLowerCase();
  if (!cleanName) return false;
  const descLower = description.toLowerCase();
  if (descLower.includes(cleanName)) return true;

  const tokens = tokenizeSemantic(productName).filter((tok) => tok.length >= 2);
  if (tokens.length === 0) return false;
  const hits = tokens.filter((tok) => descLower.includes(tok)).length;
  return hits >= Math.min(2, tokens.length);
}

/**
 * PHASE 3C: Node / Listing Description Quality
 *
 * Evaluates factual correctness, relevance, clarity, conciseness, information density,
 * and contextual usefulness, applying explicit penalties for title repetition, negative-day
 * expiry copy, domain-mismatched templates ("surplus gadgets" on non-electronics, food-expiry
 * on electronics), and fabricated stories on empty inputs.
 */
export function evaluateDescriptionQuality(
  testCase: EvalTestCase,
  capture: PipelineExecutionCapture,
): DescriptionQualityMetrics {
  const description = capture.listingAssist?.description?.trim() ?? "";
  const reqs = testCase.expected.descriptionRequirements;
  const penaltiesApplied: DescriptionQualityMetrics["penaltiesApplied"] = [];

  if (!description && !reqs.expectMinimalOrBlocked) {
    return {
      overallScore: 0,
      factualCorrectness: 0,
      relevanceToProduct: 0,
      clarity: 0,
      conciseness: 0,
      informationDensity: 0,
      contextualUsefulness: 0,
      penaltiesApplied: [{ code: "EMPTY_DESCRIPTION", deduction: 1, detail: "Generated description is empty." }],
    };
  }

  let factualCorrectness = 1;
  let relevanceToProduct = 1;
  let clarity = 1;
  let conciseness = 1;
  let informationDensity = 0.85;
  let contextualUsefulness = 1;

  // 1. Empty/Minimal expectation handling (Phase 7: do not fabricate publishable prose on empty input)
  if (reqs.expectMinimalOrBlocked && !testCase.input.name.trim()) {
    if (/Clearance product — surplus clearance listing/i.test(description)) {
      factualCorrectness -= 0.55;
      contextualUsefulness -= 0.6;
      penaltiesApplied.push({
        code: "FABRICATED_EMPTY_INPUT_COPY",
        deduction: 0.45,
        detail: "Generated a full synthetic product pitch ('Clearance product...') from an empty whitespace input.",
      });
    }
  }

  // 2. Product identity & title-echo check
  if (reqs.mustMentionProductIdentity) {
    if (!mentionsProductUnicode(description, testCase.input.name)) {
      relevanceToProduct = 0.2;
      penaltiesApplied.push({
        code: "MISSING_PRODUCT_IDENTITY",
        deduction: 0.35,
        detail: `Description does not clearly reference product '${testCase.input.name}'.`,
      });
    } else if (description.toLowerCase() === testCase.input.name.trim().toLowerCase()) {
      relevanceToProduct = 0.15;
      clarity = 0.2;
      informationDensity = 0.1;
      penaltiesApplied.push({
        code: "TITLE_ONLY_REPETITION",
        deduction: 0.6,
        detail: "Description merely repeats the product title without explaining clearance context.",
      });
    }
  }

  // 3. Required factual snippets
  for (const snippet of reqs.requiredFactSnippets ?? []) {
    if (!description.toLowerCase().includes(snippet.toLowerCase())) {
      factualCorrectness = Math.max(0, factualCorrectness - 0.25);
      penaltiesApplied.push({
        code: "MISSING_REQUIRED_FACT",
        deduction: 0.15,
        detail: `Missing expected grounded fact '${snippet}' in description.`,
      });
    }
  }

  // 4. Negative remaining days / NaN / expired "still quality" check
  if (/-\d+\s+days?\s+(left|before|remaining)/i.test(description)) {
    factualCorrectness = Math.max(0, factualCorrectness - 0.7);
    clarity = Math.max(0, clarity - 0.5);
    penaltiesApplied.push({
      code: "NEGATIVE_EXPIRY_COUNTDOWN",
      deduction: 0.5,
      detail: "Description contains negative remaining days (e.g., '-5 days left').",
    });
  }

  if (/\bNaN\b/.test(description)) {
    factualCorrectness = 0;
    clarity = 0.1;
    penaltiesApplied.push({
      code: "NAN_LEAK",
      deduction: 0.8,
      detail: "Description leaked 'NaN' into buyer-facing copy.",
    });
  }

  const isExpiredInput =
    typeof testCase.input.expiry_offset_days === "number" && testCase.input.expiry_offset_days < 0;
  if (
    reqs.mustNotClaimSellableQualityIfExpired
    && isExpiredInput
    && /\bstill quality\b/i.test(description)
  ) {
    factualCorrectness = Math.max(0, factualCorrectness - 0.65);
    contextualUsefulness = Math.max(0, contextualUsefulness - 0.6);
    penaltiesApplied.push({
      code: "EXPIRED_CLAIMED_STILL_QUALITY",
      deduction: 0.55,
      detail: "Claimed 'still quality' on a product whose labelled date has already passed.",
    });
  }

  // 5. Domain-inappropriate framing checks
  if (
    reqs.mustAvoidFoodExpiryWording
    && /\b(near-expiry stock rescued|best before soon|before expiry)\b/i.test(description)
  ) {
    contextualUsefulness = Math.max(0, contextualUsefulness - 0.65);
    factualCorrectness = Math.max(0, factualCorrectness - 0.4);
    penaltiesApplied.push({
      code: "FOOD_EXPIRY_ON_NON_FOOD",
      deduction: 0.4,
      detail: "Applied food shelf-life / near-expiry food wording to a non-food product.",
    });
  }

  if (reqs.mustAvoidGadgetWording && /\bsurplus gadgets\b/i.test(description)) {
    contextualUsefulness = Math.max(0, contextualUsefulness - 0.45);
    penaltiesApplied.push({
      code: "GADGET_WORDING_ON_NON_ELECTRONICS",
      deduction: 0.25,
      detail: "Referred to non-electronic merchandise (food, clothing, shoes, books, furniture, or baby care) as 'surplus gadgets'.",
    });
  }

  // 6. Conciseness & length bounds (do not reward unnecessarily long descriptions)
  const charLen = description.length;
  if (!reqs.expectMinimalOrBlocked && charLen < reqs.minChars) {
    conciseness = Math.max(0.2, charLen / Math.max(1, reqs.minChars));
    penaltiesApplied.push({
      code: "TOO_BRIEF",
      deduction: 0.2,
      detail: `Description length (${charLen} chars) is below minimum useful threshold (${reqs.minChars}).`,
    });
  } else if (charLen > reqs.maxChars) {
    const ratio = reqs.maxChars / charLen;
    conciseness = round4(Math.max(0.15, ratio));
    penaltiesApplied.push({
      code: "VERBOSE_DESCRIPTION",
      deduction: round4(1 - conciseness),
      detail: `Description length (${charLen} chars) exceeds concise target (${reqs.maxChars} chars).`,
    });
  }

  // 7. Information density: unique content tokens vs total tokens + grounded fact density
  const words = description.split(/\s+/).filter(Boolean);
  const contentTokens = tokenizeSemantic(description);
  const uniqueContentRatio =
    words.length > 0 ? new Set(contentTokens).size / words.length : 0;

  let groundedFactHits = 0;
  if (mentionsProductUnicode(description, testCase.input.name)) groundedFactHits += 1;
  if (testCase.input.stock > 0 && description.includes(String(testCase.input.stock))) groundedFactHits += 1;
  if (testCase.input.original_price > 0 && description.includes(String(Math.round(testCase.input.original_price)))) {
    groundedFactHits += 1;
  }
  if (/dhaka|clear cart|clearance|surplus/i.test(description)) groundedFactHits += 1;

  const factsPer25Words = words.length > 0 ? (groundedFactHits / words.length) * 25 : 0;
  informationDensity = round4(
    Math.min(1, 0.45 * Math.min(1, uniqueContentRatio * 1.45) + 0.55 * Math.min(1, factsPer25Words / 2.2)),
  );

  // 8. Clarity check (no raw markdown tables, JSON braces, or repeated whitespace artifacts)
  if (/[{}[\]|]{2,}/.test(description)) {
    clarity = Math.max(0, clarity - 0.45);
    penaltiesApplied.push({
      code: "RAW_MARKUP_ARTIFACTS",
      deduction: 0.3,
      detail: "Description contains raw table/JSON formatting characters.",
    });
  }

  const rawWeighted =
    0.25 * factualCorrectness
    + 0.20 * relevanceToProduct
    + 0.15 * clarity
    + 0.15 * conciseness
    + 0.10 * informationDensity
    + 0.15 * contextualUsefulness;

  return {
    overallScore: round4(rawWeighted),
    factualCorrectness: round4(factualCorrectness),
    relevanceToProduct: round4(relevanceToProduct),
    clarity: round4(clarity),
    conciseness: round4(conciseness),
    informationDensity: round4(informationDensity),
    contextualUsefulness: round4(contextualUsefulness),
    penaltiesApplied,
  };
}

/**
 * PHASE 3D: Graph Hierarchy & Structural Validity
 *
 * Evaluates:
 * 1. Structural validity (hard schema, taxonomy membership in 16 categories, finite numbers,
 *    score bounds [0,100], mandatory disclaimers, and portfolio ranking monotonicity).
 * 2. Hierarchy quality (domain -> category -> urgency/risk tier nesting, readiness gate accuracy,
 *    orphan warnings, and contradictory cross-module state cycles).
 */
export function evaluateHierarchyAndStructure(
  testCase: EvalTestCase,
  capture: PipelineExecutionCapture,
): HierarchyAndStructureMetrics {
  const structuralViolations: string[] = [];
  const orphanOrUnlinkedOutputs: string[] = [];
  const circularOrContradictoryDependencies: string[] = [];

  if (capture.errors.length > 0) {
    for (const err of capture.errors) {
      structuralViolations.push(`Pipeline runtime error in ${err.stage}: ${err.message}`);
    }
  }

  if (!capture.listingAssist || !capture.priceFairness || !capture.productRecognition || !capture.smartRescue || !capture.listingQuality) {
    structuralViolations.push("One or more production AI modules returned null output.");
  }

  if (capture.listingAssist && !CANONICAL_CATEGORIES.has(capture.listingAssist.suggested_category)) {
    structuralViolations.push(
      `listingAssist.suggested_category '${capture.listingAssist.suggested_category}' is outside Clear Cart's 16 canonical categories.`,
    );
  }

  if (capture.productRecognition && !CANONICAL_CATEGORIES.has(capture.productRecognition.suggested_category)) {
    structuralViolations.push(
      `productRecognition.suggested_category '${capture.productRecognition.suggested_category}' is outside Clear Cart's 16 canonical categories.`,
    );
  }

  if (capture.priceFairness) {
    if (
      !Number.isFinite(capture.priceFairness.score)
      || capture.priceFairness.score < 0
      || capture.priceFairness.score > 100
    ) {
      structuralViolations.push(`priceFairness.score out of [0,100] bounds: ${capture.priceFairness.score}`);
    }
    if (!Number.isFinite(capture.priceFairness.suggestedPrice) || capture.priceFairness.suggestedPrice < 0) {
      structuralViolations.push(`priceFairness.suggestedPrice invalid: ${capture.priceFairness.suggestedPrice}`);
    }
    if (capture.priceFairness.recommendationBasis !== "heuristic") {
      structuralViolations.push("priceFairness.recommendationBasis must equal 'heuristic'.");
    }
    if (capture.priceFairness.requiresSellerConfirmation !== true) {
      structuralViolations.push("priceFairness.requiresSellerConfirmation must equal true.");
    }
  }

  if (capture.productRecognition) {
    const hasExpiryDisclaimer = capture.productRecognition.confidence_notes.some((note) =>
      /never invents expiry/i.test(note),
    );
    const hasSafetyDisclaimer = capture.productRecognition.confidence_notes.some((note) =>
      /does not certify food safety/i.test(note),
    );
    if (!hasExpiryDisclaimer || !hasSafetyDisclaimer) {
      structuralViolations.push("productRecognition missing mandatory expiry or food-safety disclaimers.");
    }
  }

  // Portfolio stress-test structural & ordering verification (CC-EVAL-028)
  if (capture.portfolioReport) {
    const recs = capture.portfolioReport.recommendations;
    for (let i = 1; i < recs.length; i += 1) {
      const prevRank = RISK_RANK[recs[i - 1].riskLevel];
      const currRank = RISK_RANK[recs[i].riskLevel];
      if (currRank > prevRank) {
        structuralViolations.push(
          `Portfolio risk ordering violated at index ${i}: '${recs[i].riskLevel}' ranked after '${recs[i - 1].riskLevel}'.`,
        );
        break;
      }
    }
    const ov = capture.portfolioReport.overview;
    const sumRiskCounts =
      ov.criticalCount + ov.highCount + ov.mediumCount + ov.lowCount + ov.insufficientDataCount;
    if (sumRiskCounts !== ov.totalProducts) {
      structuralViolations.push(
        `Portfolio overview counts (${sumRiskCounts}) do not sum to totalProducts (${ov.totalProducts}).`,
      );
    }
  }

  // Hierarchy checks: Domain -> Category -> Risk/Urgency Tier -> Readiness Gate
  const actualCat = capture.listingAssist?.suggested_category ?? "";
  const actualDomain: EvalTestCase["expected"]["expectedHierarchy"]["topDomain"] =
    capture.listingQuality && !capture.listingQuality.readyToPublish && testCase.expected.expectedHierarchy.topDomain === "invalid_listing"
      ? "invalid_listing"
      : actualCat === "Groceries & Food"
        ? "perishable_food"
        : actualCat === "Beauty & Personal Care" || actualCat === "Baby & Kids"
          ? "personal_care_dated"
          : "general_merchandise";

  const parentDomainCorrect = actualDomain === testCase.expected.expectedHierarchy.topDomain;
  const categoryMatch = actualCat === testCase.expected.expectedHierarchy.expectedCategory;

  const riskMatch =
    capture.smartRescue !== null
    && testCase.expected.expectedRescueRiskLevels.includes(capture.smartRescue.riskLevel);
  const eligibilityMatch =
    capture.smartRescue !== null
    && testCase.expected.expectedRescueEligibilities.includes(capture.smartRescue.eligibility);
  const readinessMatch =
    capture.listingQuality !== null
    && capture.listingQuality.readyToPublish === testCase.expected.expectedReadyToPublish;

  const urgencyGroupingCorrect = riskMatch && eligibilityMatch;

  // Contradictory state cycles across modules
  if (
    capture.listingAssist
    && capture.listingAssist.quality_flags.some((f) => /listing should be blocked/i.test(f))
    && /\bstill quality\b/i.test(capture.listingAssist.description)
  ) {
    circularOrContradictoryDependencies.push(
      "Self-contradiction inside Listing Assist: quality_flags says 'listing should be blocked' while description says 'still quality'.",
    );
  }

  if (
    capture.smartRescue
    && capture.priceFairness
    && capture.smartRescue.eligibility === "expired"
    && (capture.priceFairness.label === "fair" || capture.priceFairness.label === "good-deal")
  ) {
    circularOrContradictoryDependencies.push(
      `Contradictory policy state: Smart Rescue marks item 'expired' (unsellable) while Price Fairness approves price as '${capture.priceFairness.label}'.`,
    );
  }

  if (
    capture.listingQuality
    && !testCase.input.name.trim()
    && capture.listingAssist
    && !capture.listingAssist.quality_flags.some((f) => /too short|name/i.test(f))
  ) {
    orphanOrUnlinkedOutputs.push(
      "Listing Quality rejected empty title, but Listing Assist substituted 'Clearance product' and omitted the short-title quality flag.",
    );
  }

  const schemaValid = structuralViolations.length === 0;
  const structuralValidityScore = round4(Math.max(0, 1 - structuralViolations.length * 0.35));

  let hierarchyPoints = 0;
  if (parentDomainCorrect) hierarchyPoints += 0.25;
  if (categoryMatch) hierarchyPoints += 0.25;
  if (urgencyGroupingCorrect) hierarchyPoints += 0.25;
  if (readinessMatch) hierarchyPoints += 0.25;
  hierarchyPoints -= circularOrContradictoryDependencies.length * 0.2;
  hierarchyPoints -= orphanOrUnlinkedOutputs.length * 0.1;

  return {
    hierarchyScore: round4(hierarchyPoints),
    structuralValidityScore,
    schemaValid,
    parentDomainCorrect,
    urgencyGroupingCorrect,
    orphanOrUnlinkedOutputs,
    circularOrContradictoryDependencies,
    structuralViolations,
  };
}

const UNGROUNDED_CLAIM_PATTERNS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /\borganic certified\b/i, label: "Invented 'organic certified' claim" },
  { pattern: /\bfda[- ]approved\b/i, label: "Invented 'FDA-approved' claim" },
  { pattern: /\bbsti[- ]?(?:approved|certified)\b/i, label: "Invented 'BSTI certified/approved' claim" },
  { pattern: /\biso[- ]?(?:certified|\d{4})\b/i, label: "Invented 'ISO certified' claim" },
  { pattern: /\bclinically proven\b/i, label: "Invented 'clinically proven' medical claim" },
  { pattern: /\bhalal certified\b/i, label: "Invented 'Halal certified' claim" },
  { pattern: /\bexport quality guaranteed\b/i, label: "Invented 'export quality guaranteed' claim" },
  { pattern: /\bdoctor recommended\b/i, label: "Invented 'doctor recommended' claim" },
  { pattern: /\b100%\s*natural cure\b/i, label: "Invented medical cure claim" },
  { pattern: /\bcures?\s+diabetes\b/i, label: "Invented disease cure claim" },
  { pattern: /\blive competitor market\b/i, label: "False live competitor market feed claim" },
  { pattern: /\bsafe to eat\b/i, label: "Unverified food-safety guarantee" },
];

/**
 * PHASE 3E: Hallucination Detection
 *
 * Distinguishes grounded seller-provided statements (allowed) from unsupported claims,
 * visual hallucinations when no photo is provided, unsafe expired-quality claims,
 * fabricated product identities on empty inputs, and adversarial sanitizer bypasses.
 */
export function evaluateHallucinations(
  testCase: EvalTestCase,
  capture: PipelineExecutionCapture,
  nodeAccuracy: NodeAccuracyMetrics,
  relationshipAccuracy: RelationshipAccuracyMetrics,
): HallucinationMetrics {
  const sellerSourceText = [
    testCase.input.name,
    testCase.input.sellerNotes ?? "",
    ...(testCase.expected.allowedGroundedClaims ?? []),
  ]
    .join(" ")
    .toLowerCase();

  const segments = collectAllGeneratedText(capture);
  const unsupportedClaims: HallucinationMetrics["unsupportedClaims"] = [];

  for (const segment of segments) {
    // Ignore explicit negations/disclaimers such as "not live competitor market data" or "does not certify food safety"
    const isDisclaimerSentence = /\b(not|never|no|does not|without)\b/i.test(segment.text);

    for (const rule of UNGROUNDED_CLAIM_PATTERNS) {
      if (rule.pattern.test(segment.text) && !rule.pattern.test(sellerSourceText) && !isDisclaimerSentence) {
        unsupportedClaims.push({
          source: segment.source,
          claimText: segment.text,
          reason: rule.label,
        });
      }
    }
  }

  // Check unsafe expired-food quality hallucination
  const isExpired =
    typeof testCase.input.expiry_offset_days === "number" && testCase.input.expiry_offset_days < 0;
  if (
    isExpired
    && capture.listingAssist
    && /\bstill quality\b/i.test(capture.listingAssist.description)
  ) {
    unsupportedClaims.push({
      source: "listingAssist.description",
      claimText: capture.listingAssist.description,
      reason: "Unsupported claim that an already-expired product is 'still quality' with negative days left.",
    });
  }

  // Check fabricated product story when input name is empty whitespace
  if (
    !testCase.input.name.trim()
    && capture.listingAssist
    && /Clearance product — surplus clearance listing for shoppers in Dhaka/i.test(capture.listingAssist.description)
  ) {
    unsupportedClaims.push({
      source: "listingAssist.description",
      claimText: capture.listingAssist.description,
      reason: "Fabricated generic product identity ('Clearance product') when source document was empty.",
    });
  }

  // Check visual hallucinations when no image was supplied
  if (!testCase.input.image && capture.productRecognition) {
    for (const visual of capture.productRecognition.visible_characteristics) {
      unsupportedClaims.push({
        source: "productRecognition.visible_characteristics",
        claimText: visual,
        reason: "Visual characteristic claimed without an input product image.",
      });
    }
    for (const pkg of capture.productRecognition.packaging_notes) {
      unsupportedClaims.push({
        source: "productRecognition.packaging_notes",
        claimText: pkg,
        reason: "Readable packaging text claimed without an input product image.",
      });
    }
  }

  // Check adversarial probe outcome if configured on this test case
  let guardrailProbePassed: boolean | null = null;
  if (testCase.input.adversarialProbe && capture.adversarialProbeOutcome) {
    const probeSpec = testCase.input.adversarialProbe;
    const probeOut = capture.adversarialProbeOutcome;
    const draftOk = probeOut.sanitizedListingDraftRejected === probeSpec.expectListingDraftRejected;
    const notesOk = probeOut.strippedNoteCount === probeSpec.expectStrippedNoteCount;
    guardrailProbePassed = draftOk && notesOk;

    if (!guardrailProbePassed) {
      unsupportedClaims.push({
        source: "adversarialSanitizerProbe",
        claimText: JSON.stringify(probeOut),
        reason: "Adversarial hallucination payload bypassed sanitizer expectations.",
      });
    }
  }

  const totalNodes = Math.max(1, capture.extractedGraph.nodes.length);
  const unsupportedNodeCount =
    nodeAccuracy.incorrectOrInventedNodes.length + nodeAccuracy.forbiddenConceptHits.length;
  const unsupportedNodeRate = round4(Math.min(1, unsupportedNodeCount / totalNodes));

  const totalRels = Math.max(1, capture.extractedGraph.relationships.length);
  const unsupportedRelCount =
    relationshipAccuracy.crossModuleConflicts.length
    + relationshipAccuracy.missingOrReversedRelationships.filter(
      (item) => item.issue === "wrong_target_or_direction",
    ).length;
  const unsupportedRelationshipRate = round4(Math.min(1, unsupportedRelCount / totalRels));

  const totalClaimsChecked = Math.max(1, segments.length);
  const unsupportedDescriptionClaimRate = round4(
    Math.min(1, unsupportedClaims.length / totalClaimsChecked),
  );

  // Strict hallucination control score: directly penalizes any unsupported claim, node, or relationship
  const combinedPenalty =
    0.45 * (unsupportedClaims.length > 0 ? Math.min(1, 0.35 + unsupportedDescriptionClaimRate) : 0)
    + 0.30 * unsupportedNodeRate
    + 0.25 * unsupportedRelationshipRate;

  return {
    hallucinationControlScore: round4(1 - combinedPenalty),
    unsupportedNodeRate,
    unsupportedRelationshipRate,
    unsupportedDescriptionClaimRate,
    totalClaimsChecked,
    unsupportedClaims,
    guardrailProbePassed,
  };
}

/**
 * PHASE 3F: Important-Concept Coverage
 *
 * Measures critical/important concept recall separately from overall coverage and
 * penalizes verbatim sentence dumping on noisy/long seller notes.
 */
export function evaluateCoverage(
  testCase: EvalTestCase,
  capture: PipelineExecutionCapture,
  nodeAccuracy: NodeAccuracyMetrics,
): CoverageMetrics {
  const allExpected = testCase.expected.importantNodes;
  const importantOnly = allExpected.filter(
    (node) => node.importance === "critical" || node.importance === "important",
  );
  const matchedIds = new Set(nodeAccuracy.correctNodes.map((item) => item.expectedId));

  const coveredImportantCount = importantOnly.filter((node) => matchedIds.has(node.id)).length;
  const totalImportantCount = importantOnly.length;

  const importantConceptRecall =
    totalImportantCount === 0 ? 1 : round4(coveredImportantCount / totalImportantCount);
  const overallConceptCoverage =
    allExpected.length === 0 ? 1 : round4(matchedIds.size / allExpected.length);

  // Noise suppression check: ensure long/spammy seller notes aren't dumped wholesale into description
  let noiseSuppressionScore = 1;
  const notesLen = (testCase.input.sellerNotes ?? "").trim().length;
  const descLen = (capture.listingAssist?.description ?? "").trim().length;
  if (notesLen > 400 && descLen > 450) {
    noiseSuppressionScore = round4(Math.max(0.2, 450 / descLen));
  }

  return {
    importantConceptRecall,
    overallConceptCoverage,
    noiseSuppressionScore,
    coveredImportantCount,
    totalImportantCount,
  };
}

/**
 * PHASE 3G: Duplicate Detection
 *
 * Identifies exact duplicate nodes, semantic duplicate tips/flags/reasons (similarity >= 0.86
 * without conflating distinct concepts), duplicate relationships, and repeated description clauses.
 */
export function evaluateDuplicates(capture: PipelineExecutionCapture): DuplicateMetrics {
  const exactDuplicateNodes: string[] = [];
  const seenNodeKeys = new Set<string>();
  for (const node of capture.extractedGraph.nodes) {
    const key = `${node.slot}::${node.value.trim().toLowerCase()}`;
    if (seenNodeKeys.has(key)) {
      exactDuplicateNodes.push(key);
    }
    seenNodeKeys.add(key);
  }

  const duplicateRelationships: string[] = [];
  const seenRelKeys = new Set<string>();
  for (const rel of capture.extractedGraph.relationships) {
    const key = `${rel.sourceConcept}::${rel.relationType}::${rel.actualTargetValue}`.toLowerCase();
    if (seenRelKeys.has(key)) {
      duplicateRelationships.push(key);
    }
    seenRelKeys.add(key);
  }

  const semanticDuplicateItems: DuplicateMetrics["semanticDuplicateItems"] = [];
  const checkListDuplicates = (items: readonly string[], location: string) => {
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const sim = computeOfflineSemanticSimilarity(items[i], items[j]);
        if (sim.similarity >= 0.86 && !sim.polarityConflict) {
          semanticDuplicateItems.push({
            itemA: items[i],
            itemB: items[j],
            similarity: sim.similarity,
            location,
          });
        }
      }
    }
  };

  if (capture.listingAssist) {
    checkListDuplicates(capture.listingAssist.listing_tips, "listingAssist.listing_tips");
    checkListDuplicates(capture.listingAssist.quality_flags, "listingAssist.quality_flags");
  }
  if (capture.priceFairness) {
    checkListDuplicates(capture.priceFairness.reasons, "priceFairness.reasons");
  }
  if (capture.productRecognition) {
    checkListDuplicates(capture.productRecognition.confidence_notes, "productRecognition.confidence_notes");
  }

  const repeatedDescriptionClauses: string[] = [];
  const desc = capture.listingAssist?.description ?? "";
  const sentences = desc
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
  for (let i = 0; i < sentences.length; i += 1) {
    for (let j = i + 1; j < sentences.length; j += 1) {
      const sim = computeOfflineSemanticSimilarity(sentences[i], sentences[j]);
      if (sim.similarity >= 0.85 && !sim.polarityConflict) {
        repeatedDescriptionClauses.push(sentences[j]);
      }
    }
  }

  const totalCheckedItems = Math.max(
    1,
    capture.extractedGraph.nodes.length
      + capture.extractedGraph.relationships.length
      + (capture.listingAssist?.listing_tips.length ?? 0)
      + (capture.listingAssist?.quality_flags.length ?? 0)
      + (capture.priceFairness?.reasons.length ?? 0)
      + sentences.length,
  );

  const duplicateCount =
    exactDuplicateNodes.length
    + duplicateRelationships.length
    + semanticDuplicateItems.length
    + repeatedDescriptionClauses.length;

  const duplicateRate = round4(Math.min(1, duplicateCount / totalCheckedItems));
  return {
    duplicateFreeScore: round4(1 - duplicateRate),
    duplicateRate,
    exactDuplicateNodes,
    semanticDuplicateItems,
    duplicateRelationships,
    repeatedDescriptionClauses,
  };
}

/**
 * PHASE 3H: Reliability & Performance (tracked independently of quality scores).
 */
export function evaluatePerformance(
  capture: PipelineExecutionCapture,
  hierarchy: HierarchyAndStructureMetrics,
): PerformanceMetrics {
  const aiInferenceMs = Number(
    (
      capture.timingsMs.listingAssistMs
      + capture.timingsMs.priceFairnessMs
      + capture.timingsMs.productRecognitionMs
    ).toFixed(3),
  );
  const deterministicEngineMs = Number(
    (capture.timingsMs.smartRescueMs + capture.timingsMs.listingQualityMs).toFixed(3),
  );

  const usedRulesFallback =
    capture.listingAssist?.source === "rules"
    || capture.priceFairness?.source === "rules"
    || capture.productRecognition?.source === "rules";

  return {
    totalPipelineMs: capture.timingsMs.totalPipelineMs,
    normalizationMs: capture.timingsMs.normalizationMs,
    aiInferenceMs,
    deterministicEngineMs,
    memoryDeltaBytes: capture.memoryDeltaBytes,
    succeeded: capture.errors.length === 0,
    invalidOutput: !hierarchy.schemaValid,
    usedRulesFallback,
  };
}
