import { connection, NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/authz";
import { loadHumanReviews, saveHumanReview } from "@/lib/evals/human-review";
import { compareAgainstBaseline, loadBaseline, promoteBaseline } from "@/lib/evals/regression";
import { writeEvaluationReports } from "@/lib/evals/report";
import { listSavedRuns, runClearCartEvaluation } from "@/lib/evals/runner";
import type { EvalRunnerConfig } from "@/lib/evals/types";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  await connection();
  const authz = await requireAdmin();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  const runIdParam = request.nextUrl.searchParams.get("runId")?.trim();
  const savedRuns = listSavedRuns();
  const baseline = loadBaseline();
  const humanReviews = loadHumanReviews();

  let activeRun = runIdParam
    ? savedRuns.find((r) => r.runId === runIdParam) ?? null
    : savedRuns[0] ?? null;

  if (!activeRun) {
    activeRun = await runClearCartEvaluation(
      { executionMode: "rules-only" },
      { saveArtifacts: false },
    );
  }

  const referenceForComparison =
    baseline && baseline.runId !== activeRun.runId
      ? baseline
      : savedRuns.find((r) => r.runId !== activeRun!.runId) ?? baseline ?? null;

  const comparison = referenceForComparison
    ? compareAgainstBaseline(activeRun, referenceForComparison)
    : null;

  const history = savedRuns.slice(0, 20).map((run) => ({
    runId: run.runId,
    timestamp: run.timestamp,
    modelName: run.environment.modelName,
    modelSource: run.environment.modelSource,
    pipelineFingerprint: run.versions.pipelineFingerprint,
    datasetVersion: run.versions.datasetVersion,
    overallScore100: run.aggregate.score.overallScore100,
    allGatesPassed: run.aggregate.score.gates.allGatesPassed,
    passRate: run.aggregate.passRate,
    nodeF1: run.aggregate.nodeF1,
    relationshipF1: run.aggregate.relationshipF1,
    hallucinationRate: run.aggregate.hallucinationRate,
    meanPipelineMs: run.aggregate.performance.meanPipelineMs,
  }));

  return NextResponse.json({
    activeRun,
    baselineSummary: baseline
      ? {
          runId: baseline.runId,
          timestamp: baseline.timestamp,
          overallScore100: baseline.aggregate.score.overallScore100,
          pipelineFingerprint: baseline.versions.pipelineFingerprint,
        }
      : null,
    comparison,
    history,
    humanReviews,
  });
}

export async function POST(request: NextRequest) {
  await connection();
  const authz = await requireAdmin();
  if (!authz.ok) {
    return NextResponse.json({ error: authz.error }, { status: authz.status });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "run") {
      const mode: EvalRunnerConfig["executionMode"] =
        body.executionMode === "rules-only" || body.executionMode === "gemini-live"
          ? body.executionMode
          : "auto";

      let persisted = true;
      const run = await runClearCartEvaluation(
        { executionMode: mode },
        { saveArtifacts: false },
      );

      const baseline = loadBaseline();
      const comparison = baseline ? compareAgainstBaseline(run, baseline) : null;

      try {
        const { saveRunArtifact } = await import("@/lib/evals/runner");
        saveRunArtifact(run);
        writeEvaluationReports(run, comparison);
      } catch {
        // Read-only serverless filesystem fallback: return run payload without failing request.
        persisted = false;
      }

      return NextResponse.json({ run, comparison, persisted });
    }

    if (action === "approve_baseline") {
      if (body.explicitApproval !== true) {
        return NextResponse.json(
          { error: "Explicit confirmation is required before promoting a baseline." },
          { status: 400 },
        );
      }
      const targetRunId = typeof body.runId === "string" ? body.runId.trim() : "";
      const targetRun = listSavedRuns().find((r) => r.runId === targetRunId);
      if (!targetRun) {
        return NextResponse.json({ error: "Saved evaluation run not found." }, { status: 404 });
      }
      const promoted = promoteBaseline(targetRun, { explicitApproval: true });
      return NextResponse.json({ ok: true, baselineRunId: targetRun.runId, promoted });
    }

    if (action === "submit_human_review") {
      const runId = typeof body.runId === "string" ? body.runId.trim() : "";
      const testId = typeof body.testId === "string" ? body.testId.trim() : "";
      const verdict =
        body.verdict === "approved" || body.verdict === "rejected"
          ? body.verdict
          : "needs_improvement";
      if (!runId || !testId) {
        return NextResponse.json({ error: "runId and testId are required." }, { status: 400 });
      }

      const record = saveHumanReview({
        runId,
        testId,
        reviewer: authz.profile.full_name || authz.user.email || "admin-reviewer",
        verdict,
        incorrectNodes: Array.isArray(body.incorrectNodes) ? body.incorrectNodes.map(String) : [],
        missingConcepts: Array.isArray(body.missingConcepts) ? body.missingConcepts.map(String) : [],
        incorrectRelationships: Array.isArray(body.incorrectRelationships)
          ? body.incorrectRelationships.map(String)
          : [],
        poorDescriptionNotes:
          typeof body.poorDescriptionNotes === "string" ? body.poorDescriptionNotes : "",
        hallucinationDetected: Boolean(body.hallucinationDetected),
        overallHumanScore1to5: Number(body.overallHumanScore1to5) || 3,
      });

      return NextResponse.json({ ok: true, record });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Evaluation action failed" },
      { status: 500 },
    );
  }
}
