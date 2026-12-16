"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchInstantJson, readInstantCache, writeInstantCache } from "@/lib/instant-cache";
import type {
  EvalRunArtifact,
  HumanReviewRecord,
  IndividualCaseEvalResult,
  RegressionComparisonReport,
} from "@/lib/evals/types";

type RunHistorySummary = {
  runId: string;
  timestamp: string;
  modelName: string;
  modelSource: string;
  pipelineFingerprint: string;
  datasetVersion: string;
  overallScore100: number;
  allGatesPassed: boolean;
  passRate: number;
  nodeF1: number;
  relationshipF1: number;
  hallucinationRate: number;
  meanPipelineMs: number;
};

type DashboardPayload = {
  activeRun: EvalRunArtifact;
  baselineSummary: {
    runId: string;
    timestamp: string;
    overallScore100: number;
    pipelineFingerprint: string;
  } | null;
  comparison: RegressionComparisonReport | null;
  history: RunHistorySummary[];
  humanReviews: HumanReviewRecord[];
};

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

export default function AdminAiEvalsPage() {
  const initialEvals = readInstantCache<DashboardPayload>("/api/admin/evals");
  const [payload, setPayload] = useState<DashboardPayload | null>(() => initialEvals);
  const [selectedRunId, setSelectedRunId] = useState<string>(
    () => initialEvals?.activeRun.runId ?? "",
  );
  const [filterStatus, setFilterStatus] = useState<"all" | "failed" | "passed">("all");
  const [selectedCaseId, setSelectedCaseId] = useState<string>(
    () =>
      initialEvals?.activeRun.results.find((r) => !r.passed)?.testId ??
      initialEvals?.activeRun.results[0]?.testId ??
      "",
  );
  const [loading, setLoading] = useState(() => initialEvals === null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Human review form state
  const [reviewVerdict, setReviewVerdict] = useState<"approved" | "needs_improvement" | "rejected">(
    "needs_improvement",
  );
  const [reviewScore, setReviewScore] = useState<number>(3);
  const [reviewHallucination, setReviewHallucination] = useState(false);
  const [reviewNotes, setReviewNotes] = useState("");

  const applyDashboardPayload = useCallback((next: DashboardPayload) => {
    setPayload(next);
    setSelectedRunId(next.activeRun.runId);
    const firstFail = next.activeRun.results.find((r) => !r.passed);
    setSelectedCaseId((prev) =>
      next.activeRun.results.some((r) => r.testId === prev)
        ? prev
        : (firstFail?.testId ?? next.activeRun.results[0]?.testId ?? ""),
    );
  }, []);

  const loadDashboard = useCallback(
    async (runId?: string, silent = false) => {
      if (!silent && !payload) setLoading(true);
      setError("");
      try {
        const qs = runId ? `?runId=${encodeURIComponent(runId)}` : "";
        const url = `/api/admin/evals${qs}`;
        const body = await fetchInstantJson<DashboardPayload>(url, { force: true });
        if (!runId) {
          writeInstantCache("/api/admin/evals", body);
        }
        applyDashboardPayload(body);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Unable to load AI evaluations");
      } finally {
        setLoading(false);
      }
    },
    [applyDashboardPayload, payload],
  );

  useEffect(() => {
    let active = true;
    async function initialLoad() {
      try {
        const body = await fetchInstantJson<DashboardPayload>("/api/admin/evals");
        if (active) applyDashboardPayload(body);
      } catch (caught) {
        if (active) {
          setError(caught instanceof Error ? caught.message : "Unable to load AI evaluations");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialLoad();
    return () => {
      active = false;
    };
  }, [applyDashboardPayload]);

  async function triggerEvalRun(executionMode: "auto" | "rules-only" | "gemini-live") {
    setRunning(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/evals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run", executionMode }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || "Evaluation run failed");
      }
      setNotice(
        `Completed evaluation run ${body.run.runId} (${body.run.aggregate.score.overallScore100.toFixed(1)}/100).`,
      );
      await loadDashboard(body.run.runId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Evaluation run failed");
    } finally {
      setRunning(false);
    }
  }

  async function handlePromoteBaseline() {
    if (!payload) return;
    const confirmed = window.confirm(
      `Promote run ${payload.activeRun.runId} (${payload.activeRun.aggregate.score.overallScore100.toFixed(1)}/100) as the new regression baseline? Previous baseline will be archived.`,
    );
    if (!confirmed) return;

    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/evals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_baseline",
          runId: payload.activeRun.runId,
          explicitApproval: true,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to promote baseline");
      setNotice(`Promoted ${payload.activeRun.runId} as the active regression baseline.`);
      await loadDashboard(payload.activeRun.runId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to promote baseline");
    }
  }

  async function handleSubmitHumanReview(selectedCase: IndividualCaseEvalResult) {
    if (!payload) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/evals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit_human_review",
          runId: payload.activeRun.runId,
          testId: selectedCase.testId,
          verdict: reviewVerdict,
          overallHumanScore1to5: reviewScore,
          hallucinationDetected: reviewHallucination,
          poorDescriptionNotes: reviewNotes,
          incorrectNodes: selectedCase.metrics.nodeAccuracy.incorrectOrInventedNodes.map(
            (n) => `${n.slot}: ${n.actualValue}`,
          ),
          missingConcepts: selectedCase.metrics.nodeAccuracy.missingImportantNodes.map(
            (m) => `${m.slot}: ${m.expectedValue}`,
          ),
          incorrectRelationships:
            selectedCase.metrics.relationshipAccuracy.missingOrReversedRelationships.map(
              (r) => `${r.relationType} (expected ${r.expectedTarget}, got ${r.actualTarget ?? "none"})`,
            ),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to save human review");
      setReviewNotes("");
      setNotice(`Saved human evaluation review for ${selectedCase.testId}.`);
      await loadDashboard(payload.activeRun.runId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save human review");
    }
  }

  const filteredCases = useMemo(() => {
    if (!payload) return [];
    return payload.activeRun.results.filter((item) => {
      if (filterStatus === "failed") return !item.passed;
      if (filterStatus === "passed") return item.passed;
      return true;
    });
  }, [payload, filterStatus]);

  const inspectedCase = useMemo(() => {
    if (!payload) return null;
    return (
      payload.activeRun.results.find((r) => r.testId === selectedCaseId)
      ?? filteredCases[0]
      ?? null
    );
  }, [payload, selectedCaseId, filteredCases]);

  const run = payload?.activeRun;
  const agg = run?.aggregate;

  return (
    <section className="admin-page">
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">AI Reliability &amp; Quality</p>
          <h1>AI evaluation framework</h1>
          <p>
            These scores benchmark the local rules engine unless a run model source is live Gemini.
            A rules-only score is not Gemini accuracy. Live Gemini runs only when GEMINI_API_KEY is configured; this page does not invent those results.
          </p>
        </div>
        <div className="admin-page-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={running}
            onClick={() => void triggerEvalRun("rules-only")}
          >
            {running ? "Running…" : "Run local rules eval"}
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={running}
            onClick={() => void triggerEvalRun("gemini-live")}
          >
            {running ? "Running…" : "Run live Gemini eval"}
          </button>
          {run && (
            <button
              type="button"
              className="button button-secondary"
              disabled={running}
              onClick={() => void handlePromoteBaseline()}
            >
              Approve as baseline
            </button>
          )}
        </div>
      </header>

      {loading && !run && <div className="motion-skeleton" style={{ height: 200 }} aria-busy="true" />}
      {error && <div className="admin-empty" role="alert">{error}</div>}
      {notice && <p className="admin-hint">{notice}</p>}

      {run && agg && (
        <>
          <div className="admin-toolbar">
            <span>
              <strong>Run:</strong> <code>{run.runId}</code> · <strong>Model:</strong>{" "}
              <code>{run.environment.modelName}</code> · <strong>Fingerprint:</strong>{" "}
              <code>{run.versions.pipelineFingerprint}</code> · <strong>Dataset:</strong>{" "}
              <code>{run.versions.datasetVersion}</code> ({agg.verifiedCases}/{agg.totalCases} verified)
            </span>
            {payload.history.length > 1 && (
              <select
                aria-label="Select evaluation run"
                value={selectedRunId}
                onChange={(e) => void loadDashboard(e.target.value)}
              >
                {payload.history.map((h) => (
                  <option key={h.runId} value={h.runId}>
                    {h.runId} — {h.overallScore100.toFixed(1)}/100 ({h.modelSource})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="admin-metric-grid admin-metric-grid-dense">
            <article className="admin-metric-card">
              <span>Overall weighted score</span>
              <strong>{agg.score.overallScore100.toFixed(1)} / 100</strong>
            </article>
            <article className="admin-metric-card">
              <span>Safety gates</span>
              <strong>{agg.score.gates.allGatesPassed ? "PASS" : "FAIL"}</strong>
            </article>
            <article className="admin-metric-card">
              <span>Case pass rate</span>
              <strong>
                {agg.passedCases}/{agg.totalCases} ({pct(agg.passRate)})
              </strong>
            </article>
            <article className="admin-metric-card">
              <span>Node / concept F1</span>
              <strong>{pct(agg.nodeF1)}</strong>
            </article>
            <article className="admin-metric-card">
              <span>Inferred category acc.</span>
              <strong>{pct(agg.inferredCategoryAccuracy)}</strong>
            </article>
            <article className="admin-metric-card">
              <span>Relationship F1</span>
              <strong>{pct(agg.relationshipF1)}</strong>
            </article>
            <article className="admin-metric-card">
              <span>Description quality</span>
              <strong>{pct(agg.descriptionQualityScore)}</strong>
            </article>
            <article className="admin-metric-card">
              <span>Hallucination rate</span>
              <strong>{pct(agg.hallucinationRate)}</strong>
            </article>
            <article className="admin-metric-card">
              <span>Important coverage</span>
              <strong>{pct(agg.importantConceptCoverage)}</strong>
            </article>
            <article className="admin-metric-card">
              <span>Structural validity</span>
              <strong>{pct(agg.structuralValidityScore)}</strong>
            </article>
            <article className="admin-metric-card">
              <span>Duplicate rate</span>
              <strong>{pct(agg.duplicateRate)}</strong>
            </article>
            <article className="admin-metric-card">
              <span>Mean / P95 latency</span>
              <strong>
                {agg.performance.meanPipelineMs.toFixed(1)} / {agg.performance.p95PipelineMs.toFixed(1)} ms
              </strong>
            </article>
          </div>

          {agg.score.gates.gateFailureReasons.length > 0 && (
            <section className="admin-panel" style={{ marginTop: 16 }}>
              <h2>Explicit gate failures</h2>
              <ul className="admin-list">
                {agg.score.gates.gateFailureReasons.map((reason) => (
                  <li key={reason}>
                    <div>
                      <strong>Gate blocked</strong>
                      <span>{reason}</span>
                    </div>
                    <span className="admin-status status-rejected">FAIL</span>
                  </li>
                ))}
              </ul>
              <p className="admin-muted" style={{ marginTop: 8 }}>
                {agg.score.calculationExplanation}
              </p>
            </section>
          )}

          <div className="admin-split" style={{ marginTop: 16 }}>
            <section className="admin-panel">
              <h2>Dimension scores (/100)</h2>
              <div className="admin-bar-chart">
                {[
                  { label: "Node quality (20%)", value: agg.score.componentScores100.nodeQuality ?? 0 },
                  {
                    label: "Relationship quality (20%)",
                    value: agg.score.componentScores100.relationshipQuality ?? 0,
                  },
                  {
                    label: "Description quality (15%)",
                    value: agg.score.componentScores100.descriptionQuality ?? 0,
                  },
                  {
                    label: "Hallucination control (15%)",
                    value: agg.score.componentScores100.hallucinationControl ?? 0,
                  },
                  {
                    label: "Important coverage (15%)",
                    value: agg.score.componentScores100.importantConceptCoverage ?? 0,
                  },
                  {
                    label: "Taxonomy & hierarchy (10%)",
                    value: agg.score.componentScores100.graphHierarchy ?? 0,
                  },
                  {
                    label: "Structural validity (5%)",
                    value: agg.score.componentScores100.structuralValidity ?? 0,
                  },
                ].map((bar) => (
                  <div key={bar.label} className="admin-bar-row">
                    <span>{bar.label}</span>
                    <div className="admin-bar-track">
                      <div
                        className="admin-bar-fill"
                        style={{ width: `${Math.max(4, Math.round(bar.value))}%` }}
                      />
                    </div>
                    <strong>{bar.value.toFixed(1)}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="admin-panel">
              <h2>
                Regression &amp; baseline comparison{" "}
                {payload.baselineSummary ? `(${payload.baselineSummary.runId})` : "(no approved baseline yet)"}
              </h2>
              {!payload.comparison ? (
                <p className="admin-muted">
                  Approve a baseline or run a second evaluation to compare metric deltas.
                </p>
              ) : (
                <ul className="admin-list">
                  {payload.comparison.checks.map((check) => (
                    <li key={check.metric}>
                      <div>
                        <strong>{check.metric}</strong>
                        <span>
                          Baseline: {check.baselineValue} → Current: {check.currentValue} ({check.detail})
                        </span>
                      </div>
                      <span
                        className={`admin-status ${check.regressed ? "status-rejected" : "status-approved"}`}
                      >
                        {check.regressed ? "REGRESSED" : "OK"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="admin-panel" style={{ marginTop: 16 }}>
            <h2>Prioritized engineering recommendations</h2>
            {run.recommendations.length === 0 ? (
              <p className="admin-muted">No systemic failure clusters detected.</p>
            ) : (
              <ul className="admin-list">
                {run.recommendations.map((rec) => (
                  <li key={rec.area}>
                    <div>
                      <strong>
                        [{rec.priority}] {rec.area}
                      </strong>
                      <span>
                        <strong>Evidence:</strong> {rec.evidence}
                      </span>
                      <span style={{ display: "block", marginTop: 4 }}>
                        <strong>Fix:</strong> {rec.recommendation}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="admin-split" style={{ marginTop: 16 }}>
            <section className="admin-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <h2>Test cases ({filteredCases.length})</h2>
                <div className="admin-toolbar" style={{ margin: 0 }}>
                  {(["all", "failed", "passed"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      className={filterStatus === tab ? "is-active" : ""}
                      onClick={() => setFilterStatus(tab)}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>
              <ul className="admin-list">
                {filteredCases.map((item) => (
                  <li
                    key={item.testId}
                    style={{
                      cursor: "pointer",
                      background: item.testId === inspectedCase?.testId ? "#eef5f1" : undefined,
                    }}
                    onClick={() => setSelectedCaseId(item.testId)}
                  >
                    <div>
                      <strong>
                        {item.testId} · {item.title}
                      </strong>
                      <span>
                        {item.suite} · {item.difficulty} · Node F1 {pct(item.metrics.nodeAccuracy.f1)} · Rel F1{" "}
                        {pct(item.metrics.relationshipAccuracy.f1)} · {item.metrics.performance.totalPipelineMs.toFixed(2)} ms
                      </span>
                    </div>
                    <span className={`admin-status ${item.passed ? "status-approved" : "status-rejected"}`}>
                      {item.score.overallScore100.toFixed(0)} · {item.passed ? "PASS" : "FAIL"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="admin-panel">
              <h2>Case-level diagnostic &amp; human review</h2>
              {!inspectedCase ? (
                <p className="admin-muted">Select a test case to inspect its extracted graph and outputs.</p>
              ) : (
                <div>
                  <p>
                    <strong>
                      {inspectedCase.testId}: {inspectedCase.title}
                    </strong>{" "}
                    — Score <strong>{inspectedCase.score.overallScore100.toFixed(1)}/100</strong>
                  </p>
                  <p className="admin-muted">
                    Expected Category: <code>{inspectedCase.metrics.nodeAccuracy.expectedCategory}</code> ·
                    Generated Category:{" "}
                    <code>{inspectedCase.capture.listingAssist?.suggested_category ?? "null"}</code> · Fairness:{" "}
                    <code>{inspectedCase.capture.priceFairness?.label ?? "null"}</code> (৳
                    {inspectedCase.capture.priceFairness?.suggestedPrice ?? 0}) · Rescue:{" "}
                    <code>
                      {inspectedCase.capture.smartRescue?.riskLevel}/{inspectedCase.capture.smartRescue?.eligibility}
                    </code>
                  </p>
                  <p style={{ background: "#f7f5ef", padding: 10, borderRadius: 8, fontSize: 13 }}>
                    <strong>Generated Description:</strong>{" "}
                    {inspectedCase.capture.listingAssist?.description || "(empty)"}
                  </p>

                  {inspectedCase.failureExplanations.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <strong>Detected errors &amp; gate failures:</strong>
                      <ul style={{ paddingLeft: 18, fontSize: 13 }}>
                        {inspectedCase.failureExplanations.map((exp) => (
                          <li key={exp}>{exp}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <hr style={{ margin: "14px 0", border: 0, borderTop: "1px solid #e2eae5" }} />
                  <h3 style={{ fontSize: 15, marginBottom: 8 }}>Submit human evaluation verdict</h3>
                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <select
                        value={reviewVerdict}
                        onChange={(e) =>
                          setReviewVerdict(
                            e.target.value as "approved" | "needs_improvement" | "rejected",
                          )
                        }
                      >
                        <option value="approved">Approved</option>
                        <option value="needs_improvement">Needs improvement</option>
                        <option value="rejected">Rejected</option>
                      </select>
                      <select
                        value={reviewScore}
                        onChange={(e) => setReviewScore(Number(e.target.value))}
                      >
                        <option value={5}>5 / 5 — Excellent</option>
                        <option value={4}>4 / 5 — Good</option>
                        <option value={3}>3 / 5 — Acceptable</option>
                        <option value={2}>2 / 5 — Weak</option>
                        <option value={1}>1 / 5 — Unsafe / Wrong</option>
                      </select>
                      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={reviewHallucination}
                          onChange={(e) => setReviewHallucination(e.target.checked)}
                        />
                        Hallucination observed
                      </label>
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Reviewer notes on category accuracy, pricing alignment, or description grounding…"
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                    />
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => void handleSubmitHumanReview(inspectedCase)}
                    >
                      Save human review for {inspectedCase.testId}
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>

          <section className="admin-panel" style={{ marginTop: 16 }}>
            <h2>Evaluation run history &amp; human review log</h2>
            <ul className="admin-list">
              {payload.history.map((item) => (
                <li key={item.runId}>
                  <div>
                    <strong>{item.runId}</strong>
                    <span>
                      {new Date(item.timestamp).toLocaleString()} · {item.modelName} · Fingerprint{" "}
                      <code>{item.pipelineFingerprint}</code> · Latency {item.meanPipelineMs.toFixed(2)} ms
                    </span>
                  </div>
                  <span>
                    <strong>{item.overallScore100.toFixed(1)}/100</strong> ({pct(item.passRate)} pass)
                  </span>
                </li>
              ))}
            </ul>
            {payload.humanReviews.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <h3 style={{ fontSize: 15 }}>Recent human reviewer annotations ({payload.humanReviews.length})</h3>
                <ul className="admin-list">
                  {payload.humanReviews.slice(0, 8).map((hr) => (
                    <li key={hr.reviewId}>
                      <div>
                        <strong>
                          {hr.testId} · {hr.verdict} ({hr.overallHumanScore1to5}/5)
                        </strong>
                        <span>
                          {hr.reviewer} · {new Date(hr.reviewedAt).toLocaleString()}
                          {hr.poorDescriptionNotes ? ` — "${hr.poorDescriptionNotes}"` : ""}
                        </span>
                      </div>
                      <span
                        className={`admin-status ${
                          hr.verdict === "approved" ? "status-approved" : "status-rejected"
                        }`}
                      >
                        {hr.hallucinationDetected ? "Hallucination" : hr.verdict}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
