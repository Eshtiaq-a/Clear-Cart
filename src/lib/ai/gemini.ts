type GeminiContent = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
  error?: { message?: string };
};

/**
 * Prefer faster Gemini 3 Flash-Lite models first.
 * gemini-3.8-flash is valid for new keys but often overloaded on free tier.
 */
const DEFAULT_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
];

/** Per-attempt cap. Two sequential attempts stay inside the 30s route maxDuration. */
const REQUEST_TIMEOUT_MS = 10_000;
const TOTAL_BUDGET_MS = 22_000;

export function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim()
    || process.env.GOOGLE_API_KEY?.trim()
    || process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()
    || "";
  return key || null;
}

export function isGeminiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

function modelCandidates(preferred?: string): string[] {
  const fromEnv = process.env.GEMINI_MODEL?.trim();
  const list = [preferred, fromEnv, ...DEFAULT_MODELS].filter(
    (value): value is string => Boolean(value),
  );
  return [...new Set(list)].slice(0, 3);
}

export type GeminiImageInput = {
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  /** Raw base64 without data: URL prefix. */
  base64: string;
};

function buildRequestBody(
  prompt: string,
  temperature: number,
  image?: GeminiImageInput | null,
  maxOutputTokens = 384,
  json = false,
) {
  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (image?.base64 && image.mimeType) {
    parts.unshift({
      inlineData: {
        mimeType: image.mimeType,
        data: image.base64,
      },
    });
  }
  return {
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature,
      maxOutputTokens,
      ...(json ? { responseMimeType: "application/json" } : {}),
    },
  };
}

function extractText(payload: GeminiContent | null): string {
  return payload?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("")
    .trim() || "";
}

export function geminiStreamUrl(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
}

async function callGeminiModel(
  apiKey: string,
  model: string,
  prompt: string,
  temperature: number,
  image?: GeminiImageInput | null,
  maxOutputTokens = 384,
  timeoutMs = REQUEST_TIMEOUT_MS,
  json = false,
): Promise<string> {
  const url = geminiStreamUrl(model);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify(buildRequestBody(prompt, temperature, image, maxOutputTokens, json)),
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => null) as GeminiContent | null;
      const message = payload?.error?.message || `Gemini request failed (${response.status})`;
      throw new Error(`${model}: ${message}`);
    }

    if (!response.body) {
      throw new Error(`${model}: empty stream body`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let text = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split("\n");
      buffer = chunks.pop() || "";

      for (const line of chunks) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          const payload = JSON.parse(data) as GeminiContent;
          text += extractText(payload);
        } catch {
          // ignore partial SSE frames
        }
      }
    }

    text = text.trim();
    if (!text) {
      throw new Error(`${model}: empty response`);
    }
    return text;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`${model}: timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateGeminiText(
  prompt: string,
  options?: {
    temperature?: number;
    model?: string;
    image?: GeminiImageInput | null;
    maxOutputTokens?: number;
    /** Ask Gemini for JSON. Callers still validate the parsed object. */
    json?: boolean;
  },
): Promise<string | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const temperature = options?.temperature ?? 0.35;
  const maxOutputTokens = options?.maxOutputTokens ?? 384;
  const models = modelCandidates(options?.model).slice(0, 2);
  const errors: string[] = [];
  const started = Date.now();

  for (const model of models) {
    const remaining = TOTAL_BUDGET_MS - (Date.now() - started);
    if (remaining < 1_500) break;
    try {
      return await callGeminiModel(
        apiKey,
        model,
        prompt,
        temperature,
        options?.image,
        maxOutputTokens,
        Math.min(REQUEST_TIMEOUT_MS, remaining),
        Boolean(options?.json),
      );
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  throw new Error(errors[0] || "Gemini request failed");
}

function stripCodeFences(text: string): string {
  return text
    .replace(/```(?:json)?\s*([\s\S]*?)```/gi, "$1")
    .trim();
}

/** First balanced `{...}` object, respecting strings so later braces are ignored. */
export function firstJsonObjectSlice(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escape) escape = false;
      else if (char === "\\") escape = true;
      else if (char === "\"") inString = false;
      continue;
    }
    if (char === "\"") inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}

export function extractJsonObject<T>(text: string): T | null {
  const candidate = stripCodeFences(text);
  const slices = [candidate, firstJsonObjectSlice(candidate)].filter((value): value is string => Boolean(value));
  for (const slice of slices) {
    try {
      const value = JSON.parse(slice) as unknown;
      if (value && typeof value === "object" && !Array.isArray(value)) return value as T;
    } catch {
      // try the next slice
    }
  }
  return null;
}
