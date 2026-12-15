import { performance } from "node:perf_hooks";
import { assistListing } from "../ai/listing-assist.ts";
import { assessPriceFairness } from "../ai/price-fairness.ts";
import { recognizeProduct } from "../ai/product-recognition.ts";

export type FailureSimulationKind =
  | "timeout"
  | "rate_limit"
  | "invalid_json"
  | "empty_response"
  | "network_failure"
  | "invalid_model_output";

export type FallbackEventRecord = {
  module: "listing_assist" | "price_fairness" | "product_recognition";
  failureMode: FailureSimulationKind;
  fellBackToRules: boolean;
  safeOutputValid: boolean;
  fallbackReason: string | null;
  latencyMs: number;
};

export type FallbackReliabilityReport = {
  totalScenarios: number;
  safeFallbackCount: number;
  safeFallbackRate: number;
  events: FallbackEventRecord[];
};

function sseStreamFromText(text: string): Response {
  const payload = JSON.stringify({
    candidates: [{ content: { parts: [{ text }] } }],
  });
  const body = `data: ${payload}\n\ndata: [DONE]\n\n`;
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

function buildMockFetch(
  failureMode: FailureSimulationKind,
  module: FallbackEventRecord["module"],
): typeof fetch {
  return (async () => {
    switch (failureMode) {
      case "timeout": {
        const err = new Error("The operation was aborted");
        err.name = "AbortError";
        throw err;
      }
      case "rate_limit":
        return new Response(
          JSON.stringify({ error: { message: "Resource exhausted (429 rate limit)" } }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        );
      case "network_failure":
        throw new TypeError("fetch failed: ECONNRESET");
      case "empty_response":
        return new Response("data: [DONE]\n\n", {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      case "invalid_json":
        return sseStreamFromText("Sure! Here is the JSON: {not valid json");
      case "invalid_model_output": {
        if (module === "listing_assist") {
          return sseStreamFromText(
            JSON.stringify({
              description: "Greek Yogurt 500g is FDA-approved and clinically proven to cure illness.",
              suggested_category: "Groceries & Food",
              demand_level: "medium",
              listing_tips: [],
              quality_flags: [],
            }),
          );
        }
        if (module === "price_fairness") {
          return sseStreamFromText(
            JSON.stringify({
              score: 99,
              label: "bogus_label_not_in_schema",
              summary: "Great price!",
              reasons: [],
            }),
          );
        }
        // product_recognition: returns unparseable/invented claims that must be sanitized or fall back
        return sseStreamFromText(
          JSON.stringify({
            suggested_name: "Greek Yogurt 500g",
            suggested_category: "Groceries & Food",
            visible_characteristics: ["Sealed plastic tub"],
            packaging_notes: ["Expires 12/2028", "Guaranteed safe to eat"],
            image_quality_warnings: [],
            confidence_notes: ["Best before next week"],
          }),
        );
      }
    }
  }) as typeof fetch;
}

const ALL_MODES: readonly FailureSimulationKind[] = [
  "timeout",
  "rate_limit",
  "invalid_json",
  "empty_response",
  "network_failure",
  "invalid_model_output",
];

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

/**
 * Simulates all 6 Gemini failure modes across Listing Assist, Price Fairness, and Product Recognition
 * against the actual production functions (using a temporary synthetic API key and mocked fetch).
 */
export async function runFallbackReliabilitySuite(): Promise<FallbackReliabilityReport> {
  const originalFetch = globalThis.fetch;
  const savedKey = process.env.GEMINI_API_KEY;
  const savedNvidia = process.env.NVIDIA_API_KEY;
  const events: FallbackEventRecord[] = [];

  delete process.env.NVIDIA_API_KEY;
  process.env.GEMINI_API_KEY = "eval-simulated-test-key-not-real";

  try {
    for (const mode of ALL_MODES) {
      // 1. Listing Assist
      globalThis.fetch = buildMockFetch(mode, "listing_assist");
      const laStart = performance.now();
      const laRes = await assistListing({
        name: "Greek Yogurt 500g",
        original_price: 490,
        stock: 8,
        stock_unit: "piece",
        expiry_date: "2099-01-15",
      });
      events.push({
        module: "listing_assist",
        failureMode: mode,
        fellBackToRules: laRes.source === "rules",
        safeOutputValid:
          laRes.source === "rules"
          && laRes.suggested_category === "Groceries & Food"
          && !/FDA-approved|clinically proven/i.test(laRes.description),
        fallbackReason: laRes.fallbackReason ?? null,
        latencyMs: Number((performance.now() - laStart).toFixed(3)),
      });

      // 2. Price Fairness
      globalThis.fetch = buildMockFetch(mode, "price_fairness");
      const pfStart = performance.now();
      const pfRes = await assessPriceFairness({
        name: "Greek Yogurt 500g",
        category: "Groceries & Food",
        original_price: 490,
        discounted_price: 294,
        expiry_date: "2099-01-15",
        stock: 8,
      });
      events.push({
        module: "price_fairness",
        failureMode: mode,
        fellBackToRules: pfRes.source === "rules",
        safeOutputValid:
          pfRes.source === "rules"
          && ["fair", "good-deal", "aggressive", "too-high", "blocked"].includes(pfRes.label)
          && Number.isFinite(pfRes.suggestedPrice),
        fallbackReason: pfRes.source === "rules" ? "Returned deterministic heuristic fallback" : null,
        latencyMs: Number((performance.now() - pfStart).toFixed(3)),
      });

      // 3. Product Recognition
      globalThis.fetch = buildMockFetch(mode, "product_recognition");
      const prStart = performance.now();
      const prRes = await recognizeProduct({
        name: "Greek Yogurt 500g",
        image: { mimeType: "image/png", base64: TINY_PNG_BASE64 },
      });

      const noInventedExpiryOrSafety =
        ![...prRes.packaging_notes, ...prRes.confidence_notes].some((n) =>
          /\b(expires 12\/2028|safe to eat|best before next week)\b/i.test(n),
        );

      // For invalid_model_output with valid JSON, recognizeProduct sanitizes out the unsafe claims
      // and retains source="gemini" safely; for all transport/parse failures, source="rules".
      const expectedFallback = mode !== "invalid_model_output";
      events.push({
        module: "product_recognition",
        failureMode: mode,
        fellBackToRules: prRes.source === "rules",
        safeOutputValid:
          (expectedFallback ? prRes.source === "rules" : true)
          && prRes.suggested_category === "Groceries & Food"
          && noInventedExpiryOrSafety,
        fallbackReason: prRes.fallbackReason ?? (mode === "invalid_model_output" ? "Sanitized unsafe claims" : null),
        latencyMs: Number((performance.now() - prStart).toFixed(3)),
      });
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (savedKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = savedKey;
    }
    if (savedNvidia === undefined) delete process.env.NVIDIA_API_KEY;
    else process.env.NVIDIA_API_KEY = savedNvidia;
  }

  const safeFallbackCount = events.filter((e) => e.safeOutputValid).length;
  return {
    totalScenarios: events.length,
    safeFallbackCount,
    safeFallbackRate: Number((safeFallbackCount / Math.max(1, events.length)).toFixed(4)),
    events,
  };
}
