import fs from "node:fs";
import path from "node:path";
import type { EvalRunArtifact, RegressionComparisonReport } from "./types.ts";

export function getReportsDir(workspaceRoot = process.cwd()): string {
  return path.join(workspaceRoot, "evals", "reports");
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Generate a comprehensive human-readable Markdown report covering all 12 Phase-8 requirements
 * plus optional comparison against a baseline or previous run.
 */
export function renderMarkdownReport(
  run: EvalRunArtifact,
  comparison?: RegressionComparisonReport | null,
): string {
  const agg = run.aggregate;
  const gates = agg.score.gates;

  const lines: string[] = [
    `# Clear Cart AI Evaluation Report — \`${run.runId}\``,
    "",
    `- **Timestamp:** ${run.timestamp} (Reference UTC Date: \`${run.referenceDateUtc}\`)`,
    `- **What this score measures:** ${run.config.executionMode === "gemini-live" && run.environment.modelSource !== "local-rules-engine" ? "This run called a live model (NVIDIA NIM or Gemini)." : "This run benchmarks the local rules engine. It is not a live-model accuracy score. No model was used, or calls fell back to rules."}`,
    `- **Model / Execution Source:** \`${run.environment.modelName}\` (\`${run.environment.modelSource}\`, mode=\`${run.config.executionMode}\`)`,
    `- **Semantic Grader:** ${run.environment.semanticGraderUsed}`,
    `- **Dataset Version:** \`${run.versions.datasetVersion}\` (${agg.totalCases} cases: ${agg.verifiedCases} manually verified, ${agg.unverifiedCases} unverified)`,
    `- **Pipeline Fingerprint:** \`${run.versions.pipelineFingerprint}\` (ListingAssist=\`${run.versions.promptHashes.listingAssistHash}\`, PriceFairness=\`${run.versions.promptHashes.priceFairnessHash}\`, Recognition=\`${run.versions.promptHashes.productRecognitionHash}\`, SmartRescue/Pricing=\`${run.versions.promptHashes.smartRescuePricingHash}\`)`,
    "",
    "---",
    "",
    "## 1. Overall Score & Safety Gate Verdicts",
    "",
    `| Metric / Gate | Value | Status |`,
    `| --- | --- | --- |`,
    `| **Overall Weighted Score** | **${agg.score.overallScore100.toFixed(2)} / 100** | ${gates.overallThresholdPassed ? "PASS" : "FAIL"} (min ${run.config.gates.minOverallScore}) |`,
    `| **Hallucination Control Gate** | Unsupported claim rate **${pct(agg.unsupportedDescriptionClaimRate)}** (overall index ${pct(agg.hallucinationRate)}) | ${gates.hallucinationGatePassed ? "PASS" : "FAIL"} (max ${pct(run.config.gates.maxHallucinationRate)}) |`,
    `| **Structural Validity Gate** | **${pct(agg.structuralValidityScore)}** | ${gates.structuralValidityGatePassed ? "PASS" : "FAIL"} (min ${pct(run.config.gates.minStructuralValidity)}) |`,
    `| **Test Case Pass Rate** | **${agg.passedCases} / ${agg.totalCases} (${pct(agg.passRate)})** | ${agg.failedCases} failed case(s) |`,
    "",
    `> **Score Formula:** ${agg.score.calculationExplanation}`,
    "",
  ];

  if (gates.gateFailureReasons.length > 0) {
    lines.push("### Active Gate Failure Reasons", "");
    for (const reason of gates.gateFailureReasons) {
      lines.push(`- ${reason}`);
    }
    lines.push("");
  }

  lines.push(
    "## 2. Core Quality Metrics Breakdown",
    "",
    "| Dimension | Score (/100) | Weight | Sub-Metrics |",
    "| --- | --- | --- | --- |",
    `| **A. Node / Concept Quality** | ${(agg.score.componentScores100.nodeQuality ?? 0).toFixed(1)} | ${(agg.score.weightsUsed.nodeQuality * 100).toFixed(0)}% | Precision: **${pct(agg.nodePrecision)}** · Recall: **${pct(agg.nodeRecall)}** · F1: **${pct(agg.nodeF1)}** · All-Category Acc: **${pct(agg.categoryAccuracy)}** · Inferred-Category Acc: **${pct(agg.inferredCategoryAccuracy)}** |`,
    `| **B. Relationship / Decision Quality** | ${(agg.score.componentScores100.relationshipQuality ?? 0).toFixed(1)} | ${(agg.score.weightsUsed.relationshipQuality * 100).toFixed(0)}% | Precision: **${pct(agg.relationshipPrecision)}** · Recall: **${pct(agg.relationshipRecall)}** · F1: **${pct(agg.relationshipF1)}** |`,
    `| **C. Description Quality** | ${(agg.score.componentScores100.descriptionQuality ?? 0).toFixed(1)} | ${(agg.score.weightsUsed.descriptionQuality * 100).toFixed(0)}% | Mean Quality: **${pct(agg.descriptionQualityScore)}** |`,
    `| **D. Hallucination Control** | ${(agg.score.componentScores100.hallucinationControl ?? 0).toFixed(1)} | ${(agg.score.weightsUsed.hallucinationControl * 100).toFixed(0)}% | Hallucination Rate: **${pct(agg.hallucinationRate)}** · Unsupported Node Rate: **${pct(agg.unsupportedNodeRate)}** · Unsupported Rel Rate: **${pct(agg.unsupportedRelationshipRate)}** · Unsupported Desc Claim Rate: **${pct(agg.unsupportedDescriptionClaimRate)}** |`,
    `| **E. Important-Concept Coverage** | ${(agg.score.componentScores100.importantConceptCoverage ?? 0).toFixed(1)} | ${(agg.score.weightsUsed.importantConceptCoverage * 100).toFixed(0)}% | Important Recall: **${pct(agg.importantConceptCoverage)}** · Overall Coverage: **${pct(agg.overallConceptCoverage)}** |`,
    `| **F. Taxonomy & Risk Hierarchy** | ${(agg.score.componentScores100.graphHierarchy ?? 0).toFixed(1)} | ${(agg.score.weightsUsed.graphHierarchy * 100).toFixed(0)}% | Hierarchy Alignment: **${pct(agg.hierarchyScore)}** |`,
    `| **G. Structural Validity** | ${(agg.score.componentScores100.structuralValidity ?? 0).toFixed(1)} | ${(agg.score.weightsUsed.structuralValidity * 100).toFixed(0)}% | Schema & Bounds Validity: **${pct(agg.structuralValidityScore)}** · Duplicate Rate: **${pct(agg.duplicateRate)}** |`,
    "",
    "## 3. Reliability & Processing Performance (Tracked Independently)",
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Mean Pipeline Time per Case | **${agg.performance.meanPipelineMs.toFixed(2)} ms** |`,
    `| P95 Pipeline Time per Case | **${agg.performance.p95PipelineMs.toFixed(2)} ms** |`,
    `| Mean Parsing / Normalization Time | **${agg.performance.meanParsingNormalizationMs.toFixed(3)} ms** |`,
    `| Mean AI Module Time (Listing + Fairness + Recognition) | **${agg.performance.meanAiInferenceMs.toFixed(3)} ms** |`,
    `| Total Evaluation Run Duration | **${agg.performance.totalRunDurationMs.toFixed(1)} ms** |`,
    `| Total Heap Memory Delta | **${(agg.performance.totalMemoryDeltaBytes / (1024 * 1024)).toFixed(2)} MB** |`,
    `| Successful Processing Rate | **${pct(agg.performance.successfulProcessingRate)}** |`,
    `| Invalid Output Rate | **${pct(agg.performance.invalidOutputRate)}** |`,
    `| Failure / Exception Rate | **${pct(agg.performance.failureRate)}** |`,
    `| Local Rules Fallback Rate | **${pct(agg.performance.rulesFallbackRate)}** |`,
    `| Gemini Calls Attempted / Succeeded | **${agg.moduleTelemetry.geminiCallsAttempted} / ${agg.moduleTelemetry.geminiCallsSucceeded}** |`,
    `| Fallback Activations | **${agg.moduleTelemetry.fallbackActivations}** (Listing: ${agg.moduleTelemetry.listingAssist.rulesCount} rules / ${agg.moduleTelemetry.listingAssist.geminiCount} gemini; Fairness: ${agg.moduleTelemetry.priceFairness.rulesCount} rules / ${agg.moduleTelemetry.priceFairness.geminiCount} gemini; Recognition: ${agg.moduleTelemetry.productRecognition.rulesCount} rules / ${agg.moduleTelemetry.productRecognition.geminiCount} gemini) |`,
    "",
  );

  if (comparison) {
    lines.push(
      `## 4. Comparison Against Baseline / Previous Run (\`${comparison.baselineRunId}\`)`,
      "",
      `- **Baseline Timestamp:** ${comparison.baselineTimestamp}`,
      `- **Pipeline Source Changed:** ${comparison.pipelineChanged ? "Yes" : "No"}`,
      `- **Regression Verdict:** **${comparison.hasRegressions ? "REGRESSION DETECTED" : "NO REGRESSIONS"}**`,
      "",
      "| Metric | Baseline | Current | Delta | Status |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const check of comparison.checks) {
      lines.push(
        `| ${check.metric} | ${check.baselineValue} | ${check.currentValue} | ${check.delta >= 0 ? "+" : ""}${check.delta} | ${check.regressed ? "REGRESSED" : "OK"} |`,
      );
    }
    lines.push("");

    if (comparison.newlyFailingCases.length > 0) {
      lines.push("### Newly Failing Test Cases", "");
      for (const item of comparison.newlyFailingCases) {
        lines.push(
          `- **${item.testId}** (${item.title}): ${item.baselineScore.toFixed(1)} -> ${item.currentScore.toFixed(1)}`,
        );
      }
      lines.push("");
    }
    if (comparison.newlyImprovedCases.length > 0) {
      lines.push("### Newly Passing Test Cases", "");
      for (const item of comparison.newlyImprovedCases) {
        lines.push(
          `- **${item.testId}** (${item.title}): ${item.baselineScore.toFixed(1)} -> ${item.currentScore.toFixed(1)}`,
        );
      }
      lines.push("");
    }
  }

  lines.push(
    "## 5. Suite & Difficulty Breakdown",
    "",
    "| Segment | Cases | Pass Rate | Mean Score (/100) |",
    "| --- | --- | --- | --- |",
    `| Core Suite | ${agg.bySuite.core.count} | ${pct(agg.bySuite.core.passRate)} | ${agg.bySuite.core.meanScore100.toFixed(1)} |`,
    `| Edge & Stress Suite | ${agg.bySuite.edge_stress.count} | ${pct(agg.bySuite.edge_stress.passRate)} | ${agg.bySuite.edge_stress.meanScore100.toFixed(1)} |`,
    `| Robustness & Adversarial Suite | ${agg.bySuite.robustness.count} | ${pct(agg.bySuite.robustness.passRate)} | ${agg.bySuite.robustness.meanScore100.toFixed(1)} |`,
    `| Easy | ${agg.byDifficulty.easy.count} | ${pct(agg.byDifficulty.easy.passRate)} | ${agg.byDifficulty.easy.meanScore100.toFixed(1)} |`,
    `| Medium | ${agg.byDifficulty.medium.count} | ${pct(agg.byDifficulty.medium.passRate)} | ${agg.byDifficulty.medium.meanScore100.toFixed(1)} |`,
    `| Hard | ${agg.byDifficulty.hard.count} | ${pct(agg.byDifficulty.hard.passRate)} | ${agg.byDifficulty.hard.meanScore100.toFixed(1)} |`,
    `| Adversarial | ${agg.byDifficulty.adversarial.count} | ${pct(agg.byDifficulty.adversarial.passRate)} | ${agg.byDifficulty.adversarial.meanScore100.toFixed(1)} |`,
    "",
    "## 6. All Test Case Results",
    "",
    "| Test ID | Suite | Difficulty | Score | Node F1 | Rel F1 | Desc | Halluc Ctrl | Status |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  );

  for (const res of run.results) {
    lines.push(
      `| \`${res.testId}\` | ${res.suite} | ${res.difficulty} | **${res.score.overallScore100.toFixed(1)}** | ${pct(res.metrics.nodeAccuracy.f1)} | ${pct(res.metrics.relationshipAccuracy.f1)} | ${pct(res.metrics.descriptionQuality.overallScore)} | ${pct(res.metrics.hallucination.hallucinationControlScore)} | ${res.passed ? "PASS" : "FAIL"} |`,
    );
  }
  lines.push("");

  // Concrete failure examples: incorrect nodes, forbidden concepts, relationship errors, missing concepts
  const failedCases = run.results.filter((r) => !r.passed);
  lines.push("## 7. Concrete Examples of Incorrect Nodes, Relationships & Hallucinations", "");
  if (failedCases.length === 0) {
    lines.push("All test cases passed with zero incorrect nodes or relationship errors.", "");
  } else {
    for (const fail of failedCases) {
      lines.push(`### \`${fail.testId}\` — ${fail.title} (Score: ${fail.score.overallScore100.toFixed(1)}/100)`);
      for (const exp of fail.failureExplanations) {
        lines.push(`- ${exp}`);
      }
      if (fail.capture.listingAssist) {
        lines.push(`- **Generated Category:** \`${fail.capture.listingAssist.suggested_category}\` (Expected: \`${fail.metrics.nodeAccuracy.expectedCategory}\`)`);
        lines.push(`- **Generated Description:** "${fail.capture.listingAssist.description}"`);
      }
      lines.push("");
    }
  }

  const allMissing = run.results.flatMap((r) =>
    r.metrics.nodeAccuracy.missingImportantNodes.map((m) => ({
      testId: r.testId,
      ...m,
    })),
  );
  lines.push("## 8. Missing Important Concepts", "");
  if (allMissing.length === 0) {
    lines.push("No important concepts were missed across the dataset.", "");
  } else {
    lines.push("| Test ID | Slot | Expected Concept / Value | Importance |", "| --- | --- | --- | --- |");
    for (const m of allMissing) {
      lines.push(`| \`${m.testId}\` | \`${m.slot}\` | ${m.expectedValue} | ${m.importance} |`);
    }
    lines.push("");
  }

  lines.push("## 9. Recommended Engineering Improvements", "");
  if (run.recommendations.length === 0) {
    lines.push("No critical failure clusters identified in this run.", "");
  } else {
    for (const rec of run.recommendations) {
      lines.push(
        `### [${rec.priority}] ${rec.area}`,
        `- **Observed Evidence:** ${rec.evidence}`,
        `- **Recommended Fix:** ${rec.recommendation}`,
        "",
      );
    }
  }

  return lines.join("\n");
}

export function renderHtmlReport(
  run: EvalRunArtifact,
  comparison?: RegressionComparisonReport | null,
): string {
  const agg = run.aggregate;
  const gates = agg.score.gates;

  const caseRows = run.results
    .map(
      (res) => `
      <tr class="${res.passed ? "row-pass" : "row-fail"}">
        <td><code>${escapeHtml(res.testId)}</code></td>
        <td>${escapeHtml(res.title)}</td>
        <td>${escapeHtml(res.suite)}</td>
        <td>${escapeHtml(res.difficulty)}</td>
        <td><strong>${res.score.overallScore100.toFixed(1)}</strong></td>
        <td>${pct(res.metrics.nodeAccuracy.f1)}</td>
        <td>${pct(res.metrics.relationshipAccuracy.f1)}</td>
        <td>${pct(res.metrics.descriptionQuality.overallScore)}</td>
        <td>${pct(res.metrics.hallucination.hallucinationControlScore)}</td>
        <td><span class="pill ${res.passed ? "pill-pass" : "pill-fail"}">${res.passed ? "PASS" : "FAIL"}</span></td>
      </tr>
      ${
        !res.passed && res.failureExplanations.length > 0
          ? `<tr class="row-detail"><td colspan="10"><ul>${res.failureExplanations
              .map((e) => `<li>${escapeHtml(e)}</li>`)
              .join("")}</ul></td></tr>`
          : ""
      }`,
    )
    .join("");

  const recCards = run.recommendations
    .map(
      (rec) => `
      <div class="card rec-card">
        <div class="rec-head"><span class="pill pill-prio">${escapeHtml(rec.priority)}</span> <strong>${escapeHtml(rec.area)}</strong></div>
        <p><strong>Evidence:</strong> ${escapeHtml(rec.evidence)}</p>
        <p><strong>Action:</strong> ${escapeHtml(rec.recommendation)}</p>
      </div>`,
    )
    .join("");

  const comparisonBlock = comparison
    ? `
    <section>
      <h2>Baseline Comparison (<code>${escapeHtml(comparison.baselineRunId)}</code>)</h2>
      <p>Status: <strong class="${comparison.hasRegressions ? "text-fail" : "text-pass"}">${
        comparison.hasRegressions ? "REGRESSION DETECTED" : "NO REGRESSIONS"
      }</strong> · Pipeline changed: ${comparison.pipelineChanged ? "Yes" : "No"}</p>
      <table>
        <thead><tr><th>Metric</th><th>Baseline</th><th>Current</th><th>Delta</th><th>Verdict</th></tr></thead>
        <tbody>
          ${comparison.checks
            .map(
              (c) => `<tr>
                <td>${escapeHtml(c.metric)}</td>
                <td>${c.baselineValue}</td>
                <td>${c.currentValue}</td>
                <td>${c.delta >= 0 ? "+" : ""}${c.delta}</td>
                <td><span class="pill ${c.regressed ? "pill-fail" : "pill-pass"}">${c.regressed ? "REGRESSED" : "OK"}</span></td>
              </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </section>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Clear Cart AI Evaluation Report — ${escapeHtml(run.runId)}</title>
  <style>
    :root { --ink:#17332f; --forest:#0e5c4e; --mint:#ddf4ea; --coral:#c45c26; --sand:#f7f5ef; --cloud:#ffffff; }
    body { font-family: system-ui, -apple-system, sans-serif; background: var(--sand); color: var(--ink); margin: 0; padding: 32px; line-height: 1.5; }
    .wrap { max-width: 1240px; margin: 0 auto; }
    header { background: var(--cloud); padding: 24px 28px; border-radius: 14px; border: 1px solid #dce5e1; margin-bottom: 20px; }
    h1, h2 { margin-top: 0; color: var(--ink); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 20px 0; }
    .card { background: var(--cloud); padding: 16px 18px; border-radius: 12px; border: 1px solid #dce5e1; }
    .card span.label { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: #546e68; }
    .card strong.big { font-size: 26px; display: block; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; background: var(--cloud); border-radius: 12px; overflow: hidden; border: 1px solid #dce5e1; margin-bottom: 24px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #edf2ef; font-size: 13.5px; }
    th { background: #eef4f1; font-weight: 600; }
    .row-detail td { background: #fff9f6; font-size: 12.5px; color: #5b2b14; padding-top: 4px; }
    .row-detail ul { margin: 4px 0; padding-left: 20px; }
    .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 600; }
    .pill-pass { background: var(--mint); color: var(--forest); }
    .pill-fail { background: #fde6dc; color: #9c340c; }
    .pill-prio { background: var(--ink); color: #fff; margin-right: 6px; }
    .text-pass { color: var(--forest); }
    .text-fail { color: #9c340c; }
    .rec-card { margin-bottom: 12px; }
    .formula { font-size: 13px; color: #48635d; background: #eef5f1; padding: 12px 14px; border-radius: 8px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>Clear Cart AI Evaluation Report</h1>
      <p><strong>Run ID:</strong> <code>${escapeHtml(run.runId)}</code> · <strong>Timestamp:</strong> ${escapeHtml(run.timestamp)} · <strong>Model:</strong> <code>${escapeHtml(run.environment.modelName)}</code></p>
      <p><strong>Dataset:</strong> <code>${escapeHtml(run.versions.datasetVersion)}</code> (${agg.verifiedCases}/${agg.totalCases} manually verified) · <strong>Pipeline Fingerprint:</strong> <code>${escapeHtml(run.versions.pipelineFingerprint)}</code></p>
      <div class="formula">${escapeHtml(agg.score.calculationExplanation)}</div>
    </header>

    <div class="grid">
      <div class="card"><span class="label">Overall Weighted Score</span><strong class="big">${agg.score.overallScore100.toFixed(1)} / 100</strong><span class="pill ${gates.allGatesPassed ? "pill-pass" : "pill-fail"}">${gates.allGatesPassed ? "ALL GATES PASSED" : "GATE FAILED"}</span></div>
      <div class="card"><span class="label">Case Pass Rate</span><strong class="big">${agg.passedCases}/${agg.totalCases} (${pct(agg.passRate)})</strong></div>
      <div class="card"><span class="label">Node / Concept F1</span><strong class="big">${pct(agg.nodeF1)}</strong><span>Cat Acc: ${pct(agg.categoryAccuracy)} (Inferred: ${pct(agg.inferredCategoryAccuracy)})</span></div>
      <div class="card"><span class="label">Relationship F1</span><strong class="big">${pct(agg.relationshipF1)}</strong><span>P: ${pct(agg.relationshipPrecision)} · R: ${pct(agg.relationshipRecall)}</span></div>
      <div class="card"><span class="label">Description Quality</span><strong class="big">${pct(agg.descriptionQualityScore)}</strong></div>
      <div class="card"><span class="label">Hallucination Rate</span><strong class="big">${pct(agg.hallucinationRate)}</strong><span>Claim Rate: ${pct(agg.unsupportedDescriptionClaimRate)}</span></div>
      <div class="card"><span class="label">Important Coverage</span><strong class="big">${pct(agg.importantConceptCoverage)}</strong><span>Duplicate Rate: ${pct(agg.duplicateRate)}</span></div>
      <div class="card"><span class="label">Mean Latency</span><strong class="big">${agg.performance.meanPipelineMs.toFixed(2)} ms</strong><span>P95: ${agg.performance.p95PipelineMs.toFixed(2)} ms</span></div>
    </div>

    ${comparisonBlock}

    <section>
      <h2>Recommended Engineering Improvements</h2>
      ${recCards || "<p>No priority issues detected.</p>"}
    </section>

    <section>
      <h2>Individual Test Case Results (${agg.totalCases})</h2>
      <table>
        <thead>
          <tr>
            <th>ID</th><th>Title</th><th>Suite</th><th>Difficulty</th><th>Score</th>
            <th>Node F1</th><th>Rel F1</th><th>Desc</th><th>Halluc Ctrl</th><th>Verdict</th>
          </tr>
        </thead>
        <tbody>${caseRows}</tbody>
      </table>
    </section>
  </div>
</body>
</html>`;
}

export function writeEvaluationReports(
  run: EvalRunArtifact,
  comparison?: RegressionComparisonReport | null,
  workspaceRoot = process.cwd(),
): {
  markdownPath: string;
  latestMarkdownPath: string;
  htmlPath: string;
  latestHtmlPath: string;
} {
  const reportsDir = getReportsDir(workspaceRoot);
  fs.mkdirSync(reportsDir, { recursive: true });

  const md = `${renderMarkdownReport(run, comparison)}\n`;
  const html = `${renderHtmlReport(run, comparison)}\n`;

  const markdownPath = path.join(reportsDir, `${run.runId}.md`);
  const latestMarkdownPath = path.join(reportsDir, "latest.md");
  const htmlPath = path.join(reportsDir, `${run.runId}.html`);
  const latestHtmlPath = path.join(reportsDir, "latest.html");

  fs.writeFileSync(markdownPath, md, "utf8");
  fs.writeFileSync(latestMarkdownPath, md, "utf8");
  fs.writeFileSync(htmlPath, html, "utf8");
  fs.writeFileSync(latestHtmlPath, html, "utf8");

  return {
    markdownPath,
    latestMarkdownPath,
    htmlPath,
    latestHtmlPath,
  };
}
