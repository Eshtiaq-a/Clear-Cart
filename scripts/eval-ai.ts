import fs from "node:fs";
import path from "node:path";
import { isGeminiConfigured } from "../src/lib/ai/gemini.ts";
import { runConsistencyEvaluation } from "../src/lib/evals/consistency.ts";
import { CLEAR_CART_EVAL_DATASET, EVAL_DATASET_VERSION, validateEvalDataset } from "../src/lib/evals/dataset.ts";
import { runFallbackReliabilitySuite } from "../src/lib/evals/fallback-reliability.ts";
import { exportHumanReviewPacket } from "../src/lib/evals/human-review.ts";
import {
  compareAgainstBaseline,
  loadBaseline,
  promoteBaseline,
} from "../src/lib/evals/regression.ts";
import { renderMarkdownReport, writeEvaluationReports } from "../src/lib/evals/report.ts";
import { listSavedRuns, runClearCartEvaluation } from "../src/lib/evals/runner.ts";
import type { EvalRunArtifact, EvalRunnerConfig, EvalSuiteKind } from "../src/lib/evals/types.ts";

function parseArg(prefix: string): string | undefined {
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(`${prefix}=`));
  return hit ? hit.slice(prefix.length + 1).trim() : undefined;
}

function hasFlag(flag: string): boolean {
  return process.argv.slice(2).includes(flag);
}

async function main() {
  const workspaceRoot = process.cwd();
  const modeArg = parseArg("--mode") as EvalRunnerConfig["executionMode"] | undefined;
  const semanticArg = parseArg("--semantic") as EvalRunnerConfig["semanticMode"] | undefined;
  const suiteArg = parseArg("--suite") as ("all" | EvalSuiteKind) | undefined;
  const refDateArg = parseArg("--reference-date");
  const checkRegression = hasFlag("--regression");
  const approveBaseline = hasFlag("--approve-baseline");
  const exportHuman = hasFlag("--export-human-review");
  const exportDatasetSnapshot = hasFlag("--export-dataset") || true;
  const runCompareModes = hasFlag("--compare-modes");
  const runConsistency = hasFlag("--consistency");
  const runFallback = hasFlag("--fallback-test");

  if (runFallback) {
    const fb = await runFallbackReliabilitySuite();
    console.log("==================================================================");
    console.log(`FALLBACK RELIABILITY SUITE: ${fb.safeFallbackCount}/${fb.totalScenarios} SAFE (${(fb.safeFallbackRate * 100).toFixed(1)}%)`);
    console.log("==================================================================");
    for (const ev of fb.events) {
      console.log(
        `  [${ev.safeOutputValid ? "PASS" : "FAIL"}] ${ev.module} | ${ev.failureMode} | fellBackToRules=${ev.fellBackToRules} | ${ev.latencyMs} ms | ${ev.fallbackReason ?? ""}`,
      );
    }
    if (fb.safeFallbackCount !== fb.totalScenarios) process.exit(1);
    if (!runConsistency && !runCompareModes) return;
  }

  if (runConsistency) {
    const consMode = modeArg ?? "auto";
    const cons = await runConsistencyEvaluation({ executionMode: consMode, repetitions: 3 });
    console.log("==================================================================");
    console.log(`CONSISTENCY SUITE (mode=${cons.executionMode}, reps=${cons.repetitions}, cases=${cons.caseCount})`);
    console.log("==================================================================");
    console.log(`Category Consistency    : ${(cons.meanCategoryConsistencyRate * 100).toFixed(1)}%`);
    console.log(`Pricing Label Consist.  : ${(cons.meanPricingLabelConsistencyRate * 100).toFixed(1)}%`);
    console.log(`Description Similarity  : ${(cons.meanDescriptionSimilarity * 100).toFixed(1)}%`);
    console.log(`Hallucination Variance  : ${cons.meanHallucinationVariance}`);
    console.log(`Schema Failure Rate     : ${(cons.schemaFailureRate * 100).toFixed(1)}%`);
    console.log(`Fallback Rate           : ${(cons.fallbackRate * 100).toFixed(1)}%`);
    if (!runCompareModes) return;
  }

  if (runCompareModes) {
    const reportsDir = path.join(workspaceRoot, "evals", "reports");
    fs.mkdirSync(reportsDir, { recursive: true });

    const rulesRun = await runClearCartEvaluation(
      { executionMode: "rules-only", suiteFilter: suiteArg ?? "all", referenceDateUtc: refDateArg },
      { saveArtifacts: true, workspaceRoot },
    );
    fs.writeFileSync(path.join(reportsDir, "latest-rules-only.md"), `${renderMarkdownReport(rulesRun)}\n`, "utf8");

    const autoRun = await runClearCartEvaluation(
      { executionMode: "auto", suiteFilter: suiteArg ?? "all", referenceDateUtc: refDateArg },
      { saveArtifacts: true, workspaceRoot },
    );
    fs.writeFileSync(path.join(reportsDir, "latest-auto.md"), `${renderMarkdownReport(autoRun)}\n`, "utf8");

    let liveRun: EvalRunArtifact | null = null;
    if (isGeminiConfigured()) {
      liveRun = await runClearCartEvaluation(
        { executionMode: "gemini-live", suiteFilter: suiteArg ?? "all", referenceDateUtc: refDateArg },
        { saveArtifacts: true, workspaceRoot },
      );
      fs.writeFileSync(path.join(reportsDir, "latest-gemini-live.md"), `${renderMarkdownReport(liveRun)}\n`, "utf8");
    }

    const row = (label: string, r: EvalRunArtifact | null) => {
      if (!r) return `| ${label} | NOT RUN (GEMINI_API_KEY not configured) | — | — | — | — | — |`;
      const a = r.aggregate;
      return `| ${label} | ${a.score.overallScore100.toFixed(2)}/100 | ${a.passedCases}/${a.totalCases} | ${(a.hallucinationRate * 100).toFixed(1)}% | ${a.moduleTelemetry.geminiCallsSucceeded}/${a.moduleTelemetry.geminiCallsAttempted} | ${a.moduleTelemetry.fallbackActivations} | ${a.performance.meanPipelineMs.toFixed(2)} ms |`;
    };

    const cmpMd = [
      "# Clear Cart AI — Independent 3-Mode Comparison Report",
      "",
      `Generated: ${new Date().toISOString()} · Dataset: \`${EVAL_DATASET_VERSION}\` (${rulesRun.aggregate.totalCases} cases)`,
      "",
      "> Each mode is evaluated and reported independently. Rules-only results are never labeled as Gemini results.",
      "",
      "| Execution Mode | Overall Score | Pass Rate | Hallucination Rate | Gemini Calls Succeeded / Attempted | Fallback Activations | Mean Latency |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      row("A. Rules-Only (`rules-only`)", rulesRun),
      row("B. Live Gemini (`gemini-live`)", liveRun),
      row("C. App Auto Mode (`auto`)", autoRun),
      "",
    ].join("\n");

    const cmpPath = path.join(reportsDir, "mode-comparison.md");
    fs.writeFileSync(cmpPath, cmpMd, "utf8");
    console.log(cmpMd);
    console.log(`Saved 3-mode comparison report: ${path.relative(workspaceRoot, cmpPath)}`);
    return;
  }

  // 1. Validate dataset integrity first
  const validation = validateEvalDataset();
  if (!validation.valid) {
    console.error("Dataset validation failed:");
    for (const err of validation.errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  if (exportDatasetSnapshot) {
    const datasetDir = path.join(workspaceRoot, "evals", "datasets");
    fs.mkdirSync(datasetDir, { recursive: true });
    fs.writeFileSync(
      path.join(datasetDir, `${EVAL_DATASET_VERSION}.json`),
      `${JSON.stringify(
        {
          version: EVAL_DATASET_VERSION,
          summary: validation.summary,
          cases: CLEAR_CART_EVAL_DATASET,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
  }

  const previousRuns = listSavedRuns(workspaceRoot);
  const baseline = loadBaseline(workspaceRoot);

  // 2. Execute evaluation run against actual production AI pipeline
  const artifact = await runClearCartEvaluation(
    {
      executionMode: modeArg ?? "auto",
      semanticMode: semanticArg ?? "offline-hybrid",
      suiteFilter: suiteArg ?? "all",
      referenceDateUtc: refDateArg,
    },
    { saveArtifacts: true, workspaceRoot },
  );

  // 3. Compare against canonical baseline (if present) or most recent prior run
  const referenceRun = baseline ?? previousRuns[0] ?? null;
  const comparison = referenceRun ? compareAgainstBaseline(artifact, referenceRun) : null;

  // 4. Write Markdown & HTML reports
  const reportPaths = writeEvaluationReports(artifact, comparison, workspaceRoot);

  // 5. Optional human review packet export
  let humanPacketInfo: { jsonPath: string; markdownPath: string; itemCount: number } | null = null;
  if (exportHuman) {
    humanPacketInfo = exportHumanReviewPacket(artifact, workspaceRoot);
  }

  // 6. Explicit baseline promotion (NEVER automatic)
  let promotedInfo: { baselinePath: string; archivedPreviousPath: string | null } | null = null;
  if (approveBaseline) {
    promotedInfo = promoteBaseline(artifact, {
      explicitApproval: true,
      workspaceRoot,
    });
  }

  // 7. Console summary
  const agg = artifact.aggregate;
  console.log("==================================================================");
  console.log(`CLEAR CART AI EVALUATION SUMMARY — ${artifact.runId}`);
  console.log("==================================================================");
  console.log(`Model / Source          : ${artifact.environment.modelName} (${artifact.environment.modelSource})`);
  console.log(`Semantic Grader         : ${artifact.environment.semanticGraderUsed}`);
  console.log(`Dataset                 : ${artifact.versions.datasetVersion} (${agg.verifiedCases}/${agg.totalCases} manually verified)`);
  console.log(`Pipeline Fingerprint    : ${artifact.versions.pipelineFingerprint}`);
  console.log("------------------------------------------------------------------");
  console.log(`OVERALL WEIGHTED SCORE  : ${agg.score.overallScore100.toFixed(2)} / 100`);
  console.log(`Gates Passed            : ${agg.score.gates.allGatesPassed ? "YES" : "NO"} (${agg.passedCases}/${agg.totalCases} cases passed, ${(agg.passRate * 100).toFixed(1)}%)`);
  console.log(`Node P / R / F1         : ${(agg.nodePrecision * 100).toFixed(1)}% / ${(agg.nodeRecall * 100).toFixed(1)}% / ${(agg.nodeF1 * 100).toFixed(1)}%`);
  console.log(`Category Accuracy       : ${(agg.categoryAccuracy * 100).toFixed(1)}% overall (${(agg.inferredCategoryAccuracy * 100).toFixed(1)}% when inferred)`);
  console.log(`Relationship P / R / F1 : ${(agg.relationshipPrecision * 100).toFixed(1)}% / ${(agg.relationshipRecall * 100).toFixed(1)}% / ${(agg.relationshipF1 * 100).toFixed(1)}%`);
  console.log(`Description Quality     : ${(agg.descriptionQualityScore * 100).toFixed(1)}%`);
  console.log(`Hallucination Rate      : ${(agg.hallucinationRate * 100).toFixed(1)}% (Unsupported desc claim rate: ${(agg.unsupportedDescriptionClaimRate * 100).toFixed(1)}%)`);
  console.log(`Important Coverage      : ${(agg.importantConceptCoverage * 100).toFixed(1)}%`);
  console.log(`Duplicate Rate          : ${(agg.duplicateRate * 100).toFixed(1)}%`);
  console.log(`Structural Validity     : ${(agg.structuralValidityScore * 100).toFixed(1)}%`);
  console.log(`Mean / P95 Latency      : ${agg.performance.meanPipelineMs.toFixed(2)} ms / ${agg.performance.p95PipelineMs.toFixed(2)} ms (Total run: ${agg.performance.totalRunDurationMs.toFixed(1)} ms)`);
  console.log("------------------------------------------------------------------");
  console.log(`JSON Run Artifact       : evals/runs/${artifact.runId}.json`);
  console.log(`Markdown Report         : ${path.relative(workspaceRoot, reportPaths.markdownPath)}`);
  console.log(`HTML Report             : ${path.relative(workspaceRoot, reportPaths.htmlPath)}`);

  if (humanPacketInfo) {
    console.log(`Human Review Packet     : ${path.relative(workspaceRoot, humanPacketInfo.markdownPath)} (${humanPacketInfo.itemCount} cases)`);
  }

  if (promotedInfo) {
    console.log(`Promoted Baseline       : ${path.relative(workspaceRoot, promotedInfo.baselinePath)}`);
    if (promotedInfo.archivedPreviousPath) {
      console.log(`Archived Old Baseline   : ${path.relative(workspaceRoot, promotedInfo.archivedPreviousPath)}`);
    }
  }

  if (comparison) {
    console.log("------------------------------------------------------------------");
    console.log(
      `Comparison vs ${baseline ? "Baseline" : "Previous Run"} (${comparison.baselineRunId}): ${
        comparison.hasRegressions ? "REGRESSION DETECTED" : "NO REGRESSIONS"
      }`,
    );
    for (const check of comparison.checks.filter((c) => c.regressed)) {
      console.log(`  [REGRESSED] ${check.metric}: ${check.baselineValue} -> ${check.currentValue} (${check.detail})`);
    }
  } else if (checkRegression && !baseline) {
    console.error("Regression check requested (--regression), but no baseline exists at evals/baselines/baseline.json.");
    console.error("Run `npm run eval:ai:approve-baseline` once to approve an initial baseline.");
    process.exit(2);
  }

  console.log("==================================================================");

  if (checkRegression && comparison?.hasRegressions) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Fatal evaluation error:", error);
  process.exit(1);
});
