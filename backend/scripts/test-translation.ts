// Live smoke test for the NVIDIA translation service.
// Calls the real API, so it needs NVIDIA_API_KEY in backend/.env.
// Run with: npm run test:translation
import { translateText, isTranslationReady } from "../src/services/translation.service";

type Case = { name: string; text: string; from: string; to: string; expectSuccess: boolean };

const cases: Case[] = [
  // English -> every supported language
  ...["es", "fr", "de", "ar", "pt", "ko", "ja", "ru", "zh"].map((to) => ({
    name: `en -> ${to}`,
    text: "Hey! Are we still meeting tomorrow at 5pm? 😊",
    from: "en",
    to,
    expectSuccess: true,
  })),
  // Other languages -> English
  { name: "es -> en", text: "¿Dónde está la biblioteca?", from: "es", to: "en", expectSuccess: true },
  { name: "ja -> en", text: "明日は雨が降るそうです。", from: "ja", to: "en", expectSuccess: true },
  { name: "zh -> en", text: "我今天很忙，晚点聊。", from: "zh", to: "en", expectSuccess: true },
  // Non-English pairs (pivot through English)
  { name: "fr -> de (pivot)", text: "Bonjour, je m'appelle Marie.", from: "fr", to: "de", expectSuccess: true },
  { name: "es -> zh (pivot)", text: "Hola amigo, ¿qué tal?", from: "es", to: "zh", expectSuccess: true },
  // URLs and names are kept
  { name: "url + name kept", text: "Check https://example.com and call Ram at 9pm", from: "en", to: "es", expectSuccess: true },
  // Edge cases (no API call)
  { name: "same language", text: "hello", from: "en", to: "en", expectSuccess: true },
  { name: "empty text", text: "   ", from: "en", to: "es", expectSuccess: false },
  { name: "unsupported language", text: "hi", from: "en", to: "xx", expectSuccess: false },
];

(async () => {
  if (!isTranslationReady()) {
    console.error("NVIDIA_API_KEY is not set in backend/.env");
    process.exit(1);
  }

  let failed = 0;
  for (const c of cases) {
    const t0 = Date.now();
    const res = await translateText(c.text, c.from, c.to);
    const ms = Date.now() - t0;
    const pass = res.success === c.expectSuccess;
    if (!pass) failed++;
    console.log(
      `${pass ? "PASS" : "FAIL"}  ${c.name.padEnd(22)} ${String(ms).padStart(5)}ms  ${JSON.stringify(res.translatedText)}${res.error ? `  (${res.error})` : ""}`
    );
  }

  // Group-chat fan-out: one message translated for 9 receivers at once
  const langs = ["es", "fr", "de", "ar", "pt", "ko", "ja", "ru", "zh"];
  const t0 = Date.now();
  const results = await Promise.all(langs.map((l) => translateText("Good morning everyone", "en", l)));
  const ok = results.filter((r) => r.success).length;
  if (ok !== langs.length) failed++;
  console.log(`${ok === langs.length ? "PASS" : "FAIL"}  parallel x9 fan-out      ${String(Date.now() - t0).padStart(5)}ms  ${ok}/9 succeeded`);

  console.log(failed ? `\n${failed} test(s) failed` : "\nAll translation tests passed");
  process.exit(failed ? 1 : 0);
})();
