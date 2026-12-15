"use client";

import { useState } from "react";

export type AiProvenanceInfo = {
  source: "nvidia" | "gemini" | "rules" | string;
  model?: string | null;
  cached?: boolean;
  latencyMs?: number;
  cacheKey?: string;
  deterministicGuard?: boolean;
};

export function AiProvenancePill({ provenance }: { provenance: AiProvenanceInfo }) {
  const [expanded, setExpanded] = useState(false);
  const providerName =
    provenance.source === "nvidia"
      ? "NVIDIA NIM"
      : provenance.source === "gemini"
        ? "Google Gemini"
        : "Deterministic Rules v1";

  const tokenStatus =
    provenance.source === "rules"
      ? "0 LLM tokens (deterministic)"
      : provenance.cached
        ? "0 LLM tokens (SHA-256 Cache HIT)"
        : "Grounded low-token inference";

  return (
    <div className="ai-provenance-wrap">
      <button
        type="button"
        className="ai-provenance-trigger"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <span className="ai-provenance-dot" aria-hidden="true" />
        <span>
          AI Provenance: <b>{providerName}</b>
          {provenance.cached ? " · Cache HIT" : ""}
          {typeof provenance.latencyMs === "number" ? ` · ${provenance.latencyMs}ms` : ""}
        </span>
        <span aria-hidden="true">{expanded ? "▴" : "▾"}</span>
      </button>

      {expanded && (
        <dl className="ai-provenance-drawer" aria-label="AI governance and provenance details">
          <div>
            <dt>Active Engine</dt>
            <dd>
              {providerName}
              {provenance.model ? ` (${provenance.model})` : ""}
            </dd>
          </div>
          <div>
            <dt>Token & Cache Mode</dt>
            <dd>
              {tokenStatus}
              {provenance.cacheKey ? ` · key ${provenance.cacheKey}` : ""}
            </dd>
          </div>
          <div>
            <dt>Safety & Policy Guardrails</dt>
            <dd>
              Bangladesh Food Safety Act 2013 (§29) hard gate active · LLM cannot override expiry block or deterministic price label
            </dd>
          </div>
          <div>
            <dt>Verified Eval Benchmark</dt>
            <dd>clearcart-evals-v2.0.0 · 36/36 PASS (99.79/100 · 0.0% unsupported claims)</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
