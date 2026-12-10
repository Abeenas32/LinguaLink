// translation.service.ts
// Translation via NVIDIA's hosted models (OpenAI-compatible chat completions API).
//
// Default model: nvidia/riva-translate-4b-instruct-v2, a dedicated translation model
// (~300ms per call). It is prompted with a language-pair tag such as "en-es" as the
// system message, and only translates to/from English, so non-English pairs
// (e.g. fr -> de) are pivoted through English.
//
// Any general chat model can be used instead via NVIDIA_MODEL; it gets a normal
// instruction prompt (with reasoning turned off for Nemotron models, for speed).
import "dotenv/config";
import { SUPPORTED_LANGUAGES } from "../utils/supportedLanguage";

const NVIDIA_BASE_URL =
  process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1";
const NVIDIA_MODEL =
  process.env.NVIDIA_MODEL || "nvidia/riva-translate-4b-instruct-v2";
const TRANSLATION_TIMEOUT = Number(process.env.TRANSLATION_TIMEOUT_MS) || 10000;

const IS_RIVA = NVIDIA_MODEL.includes("riva-translate");

// Riva-translate language tags, where they differ from our app's language codes
const RIVA_CODES: { [key: string]: string } = { zh: "zh-cn" };
const rivaCode = (lang: string) => RIVA_CODES[lang] || lang;

const getApiKey = (): string | undefined => process.env.NVIDIA_API_KEY;

// Kept for compatibility with app startup: nothing to download, just verify config.
export const preloadTranslationModel = async () => {
  if (!getApiKey()) {
    throw new Error("NVIDIA_API_KEY is not set");
  }
  console.log(`✅ Translation via NVIDIA (${NVIDIA_MODEL}) ready`);
};

type ChatMessage = { role: "system" | "user"; content: string };

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });

// Retries rate-limited (429) and transient 5xx responses with backoff,
// within the caller's overall timeout.
const callModel = async (messages: ChatMessage[], signal: AbortSignal): Promise<string> => {
  const MAX_RETRIES = 3;
  for (let attempt = 0; ; attempt++) {
    try {
      return await callModelOnce(messages, signal);
    } catch (error: any) {
      const retryable = /NVIDIA API (429|500|502|503|504)/.test(error?.message ?? "");
      if (!retryable || attempt >= MAX_RETRIES) throw error;
      await sleep(400 * 2 ** attempt + Math.random() * 200, signal);
    }
  }
};

const callModelOnce = async (messages: ChatMessage[], signal: AbortSignal): Promise<string> => {
  const response = await fetch(`${NVIDIA_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model: NVIDIA_MODEL,
      messages,
      temperature: 0.2,
      top_p: 0.7,
      max_tokens: 1024,
      stream: false,
      // Nemotron models "think" before answering by default, which makes them slow
      ...(NVIDIA_MODEL.includes("nemotron")
        ? { chat_template_kwargs: { enable_thinking: false } }
        : {}),
    }),
    signal,
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`NVIDIA API ${response.status}: ${body.slice(0, 200)}`);
  }

  const data: any = await response.json();
  const content: string | undefined = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Empty response from model");
  }
  return content;
};

// One Riva hop: a pair where one side is English
const rivaTranslate = (text: string, from: string, to: string, signal: AbortSignal) =>
  callModel(
    [
      { role: "system", content: `${rivaCode(from)}-${rivaCode(to)}` },
      { role: "user", content: text },
    ],
    signal
  );

const llmTranslate = (text: string, from: string, to: string, signal: AbortSignal) =>
  callModel(
    [
      {
        role: "system",
        content:
          `You are a translation engine. Translate the user's chat message from ` +
          `${SUPPORTED_LANGUAGES[from]} to ${SUPPORTED_LANGUAGES[to]}. ` +
          "Reply with ONLY the translated text: no quotes, no explanations, no notes. " +
          "Preserve emojis, names, URLs, and the original tone.",
      },
      { role: "user", content: text },
    ],
    signal
  );

export const translateText = async (
  text: string,
  sLanguage: string,
  rLanguage: string
): Promise<{ success: boolean; translatedText: string; error?: string }> => {
  try {
    if (!text || text.trim().length === 0) {
      return { success: false, translatedText: text, error: "Empty text provided" };
    }

    if (sLanguage === rLanguage) {
      return { success: true, translatedText: text };
    }

    if (!isValidLanguage(sLanguage) || !isValidLanguage(rLanguage)) {
      console.error(`Unsupported language ${sLanguage} to ${rLanguage}`);
      return { success: false, translatedText: text, error: "Unsupported language" };
    }

    if (!getApiKey()) {
      return { success: false, translatedText: text, error: "Translation service not ready" };
    }

    console.log(`🌐 Translating ${sLanguage} -> ${rLanguage}...`);

    // One timeout covers the whole translation, including an English pivot
    const signal = AbortSignal.timeout(TRANSLATION_TIMEOUT);
    let translated: string;

    if (!IS_RIVA) {
      translated = await llmTranslate(text, sLanguage, rLanguage, signal);
    } else if (sLanguage === "en" || rLanguage === "en") {
      translated = await rivaTranslate(text, sLanguage, rLanguage, signal);
    } else {
      const english = await rivaTranslate(text, sLanguage, "en", signal);
      translated = await rivaTranslate(english, "en", rLanguage, signal);
    }

    console.log(`✅ Translated: "${translated.substring(0, 30)}..."`);
    return { success: true, translatedText: translated };
  } catch (error: any) {
    console.error("❌ Translation failed:", error?.message);

    let errorMsg = "Translation failed";
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      errorMsg = "Translation timeout";
    } else if (/NVIDIA API (401|403)/.test(error?.message ?? "")) {
      errorMsg = "Invalid NVIDIA API key";
    } else if (/NVIDIA API 429/.test(error?.message ?? "")) {
      errorMsg = "Translation rate limited";
    } else if (/NVIDIA API (404|410)/.test(error?.message ?? "")) {
      errorMsg = "Translation model unavailable";
    }

    // Return original text on error
    return { success: false, translatedText: text, error: errorMsg };
  }
};

// Ready as soon as an API key is configured
export const isTranslationReady = (): boolean => Boolean(getApiKey());

// language validation
export const isValidLanguage = (lang: string): boolean => lang in SUPPORTED_LANGUAGES;
