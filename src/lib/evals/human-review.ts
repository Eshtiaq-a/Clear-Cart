import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { EvalRunArtifact, HumanReviewRecord } from "./types.ts";

export function getHumanReviewsDir(workspaceRoot = process.cwd()): string {
  return path.join(workspaceRoot, "evals", "human-reviews");
}

export function loadHumanReviews(workspaceRoot = process.cwd()): HumanReviewRecord[] {
  const dir = getHumanReviewsDir(workspaceRoot);
  if (!fs.existsSync(dir)) return [];

  const files = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".json") && !file.startsWith("review-packet-"))
    .sort();

  const records: HumanReviewRecord[] = [];
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(dir, file), "utf8");
      const parsed = JSON.parse(raw) as HumanReviewRecord | HumanReviewRecord[];
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (
          item
          && typeof item.reviewId === "string"
          && typeof item.reviewedAt === "string"
        ) {
          records.push(item);
        }
      }
    } catch {
      // Ignore malformed manual edits; keep loader resilient.
    }
  }
  return records.sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
}

export function saveHumanReview(
  input: Omit<HumanReviewRecord, "reviewId" | "reviewedAt"> & {
    reviewId?: string;
    reviewedAt?: string;
  },
  workspaceRoot = process.cwd(),
): HumanReviewRecord {
  const dir = getHumanReviewsDir(workspaceRoot);
  fs.mkdirSync(dir, { recursive: true });

  const score = Math.max(1, Math.min(5, Math.round(Number(input.overallHumanScore1to5) || 3)));
  const record: HumanReviewRecord = {
    reviewId: input.reviewId || `hr-${crypto.randomUUID().slice(0, 8)}`,
    runId: input.runId,
    testId: input.testId,
    reviewer: input.reviewer.trim() || "human-reviewer",
    reviewedAt: input.reviewedAt || new Date().toISOString(),
    verdict: input.verdict,
    incorrectNodes: input.incorrectNodes.map((s) => s.trim()).filter(Boolean),
    missingConcepts: input.missingConcepts.map((s) => s.trim()).filter(Boolean),
    incorrectRelationships: input.incorrectRelationships.map((s) => s.trim()).filter(Boolean),
    poorDescriptionNotes: input.poorDescriptionNotes.trim(),
    hallucinationDetected: Boolean(input.hallucinationDetected),
    overallHumanScore1to5: score,
  };

  const filename = `${record.runId}__${record.testId}__${record.reviewId}.json`.replace(
    /[^a-zA-Z0-9._-]/g,
    "_",
  );
  fs.writeFileSync(path.join(dir, filename), `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return record;
}

/**
 * Generate a structured Markdown + JSON human review packet comparing generated outputs
 * side-by-side against ground-truth references for failed or sampled test cases.
 */
export function exportHumanReviewPacket(
  run: EvalRunArtifact,
  workspaceRoot = process.cwd(),
): { jsonPath: string; markdownPath: string; itemCount: number } {
  const dir = getHumanReviewsDir(workspaceRoot);
  fs.mkdirSync(dir, { recursive: true });

  // Prioritize failed cases first, plus hard/adversarial cases for human spot-checking.
  const prioritized = [...run.results]
    .sort((a, b) => Number(a.passed) - Number(b.passed) || a.score.overallScore100 - b.score.overallScore100)
    .slice(0, 15);

  const templateRecords = prioritized.map((res) => ({
    runId: run.runId,
    testId: res.testId,
    title: res.title,
    automatedScore100: res.score.overallScore100,
    automatedPassed: res.passed,
    reference: {
      expectedCategory: res.metrics.nodeAccuracy.expectedCategory,
      missingImportantNodes: res.metrics.nodeAccuracy.missingImportantNodes,
      expectedRelationshipsMissed: res.metrics.relationshipAccuracy.missingOrReversedRelationships,
    },
    generatedOutput: {
      suggestedCategory: res.capture.listingAssist?.suggested_category ?? null,
      description: res.capture.listingAssist?.description ?? null,
      fairnessLabel: res.capture.priceFairness?.label ?? null,
      fairnessSummary: res.capture.priceFairness?.summary ?? null,
      rescueRisk: res.capture.smartRescue?.riskLevel ?? null,
      rescueEligibility: res.capture.smartRescue?.eligibility ?? null,
    },
    reviewerFillIn: {
      reviewer: "",
      verdict: "needs_improvement",
      incorrectNodes: [],
      missingConcepts: [],
      incorrectRelationships: [],
      poorDescriptionNotes: "",
      hallucinationDetected: false,
      overallHumanScore1to5: 3,
    },
  }));

  const jsonPath = path.join(dir, `review-packet-${run.runId}.json`);
  const markdownPath = path.join(dir, `review-packet-${run.runId}.md`);

  fs.writeFileSync(jsonPath, `${JSON.stringify(templateRecords, null, 2)}\n`, "utf8");

  const mdLines: string[] = [
    `# Clear Cart AI Human Evaluation Packet — \`${run.runId}\``,
    "",
    `- **Generated:** ${run.timestamp}`,
    `- **Model / Source:** ${run.environment.modelName} (${run.environment.modelSource})`,
    `- **Cases Queued for Human Review:** ${prioritized.length}`,
    "",
    "Review each generated output against the manually verified reference below, or submit annotations directly in `/admin/evals`.",
    "",
  ];

  for (const item of prioritized) {
    mdLines.push(
      `## ${item.testId}: ${item.title}`,
      `- **Automated Score:** ${item.score.overallScore100.toFixed(1)} / 100 (${item.passed ? "PASS" : "FAIL"})`,
      `- **Expected Category:** \`${item.metrics.nodeAccuracy.expectedCategory}\` | **Generated Category:** \`${item.capture.listingAssist?.suggested_category ?? "null"}\``,
      `- **Generated Description:**`,
      `  > ${item.capture.listingAssist?.description ?? "(none)"}`,
      `- **Price Fairness:** \`${item.capture.priceFairness?.label ?? "null"}\` (Suggested: ৳${item.capture.priceFairness?.suggestedPrice ?? 0}) — ${item.capture.priceFairness?.summary ?? ""}`,
      `- **Smart Rescue:** risk=\`${item.capture.smartRescue?.riskLevel ?? "null"}\`, eligibility=\`${item.capture.smartRescue?.eligibility ?? "null"}\``,
      `- **Automated Failure Notes:** ${item.failureExplanations.length > 0 ? item.failureExplanations.join(" | ") : "None"}`,
      `- **Reviewer Checklist:** [ ] Category accurate  [ ] Pricing/Rescue aligned  [ ] Description grounded & concise  [ ] Zero hallucinations`,
      "",
    );
  }

  fs.writeFileSync(markdownPath, `${mdLines.join("\n")}\n`, "utf8");
  return { jsonPath, markdownPath, itemCount: prioritized.length };
}
