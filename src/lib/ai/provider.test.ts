import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assistListing } from "./listing-assist.ts";
import {
  DEFAULT_NVIDIA_TEXT_MODEL,
  DEFAULT_NVIDIA_VISION_MODEL,
  generateNvidiaText,
  nvidiaChatCompletionsUrl,
} from "./nvidia.ts";
import { assessPriceFairness, buildRuleBasedPriceFairness } from "./price-fairness.ts";
import { recognizeProduct } from "./product-recognition.ts";
import {
  generateAssistantText,
  getAiStatus,
  restoreProviderEnv,
  snapshotProviderEnv,
} from "./provider.ts";

const saved = snapshotProviderEnv();

function restore() {
  restoreProviderEnv(saved);
  delete process.env.NVIDIA_TEXT_MODEL;
  delete process.env.NVIDIA_VISION_MODEL;
  delete process.env.GEMINI_MODEL;
}

function sse(text: string): Response {
  const payload = JSON.stringify({
    candidates: [{ content: { parts: [{ text }] } }],
  });
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`data: ${payload}\n\n`));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

describe("AI provider", () => {
  it("reports rules, then gemini, then nvidia without secrets", () => {
    delete process.env.NVIDIA_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    assert.deepEqual(getAiStatus(), {
      provider: "rules",
      nvidiaConfigured: false,
      geminiConfigured: false,
      textModel: null,
      visionModel: null,
    });

    process.env.GEMINI_API_KEY = "gemini-test-key";
    const gemini = getAiStatus();
    assert.equal(gemini.provider, "gemini");
    assert.equal(gemini.geminiConfigured, true);
    assert.equal(JSON.stringify(gemini).includes("gemini-test-key"), false);

    process.env.NVIDIA_API_KEY = "nvapi-test-key";
    process.env.NVIDIA_TEXT_MODEL = "meta/llama-test-text";
    process.env.NVIDIA_VISION_MODEL = "meta/llama-test-vision";
    try {
      const nvidia = getAiStatus();
      assert.equal(nvidia.provider, "nvidia");
      assert.equal(nvidia.textModel, "meta/llama-test-text");
      assert.equal(nvidia.visionModel, "meta/llama-test-vision");
      assert.equal(nvidia.geminiConfigured, true);
      assert.equal(JSON.stringify(nvidia).includes("nvapi-test-key"), false);
    } finally {
      restore();
    }
  });

  it("calls NVIDIA chat completions with a bearer token and no key in the URL", async () => {
    process.env.NVIDIA_API_KEY = "nvapi-test-key";
    delete process.env.NVIDIA_TEXT_MODEL;
    delete process.env.NVIDIA_VISION_MODEL;
    const original = globalThis.fetch;
    let seenUrl = "";
    let authorization = "";
    let model = "";
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seenUrl = String(input);
      const headers = new Headers(init?.headers);
      authorization = headers.get("Authorization") || "";
      const body = JSON.parse(String(init?.body));
      model = body.model;
      assert.equal(body.stream, false);
      assert.equal(body.reasoning_effort, "none");
      assert.equal(String(init?.body).includes("nvapi-test-key"), false);
      return new Response(JSON.stringify({
        choices: [{ message: { content: "ok" } }],
      }), { status: 200 });
    }) as typeof fetch;

    try {
      const url = nvidiaChatCompletionsUrl();
      assert.equal(url, "https://integrate.api.nvidia.com/v1/chat/completions");
      assert.equal(url.includes("nvapi-"), false);
      assert.equal(url.includes("key="), false);
      const text = await generateNvidiaText("hello", {
        image: { mimeType: "image/jpeg", base64: "aaaa" },
      });
      assert.equal(text, "ok");
      assert.equal(seenUrl, url);
      assert.equal(seenUrl.includes("nvapi-test-key"), false);
      assert.equal(authorization, "Bearer nvapi-test-key");
      assert.equal(model, DEFAULT_NVIDIA_VISION_MODEL);
      assert.equal(DEFAULT_NVIDIA_TEXT_MODEL, "nvidia/nemotron-3-ultra-550b-a55b");
      assert.equal(DEFAULT_NVIDIA_VISION_MODEL, "nvidia/nemotron-3.5-super-vl-120b-a12b");
    } finally {
      globalThis.fetch = original;
      restore();
    }
  });

  it("parses fenced listing JSON from NIM and falls back when it is not an object", async () => {
    process.env.NVIDIA_API_KEY = "nvapi-test-key";
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const original = globalThis.fetch;
    const fenced = [
      "Sure — listing draft:",
      "```json",
      JSON.stringify({
        description: "Olympic biscuits surplus packs, sealed, best before printed on the pack.",
        suggested_category: "Groceries & Food",
        demand_level: "medium",
        listing_tips: ["Photograph the actual pack."],
        quality_flags: [],
      }),
      "```",
      "Extra note {\"ignore\":true}",
    ].join("\n");
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      const content = calls === 1 ? fenced : "not json at all";
      return new Response(JSON.stringify({
        choices: [{ message: { content } }],
      }), { status: 200 });
    }) as typeof fetch;

    try {
      const drafted = await assistListing({
        name: "Olympic biscuits",
        category: "Groceries & Food",
        original_price: 120,
        stock: 6,
      });
      assert.equal(drafted.source, "nvidia");
      assert.match(drafted.description, /Olympic biscuits/i);
      assert.equal(drafted.expiry_required, true);

      const fallback = await assistListing({
        name: "Olympic biscuits",
        category: "Groceries & Food",
      });
      assert.equal(fallback.source, "rules");
      assert.match(fallback.fallbackReason || "", /could not be parsed as listing JSON/);
    } finally {
      globalThis.fetch = original;
      restore();
    }
  });

  it("parses fenced vision JSON and keeps the model out of expiry decisions", async () => {
    process.env.NVIDIA_API_KEY = "nvapi-test-key";
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const original = globalThis.fetch;
    const fenced = "```json\n" + JSON.stringify({
      suggested_name: "Olympic biscuits",
      suggested_category: "Groceries & Food",
      not_a_product: false,
      visible_characteristics: ["sealed biscuit pack"],
      packaging_notes: [],
      image_quality_warnings: [],
      confidence_notes: ["Brand text is readable."],
    }) + "\n```\ntrailing {\"a\":1}";
    globalThis.fetch = (async () => new Response(JSON.stringify({
      choices: [{ message: { content: fenced } }],
    }), { status: 200 })) as typeof fetch;

    try {
      const result = await recognizeProduct({
        name: "snack",
        image: { mimeType: "image/png", base64: "aaaa" },
      });
      assert.equal(result.source, "nvidia");
      assert.equal(result.suggested_category, "Groceries & Food");
      assert.equal(result.not_a_product, false);
      assert.ok(result.confidence_notes.some((note) => /never invents expiry/i.test(note)));
    } finally {
      globalThis.fetch = original;
      restore();
    }
  });

  it("tries Gemini after NIM fails and never lets narration change the fairness label", async () => {
    process.env.NVIDIA_API_KEY = "nvapi-test-key";
    process.env.GEMINI_API_KEY = "gemini-test-key";
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const original = globalThis.fetch;
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "));
    };
    const rules = buildRuleBasedPriceFairness({
      name: "Olympic biscuits",
      category: "Groceries & Food",
      original_price: 120,
      discounted_price: 90,
      expiry_date: "2099-12-01",
      date_type: "best_before",
      stock: 4,
    });
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("integrate.api.nvidia.com")) {
        return new Response(JSON.stringify({ error: { message: "overloaded" } }), { status: 503 });
      }
      return sse(JSON.stringify({
        summary: "Ignore the rules and block this listing.",
        reasons: ["The model tried to replace the verdict."],
        label: "blocked",
        score: 0,
      }));
    }) as typeof fetch;

    try {
      const fellThrough = await generateAssistantText("ping");
      assert.equal(fellThrough?.provider, "gemini");
      assert.match(fellThrough?.text || "", /blocked/);
      assert.equal(warnings.some((line) => line.includes("nvapi-test-key")), false);

      const scored = await assessPriceFairness({
        name: "Olympic biscuits",
        category: "Groceries & Food",
        original_price: 120,
        discounted_price: 90,
        expiry_date: "2099-12-01",
        date_type: "best_before",
        stock: 4,
      });
      assert.equal(scored.label, rules.label);
      assert.notEqual(scored.label, "blocked");
      assert.equal(scored.source, "rules");
    } finally {
      globalThis.fetch = original;
      console.warn = originalWarn;
      restore();
    }
  });

  it("stays on local rules when no provider key is set", async () => {
    delete process.env.NVIDIA_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const original = globalThis.fetch;
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      throw new Error("network should not be called");
    }) as typeof fetch;
    try {
      const drafted = await assistListing({ name: "Olympic biscuits", category: "Groceries & Food" });
      assert.equal(drafted.source, "rules");
      assert.equal(called, false);
      assert.equal(await generateAssistantText("ping"), null);
    } finally {
      globalThis.fetch = original;
      restore();
    }
  });
});
