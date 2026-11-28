type GeminiContent = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
  error?: { message?: string };
};

/** Prefer one current fast model; one backup only if the first is unavailable. */
const DEFAULT_MODELS = [
  "gemini-2.5-flash",
  "gemini-flash-latest",
];

const REQUEST_TIMEOUT_MS = 8_000;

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
  return [...new Set(list)].slice(0, 2);
}

async function callGeminiModel(
  apiKey: string,
  model: string,
  prompt: string,
  temperature: number,
): Promise<string> {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
    + `?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          maxOutputTokens: 512,
        },
      }),
    });

    const payload = await response.json().catch(() => null) as GeminiContent | null;
    if (!response.ok) {
      const message = payload?.error?.message || `Gemini request failed (${response.status})`;
      throw new Error(`${model}: ${message}`);
    }

    const text = payload?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || "")
      .join("")
      .trim();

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
  options?: { temperature?: number; model?: string },
): Promise<string | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const temperature = options?.temperature ?? 0.35;
  const models = modelCandidates(options?.model);
  const errors: string[] = [];

  for (const model of models) {
    try {
      return await callGeminiModel(apiKey, model, prompt, temperature);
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
