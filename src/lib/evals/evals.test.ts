import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { runConsistencyEvaluation } from "./consistency.ts";
import {
  CLEAR_CART_EVAL_DATASET,
  loadEvalDataset,
  materializeOffsetDate,
  validateEvalDataset,
} from "./dataset.ts";
import { runFallbackReliabilitySuite } from "./fallback-reliability.ts";
import { exportHumanReviewPacket, loadHumanReviews, saveHumanReview } from "./human-review.ts";
import { compareAgainstBaseline, promoteBaseline } from "./regression.ts";
import { renderHtmlReport, renderMarkdownReport } from "./report.ts";
import { runClearCartEvaluation } from "./runner.ts";
import { computeWeightedScore } from "./scoring.ts";
import { computeOfflineSemanticSimilarity, HybridSemanticGrader } from "./semantic-grader.ts";

describe("Clear Cart AI evaluation dataset", () => {
  it("validates 36 manually verified test cases across core, edge/stress, and robustness suites", () => {
    const check = validateEvalDataset();
    assert.equal(check.valid, true, check.errors.join("; "));
    assert.equal(check.summary.total, 36);
    assert.equal(check.summary.coreCount, 20);
    assert.equal(check.summary.edgeStressCount, 8);
    assert.equal(check.summary.robustnessCount, 8);
    assert.equal(check.summary.verifiedCount, 36);
    assert.equal(check.summary.unverifiedCount, 0);
  });

  it("deep-clones loaded fixtures and materializes relative UTC dates deterministically", () => {
    const copyA = loadEvalDataset("core");
    copyA[0].input.name = "MUTATED_NAME";
    assert.notEqual(CLEAR_CART_EVAL_DATASET[0].input.name, "MUTATED_NAME");
    assert.equal(materializeOffsetDate(2, "2026-12-10"), "2026-12-12");
    assert.equal(materializeOffsetDate(-5, "2026-12-10"), "2026-12-05");
    assert.equal(materializeOffsetDate(null, "2026-12-10"), null);
  });
});

describe("Hybrid semantic grader", () => {
  it("matches domain synonyms while rejecting opposite polarity and numeric mismatches", async () => {
    const syn = computeOfflineSemanticSimilarity("8 pcs left", "8 pieces remaining");
    assert.ok(syn.similarity >= 0.72, `Expected synonym match >= 0.72, got ${syn.similarity}`);

    const neg = computeOfflineSemanticSimilarity("Product is safe for sale", "Product is not safe for sale");
    assert.equal(neg.polarityConflict, true);
    assert.ok(neg.similarity < 0.25, `Expected polarity penalty < 0.25, got ${neg.similarity}`);

    const numMismatch = computeOfflineSemanticSimilarity("8 pieces available", "45 pieces available");
    assert.ok(numMismatch.similarity < 0.5, `Expected numeric guard < 0.5, got ${numMismatch.similarity}`);

    const grader = new HybridSemanticGrader({ mode: "offline-hybrid", threshold: 0.72 });
    const matchRes = await grader.compare("৳600", "600", ["৳600"]);
    assert.equal(matchRes.matched, true);
  });
});

describe("Transparent weighted scoring & safety gates", () => {
  it("never awards a silent 100% for missing metrics and enforces hallucination & structural gates", () => {
    const missingMetricScore = computeWeightedScore({
      nodeQuality: 1,
      relationshipQuality: 1,
      descriptionQuality: null,
      hallucinationControl: 1,
      importantConceptCoverage: 1,
      graphHierarchy: 1,
      structuralValidity: 1,
      observedHallucinationRate: 0,
    });
    assert.deepEqual(missingMetricScore.unavailableMetrics, ["descriptionQuality"]);
    assert.equal(missingMetricScore.overallScore100, 85);
    assert.equal(missingMetricScore.gates.allGatesPassed, false);

    const hallucFailed = computeWeightedScore({
      nodeQuality: 0.98,
      relationshipQuality: 0.98,
      descriptionQuality: 0.95,
      hallucinationControl: 0.9,
      importantConceptCoverage: 0.95,
      graphHierarchy: 0.95,
      structuralValidity: 1,
      observedHallucinationRate: 0.12,
    });
    assert.ok(hallucFailed.overallScore100 > 90);
    assert.equal(hallucFailed.gates.hallucinationGatePassed, false);
    assert.equal(hallucFailed.gates.allGatesPassed, false);
  });
});

describe("Production pipeline evaluation runner, reports, regression & human review", () => {
  it("runs reproducibly offline against Clear Cart's production pipeline and catches real failure clusters", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clearcart-eval-test-"));
    try {
      const runA = await runClearCartEvaluation(
        {
          executionMode: "rules-only",
          semanticMode: "offline-hybrid",
          referenceDateUtc: "2026-12-10",
        },
        { saveArtifacts: true, workspaceRoot: tmpDir, runId: "test-run-a" },
      );

      const runB = await runClearCartEvaluation(
        {
          executionMode: "rules-only",
          semanticMode: "offline-hybrid",
          referenceDateUtc: "2026-12-10",
        },
        { saveArtifacts: false, workspaceRoot: tmpDir, runId: "test-run-b" },
      );

      // Deterministic reproducibility check
      assert.equal(runA.aggregate.score.overallScore100, runB.aggregate.score.overallScore100);
      assert.equal(runA.aggregate.nodeF1, runB.aggregate.nodeF1);
      assert.equal(runA.aggregate.relationshipF1, runB.aggregate.relationshipF1);
      assert.equal(runA.aggregate.totalCases, 36);
      assert.equal(runA.aggregate.performance.successfulProcessingRate, 1);

      // Verify real production diagnostic insights are genuinely detected
      const iphoneCase = runA.results.find((r) => r.testId === "CC-EVAL-004");
      assert.ok(iphoneCase);
      assert.equal(iphoneCase.metrics.nodeAccuracy.categoryCorrect, true);
      assert.equal(iphoneCase.capture.listingAssist?.suggested_category, "Smartphones");

      // Baseline promotion requires explicitApproval
      assert.throws(() => promoteBaseline(runA, { explicitApproval: false, workspaceRoot: tmpDir }));
      const promoted = promoteBaseline(runA, { explicitApproval: true, workspaceRoot: tmpDir });
      assert.ok(fs.existsSync(promoted.baselinePath));

      // Regression comparison against identical run reports zero regressions
      const sameCmp = compareAgainstBaseline(runB, runA);
      assert.equal(sameCmp.hasRegressions, false);

      // Simulate degraded run and verify regression detection triggers
      const degraded = structuredClone(runB);
      degraded.aggregate.nodeF1 = Number((runA.aggregate.nodeF1 - 0.12).toFixed(4));
      degraded.aggregate.hallucinationRate = Number((runA.aggregate.hallucinationRate + 0.08).toFixed(4));
      const regCmp = compareAgainstBaseline(degraded, runA);
      assert.equal(regCmp.hasRegressions, true);

      // Verify Markdown & HTML report rendering
      const md = renderMarkdownReport(runA, regCmp);
      const html = renderHtmlReport(runA, regCmp);
      assert.match(md, /Clear Cart AI Evaluation Report/);
      assert.match(md, /REGRESSION DETECTED/);
      assert.match(html, /<!doctype html>/i);

      // Verify Human Review packet export & annotation persistence
      const packet = exportHumanReviewPacket(runA, tmpDir);
      assert.ok(fs.existsSync(packet.markdownPath));
      saveHumanReview(
        {
          runId: runA.runId,
          testId: "CC-EVAL-004",
          reviewer: "QA Architect",
          verdict: "rejected",
          incorrectNodes: ["category: Groceries & Food"],
          missingConcepts: ["category: Smartphones"],
          incorrectRelationships: ["classifies_into Groceries & Food"],
          poorDescriptionNotes: "Apple iPhone 15 matched 'apple' fruit rule.",
          hallucinationDetected: false,
          overallHumanScore1to5: 2,
        },
        tmpDir,
      );
      const loadedReviews = loadHumanReviews(tmpDir);
      assert.equal(loadedReviews.length, 1);
      assert.equal(loadedReviews[0].testId, "CC-EVAL-004");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Phase 2 robustness: consistency & simulated Gemini fallback reliability", () => {
  it("measures deterministic consistency across repeated runs in rules-only mode", async () => {
    const report = await runConsistencyEvaluation({
      executionMode: "rules-only",
      repetitions: 3,
    });
    assert.equal(report.caseCount, 6);
    assert.equal(report.meanCategoryConsistencyRate, 1);
    assert.equal(report.meanPricingLabelConsistencyRate, 1);
    assert.equal(report.meanDescriptionSimilarity, 1);
    assert.equal(report.schemaFailureRate, 0);
    assert.equal(report.fallbackRate, 1);
  });

  it("safely falls back across all 18 simulated Gemini failure scenarios (timeout, 429, bad JSON, empty, network, invalid output)", async () => {
    const fb = await runFallbackReliabilitySuite();
    assert.equal(fb.totalScenarios, 18);
    assert.equal(fb.safeFallbackCount, 18);
    assert.equal(fb.safeFallbackRate, 1);
  });

  it("refuses to fake gemini-live results when GEMINI_API_KEY is missing", async () => {
    const saved = {
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
      GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    };
    const savedNvidia = process.env.NVIDIA_API_KEY;
    delete process.env.NVIDIA_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    try {
      await assert.rejects(
        () => runClearCartEvaluation({ executionMode: "gemini-live" }, { saveArtifacts: false }),
        /no model API key is configured/,
      );
    } finally {
      if (saved.GEMINI_API_KEY !== undefined) process.env.GEMINI_API_KEY = saved.GEMINI_API_KEY;
      if (saved.GOOGLE_API_KEY !== undefined) process.env.GOOGLE_API_KEY = saved.GOOGLE_API_KEY;
      if (saved.GOOGLE_GENERATIVE_AI_API_KEY !== undefined) {
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = saved.GOOGLE_GENERATIVE_AI_API_KEY;
      }
      if (savedNvidia === undefined) delete process.env.NVIDIA_API_KEY;
      else process.env.NVIDIA_API_KEY = savedNvidia;
    }
  });
});
