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

/** Free-tier Gemini can sit 10–20s under load; keep under typical Vercel maxDuration. */
const REQUEST_TIMEOUT_MS = 22_000;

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
    },
  };
}

function extractText(payload: GeminiContent | null): string {
  return payload?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("")
    .trim() || "";
}

async function callGeminiModel(
  apiKey: string,
  model: string,
  prompt: string,
  temperature: number,
  image?: GeminiImageInput | null,
  maxOutputTokens = 384,
): Promise<string> {
  // Streaming returns earlier under load than waiting for full generateContent.
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent`
    + `?alt=sse&key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify(buildRequestBody(prompt, temperature, image, maxOutputTokens)),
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
      throw new Error(`${model}: timed out after ${REQUEST_TIMEOUT_MS / 1000}s`);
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
  },
): Promise<string | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const temperature = options?.temperature ?? 0.35;
  const maxOutputTokens = options?.maxOutputTokens ?? 384;
  const models = modelCandidates(options?.model);
  const errors: string[] = [];

  // Race the first two models so a slow/overloaded one does not block a faster sibling.
  const primary = models.slice(0, 2);
  if (primary.length > 0) {
    try {
      return await Promise.any(
        primary.map((model) =>
          callGeminiModel(apiKey, model, prompt, temperature, options?.image, maxOutputTokens)
        ),
      );
    } catch (aggregate) {
      if (aggregate instanceof AggregateError) {
        for (const error of aggregate.errors) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
      } else {
        errors.push(aggregate instanceof Error ? aggregate.message : String(aggregate));
      }
    }
  }

  for (const model of models.slice(2)) {
    try {
      return await callGeminiModel(
        apiKey,
        model,
        prompt,
        temperature,
        options?.image,
        maxOutputTokens,
      );
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  throw new Error(errors[0] || "Gemini request failed");
}

export function extractJsonObject<T>(text: string): T | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] || text).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
