import { generateGeminiText, isGeminiConfigured, type GeminiImageInput } from "./gemini.ts";
import {
  generateNvidiaText,
  getNvidiaApiKey,
  isNvidiaConfigured,
  nvidiaTextModel,
  nvidiaVisionModel,
} from "./nvidia.ts";

export type ModelBackedSource = "nvidia" | "gemini";

export type AiStatus = {
  /** Which provider the next model call will try first. */
  provider: ModelBackedSource | "rules";
  nvidiaConfigured: boolean;
  geminiConfigured: boolean;
  textModel: string | null;
  visionModel: string | null;
};

/** Public status for /api/ai/status. Never includes key material. */
export function getAiStatus(): AiStatus {
  const nvidia = isNvidiaConfigured();
  const gemini = isGeminiConfigured();
  if (nvidia) {
    return {
      provider: "nvidia",
      nvidiaConfigured: true,
      geminiConfigured: gemini,
      textModel: nvidiaTextModel(),
      visionModel: nvidiaVisionModel(),
    };
  }
  if (gemini) {
    return {
      provider: "gemini",
      nvidiaConfigured: false,
      geminiConfigured: true,
      textModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
      visionModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    };
  }
  return {
    provider: "rules",
    nvidiaConfigured: false,
    geminiConfigured: false,
    textModel: null,
    visionModel: null,
  };
}

export function isModelProviderConfigured(): boolean {
  return isNvidiaConfigured() || isGeminiConfigured();
}

export type ProviderEnvSnapshot = {
  NVIDIA_API_KEY: string | undefined;
  GEMINI_API_KEY: string | undefined;
  GOOGLE_API_KEY: string | undefined;
  GOOGLE_GENERATIVE_AI_API_KEY: string | undefined;
};

export function snapshotProviderEnv(): ProviderEnvSnapshot {
  return {
    NVIDIA_API_KEY: process.env.NVIDIA_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GOOGLE_API_KEY: process.env.GOOGLE_API_KEY,
    GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  };
}

export function clearProviderEnv(): void {
  delete process.env.NVIDIA_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
}

export function restoreProviderEnv(saved: ProviderEnvSnapshot): void {
  const keys: Array<keyof ProviderEnvSnapshot> = [
    "NVIDIA_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "GOOGLE_GENERATIVE_AI_API_KEY",
  ];
  for (const key of keys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
}

const TOTAL_BUDGET_MS = 22_000;

/**
 * Try NVIDIA NIM when NVIDIA_API_KEY is set, then Gemini, then the caller
 * uses local rules. Keys stay on the server. A failure never changes
 * price-fairness labels or expiry decisions; callers keep those in TypeScript.
 */
export async function generateAssistantText(
  prompt: string,
  options?: {
    temperature?: number;
    maxOutputTokens?: number;
    image?: GeminiImageInput | null;
    geminiModel?: string;
  },
): Promise<{ text: string; provider: ModelBackedSource } | null> {
  const started = Date.now();
  if (getNvidiaApiKey()) {
    try {
      const text = await generateNvidiaText(prompt, {
        temperature: options?.temperature,
        maxOutputTokens: options?.maxOutputTokens,
        image: options?.image,
        timeoutMs: 12_000,
      });
      if (text.trim()) return { text, provider: "nvidia" };
    } catch (error) {
      console.warn("NVIDIA NIM failed; trying the next provider:", error instanceof Error ? error.message : error);
    }
  }

  if (isGeminiConfigured()) {
    const remaining = TOTAL_BUDGET_MS - (Date.now() - started);
    if (remaining < 1_500) return null;
    try {
      const text = await generateGeminiText(prompt, {
        temperature: options?.temperature,
        maxOutputTokens: options?.maxOutputTokens,
        image: options?.image,
        json: true,
        model: options?.geminiModel,
      });
      if (text?.trim()) return { text, provider: "gemini" };
    } catch (error) {
      console.warn("Gemini failed; using local rules:", error instanceof Error ? error.message : error);
    }
  }

  return null;
}
