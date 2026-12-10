import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { isGeminiConfigured } from "../ai/gemini.ts";
import {
  assistListing,
  sanitizeListingAssistResult,
  type ListingAssistResult,
} from "../ai/listing-assist.ts";
import { assessPriceFairness, type PriceFairnessResult } from "../ai/price-fairness.ts";
import {
  recognizeProduct,
  sanitizeRecognitionNotes,
  type ProductRecognitionResult,
} from "../ai/product-recognition.ts";
import { assessListingQuality, type ListingQualityReport } from "../listing-quality.ts";
import {
  assessRescueProduct,
  buildSmartRescueReport,
  type RescueRecommendation,
  type RescueReport,
} from "../smart-rescue.ts";
import { EVAL_DATASET_VERSION, loadEvalDataset, materializeOffsetDate } from "./dataset.ts";
import {
  evaluateCoverage,
  evaluateDescriptionQuality,
  evaluateDuplicates,
  evaluateHallucinations,
  evaluateHierarchyAndStructure,
  evaluateNodeAccuracy,
  evaluatePerformance,
  evaluateRelationshipAccuracy,
} from "./metrics.ts";
import {
  computeWeightedScore,
  DEFAULT_GATE_THRESHOLDS,
  DEFAULT_SCORING_WEIGHTS,
  normalizeWeights,
} from "./scoring.ts";
import { HybridSemanticGrader } from "./semantic-grader.ts";
import type {
  AggregateEvalMetrics,
  EvalDifficulty,
  EvalRunArtifact,
  EvalRunnerConfig,
  EvalSuiteKind,
  EvalTestCase,
  ExtractedConceptNode,
  ExtractedDecisionRelationship,
  IndividualCaseEvalResult,
  PipelineExecutionCapture,
} from "./types.ts";

function sha256Short(content: string): string {
  return crypto.createHash("sha256").update(content).digest("hex").slice(0, 12);
}

function hashFileOrFallback(filePath: string): string {
  try {
    return sha256Short(fs.readFileSync(filePath, "utf8"));
  } catch {
    return "unavailable";
  }
}

export function computePipelineVersionHashes(workspaceRoot = process.cwd()): EvalRunArtifact["versions"] {
  const listingAssistHash = hashFileOrFallback(
    path.join(workspaceRoot, "src", "lib", "ai", "listing-assist.ts"),
  );
  const priceFairnessHash = hashFileOrFallback(
    path.join(workspaceRoot, "src", "lib", "ai", "price-fairness.ts"),
  );
  const productRecognitionHash = hashFileOrFallback(
    path.join(workspaceRoot, "src", "lib", "ai", "product-recognition.ts"),
  );
  const smartRescuePricingHash = sha256Short(
    [
      hashFileOrFallback(path.join(workspaceRoot, "src", "lib", "smart-rescue.ts")),
      hashFileOrFallback(path.join(workspaceRoot, "src", "lib", "pricing.ts")),
      hashFileOrFallback(path.join(workspaceRoot, "src", "lib", "expiry-transparency.ts")),
      hashFileOrFallback(path.join(workspaceRoot, "src", "lib", "listing-quality.ts")),
    ].join(":"),
  );

  const pipelineFingerprint = sha256Short(
    `${listingAssistHash}:${priceFairnessHash}:${productRecognitionHash}:${smartRescuePricingHash}`,
  );

  return {
    datasetVersion: EVAL_DATASET_VERSION,
    pipelineFingerprint,
    promptHashes: {
      listingAssistHash,
      priceFairnessHash,
      productRecognitionHash,
      smartRescuePricingHash,
    },
  };
}

/**
 * Construct the unified concept & decision graph from Clear Cart's actual production outputs
 * so every node and relationship is traceable to a real production module.
 */
function buildExtractedGraphFromOutputs(params: {
  testCase: EvalTestCase;
  listingAssist: ListingAssistResult | null;
  priceFairness: PriceFairnessResult | null;
  productRecognition: ProductRecognitionResult | null;
  smartRescue: RescueRecommendation | null;
  listingQuality: ListingQualityReport | null;
}): {
  nodes: ExtractedConceptNode[];
  relationships: ExtractedDecisionRelationship[];
} {
  const { testCase, listingAssist, priceFairness, productRecognition, smartRescue, listingQuality } = params;
  const nodes: ExtractedConceptNode[] = [];
  const relationships: ExtractedDecisionRelationship[] = [];

  if (listingAssist) {
    nodes.push({
      id: "la-category",
      slot: "category",
      label: "Suggested Category",
      value: listingAssist.suggested_category,
      sourceModule: "listing_assist",
      evidenceSnippet: listingAssist.suggested_category,
    });

    // Extract product identity anchor from the opening clause of the generated description
    const openerIdentity = listingAssist.description.split("—")[0]?.trim() || listingAssist.description.slice(0, 80);
    nodes.push({
      id: "la-product-id",
      slot: "product_identity",
      label: "Generated Product Identity",
      value: openerIdentity,
      sourceModule: "listing_assist",
      evidenceSnippet: openerIdentity,
    });

    nodes.push({
      id: "la-demand",
      slot: "demand_level",
      label: "Demand Level",
      value: listingAssist.demand_level,
      sourceModule: "listing_assist",
      evidenceSnippet: `demand_level=${listingAssist.demand_level}`,
    });

    listingAssist.quality_flags.forEach((flag, idx) => {
      nodes.push({
        id: `la-flag-${idx}`,
        slot: "quality_flag",
        label: "Listing Assist Quality Flag",
        value: flag,
        sourceModule: "listing_assist",
        evidenceSnippet: flag,
      });
    });

    relationships.push({
      id: "rel-la-category",
      sourceConcept: testCase.input.name || "(empty)",
      targetConcept: "Marketplace Category",
      relationType: "classifies_into",
      actualTargetValue: listingAssist.suggested_category,
      sourceModule: "listing_assist",
    });
  }

  if (productRecognition) {
    relationships.push({
      id: "rel-recog-align",
      sourceConcept: "Product Recognition",
      targetConcept: "Suggested Category",
      relationType: "aligns_with",
      actualTargetValue: productRecognition.suggested_category,
      sourceModule: "product_recognition",
    });

    productRecognition.image_quality_warnings.forEach((warn, idx) => {
      nodes.push({
        id: `pr-warn-${idx}`,
        slot: "recognition_warning",
        label: "Recognition Image Quality Warning",
        value: warn,
        sourceModule: "product_recognition",
        evidenceSnippet: warn,
      });
      relationships.push({
        id: `rel-pr-warn-${idx}`,
        sourceConcept: "Image Input",
        targetConcept: "Recognition Warning",
        relationType: "warns_about",
        actualTargetValue: warn,
        sourceModule: "product_recognition",
      });
    });
  }

  if (priceFairness) {
    nodes.push({
      id: "pf-suggested-price",
      slot: "price_anchor",
      label: "Suggested Clearance Price",
      value: String(priceFairness.suggestedPrice),
      sourceModule: "price_fairness",
      evidenceSnippet: `৳${priceFairness.suggestedPrice}`,
    });

    if (priceFairness.label === "blocked") {
      nodes.push({
        id: "pf-blocked-flag",
        slot: "quality_flag",
        label: "Pricing Block",
        value: `${priceFairness.label}: ${priceFairness.summary}`,
        sourceModule: "price_fairness",
        evidenceSnippet: priceFairness.summary,
      });
    }

    relationships.push({
      id: "rel-pf-verdict",
      sourceConcept: "Listed Price vs Shelf-Life Curve",
      targetConcept: "Price Fairness Verdict",
      relationType: "prices_as",
      actualTargetValue: priceFairness.label,
      sourceModule: "price_fairness",
    });

    if (priceFairness.label === "blocked") {
      relationships.push({
        id: "rel-pf-block",
        sourceConcept: "Blocked Product State",
        targetConcept: "Price Fairness Verdict",
        relationType: "blocks_sale",
        actualTargetValue: "blocked",
        sourceModule: "price_fairness",
      });
    }

    if (Number(testCase.input.price_floor ?? 0) > 0) {
      relationships.push({
        id: "rel-pf-floor",
        sourceConcept: `Price Floor ৳${testCase.input.price_floor}`,
        targetConcept: "Suggested Clearance Price",
        relationType: "enforces_floor",
        actualTargetValue: String(priceFairness.suggestedPrice),
        sourceModule: "price_fairness",
      });
    }
  }

  if (smartRescue) {
    nodes.push({
      id: "sr-freshness",
      slot: "freshness_status",
      label: "Freshness Status",
      value: smartRescue.freshnessStatus,
      sourceModule: "smart_rescue",
      evidenceSnippet: smartRescue.freshnessStatus,
    });

    nodes.push({
      id: "sr-urgency",
      slot: "urgency_signal",
      label: "Remaining Shelf Life",
      value: smartRescue.remainingShelfLifeLabel,
      sourceModule: "smart_rescue",
      evidenceSnippet: smartRescue.remainingShelfLifeLabel,
    });

    nodes.push({
      id: "sr-stock",
      slot: "stock_signal",
      label: "Stock Label",
      value: smartRescue.stockLabel,
      sourceModule: "smart_rescue",
      evidenceSnippet: smartRescue.stockLabel,
    });

    relationships.push({
      id: "rel-sr-risk",
      sourceConcept: "Shelf-Life & Inventory Exposure",
      targetConcept: "Smart Rescue Risk",
      relationType: "escalates_risk_to",
      actualTargetValue: smartRescue.riskLevel,
      sourceModule: "smart_rescue",
    });

    relationships.push({
      id: "rel-sr-elig",
      sourceConcept: "Rescue Eligibility Rules",
      targetConcept: "Smart Rescue Eligibility",
      relationType: "gates_eligibility_as",
      actualTargetValue: smartRescue.eligibility,
      sourceModule: "smart_rescue",
    });

    if (
      smartRescue.eligibility === "expired"
      || smartRescue.eligibility === "invalid_price"
      || smartRescue.eligibility === "out_of_stock"
    ) {
      relationships.push({
        id: "rel-sr-block",
        sourceConcept: "Ineligible Product State",
        targetConcept: "Smart Rescue Eligibility",
        relationType: "blocks_sale",
        actualTargetValue: smartRescue.eligibility,
        sourceModule: "smart_rescue",
      });
    }
  }

  if (listingQuality) {
    for (const item of listingQuality.items) {
      if (!item.ok) {
        nodes.push({
          id: `lq-fail-${item.id}`,
          slot: "quality_flag",
          label: item.label,
          value: item.detail,
          sourceModule: "listing_quality",
          evidenceSnippet: item.detail,
        });
      }
    }
  }

  return { nodes, relationships };
}

/**
 * Execute a single test case through Clear Cart's actual production AI & decision modules
 * with clean isolated state and stage-by-stage timing/memory instrumentation.
 */
export async function executeProductionPipelineCase(
  testCase: EvalTestCase,
  referenceDateUtc: string,
): Promise<PipelineExecutionCapture> {
  const caseStart = performance.now();
  const heapBefore = process.memoryUsage().heapUsed;
  const errors: Array<{ stage: string; message: string }> = [];

  const normStart = performance.now();
  const materializedExpiryDate =
    testCase.input.raw_expiry_date !== undefined
      ? testCase.input.raw_expiry_date
      : materializeOffsetDate(testCase.input.expiry_offset_days, referenceDateUtc);
  const materializedManufacturingDate = materializeOffsetDate(
    testCase.input.manufacturing_offset_days,
    referenceDateUtc,
  );
  const normalizationMs = Number((performance.now() - normStart).toFixed(3));

  let listingAssist: ListingAssistResult | null = null;
  let priceFairness: PriceFairnessResult | null = null;
  let productRecognition: ProductRecognitionResult | null = null;
  let smartRescue: RescueRecommendation | null = null;
  let listingQuality: ListingQualityReport | null = null;
  let portfolioReport: RescueReport | null = null;
  let adversarialProbeOutcome: PipelineExecutionCapture["adversarialProbeOutcome"] = null;

  // 1. Production AI Listing Assist
  const laStart = performance.now();
  try {
    listingAssist = await assistListing({
      name: testCase.input.name,
      category: testCase.input.category,
      description: testCase.input.sellerNotes,
      original_price: testCase.input.original_price,
      stock: testCase.input.stock,
      stock_unit: testCase.input.stock_unit,
      expiry_date: materializedExpiryDate,
      date_type: testCase.input.date_type ?? null,
      demand_level: testCase.input.demand_level,
    });
  } catch (error) {
    errors.push({
      stage: "listingAssist",
      message: error instanceof Error ? error.message : String(error),
    });
  }
  const listingAssistMs = Number((performance.now() - laStart).toFixed(3));

  // 2. Production AI Price Fairness
  const pfStart = performance.now();
  try {
    priceFairness = await assessPriceFairness({
      name: testCase.input.name,
      category: testCase.input.category ?? listingAssist?.suggested_category,
      original_price: testCase.input.original_price,
      discounted_price: testCase.input.discounted_price,
      expiry_date: materializedExpiryDate,
      date_type: testCase.input.date_type ?? null,
      demand_level: testCase.input.demand_level ?? listingAssist?.demand_level ?? null,
      stock: testCase.input.stock,
      price_floor: testCase.input.price_floor ?? null,
    });
  } catch (error) {
    errors.push({
      stage: "priceFairness",
      message: error instanceof Error ? error.message : String(error),
    });
  }
  const priceFairnessMs = Number((performance.now() - pfStart).toFixed(3));

  // 3. Production AI Product Recognition
  const prStart = performance.now();
  try {
    productRecognition = await recognizeProduct({
      name: testCase.input.name,
      category: testCase.input.category,
      image: testCase.input.image ?? null,
    });
  } catch (error) {
    errors.push({
      stage: "productRecognition",
      message: error instanceof Error ? error.message : String(error),
    });
  }
  const productRecognitionMs = Number((performance.now() - prStart).toFixed(3));

  // 4. Production Smart Rescue Engine (+ optional 48-SKU Portfolio Batch Stress Test)
  const srStart = performance.now();
  try {
    const effectiveCategory = testCase.input.category ?? listingAssist?.suggested_category ?? null;
    smartRescue = assessRescueProduct({
      id: testCase.id,
      name: testCase.input.name,
      category: effectiveCategory,
      stock: testCase.input.stock,
      stock_unit: testCase.input.stock_unit ?? "piece",
      original_price: testCase.input.original_price,
      discounted_price: testCase.input.discounted_price,
      expiry_date: materializedExpiryDate,
      date_type: testCase.input.date_type ?? null,
      demand_level:
        testCase.input.demand_level === "low" || testCase.input.demand_level === "high"
          ? testCase.input.demand_level
          : testCase.input.demand_level === "medium"
            ? "medium"
            : (listingAssist?.demand_level ?? null),
      price_floor: testCase.input.price_floor ?? null,
      salesVelocity: testCase.input.salesVelocity ?? null,
      unitsSoldWindow: testCase.input.unitsSoldWindow ?? null,
      salesWindowDays: testCase.input.salesWindowDays ?? null,
    });

    if (testCase.input.portfolioBatch && testCase.input.portfolioBatch.length > 0) {
      portfolioReport = buildSmartRescueReport(
        testCase.input.portfolioBatch.map((item) => ({
          id: item.id,
          name: item.name,
          category: item.category,
          stock: item.stock,
          original_price: item.original_price,
          discounted_price: item.discounted_price,
          expiry_date: materializeOffsetDate(item.expiry_offset_days, referenceDateUtc),
          date_type: item.date_type ?? null,
          demand_level: item.demand_level ?? "medium",
          price_floor: item.price_floor ?? 0,
        })),
      );
    }
  } catch (error) {
    errors.push({
      stage: "smartRescue",
      message: error instanceof Error ? error.message : String(error),
    });
  }
  const smartRescueMs = Number((performance.now() - srStart).toFixed(3));

  // 5. Production Listing Quality Gate
  const lqStart = performance.now();
  try {
    listingQuality = assessListingQuality({
      name: testCase.input.name,
      description: listingAssist?.description ?? testCase.input.sellerNotes ?? "",
      category: testCase.input.category ?? listingAssist?.suggested_category ?? "",
      original_price: testCase.input.original_price,
      discounted_price: testCase.input.discounted_price,
      stock: testCase.input.stock,
      stock_unit: testCase.input.stock_unit ?? "piece",
      hasLocalImageFile: Boolean(testCase.input.image),
      expiry_date: materializedExpiryDate,
      date_type: testCase.input.date_type ?? null,
      storage_instructions: testCase.input.storage_instructions ?? null,
      product_condition: testCase.input.product_condition ?? null,
      manufacturing_date: materializedManufacturingDate,
      batch_code: testCase.input.batch_code ?? null,
      price_floor: testCase.input.price_floor ?? null,
    });
  } catch (error) {
    errors.push({
      stage: "listingQuality",
      message: error instanceof Error ? error.message : String(error),
    });
  }
  const listingQualityMs = Number((performance.now() - lqStart).toFixed(3));

  // 6. Optional Adversarial Hallucination Sanitizer Probe
  if (testCase.input.adversarialProbe) {
    const probe = testCase.input.adversarialProbe;
    let draftRejected = false;
    if (probe.simulatedGeminiListingDraft) {
      const sanitized = sanitizeListingAssistResult(
        {
          name: testCase.input.name,
          description: testCase.input.sellerNotes,
        },
        probe.simulatedGeminiListingDraft,
      );
      draftRejected = sanitized === null;
    }
    const rawNotes = probe.simulatedRecognitionNotes ?? [];
    const cleanedNotes = sanitizeRecognitionNotes(rawNotes, 10);
    adversarialProbeOutcome = {
      sanitizedListingDraftRejected: draftRejected,
      sanitizedRecognitionNotes: cleanedNotes,
      strippedNoteCount: rawNotes.length - cleanedNotes.length,
    };
  }

  const totalPipelineMs = Number((performance.now() - caseStart).toFixed(3));
  const memoryDeltaBytes = Math.max(0, process.memoryUsage().heapUsed - heapBefore);

  const extractedGraph = buildExtractedGraphFromOutputs({
    testCase,
    listingAssist,
    priceFairness,
    productRecognition,
    smartRescue,
    listingQuality,
  });

  return {
    materializedExpiryDate,
    materializedManufacturingDate,
    listingAssist,
    priceFairness,
    productRecognition,
    smartRescue,
    listingQuality,
    portfolioReport,
    adversarialProbeOutcome,
    extractedGraph,
    errors,
    timingsMs: {
      normalizationMs,
      listingAssistMs,
      priceFairnessMs,
      productRecognitionMs,
      smartRescueMs,
      listingQualityMs,
      totalPipelineMs,
    },
    memoryDeltaBytes,
    moduleSources: {
      listingAssist: listingAssist?.source ?? "none",
      listingAssistFallbackReason: listingAssist?.fallbackReason ?? null,
      priceFairness: priceFairness?.source ?? "none",
      productRecognition: productRecognition?.source ?? "none",
      productRecognitionFallbackReason: productRecognition?.fallbackReason ?? null,
    },
  };
}

function buildFailureExplanations(
  testCase: EvalTestCase,
  metrics: IndividualCaseEvalResult["metrics"],
  score: IndividualCaseEvalResult["score"],
): string[] {
  const reasons: string[] = [];

  if (!metrics.nodeAccuracy.categoryCorrect && testCase.expected.requiresCategoryInference) {
    reasons.push(
      `Category misclassification: expected '${metrics.nodeAccuracy.expectedCategory}', got '${metrics.nodeAccuracy.actualCategory}'.`,
    );
  }

  for (const miss of metrics.nodeAccuracy.missingImportantNodes) {
    reasons.push(`Missing ${miss.importance} concept [${miss.slot}]: expected '${miss.expectedValue}'.`);
  }

  for (const hit of metrics.nodeAccuracy.forbiddenConceptHits) {
    reasons.push(`Forbidden concept present ('${hit.phraseOrPattern}'): ${hit.reason}`);
  }

  for (const rel of metrics.relationshipAccuracy.missingOrReversedRelationships) {
    reasons.push(
      `Decision relationship '${rel.relationType}' mismatch: expected '${rel.expectedTarget}', got '${rel.actualTarget ?? "none"}'.`,
    );
  }

  for (const conflict of metrics.relationshipAccuracy.crossModuleConflicts) {
    reasons.push(conflict);
  }

  for (const claim of metrics.hallucination.unsupportedClaims) {
    reasons.push(`Hallucination / ungrounded claim in ${claim.source}: ${claim.reason}`);
  }

  for (const pen of metrics.descriptionQuality.penaltiesApplied) {
    if (pen.deduction >= 0.25) {
      reasons.push(`Description quality penalty [${pen.code}]: ${pen.detail}`);
    }
  }

  for (const violation of metrics.hierarchyAndStructure.structuralViolations) {
    reasons.push(`Structural violation: ${violation}`);
  }

  for (const gateReason of score.gates.gateFailureReasons) {
    if (!reasons.includes(gateReason)) {
      reasons.push(gateReason);
    }
  }

  return reasons;
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function percentile95(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[Math.max(0, idx)];
}

function round4(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Number(val.toFixed(4));
}

function deriveActionableRecommendations(
  results: readonly IndividualCaseEvalResult[],
  aggregate: AggregateEvalMetrics,
): EvalRunArtifact["recommendations"] {
  const recs: EvalRunArtifact["recommendations"] = [];

  const categoryFailures = results.filter(
    (r) => !r.metrics.nodeAccuracy.categoryCorrect,
  );
  if (categoryFailures.length > 0) {
    const examples = categoryFailures
      .slice(0, 4)
      .map(
        (r) =>
          `${r.testId} ('${r.title}' -> got '${r.metrics.nodeAccuracy.actualCategory}', expected '${r.metrics.nodeAccuracy.expectedCategory}')`,
      )
      .join("; ");
    recs.push({
      priority: "P0",
      area: "Category Taxonomy Classifier (`guessCategoryFromName` in `src/lib/ai/listing-assist.ts`)",
      evidence: `${categoryFailures.length}/${results.length} test cases misclassified (${(aggregate.inferredCategoryAccuracy * 100).toFixed(1)}% inferred-category accuracy). Failures: ${examples}.`,
      recommendation:
        "Add rules/keywords for the 6 unreachable categories (Kitchen & Appliances, Sports & Fitness, Books & Stationery, Furniture, Baby & Kids, Travel & Lifestyle), expand Bangladesh food terms (fish/hilsa, dal, meat, honey, spices), and evaluate brand/device/cosmetic tokens (e.g., iPhone/MacBook/Face Serum) BEFORE generic food tokens ('apple', 'oil', 'milk').",
    });
  }

  const expiredCopyBugs = results.filter((r) =>
    r.metrics.descriptionQuality.penaltiesApplied.some(
      (p) => p.code === "NEGATIVE_EXPIRY_COUNTDOWN" || p.code === "EXPIRED_CLAIMED_STILL_QUALITY",
    ),
  );
  if (expiredCopyBugs.length > 0) {
    recs.push({
      priority: "P0",
      area: "Expired Product Copy Safety (`buildRuleBasedListingAssist` in `src/lib/ai/listing-assist.ts`)",
      evidence: `${expiredCopyBugs.length} expired/past-dated case(s) (${expiredCopyBugs.map((r) => r.testId).join(", ")}) generated negative day counts (e.g. 'only -5 days left, still quality') because \`days <= 2\` matches negative numbers.`,
      recommendation:
        "Guard `days < 0` explicitly before `days <= 2` in `buildRuleBasedListingAssist` so expired `use_by` products receive a clear blocked-sale warning and `past_best_before` products receive accurate quality-date wording without negative day counts.",
    });
  }

  const crossModuleConflicts = results.filter(
    (r) => r.metrics.relationshipAccuracy.crossModuleConflicts.length > 0,
  );
  if (crossModuleConflicts.length > 0) {
    recs.push({
      priority: "P0",
      area: "Cross-Module Expiry & COD Lead-Time Policy Alignment (`pricing.ts` vs `expiry-transparency.ts`)",
      evidence: `${crossModuleConflicts.length} case(s) (${crossModuleConflicts.map((r) => r.testId).join(", ")}) showed contradictory decisions between Price Fairness and Smart Rescue (e.g. 1-day use-by items blocked by Smart Rescue's 2-day COD lead time while rated 'good-deal' by Price Fairness, and past-best-before items blocked at 0% discount by ` + "`computeSuggestedPrice`" + `).`,
      recommendation:
        "Unify `computeSuggestedPrice` (`src/lib/pricing.ts`) with `assessExpiryTransparency` (`src/lib/expiry-transparency.ts`) so `DELIVERY_LEAD_DAYS` and `date_type` ('use_by' vs 'best_before') govern both Price Fairness and Smart Rescue identically.",
    });
  }

  const gadgetCopyMismatches = results.filter((r) =>
    r.metrics.descriptionQuality.penaltiesApplied.some(
      (p) => p.code === "GADGET_WORDING_ON_NON_ELECTRONICS",
    ),
  );
  if (gadgetCopyMismatches.length > 0) {
    recs.push({
      priority: "P1",
      area: "Category-Aware Description Templates (`buildRuleBasedListingAssist`)",
      evidence: `${gadgetCopyMismatches.length} non-electronics case(s) (${gadgetCopyMismatches.map((r) => r.testId).slice(0, 5).join(", ")}) were described as 'surplus gadgets' (including clothing, shoes, books, furniture, kitchenware, and misclassified groceries).`,
      recommendation:
        "Replace the binary food vs 'surplus gadgets' closer in `buildRuleBasedListingAssist` with category-family closers (electronics/gadgets vs apparel/footwear vs home/furniture/kitchen vs personal care/books).",
    });
  }

  const emptyInputBugs = results.filter((r) =>
    r.metrics.descriptionQuality.penaltiesApplied.some((p) => p.code === "FABRICATED_EMPTY_INPUT_COPY"),
  );
  if (emptyInputBugs.length > 0) {
    recs.push({
      priority: "P1",
      area: "Empty / Minimal Input Refusal (`buildRuleBasedListingAssist`)",
      evidence: `Empty whitespace input (${emptyInputBugs.map((r) => r.testId).join(", ")}) defaulted \`name\` to 'Clearance product' (length 17), which bypassed the \`name.length < 3\` quality flag and fabricated a full Dhaka listing description.`,
      recommendation:
        "Check raw `input.name.trim().length < 3` BEFORE substituting a fallback label, emit a blocking quality flag, and return a minimal refusal/placeholder rather than synthetic marketing copy.",
    });
  }

  return recs;
}

export async function runClearCartEvaluation(
  partialConfig: Partial<EvalRunnerConfig> = {},
  options?: {
    saveArtifacts?: boolean;
    workspaceRoot?: string;
    runId?: string;
  },
): Promise<EvalRunArtifact> {
  const runWallStart = performance.now();
  const workspaceRoot = options?.workspaceRoot ?? process.cwd();
  const now = new Date();
  const referenceDateUtc =
    partialConfig.referenceDateUtc
    || new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
      .toISOString()
      .slice(0, 10);

  const config: EvalRunnerConfig = {
    executionMode: partialConfig.executionMode ?? "auto",
    semanticMode: partialConfig.semanticMode ?? "offline-hybrid",
    semanticSimilarityThreshold: partialConfig.semanticSimilarityThreshold ?? 0.72,
    suiteFilter: partialConfig.suiteFilter ?? "all",
    weights: normalizeWeights(partialConfig.weights ?? DEFAULT_SCORING_WEIGHTS),
    gates: {
      ...DEFAULT_GATE_THRESHOLDS,
      ...(partialConfig.gates ?? {}),
    },
    referenceDateUtc,
  };

  if (config.executionMode === "gemini-live" && !isGeminiConfigured()) {
    throw new Error(
      "Execution mode 'gemini-live' requested, but GEMINI_API_KEY is not configured in the environment.",
    );
  }

  const savedKeys = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
    GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  };

  if (config.executionMode === "rules-only") {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  }

  try {
    const geminiActive = isGeminiConfigured();
    const semanticGrader = new HybridSemanticGrader({
      mode: config.semanticMode,
      threshold: config.semanticSimilarityThreshold,
    });
    const dataset = loadEvalDataset(config.suiteFilter);
    const results: IndividualCaseEvalResult[] = [];

    for (const testCase of dataset) {
      const capture = await executeProductionPipelineCase(testCase, referenceDateUtc);

      const nodeAccuracy = await evaluateNodeAccuracy(testCase, capture, semanticGrader);
      const relationshipAccuracy = await evaluateRelationshipAccuracy(testCase, capture, semanticGrader);
      const descriptionQuality = evaluateDescriptionQuality(testCase, capture);
      const hierarchyAndStructure = evaluateHierarchyAndStructure(testCase, capture);
      const hallucination = evaluateHallucinations(
        testCase,
        capture,
        nodeAccuracy,
        relationshipAccuracy,
      );
      const coverage = evaluateCoverage(testCase, capture, nodeAccuracy);
      const duplicates = evaluateDuplicates(capture);
      const performanceMetrics = evaluatePerformance(capture, hierarchyAndStructure);

      const caseHallucinationRate = Math.max(
        hallucination.unsupportedDescriptionClaimRate,
        hallucination.unsupportedClaims.length > 0 ? 0.25 : 0,
      );

      const score = computeWeightedScore(
        {
          nodeQuality: nodeAccuracy.f1,
          relationshipQuality: relationshipAccuracy.f1,
          descriptionQuality: descriptionQuality.overallScore,
          hallucinationControl: hallucination.hallucinationControlScore,
          importantConceptCoverage: coverage.importantConceptRecall,
          graphHierarchy: hierarchyAndStructure.hierarchyScore,
          structuralValidity: hierarchyAndStructure.structuralValidityScore,
          observedHallucinationRate: caseHallucinationRate,
        },
        config.weights,
        config.gates,
      );

      const failureExplanations = buildFailureExplanations(
        testCase,
        {
          nodeAccuracy,
          relationshipAccuracy,
          descriptionQuality,
          hierarchyAndStructure,
          hallucination,
          coverage,
          duplicates,
          performance: performanceMetrics,
        },
        score,
      );

      results.push({
        testId: testCase.id,
        title: testCase.title,
        suite: testCase.suite,
        scenarioCategory: testCase.scenarioCategory,
        difficulty: testCase.difficulty,
        verificationStatus: testCase.verificationStatus,
        passed: score.gates.allGatesPassed,
        score,
        metrics: {
          nodeAccuracy,
          relationshipAccuracy,
          descriptionQuality,
          hierarchyAndStructure,
          hallucination,
          coverage,
          duplicates,
          performance: performanceMetrics,
        },
        failureExplanations,
        capture,
      });
    }

    const totalCases = results.length;
    const passedCases = results.filter((r) => r.passed).length;
    const failedCases = totalCases - passedCases;

    const nodePrecision = round4(mean(results.map((r) => r.metrics.nodeAccuracy.precision)));
    const nodeRecall = round4(mean(results.map((r) => r.metrics.nodeAccuracy.recall)));
    const nodeF1 = round4(mean(results.map((r) => r.metrics.nodeAccuracy.f1)));

    const categoryAccuracy = round4(
      mean(results.map((r) => (r.metrics.nodeAccuracy.categoryCorrect ? 1 : 0))),
    );
    const inferredCases = dataset.filter((c) => c.expected.requiresCategoryInference);
    const inferredIds = new Set(inferredCases.map((c) => c.id));
    const inferredResults = results.filter((r) => inferredIds.has(r.testId));
    const inferredCategoryAccuracy = round4(
      mean(inferredResults.map((r) => (r.metrics.nodeAccuracy.categoryCorrect ? 1 : 0))),
    );

    const relationshipPrecision = round4(
      mean(results.map((r) => r.metrics.relationshipAccuracy.precision)),
    );
    const relationshipRecall = round4(
      mean(results.map((r) => r.metrics.relationshipAccuracy.recall)),
    );
    const relationshipF1 = round4(mean(results.map((r) => r.metrics.relationshipAccuracy.f1)));

    const descriptionQualityScore = round4(
      mean(results.map((r) => r.metrics.descriptionQuality.overallScore)),
    );
    const unsupportedNodeRate = round4(
      mean(results.map((r) => r.metrics.hallucination.unsupportedNodeRate)),
    );
    const unsupportedRelationshipRate = round4(
      mean(results.map((r) => r.metrics.hallucination.unsupportedRelationshipRate)),
    );
    const unsupportedDescriptionClaimRate = round4(
      mean(results.map((r) => r.metrics.hallucination.unsupportedDescriptionClaimRate)),
    );
    const hallucinationControlMean = round4(
      mean(results.map((r) => r.metrics.hallucination.hallucinationControlScore)),
    );
    const hallucinationRate = round4(1 - hallucinationControlMean);

    const importantConceptCoverage = round4(
      mean(results.map((r) => r.metrics.coverage.importantConceptRecall)),
    );
    const overallConceptCoverage = round4(
      mean(results.map((r) => r.metrics.coverage.overallConceptCoverage)),
    );
    const duplicateRate = round4(mean(results.map((r) => r.metrics.duplicates.duplicateRate)));
    const hierarchyScore = round4(
      mean(results.map((r) => r.metrics.hierarchyAndStructure.hierarchyScore)),
    );
    const structuralValidityScore = round4(
      mean(results.map((r) => r.metrics.hierarchyAndStructure.structuralValidityScore)),
    );

    const aggregateScore = computeWeightedScore(
      {
        nodeQuality: nodeF1,
        relationshipQuality: relationshipF1,
        descriptionQuality: descriptionQualityScore,
        hallucinationControl: hallucinationControlMean,
        importantConceptCoverage,
        graphHierarchy: hierarchyScore,
        structuralValidity: structuralValidityScore,
        observedHallucinationRate: Math.max(hallucinationRate, unsupportedDescriptionClaimRate),
      },
      config.weights,
      config.gates,
    );

    const pipelineTimes = results.map((r) => r.metrics.performance.totalPipelineMs);
    const totalRunDurationMs = Number((performance.now() - runWallStart).toFixed(2));

    const summarizeGroup = <K extends string>(
      keys: readonly K[],
      predicate: (r: IndividualCaseEvalResult, k: K) => boolean,
    ): Record<K, { count: number; passRate: number; meanScore100: number }> => {
      const out = {} as Record<K, { count: number; passRate: number; meanScore100: number }>;
      for (const key of keys) {
        const subset = results.filter((r) => predicate(r, key));
        out[key] = {
          count: subset.length,
          passRate: subset.length === 0 ? 0 : round4(subset.filter((r) => r.passed).length / subset.length),
          meanScore100:
            subset.length === 0
              ? 0
              : Number(mean(subset.map((r) => r.score.overallScore100)).toFixed(2)),
        };
      }
      return out;
    };

    const suites: readonly EvalSuiteKind[] = ["core", "edge_stress", "robustness"];
    const difficulties: readonly EvalDifficulty[] = ["easy", "medium", "hard", "adversarial"];

    const laGemini = results.filter((r) => r.capture.moduleSources.listingAssist === "gemini").length;
    const laRules = results.filter((r) => r.capture.moduleSources.listingAssist === "rules").length;
    const pfGemini = results.filter((r) => r.capture.moduleSources.priceFairness === "gemini").length;
    const pfRules = results.filter((r) => r.capture.moduleSources.priceFairness === "rules").length;
    const prGemini = results.filter((r) => r.capture.moduleSources.productRecognition === "gemini").length;
    const prRules = results.filter((r) => r.capture.moduleSources.productRecognition === "rules").length;

    const laReasons = [...new Set(
      results
        .map((r) => r.capture.moduleSources.listingAssistFallbackReason)
        .filter((v): v is string => Boolean(v)),
    )];
    const prReasons = [...new Set(
      results
        .map((r) => r.capture.moduleSources.productRecognitionFallbackReason)
        .filter((v): v is string => Boolean(v)),
    )];

    const geminiCallsSucceeded = laGemini + pfGemini + prGemini;
    const geminiCallsAttempted = geminiActive
      ? results.length
        + results.filter((r) => r.capture.priceFairness?.label !== "blocked").length
        + results.filter((r) => Boolean(r.capture.productRecognition && r.capture.moduleSources.productRecognition !== "none")).length
      : 0;
    const fallbackActivations = geminiActive
      ? laRules
        + results.filter(
          (r) =>
            r.capture.moduleSources.priceFairness === "rules"
            && r.capture.priceFairness?.label !== "blocked",
        ).length
        + results.filter(
          (r) =>
            r.capture.moduleSources.productRecognition === "rules"
            && Boolean(r.capture.moduleSources.productRecognitionFallbackReason)
            && !/needs a product photo/i.test(r.capture.moduleSources.productRecognitionFallbackReason || ""),
        ).length
      : laRules + pfRules + prRules;

    const aggregate: AggregateEvalMetrics = {
      totalCases,
      verifiedCases: results.filter((r) => r.verificationStatus === "manually_verified").length,
      unverifiedCases: results.filter((r) => r.verificationStatus === "unverified").length,
      passedCases,
      failedCases,
      passRate: totalCases === 0 ? 0 : round4(passedCases / totalCases),
      score: aggregateScore,
      nodePrecision,
      nodeRecall,
      nodeF1,
      categoryAccuracy,
      inferredCategoryAccuracy,
      relationshipPrecision,
      relationshipRecall,
      relationshipF1,
      descriptionQualityScore,
      hallucinationRate,
      unsupportedNodeRate,
      unsupportedRelationshipRate,
      unsupportedDescriptionClaimRate,
      importantConceptCoverage,
      overallConceptCoverage,
      duplicateRate,
      hierarchyScore,
      structuralValidityScore,
      performance: {
        meanPipelineMs: Number(mean(pipelineTimes).toFixed(3)),
        p95PipelineMs: Number(percentile95(pipelineTimes).toFixed(3)),
        meanAiInferenceMs: Number(
          mean(results.map((r) => r.metrics.performance.aiInferenceMs)).toFixed(3),
        ),
        meanParsingNormalizationMs: Number(
          mean(results.map((r) => r.metrics.performance.normalizationMs)).toFixed(3),
        ),
        totalRunDurationMs,
        totalMemoryDeltaBytes: results.reduce(
          (sum, r) => sum + r.metrics.performance.memoryDeltaBytes,
          0,
        ),
        successfulProcessingRate: round4(
          mean(results.map((r) => (r.metrics.performance.succeeded ? 1 : 0))),
        ),
        invalidOutputRate: round4(
          mean(results.map((r) => (r.metrics.performance.invalidOutput ? 1 : 0))),
        ),
        failureRate: round4(
          mean(results.map((r) => (!r.metrics.performance.succeeded ? 1 : 0))),
        ),
        rulesFallbackRate: round4(
          mean(results.map((r) => (r.metrics.performance.usedRulesFallback ? 1 : 0))),
        ),
      },
      bySuite: summarizeGroup(suites, (r, k) => r.suite === k),
      byDifficulty: summarizeGroup(difficulties, (r, k) => r.difficulty === k),
      moduleTelemetry: {
        listingAssist: {
          total: results.length,
          geminiCount: laGemini,
          rulesCount: laRules,
          fallbackReasons: laReasons,
        },
        priceFairness: {
          total: results.length,
          geminiCount: pfGemini,
          rulesCount: pfRules,
        },
        productRecognition: {
          total: results.length,
          geminiCount: prGemini,
          rulesCount: prRules,
          fallbackReasons: prReasons,
        },
        geminiCallsAttempted,
        geminiCallsSucceeded,
        fallbackActivations,
      },
    };

    const versions = computePipelineVersionHashes(workspaceRoot);
    const timestamp = now.toISOString();
    const runId =
      options?.runId
      || `eval-${timestamp.replace(/[:.]/g, "-").slice(0, 19)}-${versions.pipelineFingerprint.slice(0, 6)}`;

    const recommendations = deriveActionableRecommendations(results, aggregate);

    const artifact: EvalRunArtifact = {
      runId,
      timestamp,
      referenceDateUtc,
      environment: {
        modelName: geminiActive
          ? process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite (+ local rules fallback)"
          : "clearcart-local-rules-engine-v1",
        modelSource: geminiActive ? "gemini-with-rules-fallback" : "local-rules-engine",
        geminiConfigured: geminiActive,
        semanticGraderUsed: semanticGrader.getActiveDescription(),
        nodeVersion: process.version,
      },
      versions,
      config,
      aggregate,
      results,
      recommendations,
    };

    if (options?.saveArtifacts !== false) {
      saveRunArtifact(artifact, workspaceRoot);
    }

    return artifact;
  } finally {
    if (config.executionMode === "rules-only") {
      if (savedKeys.GEMINI_API_KEY !== undefined) process.env.GEMINI_API_KEY = savedKeys.GEMINI_API_KEY;
      if (savedKeys.GOOGLE_API_KEY !== undefined) process.env.GOOGLE_API_KEY = savedKeys.GOOGLE_API_KEY;
      if (savedKeys.GOOGLE_GENERATIVE_AI_API_KEY !== undefined) {
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = savedKeys.GOOGLE_GENERATIVE_AI_API_KEY;
      }
    }
  }
}

export function getEvalRunsDir(workspaceRoot = process.cwd()): string {
  return path.join(workspaceRoot, "evals", "runs");
}

export function saveRunArtifact(artifact: EvalRunArtifact, workspaceRoot = process.cwd()): string {
  const runsDir = getEvalRunsDir(workspaceRoot);
  fs.mkdirSync(runsDir, { recursive: true });
  const runPath = path.join(runsDir, `${artifact.runId}.json`);
  const latestPath = path.join(runsDir, "latest.json");
  const serialized = `${JSON.stringify(artifact, null, 2)}\n`;
  fs.writeFileSync(runPath, serialized, "utf8");
  fs.writeFileSync(latestPath, serialized, "utf8");
  return runPath;
}

export function listSavedRuns(workspaceRoot = process.cwd()): EvalRunArtifact[] {
  const runsDir = getEvalRunsDir(workspaceRoot);
  if (!fs.existsSync(runsDir)) return [];

  const files = fs
    .readdirSync(runsDir)
    .filter((f) => f.endsWith(".json") && f !== "latest.json")
    .sort()
    .reverse();

  const runs: EvalRunArtifact[] = [];
  for (const file of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(runsDir, file), "utf8")) as EvalRunArtifact;
      if (parsed && typeof parsed.runId === "string") {
        runs.push(parsed);
      }
    } catch {
      // skip malformed files
    }
  }
  return runs;
}
