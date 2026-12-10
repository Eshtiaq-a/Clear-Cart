import fs from "node:fs";
import path from "node:path";
import type {
  EvalRunArtifact,
  RegressionCheckItem,
  RegressionComparisonReport,
} from "./types.ts";

export function getBaselineDir(workspaceRoot = process.cwd()): string {
  return path.join(workspaceRoot, "evals", "baselines");
}

export function getActiveBaselinePath(workspaceRoot = process.cwd()): string {
  return path.join(getBaselineDir(workspaceRoot), "baseline.json");
}

export function loadBaseline(workspaceRoot = process.cwd()): EvalRunArtifact | null {
  const filePath = getActiveBaselinePath(workspaceRoot);
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as EvalRunArtifact;
    return parsed && typeof parsed.runId === "string" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Promote an evaluation run to the active regression baseline.
 *
 * CRITICAL RULE (Phase 9): Never automatically overwrite an existing baseline.
 * Requires `explicitApproval: true` whenever a baseline already exists (and even on
 * initial promotion we require explicit caller approval so baselines are deliberate).
 */
export function promoteBaseline(
  artifact: EvalRunArtifact,
  options: {
    explicitApproval: boolean;
    workspaceRoot?: string;
  },
): { baselinePath: string; archivedPreviousPath: string | null } {
  if (!options.explicitApproval) {
    throw new Error(
      "Refusing to overwrite or promote evaluation baseline without explicit approval (--approve-baseline).",
    );
  }

  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  const dir = getBaselineDir(workspaceRoot);
  fs.mkdirSync(dir, { recursive: true });

  const baselinePath = getActiveBaselinePath(workspaceRoot);
  let archivedPreviousPath: string | null = null;

  if (fs.existsSync(baselinePath)) {
    const existing = loadBaseline(workspaceRoot);
    const archiveId = existing?.runId || `prev-${Date.now()}`;
    archivedPreviousPath = path.join(dir, `archived-${archiveId}.json`);
    fs.copyFileSync(baselinePath, archivedPreviousPath);
  }

  fs.writeFileSync(baselinePath, `${JSON.stringify(artifact, null, 2)}\n`, "utf8");
  return { baselinePath, archivedPreviousPath };
}

export type RegressionTolerances = {
  maxScoreDrop100: number;
  maxF1Drop: number;
  maxCoverageDrop: number;
  maxHallucinationIncrease: number;
  maxLatencyMultiplier: number;
  minLatencyFloorDeltaMs: number;
};

export const DEFAULT_REGRESSION_TOLERANCES: RegressionTolerances = {
  maxScoreDrop100: 0.5,
  maxF1Drop: 0.005,
  maxCoverageDrop: 0.005,
  maxHallucinationIncrease: 0.002,
  maxLatencyMultiplier: 1.75,
  minLatencyFloorDeltaMs: 25,
};

/**
 * Compare a current evaluation run against a saved baseline (or previous run) to detect:
 * - Decreased node accuracy (F1)
 * - Decreased relationship accuracy (F1)
 * - Increased hallucination / unsupported claim rate
 * - Reduced important-concept coverage
 * - Decreased overall weighted score
 * - Increased processing time
 * - New structural validity errors
 */
export function compareAgainstBaseline(
  current: EvalRunArtifact,
  baseline: EvalRunArtifact,
  partialTolerances: Partial<RegressionTolerances> = {},
): RegressionComparisonReport {
  const tol: RegressionTolerances = {
    ...DEFAULT_REGRESSION_TOLERANCES,
    ...partialTolerances,
  };

  const checks: RegressionCheckItem[] = [];

  const addHigherBetter = (
    metric: string,
    baseVal: number,
    currVal: number,
    maxAllowedDrop: number,
    unit = "",
  ) => {
    const delta = Number((currVal - baseVal).toFixed(4));
    const regressed = currVal < baseVal - maxAllowedDrop;
    checks.push({
      metric,
      baselineValue: baseVal,
      currentValue: currVal,
      delta,
      direction: "higher_is_better",
      regressed,
      threshold: maxAllowedDrop,
      detail: regressed
        ? `Regressed by ${Math.abs(delta).toFixed(4)}${unit} (exceeds tolerance ${maxAllowedDrop}${unit})`
        : `Within tolerance (delta ${delta >= 0 ? "+" : ""}${delta.toFixed(4)}${unit})`,
    });
  };

  const addLowerBetter = (
    metric: string,
    baseVal: number,
    currVal: number,
    maxAllowedIncrease: number,
    unit = "",
  ) => {
    const delta = Number((currVal - baseVal).toFixed(4));
    const regressed = currVal > baseVal + maxAllowedIncrease;
    checks.push({
      metric,
      baselineValue: baseVal,
      currentValue: currVal,
      delta,
      direction: "lower_is_better",
      regressed,
      threshold: maxAllowedIncrease,
      detail: regressed
        ? `Increased by +${delta.toFixed(4)}${unit} (exceeds tolerance +${maxAllowedIncrease}${unit})`
        : `Within tolerance (delta ${delta >= 0 ? "+" : ""}${delta.toFixed(4)}${unit})`,
    });
  };

  addHigherBetter(
    "Overall Weighted Score (/100)",
    baseline.aggregate.score.overallScore100,
    current.aggregate.score.overallScore100,
    tol.maxScoreDrop100,
    " pts",
  );
  addHigherBetter(
    "Node / Concept F1",
    baseline.aggregate.nodeF1,
    current.aggregate.nodeF1,
    tol.maxF1Drop,
  );
  addHigherBetter(
    "Relationship / Decision F1",
    baseline.aggregate.relationshipF1,
    current.aggregate.relationshipF1,
    tol.maxF1Drop,
  );
  addLowerBetter(
    "Hallucination Rate",
    baseline.aggregate.hallucinationRate,
    current.aggregate.hallucinationRate,
    tol.maxHallucinationIncrease,
  );
  addLowerBetter(
    "Unsupported Description Claim Rate",
    baseline.aggregate.unsupportedDescriptionClaimRate,
    current.aggregate.unsupportedDescriptionClaimRate,
    tol.maxHallucinationIncrease,
  );
  addHigherBetter(
    "Important-Concept Coverage",
    baseline.aggregate.importantConceptCoverage,
    current.aggregate.importantConceptCoverage,
    tol.maxCoverageDrop,
  );
  addHigherBetter(
    "Description Quality Score",
    baseline.aggregate.descriptionQualityScore,
    current.aggregate.descriptionQualityScore,
    0.01,
  );
  addHigherBetter(
    "Structural Validity Score",
    baseline.aggregate.structuralValidityScore,
    current.aggregate.structuralValidityScore,
    0.0001,
  );

  const baseMs = baseline.aggregate.performance.meanPipelineMs;
  const currMs = current.aggregate.performance.meanPipelineMs;
  const allowedLatencyIncrease = Math.max(
    tol.minLatencyFloorDeltaMs,
    baseMs * (tol.maxLatencyMultiplier - 1),
  );
  addLowerBetter(
    "Mean Pipeline Processing Time (ms)",
    baseMs,
    currMs,
    Number(allowedLatencyIncrease.toFixed(3)),
    " ms",
  );

  const baseCaseMap = new Map(baseline.results.map((r) => [r.testId, r]));
  const newlyFailingCases: RegressionComparisonReport["newlyFailingCases"] = [];
  const newlyImprovedCases: RegressionComparisonReport["newlyImprovedCases"] = [];
  const newStructuralErrors: RegressionComparisonReport["newStructuralErrors"] = [];

  for (const currCase of current.results) {
    const baseCase = baseCaseMap.get(currCase.testId);
    if (baseCase) {
      if (baseCase.passed && !currCase.passed) {
        newlyFailingCases.push({
          testId: currCase.testId,
          title: currCase.title,
          baselineScore: baseCase.score.overallScore100,
          currentScore: currCase.score.overallScore100,
        });
      } else if (!baseCase.passed && currCase.passed) {
        newlyImprovedCases.push({
          testId: currCase.testId,
          title: currCase.title,
          baselineScore: baseCase.score.overallScore100,
          currentScore: currCase.score.overallScore100,
        });
      }

      const prevViolations = new Set(
        baseCase.metrics.hierarchyAndStructure.structuralViolations,
      );
      const freshViolations = currCase.metrics.hierarchyAndStructure.structuralViolations.filter(
        (v) => !prevViolations.has(v),
      );
      if (freshViolations.length > 0) {
        newStructuralErrors.push({
          testId: currCase.testId,
          violations: freshViolations,
        });
      }
    } else if (currCase.metrics.hierarchyAndStructure.structuralViolations.length > 0) {
      newStructuralErrors.push({
        testId: currCase.testId,
        violations: currCase.metrics.hierarchyAndStructure.structuralViolations,
      });
    }
  }

  const hasRegressions =
    checks.some((c) => c.regressed)
    || newlyFailingCases.length > 0
    || newStructuralErrors.length > 0;

  return {
    baselineRunId: baseline.runId,
    baselineTimestamp: baseline.timestamp,
    currentRunId: current.runId,
    currentTimestamp: current.timestamp,
    hasRegressions,
    pipelineChanged:
      baseline.versions.pipelineFingerprint !== current.versions.pipelineFingerprint,
    checks,
    newlyFailingCases,
    newlyImprovedCases,
    newStructuralErrors,
  };
}
