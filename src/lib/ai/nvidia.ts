import type { GeminiImageInput } from "./gemini.ts";

/** OpenAI-compatible NVIDIA NIM API. Keys are server-only and start with nvapi-. */
export const NVIDIA_API_BASE_URL = "https://integrate.api.nvidia.com/v1";

/**
 * Live catalog on 2026-12-15: meta/llama-3.3-70b-instruct returned 410
 * (end of life 2026-08-26). Nemotron 3 Ultra is the current strong instruct
 * model on POST /v1/chat/completions and answers 401 without a key (it exists).
 */
export const DEFAULT_NVIDIA_TEXT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b";

/**
 * Live catalog on 2026-12-15: meta/llama-3.2-90b-vision-instruct returned 410
 * (end of life 2026-11-16). Nemotron 3.5 Super VL accepts image_url parts on
 * the same chat completions endpoint.
 */
export const DEFAULT_NVIDIA_VISION_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b";

const REQUEST_TIMEOUT_MS = 12_000;

export function getNvidiaApiKey(): string | null {
  const key = process.env.NVIDIA_API_KEY?.trim() || "";
  return key || null;
}

export function isNvidiaConfigured(): boolean {
  return Boolean(getNvidiaApiKey());
}

export function nvidiaTextModel(): string {
  return process.env.NVIDIA_TEXT_MODEL?.trim() || DEFAULT_NVIDIA_TEXT_MODEL;
}

export function nvidiaVisionModel(): string {
  return process.env.NVIDIA_VISION_MODEL?.trim() || DEFAULT_NVIDIA_VISION_MODEL;
}

export function nvidiaChatCompletionsUrl(base = NVIDIA_API_BASE_URL): string {
  return `${base.replace(/\/$/, "")}/chat/completions`;
}

type ChatMessage = {
  role: "user";
  content: string | Array<Record<string, unknown>>;
};

function messageContent(prompt: string, image?: GeminiImageInput | null): ChatMessage["content"] {
  if (!image?.base64 || !image.mimeType) return prompt;
  return [
    { type: "text", text: prompt },
    {
      type: "image_url",
      image_url: { url: `data:${image.mimeType};base64,${image.base64}` },
    },
  ];
}

function textFromContent(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part && typeof part.text === "string") {
          return part.text;
        }
        return "";
      })
      .join("")
      .trim();
  }
  return "";
}

function textFromChoice(payload: {
  choices?: Array<{ message?: { content?: unknown; reasoning_content?: unknown } }>;
  error?: { message?: string };
} | null): string {
  const message = payload?.choices?.[0]?.message;
  const content = textFromContent(message?.content);
  if (content) return content;
  return textFromContent(message?.reasoning_content);
}

export async function generateNvidiaText(
  prompt: string,
  options?: {
    temperature?: number;
    maxOutputTokens?: number;
    image?: GeminiImageInput | null;
    timeoutMs?: number;
  },
): Promise<string> {
  const apiKey = getNvidiaApiKey();
  if (!apiKey) throw new Error("NVIDIA_API_KEY is not set");

  const image = options?.image;
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(nvidiaChatCompletionsUrl(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: image ? nvidiaVisionModel() : nvidiaTextModel(),
        temperature: options?.temperature ?? 0.2,
        max_tokens: options?.maxOutputTokens ?? 384,
        stream: false,
        // Ultra and Super VL reason by default and can spend the whole token
        // budget before the JSON answer. "none" keeps the reply in `content`.
        reasoning_effort: "none",
        messages: [{ role: "user", content: messageContent(prompt, image) }],
      }),
    });

    const payload = await response.json().catch(() => null) as {
      choices?: Array<{ message?: { content?: unknown } }>;
      error?: { message?: string };
    } | null;

    if (!response.ok) {
      const message = payload?.error?.message || `NVIDIA NIM request failed (${response.status})`;
      throw new Error(message);
    }

    const text = textFromChoice(payload);
    if (!text) throw new Error("NVIDIA NIM returned an empty response");
    return text;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`NVIDIA NIM timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
