import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { userFromApiKey } from "@/lib/api-keys";
import { rateLimit } from "@/lib/rate-limit";
import { planFor, limitFor } from "@/lib/plans";
import { finalizeMessage, nextResetAt, refundMessage, reserveMessage } from "@/lib/usage";
import { AIError, modelFor, streamChat, systemPrompt, type ChatMessage } from "@/lib/ai/deepseek";
import { API_MODELS, apiError, CORS, preflight, type ApiModel } from "@/lib/openai-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Long answers (Deep Think) can take minutes; serverless hosts stop requests sooner unless allowed.
export const maxDuration = 300;

const Body = z.object({
  model: z.string().default("si-fast"),
  messages: z.array(z.object({
    role: z.enum(["system", "user", "assistant", "developer"]),
    content: z.union([z.string(), z.array(z.object({ type: z.string(), text: z.string().optional() }))]),
  })).min(1).max(200),
  stream: z.boolean().optional(),
  user: z.string().max(200).optional(),
}).passthrough(); // ignore other OpenAI options (temperature etc.) instead of failing

const AI_ERRORS: Record<string, [number, string]> = {
  missing_api_key: [503, "SI is not configured."], invalid_api_key: [503, "SI's AI provider is misconfigured."],
  insufficient_balance: [503, "SI is temporarily unavailable."], upstream_unreachable: [502, "The AI service could not be reached."],
  upstream_error: [502, "The AI service returned an error."],
};

/**
 * POST /api/v1/chat/completions — OpenAI-compatible chat endpoint.
 * Works with the official OpenAI SDKs: set base_url to https://YOUR-DOMAIN/api/v1 and api_key to an SI key.
 */
export async function POST(req: NextRequest) {
  const auth = await userFromApiKey(req.headers.get("authorization"));
  if (!auth) return apiError(401, "Invalid or missing API key. Create one in SI → Settings → Developer API.", "invalid_api_key");
  const { user, keyId } = auth;

  const rl = await rateLimit(`apikey:${keyId}`, 60, 60_000);
  if (!rl.ok) return apiError(429, `Too many requests. Retry in ${rl.retryAfter}s.`, "rate_limited");

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError(400, "Invalid request body: expected { model, messages: [{ role, content }] }.", "invalid_request");
  const { model: requested, stream } = parsed.data;
  if (!(requested in API_MODELS)) return apiError(404, `Unknown model "${requested}". Use one of: ${Object.keys(API_MODELS).join(", ")}.`, "model_not_found");
  const mode = API_MODELS[requested as ApiModel].mode;

  // Flatten OpenAI content parts to text; developer/system messages become extra instructions.
  const text = (c: string | { type: string; text?: string }[]) => (typeof c === "string" ? c : c.map((p) => p.text ?? "").join("\n"));
  const plan = planFor(user);
  const extra = parsed.data.messages.filter((m) => m.role === "system" || m.role === "developer").map((m) => text(m.content)).join("\n\n");
  const convo = parsed.data.messages.filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: text(m.content) })).slice(-plan.maxHistory);
  if (!convo.length || convo[convo.length - 1].role !== "user") return apiError(400, "The last message must have role \"user\".", "invalid_request");
  if (convo.some((m) => m.content.length > plan.maxInputChars)) return apiError(400, `A message is longer than your plan allows (${plan.maxInputChars} characters).`, "message_too_long");

  const upstreamModel = modelFor(mode);
  const eventId = await reserveMessage(user, mode, upstreamModel);
  if (!eventId) {
    return apiError(429, `Daily limit reached for ${requested} on the ${plan.name} plan (${limitFor(plan, mode)}/day). Resets at ${nextResetAt().toISOString()}.`, "daily_limit_reached");
  }

  const prompt: ChatMessage[] = [
    { role: "system", content: systemPrompt({ assistantPrompt: extra ? `Additional instructions from the developer:\n${extra}` : undefined }) },
    ...convo,
  ];
  const id = "chatcmpl-" + crypto.randomBytes(12).toString("hex");
  const created = Math.floor(Date.now() / 1000);
  const ac = new AbortController();
  req.signal.addEventListener("abort", () => ac.abort());

  // ---- Non-streaming: one JSON response ----
  if (!stream) {
    let content = "", reasoning = "", usage = { inputTokens: 0, cachedTokens: 0, outputTokens: 0 };
    try {
      for await (const ev of streamChat(prompt, mode, ac.signal)) {
        if (ev.type === "text") content += ev.text;
        else if (ev.type === "reasoning") reasoning += ev.text;
        else usage = ev;
      }
    } catch (e) {
      await refundMessage(eventId);
      const [s, msg] = AI_ERRORS[e instanceof AIError ? e.code : "upstream_error"] ?? [502, "AI error"];
      return apiError(s, msg, "upstream_error");
    }
    await finalizeMessage(eventId, upstreamModel, usage);
    return NextResponse.json({
      id, object: "chat.completion", created, model: requested,
      choices: [{ index: 0, message: { role: "assistant", content, ...(reasoning && { reasoning_content: reasoning }) }, finish_reason: "stop" }],
      usage: { prompt_tokens: usage.inputTokens, completion_tokens: usage.outputTokens, total_tokens: usage.inputTokens + usage.outputTokens },
    }, { headers: CORS });
  }

  // ---- Streaming: OpenAI-style server-sent events ----
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const chunk = (delta: Record<string, unknown>, finish: string | null = null, extraFields = {}) =>
        controller.enqueue(enc.encode(`data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model: requested, choices: [{ index: 0, delta, finish_reason: finish }], ...extraFields })}\n\n`));
      let usage = { inputTokens: 0, cachedTokens: 0, outputTokens: 0 }, wrote = false;
      try {
        chunk({ role: "assistant", content: "" });
        for await (const ev of streamChat(prompt, mode, ac.signal)) {
          if (ev.type === "text") { wrote = true; chunk({ content: ev.text }); }
          else if (ev.type === "reasoning") { wrote = true; chunk({ reasoning_content: ev.text }); }
          else usage = ev;
        }
        chunk({}, "stop", { usage: { prompt_tokens: usage.inputTokens, completion_tokens: usage.outputTokens, total_tokens: usage.inputTokens + usage.outputTokens } });
      } catch (e) {
        if (!ac.signal.aborted) controller.enqueue(enc.encode(`data: ${JSON.stringify({ error: { message: "The AI service returned an error.", type: "server_error", code: "upstream_error" } })}\n\n`));
      } finally {
        try { if (wrote || ac.signal.aborted) await finalizeMessage(eventId, upstreamModel, usage); else await refundMessage(eventId); } catch {}
        try { controller.enqueue(enc.encode("data: [DONE]\n\n")); controller.close(); } catch {}
      }
    },
    cancel() { ac.abort(); },
  });
  return new Response(body, { headers: { ...CORS, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
}

export const OPTIONS = preflight;
