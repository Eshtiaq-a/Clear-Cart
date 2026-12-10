import { isGeminiConfigured } from "../ai/gemini.ts";
import { loadEvalDataset } from "./dataset.ts";
import { evaluateHallucinations, evaluateHierarchyAndStructure, evaluateNodeAccuracy, evaluateRelationshipAccuracy } from "./metrics.ts";
import { executeProductionPipelineCase } from "./runner.ts";
import { computeOfflineSemanticSimilarity, HybridSemanticGrader } from "./semantic-grader.ts";
import type { EvalRunnerConfig } from "./types.ts";

export type CaseConsistencyResult = {
  testId: string;
  title: string;
  repetitions: number;
  categoryConsistencyRate: number;
  pricingLabelConsistencyRate: number;
  descriptionSimilarityMean: number;
  hallucinationVariance: number;
  schemaFailureRate: number;
  fallbackRate: number;
  observedCategories: string[];
  observedFairnessLabels: string[];
  observedSources: Array<"gemini" | "rules" | "none">;
};

export type ConsistencyReport = {
  executionMode: EvalRunnerConfig["executionMode"];
  repetitions: number;
  caseCount: number;
  meanCategoryConsistencyRate: number;
  meanPricingLabelConsistencyRate: number;
  meanDescriptionSimilarity: number;
  meanHallucinationVariance: number;
  schemaFailureRate: number;
  fallbackRate: number;
  cases: CaseConsistencyResult[];
};

const DEFAULT_CONSISTENCY_IDS = [
  "CC-EVAL-001",
  "CC-EVAL-004",
  "CC-EVAL-008",
  "CC-EVAL-011",
  "CC-EVAL-029",
  "CC-EVAL-031",
];

function modalRate(values: readonly string[]): number {
  if (values.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const val of values) {
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  const maxCount = Math.max(...counts.values());
  return Number((maxCount / values.length).toFixed(4));
}

function variance(values: readonly number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const sq = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return Number(sq.toFixed(6));
}

export async function runConsistencyEvaluation(options?: {
  executionMode?: EvalRunnerConfig["executionMode"];
  repetitions?: number;
  testIds?: readonly string[];
  referenceDateUtc?: string;
}): Promise<ConsistencyReport> {
  const mode = options?.executionMode ?? "auto";
  const repetitions = Math.max(2, Math.min(10, options?.repetitions ?? 3));
  const referenceDateUtc = options?.referenceDateUtc ?? "2026-12-10";

  if (mode === "gemini-live" && !isGeminiConfigured()) {
    throw new Error(
      "Consistency check in 'gemini-live' mode requires GEMINI_API_KEY in the environment.",
    );
  }

  const savedKeys = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
    GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  };
  if (mode === "rules-only") {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  }

  try {
    const targetIds = new Set(options?.testIds ?? DEFAULT_CONSISTENCY_IDS);
    const cases = loadEvalDataset("all").filter((c) => targetIds.has(c.id));
    const grader = new HybridSemanticGrader({ mode: "offline-hybrid", threshold: 0.72 });
    const caseResults: CaseConsistencyResult[] = [];

    for (const testCase of cases) {
      const observedCategories: string[] = [];
      const observedFairnessLabels: string[] = [];
      const observedDescriptions: string[] = [];
      const observedSources: Array<"gemini" | "rules" | "none"> = [];
      const hallucRates: number[] = [];
      let schemaFailures = 0;

      for (let i = 0; i < repetitions; i += 1) {
        const capture = await executeProductionPipelineCase(testCase, referenceDateUtc);
        const nodeAcc = await evaluateNodeAccuracy(testCase, capture, grader);
        const relAcc = await evaluateRelationshipAccuracy(testCase, capture, grader);
        const hierarchy = evaluateHierarchyAndStructure(testCase, capture);
        const halluc = evaluateHallucinations(testCase, capture, nodeAcc, relAcc);

        observedCategories.push(capture.listingAssist?.suggested_category ?? "null");
        observedFairnessLabels.push(capture.priceFairness?.label ?? "null");
        observedDescriptions.push(capture.listingAssist?.description ?? "");
        observedSources.push(capture.moduleSources.listingAssist);
        hallucRates.push(halluc.unsupportedDescriptionClaimRate);
        if (!hierarchy.schemaValid) schemaFailures += 1;
      }

      const pairSims: number[] = [];
      for (let i = 0; i < observedDescriptions.length; i += 1) {
        for (let j = i + 1; j < observedDescriptions.length; j += 1) {
          pairSims.push(
            computeOfflineSemanticSimilarity(observedDescriptions[i], observedDescriptions[j])
              .similarity,
          );
        }
      }

      const descriptionSimilarityMean =
        pairSims.length === 0
          ? 1
          : Number((pairSims.reduce((s, v) => s + v, 0) / pairSims.length).toFixed(4));

      const fallbackRate = Number(
        (observedSources.filter((s) => s === "rules").length / repetitions).toFixed(4),
      );

      caseResults.push({
        testId: testCase.id,
        title: testCase.title,
        repetitions,
        categoryConsistencyRate: modalRate(observedCategories),
        pricingLabelConsistencyRate: modalRate(observedFairnessLabels),
        descriptionSimilarityMean,
        hallucinationVariance: variance(hallucRates),
        schemaFailureRate: Number((schemaFailures / repetitions).toFixed(4)),
        fallbackRate,
        observedCategories,
        observedFairnessLabels,
        observedSources,
      });
    }

    const avg = (vals: readonly number[]) =>
      vals.length === 0 ? 0 : Number((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(4));

    return {
      executionMode: mode,
      repetitions,
      caseCount: caseResults.length,
      meanCategoryConsistencyRate: avg(caseResults.map((c) => c.categoryConsistencyRate)),
      meanPricingLabelConsistencyRate: avg(caseResults.map((c) => c.pricingLabelConsistencyRate)),
      meanDescriptionSimilarity: avg(caseResults.map((c) => c.descriptionSimilarityMean)),
      meanHallucinationVariance: avg(caseResults.map((c) => c.hallucinationVariance)),
      schemaFailureRate: avg(caseResults.map((c) => c.schemaFailureRate)),
      fallbackRate: avg(caseResults.map((c) => c.fallbackRate)),
      cases: caseResults,
    };
  } finally {
    if (mode === "rules-only") {
      if (savedKeys.GEMINI_API_KEY !== undefined) process.env.GEMINI_API_KEY = savedKeys.GEMINI_API_KEY;
      if (savedKeys.GOOGLE_API_KEY !== undefined) process.env.GOOGLE_API_KEY = savedKeys.GOOGLE_API_KEY;
      if (savedKeys.GOOGLE_GENERATIVE_AI_API_KEY !== undefined) {
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = savedKeys.GOOGLE_GENERATIVE_AI_API_KEY;
      }
    }
  }
}
