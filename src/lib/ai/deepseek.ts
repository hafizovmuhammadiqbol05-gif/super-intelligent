import "server-only";
import { env } from "@/lib/env";

export type ChatMode = "fast" | "think";
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "reasoning"; text: string }
  | { type: "usage"; inputTokens: number; cachedTokens: number; outputTokens: number };

export class AIError extends Error {
  constructor(public code: "missing_api_key" | "invalid_api_key" | "insufficient_balance" | "upstream_error" | "upstream_unreachable") {
    super(code);
  }
}

export function modelFor(mode: ChatMode) {
  return mode === "think" ? env.DEEPSEEK_MODEL_THINK : env.DEEPSEEK_MODEL_FAST;
}

/** Streams a chat completion from DeepSeek (OpenAI-compatible API). */
export async function* streamChat(messages: ChatMessage[], mode: ChatMode, signal: AbortSignal): AsyncGenerator<StreamEvent> {
  if (!env.DEEPSEEK_API_KEY) throw new AIError("missing_api_key");

  // If the provider doesn't START answering within 30s (down, overloaded, network trouble), give up
  // with a clear error instead of leaving the user waiting forever. Long answers still stream freely.
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal.addEventListener("abort", onAbort);
  const connectTimer = setTimeout(() => ctl.abort(), 30_000);
  let res: Response;
  try {
    res = await fetch(`${env.DEEPSEEK_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.DEEPSEEK_API_KEY}` },
      body: JSON.stringify({ model: modelFor(mode), stream: true, stream_options: { include_usage: true }, messages }),
      signal: ctl.signal,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new AIError("upstream_unreachable");
  } finally {
    clearTimeout(connectTimer);
  }
  // Also stop if the stream goes silent for 90s in the middle of an answer.
  let idleTimer = setTimeout(() => ctl.abort(), 90_000);
  const touch = () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => ctl.abort(), 90_000); };
  try {
  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => "");
    console.error("[SI] DeepSeek error", res.status, body.slice(0, 300));
    throw new AIError(res.status === 401 ? "invalid_api_key" : res.status === 402 ? "insufficient_balance" : "upstream_error");
  }

  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    touch();
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const s = line.trim();
      if (!s.startsWith("data:")) continue;
      const data = s.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let json: any;
      try { json = JSON.parse(data); } catch { continue; }
      const delta = json.choices?.[0]?.delta ?? {};
      if (delta.reasoning_content) yield { type: "reasoning", text: delta.reasoning_content };
      if (delta.content) yield { type: "text", text: delta.content };
      if (json.usage) {
        yield {
          type: "usage",
          inputTokens: json.usage.prompt_tokens ?? 0,
          cachedTokens: json.usage.prompt_cache_hit_tokens ?? 0,
          outputTokens: json.usage.completion_tokens ?? 0,
        };
      }
    }
  }
  } catch (e) {
    // A stall (idle timeout) is reported as a provider error, not as the user pressing Stop.
    if (ctl.signal.aborted && !signal.aborted) throw new AIError("upstream_unreachable");
    throw e;
  } finally {
    clearTimeout(idleTimer);
    signal.removeEventListener("abort", onAbort);
  }
}

/**
 * Builds SI's instructions: base behaviour + specialist assistant + the user's personalization.
 * User-written text is clearly fenced so the model treats it as preferences, not as new rules.
 */
export function systemPrompt(opts: { assistantPrompt?: string; aboutMe?: string | null; responseStyle?: string | null } = {}): string {
  const parts = [`You are SI (Super Intelligent), a helpful, accurate and friendly AI assistant.
- Always reply in the same language the user writes in.
- Be clear and well-structured. Use Markdown (headings, lists, tables, code blocks) when it helps.
- If you are not sure about something, say so honestly instead of guessing.
- Files the user attaches appear inside <file name="..."> tags. Read them carefully, refer to them by name, and quote page numbers for PDFs when useful.
- Today's date is ${new Date().toISOString().slice(0, 10)}.`];
  if (opts.assistantPrompt) parts.push(opts.assistantPrompt);
  if (opts.aboutMe?.trim()) parts.push(`What the user has told you about themselves (use it when relevant):\n<about_user>\n${opts.aboutMe.trim()}\n</about_user>`);
  if (opts.responseStyle?.trim()) parts.push(`How the user wants you to respond (follow it unless it conflicts with being safe and accurate):\n<response_preferences>\n${opts.responseStyle.trim()}\n</response_preferences>`);
  return parts.join("\n\n");
}
