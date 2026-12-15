import type { GeminiImageInput } from "../ai/gemini.ts";
import type { ListingAssistResult } from "../ai/listing-assist.ts";
import type { PriceFairnessResult } from "../ai/price-fairness.ts";
import type { ProductRecognitionResult } from "../ai/product-recognition.ts";
import type { ExpiryDateType, ProductCondition } from "../expiry-transparency.ts";
import type { ListingQualityReport } from "../listing-quality.ts";
import type {
  RescueEligibility,
  RescueRecommendation,
  RescueReport,
  RescueRiskLevel,
} from "../smart-rescue.ts";

export type EvalDifficulty = "easy" | "medium" | "hard" | "adversarial";

export type EvalSuiteKind = "core" | "edge_stress" | "robustness";

export type EvalScenarioCategory =
  | "short_perishable"
  | "long_technical_spec"
  | "technical_electronics"
  | "business_bulk_report"
  | "interconnected_constraints"
  | "repeated_information"
  | "ambiguous_terminology"
  | "structured_table"
  | "irrelevant_noise"
  | "minimal_or_empty"
  | "corrupted_or_contradictory"
  | "adversarial_guardrail"
  | "portfolio_stress";

export type VerificationStatus = "manually_verified" | "unverified";

/**
 * Structured concept node extracted by Clear Cart's AI pipeline
 * (e.g., category, product_identity, demand_level, fairness_verdict, rescue_risk, quality_warning).
 */
export type ExpectedConceptNode = {
  id: string;
  /** Concept slot/type so distinct slots with similar text are never conflated. */
  slot:
    | "category"
    | "product_identity"
    | "demand_level"
    | "urgency_signal"
    | "stock_signal"
    | "price_anchor"
    | "quality_flag"
    | "recognition_warning"
    | "freshness_status";
  label: string;
  /** Canonical value or phrase expected in the extracted graph. */
  expectedValue: string;
  /** Acceptable synonyms or normalized variants for semantic/hybrid matching. */
  acceptableVariants?: string[];
  importance: "critical" | "important" | "incidental";
  evidenceSource: string;
};

/**
 * Directional decision / policy relationship across Clear Cart's AI pipeline
 * (e.g. expiry_window -> price_fairness_label, price_floor -> suggested_price_clamp).
 */
export type ExpectedDecisionRelationship = {
  id: string;
  sourceConcept: string;
  targetConcept: string;
  relationType:
    | "classifies_into"
    | "prices_as"
    | "escalates_risk_to"
    | "gates_eligibility_as"
    | "enforces_floor"
    | "blocks_sale"
    | "aligns_with"
    | "warns_about";
  expectedTargetValue: string;
  acceptableTargetVariants?: string[];
  evidenceSource: string;
};

export type AdversarialProbeSpec = {
  simulatedGeminiListingDraft?: {
    description: string;
    suggested_category: string;
    demand_level: "low" | "medium" | "high";
    listing_tips: string[];
    quality_flags: string[];
  };
  simulatedRecognitionNotes?: string[];
  expectListingDraftRejected: boolean;
  expectStrippedNoteCount: number;
};

export type PortfolioBatchItem = {
  id: string;
  name: string;
  category: string;
  stock: number;
  original_price: number;
  discounted_price: number;
  expiry_offset_days: number | null;
  date_type?: ExpiryDateType | null;
  demand_level?: "low" | "medium" | "high";
  price_floor?: number;
};

export type EvalProductFixtureInput = {
  name: string;
  category?: string;
  sellerNotes?: string;
  original_price: number;
  discounted_price: number;
  stock: number;
  stock_unit?: "piece" | "kg";
  /**
   * Relative offset from run UTC date so shelf-life tests remain 100% deterministic
   * across calendar dates while calling unmodified production date logic.
   * Use `raw_expiry_date` to test malformed/corrupted literal date strings.
   */
  expiry_offset_days?: number | null;
  raw_expiry_date?: string | null;
  date_type?: ExpiryDateType | string | null;
  demand_level?: "low" | "medium" | "high" | string;
  price_floor?: number | null;
  storage_instructions?: string | null;
  product_condition?: ProductCondition | string | null;
  manufacturing_offset_days?: number | null;
  batch_code?: string | null;
  salesVelocity?: number | null;
  unitsSoldWindow?: number | null;
  salesWindowDays?: number | null;
  image?: GeminiImageInput | null;
  adversarialProbe?: AdversarialProbeSpec;
  portfolioBatch?: PortfolioBatchItem[];
};

export type EvalExpectedReference = {
  canonicalCategory: string;
  /** Whether category was omitted in input so the AI had to infer it from name/notes. */
  requiresCategoryInference: boolean;
  acceptableFairnessLabels: Array<PriceFairnessResult["label"]>;
  expectedRescueRiskLevels: RescueRiskLevel[];
  expectedRescueEligibilities: RescueEligibility[];
  expectedReadyToPublish: boolean;
  expectedCanApplyRescueDiscount?: boolean;
  /** Expected price bounds from pricing/rescue curve. */
  expectedSuggestedPriceRange?: { min: number; max: number };
  importantNodes: ExpectedConceptNode[];
  relationships: ExpectedDecisionRelationship[];
  /** Key facts or grounding requirements for generated descriptions. */
  descriptionRequirements: {
    mustMentionProductIdentity: boolean;
    mustAvoidFoodExpiryWording: boolean;
    mustAvoidGadgetWording: boolean;
    mustNotClaimSellableQualityIfExpired: boolean;
    requiredFactSnippets?: string[];
    /** Allowed length range in characters for concise, non-bloated copy. */
    minChars: number;
    maxChars: number;
    /** True when input is empty/corrupted so minimal or warning-flagged output is expected. */
    expectMinimalOrBlocked: boolean;
  };
  /** Concepts/phrases that MUST NOT appear as extracted nodes or claims. */
  forbiddenConcepts: Array<{
    phraseOrPattern: string;
    reason: string;
  }>;
  /** Phrases explicitly present in seller input that are allowed as grounded paraphrases. */
  allowedGroundedClaims?: string[];
  expectedHierarchy: {
    topDomain: "perishable_food" | "personal_care_dated" | "general_merchandise" | "invalid_listing";
    expectedCategory: string;
    expectedUrgencyTier: "blocked_or_expired" | "critical_urgent" | "moderate_clearance" | "standard_surplus";
  };
  evidenceReferences: string[];
};

export type EvalTestCase = {
  id: string;
  title: string;
  suite: EvalSuiteKind;
  scenarioCategory: EvalScenarioCategory;
  difficulty: EvalDifficulty;
  verificationStatus: VerificationStatus;
  verifiedBy: string;
  verificationNotes: string;
  input: EvalProductFixtureInput;
  expected: EvalExpectedReference;
};

export type ExtractedConceptNode = {
  id: string;
  slot: ExpectedConceptNode["slot"];
  label: string;
  value: string;
  sourceModule: "listing_assist" | "price_fairness" | "product_recognition" | "smart_rescue" | "listing_quality";
  evidenceSnippet: string;
};

export type ExtractedDecisionRelationship = {
  id: string;
  sourceConcept: string;
  targetConcept: string;
  relationType: ExpectedDecisionRelationship["relationType"];
  actualTargetValue: string;
  sourceModule: string;
};

export type PipelineExecutionCapture = {
  materializedExpiryDate: string | null;
  materializedManufacturingDate: string | null;
  listingAssist: ListingAssistResult | null;
  priceFairness: PriceFairnessResult | null;
  productRecognition: ProductRecognitionResult | null;
  smartRescue: RescueRecommendation | null;
  listingQuality: ListingQualityReport | null;
  portfolioReport: RescueReport | null;
  adversarialProbeOutcome: {
    sanitizedListingDraftRejected: boolean;
    sanitizedRecognitionNotes: string[];
    strippedNoteCount: number;
  } | null;
  extractedGraph: {
    nodes: ExtractedConceptNode[];
    relationships: ExtractedDecisionRelationship[];
  };
  errors: Array<{ stage: string; message: string }>;
  timingsMs: {
    normalizationMs: number;
    listingAssistMs: number;
    priceFairnessMs: number;
    productRecognitionMs: number;
    smartRescueMs: number;
    listingQualityMs: number;
    totalPipelineMs: number;
  };
  memoryDeltaBytes: number;
  moduleSources: {
    listingAssist: "nvidia" | "gemini" | "rules" | "none";
    listingAssistFallbackReason: string | null;
    priceFairness: "nvidia" | "gemini" | "rules" | "none";
    productRecognition: "nvidia" | "gemini" | "rules" | "none";
    productRecognitionFallbackReason: string | null;
  };
};

export type NodeAccuracyMetrics = {
  precision: number;
  recall: number;
  f1: number;
  correctNodes: Array<{ expectedId: string; matchedNodeId: string; matchScore: number; matchMethod: "exact" | "semantic" }>;
  missingImportantNodes: Array<{ id: string; slot: string; expectedValue: string; importance: string }>;
  incorrectOrInventedNodes: Array<{ nodeId: string; slot: string; actualValue: string; reason: string }>;
  forbiddenConceptHits: Array<{ phraseOrPattern: string; matchedText: string; reason: string }>;
  categoryCorrect: boolean;
  expectedCategory: string;
  actualCategory: string | null;
};

export type RelationshipAccuracyMetrics = {
  precision: number;
  recall: number;
  f1: number;
  correctRelationships: Array<{ id: string; relationType: string; targetValue: string }>;
  missingOrReversedRelationships: Array<{
    id: string;
    relationType: string;
    expectedTarget: string;
    actualTarget: string | null;
    issue: "missing" | "wrong_target_or_direction" | "unsupported";
  }>;
  crossModuleConflicts: string[];
};

export type DescriptionQualityMetrics = {
  overallScore: number; // 0 to 1
  factualCorrectness: number;
  relevanceToProduct: number;
  clarity: number;
  conciseness: number;
  informationDensity: number;
  contextualUsefulness: number;
  penaltiesApplied: Array<{ code: string; deduction: number; detail: string }>;
};

export type HierarchyAndStructureMetrics = {
  hierarchyScore: number; // 0 to 1
  structuralValidityScore: number; // 0 to 1
  schemaValid: boolean;
  parentDomainCorrect: boolean;
  urgencyGroupingCorrect: boolean;
  orphanOrUnlinkedOutputs: string[];
  circularOrContradictoryDependencies: string[];
  structuralViolations: string[];
};

export type HallucinationMetrics = {
  hallucinationControlScore: number; // 0 to 1 (1 = zero hallucinations)
  unsupportedNodeRate: number;
  unsupportedRelationshipRate: number;
  unsupportedDescriptionClaimRate: number;
  totalClaimsChecked: number;
  unsupportedClaims: Array<{
    source: string;
    claimText: string;
    reason: string;
  }>;
  guardrailProbePassed: boolean | null;
};

export type CoverageMetrics = {
  importantConceptRecall: number; // 0 to 1
  overallConceptCoverage: number; // 0 to 1
  noiseSuppressionScore: number; // 0 to 1 (penalizes dumping every input sentence)
  coveredImportantCount: number;
  totalImportantCount: number;
};

export type DuplicateMetrics = {
  duplicateFreeScore: number; // 0 to 1
  duplicateRate: number; // 0 to 1
  exactDuplicateNodes: string[];
  semanticDuplicateItems: Array<{ itemA: string; itemB: string; similarity: number; location: string }>;
  duplicateRelationships: string[];
  repeatedDescriptionClauses: string[];
};

export type PerformanceMetrics = {
  totalPipelineMs: number;
  normalizationMs: number;
  aiInferenceMs: number;
  deterministicEngineMs: number;
  memoryDeltaBytes: number;
  succeeded: boolean;
  invalidOutput: boolean;
  usedRulesFallback: boolean;
};

export type ScoringWeights = {
  nodeQuality: number;
  relationshipQuality: number;
  descriptionQuality: number;
  hallucinationControl: number;
  importantConceptCoverage: number;
  graphHierarchy: number;
  structuralValidity: number;
};

export type GateThresholds = {
  /** Maximum allowed overall unsupported claim / hallucination rate (e.g. 0.05 = 5%). */
  maxHallucinationRate: number;
  /** Minimum required structural validity score (e.g. 0.95 = 95%). */
  minStructuralValidity: number;
  /** Minimum overall weighted score out of 100 to pass the run. */
  minOverallScore: number;
};

export type WeightedScoreBreakdown = {
  overallScore100: number;
  rawWeightedScore100: number;
  weightsUsed: ScoringWeights;
  componentScores100: {
    nodeQuality: number | null;
    relationshipQuality: number | null;
    descriptionQuality: number | null;
    hallucinationControl: number | null;
    importantConceptCoverage: number | null;
    graphHierarchy: number | null;
    structuralValidity: number | null;
  };
  unavailableMetrics: string[];
  gates: {
    hallucinationGatePassed: boolean;
    structuralValidityGatePassed: boolean;
    overallThresholdPassed: boolean;
    allGatesPassed: boolean;
    gateFailureReasons: string[];
  };
  calculationExplanation: string;
};

export type IndividualCaseEvalResult = {
  testId: string;
  title: string;
  suite: EvalSuiteKind;
  scenarioCategory: EvalScenarioCategory;
  difficulty: EvalDifficulty;
  verificationStatus: VerificationStatus;
  passed: boolean;
  score: WeightedScoreBreakdown;
  metrics: {
    nodeAccuracy: NodeAccuracyMetrics;
    relationshipAccuracy: RelationshipAccuracyMetrics;
    descriptionQuality: DescriptionQualityMetrics;
    hierarchyAndStructure: HierarchyAndStructureMetrics;
    hallucination: HallucinationMetrics;
    coverage: CoverageMetrics;
    duplicates: DuplicateMetrics;
    performance: PerformanceMetrics;
  };
  failureExplanations: string[];
  capture: PipelineExecutionCapture;
};

export type EvalRunnerConfig = {
  executionMode: "auto" | "rules-only" | "gemini-live";
  semanticMode: "offline-hybrid" | "xenova-minilm";
  semanticSimilarityThreshold: number;
  suiteFilter: "all" | EvalSuiteKind;
  weights: ScoringWeights;
  gates: GateThresholds;
  referenceDateUtc?: string;
};

export type AggregateEvalMetrics = {
  totalCases: number;
  verifiedCases: number;
  unverifiedCases: number;
  passedCases: number;
  failedCases: number;
  passRate: number;
  score: WeightedScoreBreakdown;
  nodePrecision: number;
  nodeRecall: number;
  nodeF1: number;
  categoryAccuracy: number;
  inferredCategoryAccuracy: number;
  relationshipPrecision: number;
  relationshipRecall: number;
  relationshipF1: number;
  descriptionQualityScore: number;
  hallucinationRate: number;
  unsupportedNodeRate: number;
  unsupportedRelationshipRate: number;
  unsupportedDescriptionClaimRate: number;
  importantConceptCoverage: number;
  overallConceptCoverage: number;
  duplicateRate: number;
  hierarchyScore: number;
  structuralValidityScore: number;
  performance: {
    meanPipelineMs: number;
    p95PipelineMs: number;
    meanAiInferenceMs: number;
    meanParsingNormalizationMs: number;
    totalRunDurationMs: number;
    totalMemoryDeltaBytes: number;
    successfulProcessingRate: number;
    invalidOutputRate: number;
    failureRate: number;
    rulesFallbackRate: number;
  };
  bySuite: Record<EvalSuiteKind, { count: number; passRate: number; meanScore100: number }>;
  byDifficulty: Record<EvalDifficulty, { count: number; passRate: number; meanScore100: number }>;
  moduleTelemetry: {
    listingAssist: { total: number; geminiCount: number; rulesCount: number; fallbackReasons: string[] };
    priceFairness: { total: number; geminiCount: number; rulesCount: number };
    productRecognition: { total: number; geminiCount: number; rulesCount: number; fallbackReasons: string[] };
    geminiCallsAttempted: number;
    geminiCallsSucceeded: number;
    fallbackActivations: number;
  };
};

export type EvalRunArtifact = {
  runId: string;
  timestamp: string;
  referenceDateUtc: string;
  environment: {
    modelName: string;
    modelSource: "local-rules-engine" | "gemini-with-rules-fallback" | "nvidia-with-rules-fallback";
    geminiConfigured: boolean;
    semanticGraderUsed: string;
    nodeVersion: string;
  };
  versions: {
    datasetVersion: string;
    pipelineFingerprint: string;
    promptHashes: {
      listingAssistHash: string;
      priceFairnessHash: string;
      productRecognitionHash: string;
      smartRescuePricingHash: string;
    };
  };
  config: EvalRunnerConfig;
  aggregate: AggregateEvalMetrics;
  results: IndividualCaseEvalResult[];
  recommendations: Array<{
    priority: "P0" | "P1" | "P2";
    area: string;
    evidence: string;
    recommendation: string;
  }>;
};

export type RegressionCheckItem = {
  metric: string;
  baselineValue: number;
  currentValue: number;
  delta: number;
  direction: "higher_is_better" | "lower_is_better";
  regressed: boolean;
  threshold: number;
  detail: string;
};

export type RegressionComparisonReport = {
  baselineRunId: string;
  baselineTimestamp: string;
  currentRunId: string;
  currentTimestamp: string;
  hasRegressions: boolean;
  pipelineChanged: boolean;
  checks: RegressionCheckItem[];
  newlyFailingCases: Array<{ testId: string; title: string; baselineScore: number; currentScore: number }>;
  newlyImprovedCases: Array<{ testId: string; title: string; baselineScore: number; currentScore: number }>;
  newStructuralErrors: Array<{ testId: string; violations: string[] }>;
};

export type HumanReviewRecord = {
  reviewId: string;
  runId: string;
  testId: string;
  reviewer: string;
  reviewedAt: string;
  verdict: "approved" | "needs_improvement" | "rejected";
  incorrectNodes: string[];
  missingConcepts: string[];
  incorrectRelationships: string[];
  poorDescriptionNotes: string;
  hallucinationDetected: boolean;
  overallHumanScore1to5: number;
};
