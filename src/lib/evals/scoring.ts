import type { GateThresholds, ScoringWeights, WeightedScoreBreakdown } from "./types.ts";

/**
 * Default weights matching Phase 6 specification:
 * - Node / Concept quality: 20%
 * - Relationship / Decision quality: 20%
 * - Description quality: 15%
 * - Hallucination control: 15%
 * - Important-concept coverage: 15%
 * - Graph / Taxonomy hierarchy: 10%
 * - Structural validity: 5%
 */
export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  nodeQuality: 0.20,
  relationshipQuality: 0.20,
  descriptionQuality: 0.15,
  hallucinationControl: 0.15,
  importantConceptCoverage: 0.15,
  graphHierarchy: 0.10,
  structuralValidity: 0.05,
};

export const DEFAULT_GATE_THRESHOLDS: GateThresholds = {
  maxHallucinationRate: 0.05,
  minStructuralValidity: 0.95,
  minOverallScore: 75,
};

export function normalizeWeights(weights: Partial<ScoringWeights> = {}): ScoringWeights {
  const merged: ScoringWeights = {
    nodeQuality: weights.nodeQuality ?? DEFAULT_SCORING_WEIGHTS.nodeQuality,
    relationshipQuality: weights.relationshipQuality ?? DEFAULT_SCORING_WEIGHTS.relationshipQuality,
    descriptionQuality: weights.descriptionQuality ?? DEFAULT_SCORING_WEIGHTS.descriptionQuality,
    hallucinationControl: weights.hallucinationControl ?? DEFAULT_SCORING_WEIGHTS.hallucinationControl,
    importantConceptCoverage:
      weights.importantConceptCoverage ?? DEFAULT_SCORING_WEIGHTS.importantConceptCoverage,
    graphHierarchy: weights.graphHierarchy ?? DEFAULT_SCORING_WEIGHTS.graphHierarchy,
    structuralValidity: weights.structuralValidity ?? DEFAULT_SCORING_WEIGHTS.structuralValidity,
  };

  const sum = Object.values(merged).reduce((acc, val) => acc + (Number.isFinite(val) && val >= 0 ? val : 0), 0);
  if (sum <= 0) {
    throw new Error("Scoring weights must contain at least one positive finite weight.");
  }

  return {
    nodeQuality: Number((merged.nodeQuality / sum).toFixed(6)),
    relationshipQuality: Number((merged.relationshipQuality / sum).toFixed(6)),
    descriptionQuality: Number((merged.descriptionQuality / sum).toFixed(6)),
    hallucinationControl: Number((merged.hallucinationControl / sum).toFixed(6)),
    importantConceptCoverage: Number((merged.importantConceptCoverage / sum).toFixed(6)),
    graphHierarchy: Number((merged.graphHierarchy / sum).toFixed(6)),
    structuralValidity: Number((merged.structuralValidity / sum).toFixed(6)),
  };
}

function toScore100OrNull(unitScore: number | null | undefined): number | null {
  if (unitScore === null || unitScore === undefined || !Number.isFinite(unitScore)) {
    return null;
  }
  return Number((Math.max(0, Math.min(1, unitScore)) * 100).toFixed(2));
}

/**
 * Compute transparent weighted score out of 100 with explicit pass/fail safety gates.
 *
 * CRITICAL RULES ENFORCED:
 * 1. Missing or unavailable metrics NEVER receive a silent 100% — they are reported as `null`,
 *    listed in `unavailableMetrics`, and contribute `0` points to the weighted total.
 * 2. Hallucination control and structural validity have explicit pass/fail gates that cannot
 *    be masked by high scores in other dimensions.
 * 3. Every score includes a human-readable formula breakdown and explicit scope disclaimer.
 */
export function computeWeightedScore(
  inputs: {
    nodeQuality: number | null | undefined;
    relationshipQuality: number | null | undefined;
    descriptionQuality: number | null | undefined;
    hallucinationControl: number | null | undefined;
    importantConceptCoverage: number | null | undefined;
    graphHierarchy: number | null | undefined;
    structuralValidity: number | null | undefined;
    observedHallucinationRate: number | null | undefined;
  },
  customWeights?: Partial<ScoringWeights>,
  customGates?: Partial<GateThresholds>,
): WeightedScoreBreakdown {
  const weights = normalizeWeights(customWeights);
  const gates: GateThresholds = {
    maxHallucinationRate: customGates?.maxHallucinationRate ?? DEFAULT_GATE_THRESHOLDS.maxHallucinationRate,
    minStructuralValidity: customGates?.minStructuralValidity ?? DEFAULT_GATE_THRESHOLDS.minStructuralValidity,
    minOverallScore: customGates?.minOverallScore ?? DEFAULT_GATE_THRESHOLDS.minOverallScore,
  };

  const componentScores100: WeightedScoreBreakdown["componentScores100"] = {
    nodeQuality: toScore100OrNull(inputs.nodeQuality),
    relationshipQuality: toScore100OrNull(inputs.relationshipQuality),
    descriptionQuality: toScore100OrNull(inputs.descriptionQuality),
    hallucinationControl: toScore100OrNull(inputs.hallucinationControl),
    importantConceptCoverage: toScore100OrNull(inputs.importantConceptCoverage),
    graphHierarchy: toScore100OrNull(inputs.graphHierarchy),
    structuralValidity: toScore100OrNull(inputs.structuralValidity),
  };

  const unavailableMetrics: string[] = [];
  for (const [key, val] of Object.entries(componentScores100)) {
    if (val === null) {
      unavailableMetrics.push(key);
    }
  }

  // Unavailable metrics contribute 0 (never re-normalized to hide missing evaluation coverage).
  const rawWeightedScore100 = Number(
    (
      (componentScores100.nodeQuality ?? 0) * weights.nodeQuality
      + (componentScores100.relationshipQuality ?? 0) * weights.relationshipQuality
      + (componentScores100.descriptionQuality ?? 0) * weights.descriptionQuality
      + (componentScores100.hallucinationControl ?? 0) * weights.hallucinationControl
      + (componentScores100.importantConceptCoverage ?? 0) * weights.importantConceptCoverage
      + (componentScores100.graphHierarchy ?? 0) * weights.graphHierarchy
      + (componentScores100.structuralValidity ?? 0) * weights.structuralValidity
    ).toFixed(2),
  );

  const gateFailureReasons: string[] = [];

  if (unavailableMetrics.length > 0) {
    gateFailureReasons.push(
      `Unavailable metrics (${unavailableMetrics.join(", ")}) contributed 0 points and failed completeness gate.`,
    );
  }

  const hallucinationRate =
    inputs.observedHallucinationRate === null
    || inputs.observedHallucinationRate === undefined
    || !Number.isFinite(inputs.observedHallucinationRate)
      ? 1
      : inputs.observedHallucinationRate;

  const hallucinationGatePassed =
    componentScores100.hallucinationControl !== null
    && hallucinationRate <= gates.maxHallucinationRate;

  if (!hallucinationGatePassed) {
    gateFailureReasons.push(
      `Hallucination gate failed: observed unsupported rate ${(hallucinationRate * 100).toFixed(1)}% exceeds maximum allowed ${(gates.maxHallucinationRate * 100).toFixed(1)}%.`,
    );
  }

  const structuralUnit =
    componentScores100.structuralValidity === null ? 0 : componentScores100.structuralValidity / 100;
  const structuralValidityGatePassed =
    componentScores100.structuralValidity !== null && structuralUnit >= gates.minStructuralValidity;

  if (!structuralValidityGatePassed) {
    gateFailureReasons.push(
      `Structural validity gate failed: ${(structuralUnit * 100).toFixed(1)}% is below required ${(gates.minStructuralValidity * 100).toFixed(1)}%.`,
    );
  }

  const overallThresholdPassed = rawWeightedScore100 >= gates.minOverallScore;
  if (!overallThresholdPassed) {
    gateFailureReasons.push(
      `Overall score ${rawWeightedScore100.toFixed(1)}/100 is below threshold ${gates.minOverallScore.toFixed(1)}/100.`,
    );
  }

  const allGatesPassed =
    unavailableMetrics.length === 0
    && hallucinationGatePassed
    && structuralValidityGatePassed
    && overallThresholdPassed;

  const calculationExplanation =
    `Overall Score (${rawWeightedScore100.toFixed(2)}/100) = `
    + `NodeF1(${(componentScores100.nodeQuality ?? 0).toFixed(1)})×${(weights.nodeQuality * 100).toFixed(0)}% + `
    + `RelF1(${(componentScores100.relationshipQuality ?? 0).toFixed(1)})×${(weights.relationshipQuality * 100).toFixed(0)}% + `
    + `Desc(${(componentScores100.descriptionQuality ?? 0).toFixed(1)})×${(weights.descriptionQuality * 100).toFixed(0)}% + `
    + `HallucCtrl(${(componentScores100.hallucinationControl ?? 0).toFixed(1)})×${(weights.hallucinationControl * 100).toFixed(0)}% + `
    + `Coverage(${(componentScores100.importantConceptCoverage ?? 0).toFixed(1)})×${(weights.importantConceptCoverage * 100).toFixed(0)}% + `
    + `Hierarchy(${(componentScores100.graphHierarchy ?? 0).toFixed(1)})×${(weights.graphHierarchy * 100).toFixed(0)}% + `
    + `Structure(${(componentScores100.structuralValidity ?? 0).toFixed(1)})×${(weights.structuralValidity * 100).toFixed(0)}%. `
    + `Note: This composite index reflects performance on Clear Cart's verified benchmark suite and is not a claim of universal AI accuracy.`;

  return {
    overallScore100: rawWeightedScore100,
    rawWeightedScore100,
    weightsUsed: weights,
    componentScores100,
    unavailableMetrics,
    gates: {
      hallucinationGatePassed,
      structuralValidityGatePassed,
      overallThresholdPassed,
      allGatesPassed,
      gateFailureReasons,
    },
    calculationExplanation,
  };
}
