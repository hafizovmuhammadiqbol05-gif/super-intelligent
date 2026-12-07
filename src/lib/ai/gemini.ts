import "server-only";
import { env } from "@/lib/env";

/**
 * Google Gemini adapter: understands photos (vision) and creates images.
 * Docs: https://ai.google.dev/gemini-api/docs  — model names are configurable in .env.
 */
export class ImageAIError extends Error {
  constructor(public code: "images_not_configured" | "image_blocked" | "image_provider_error" | "image_failed") { super(code); }
}
export const imagesConfigured = () => Boolean(env.GEMINI_API_KEY);

type Usage = { inputTokens: number; outputTokens: number };
type Part = { text?: string; inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } };

async function generate(model: string, parts: Part[], generationConfig?: Record<string, unknown>) {
  if (!imagesConfigured()) throw new ImageAIError("images_not_configured");
  const res = await fetch(`${env.GEMINI_BASE_URL}/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: "user", parts }], ...(generationConfig && { generationConfig }) }),
    signal: AbortSignal.timeout(90_000),
  }).catch(() => null);
  if (!res) throw new ImageAIError("image_provider_error");
  if (!res.ok) {
    console.error(`[SI images] Gemini ${model} → ${res.status}`, (await res.text()).slice(0, 400));
    throw new ImageAIError("image_provider_error");
  }
  const json: any = await res.json();
  const cand = json.candidates?.[0];
  if (!cand || json.promptFeedback?.blockReason || ["SAFETY", "PROHIBITED_CONTENT", "IMAGE_SAFETY"].includes(cand.finishReason)) {
    throw new ImageAIError("image_blocked");
  }
  const usage: Usage = {
    inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: (json.usageMetadata?.candidatesTokenCount ?? 0) + (json.usageMetadata?.thoughtsTokenCount ?? 0),
  };
  return { parts: (cand.content?.parts ?? []) as Part[], usage };
}

const VISION_PROMPT = `You are the eyes of an AI assistant that cannot see images. Describe this image so the assistant can answer ANY question about it later.
1. Start with one sentence saying what the image is (photo, screenshot, document, chart, handwriting, meme…).
2. Transcribe ALL visible text exactly, keeping its structure (tables as Markdown tables, math as LaTeX, code as code).
3. Describe important visual details: objects, people (no identification of real persons), colors, layout, numbers in charts, diagrams.
Be thorough but do not invent anything you cannot see. Write in the same language as the text in the image, or English if there is none.`;

/** Returns a detailed description + transcription of a photo. */
export async function describeImage(data: Buffer, mime: string) {
  const { parts, usage } = await generate(env.GEMINI_VISION_MODEL, [
    { inline_data: { mime_type: mime, data: data.toString("base64") } },
    { text: VISION_PROMPT },
  ]);
  const text = parts.map((p) => p.text ?? "").join("").trim();
  if (!text) throw new ImageAIError("image_failed");
  return { text, usage, model: env.GEMINI_VISION_MODEL };
}

export const ASPECTS = ["1:1", "16:9", "9:16", "4:3", "3:4"] as const;
export type Aspect = (typeof ASPECTS)[number];

/** Creates an image from a description. Returns the image bytes plus any caption the model wrote. */
export async function createImage(prompt: string, aspect: Aspect = "1:1") {
  const { parts, usage } = await generate(env.GEMINI_IMAGE_MODEL, [{ text: prompt }], {
    responseModalities: ["TEXT", "IMAGE"],
    imageConfig: { aspectRatio: aspect },
  });
  const img = parts.map((p) => p.inlineData ?? (p.inline_data && { mimeType: p.inline_data.mime_type, data: p.inline_data.data })).find(Boolean);
  if (!img) throw new ImageAIError("image_failed");
  const caption = parts.map((p) => p.text ?? "").join("").trim();
  return { data: Buffer.from(img.data, "base64"), mime: img.mimeType || "image/png", caption, usage, model: env.GEMINI_IMAGE_MODEL };
}
