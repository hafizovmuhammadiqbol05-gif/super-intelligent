import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getOrCreateUser } from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { env } from "@/lib/env";
import { planFor, limitFor, MAX_FILES_PER_MESSAGE } from "@/lib/plans";
import { ASSISTANT_IDS, assistantById } from "@/lib/assistants";
import { fileBlock } from "@/lib/files";
import { inArray, isNull } from "drizzle-orm";
import { finalizeMessage, nextResetAt, refundMessage, reserveMessage } from "@/lib/usage";
import { ASPECTS, createImage, ImageAIError, imagesConfigured } from "@/lib/ai/gemini";
import { searchConfigured, sourcesBlock, webSearch as runWebSearch, type Source } from "@/lib/ai/search";
import { AIError, modelFor, streamChat, systemPrompt, type ChatMessage } from "@/lib/ai/deepseek";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Long answers (Deep Think) can take minutes; serverless hosts stop requests sooner unless allowed.
export const maxDuration = 300;

const Body = z.object({
  conversationId: z.string().uuid().optional(),
  content: z.string().trim().min(1).max(32_000).optional(),
  mode: z.enum(["fast", "think", "image"]).default("fast"),
  aspect: z.enum(ASPECTS).optional(), // image mode: picture shape
  webSearch: z.boolean().optional(),  // search the web before answering
  regenerate: z.boolean().optional(),
  attachmentIds: z.array(z.string().uuid()).max(MAX_FILES_PER_MESSAGE).optional(),
  assistant: z.enum(ASSISTANT_IDS).optional(), // only used when starting a new conversation
});

const err = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, ...extra }, { status });

export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return err(400, "bad_request");
  const { conversationId, content, mode, regenerate, attachmentIds = [], assistant, aspect } = parsed.data;
  const webSearch = parsed.data.webSearch && mode !== "image";
  if (mode === "image" && !imagesConfigured()) return err(503, "images_not_configured");
  if (webSearch && !searchConfigured()) return err(503, "search_not_configured");
  if (!regenerate && !content) return err(400, "bad_request");

  const user = await getOrCreateUser();
  const userId = user.id;
  const plan = planFor(user);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  for (const key of [`u:${userId}`, `ip:${ip}`]) {
    const rl = await rateLimit(key, env.RATE_LIMIT_PER_MIN);
    if (!rl.ok) return err(429, "rate_limited", { retryAfter: rl.retryAfter });
  }
  if (content && content.length > plan.maxInputChars) return err(400, "message_too_long", { max: plan.maxInputChars });

  const db = await getDb();
  const { conversations, messages } = schema;

  // Attached files must belong to this user and not be used already.
  if (attachmentIds.length) {
    const owned = await db.select({ id: schema.attachments.id }).from(schema.attachments)
      .where(and(inArray(schema.attachments.id, attachmentIds), eq(schema.attachments.userId, userId), isNull(schema.attachments.messageId)));
    if (owned.length !== new Set(attachmentIds).size) return err(400, "bad_attachment");
  }

  // Check ownership of an existing conversation before spending anything.
  let conv: { id: string; title: string; assistant: string } | undefined;
  if (conversationId) {
    [conv] = await db
      .select({ id: conversations.id, title: conversations.title, assistant: conversations.assistant })
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
      .limit(1);
    if (!conv) return err(404, "not_found");
  } else if (regenerate) return err(400, "bad_request");

  // Daily plan limit. The message is counted now, so Stop can't be used to dodge it.
  const model = mode === "image" ? env.GEMINI_IMAGE_MODEL : modelFor(mode);
  const eventId = await reserveMessage(user, mode, model);
  if (!eventId) {
    return err(429, "limit_reached", { mode, limit: limitFor(plan, mode), plan: plan.id, resetsAt: nextResetAt().toISOString() });
  }
  // Web search has its own daily allowance, checked before anything is saved.
  let searchEventId: string | null = null;
  if (webSearch) {
    searchEventId = await reserveMessage(user, "search", "tavily");
    if (!searchEventId) {
      await refundMessage(eventId);
      return err(429, "limit_reached", { mode: "search", limit: limitFor(plan, "search"), plan: plan.id, resetsAt: nextResetAt().toISOString() });
    }
  }

  if (!conv) {
    const title = content!.replace(/\s+/g, " ").slice(0, 80);
    [conv] = await db.insert(conversations).values({ userId, title, assistant: assistant ?? "general" })
      .returning({ id: conversations.id, title: conversations.title, assistant: conversations.assistant });
  }
  const convId = conv.id;

  if (regenerate) {
    const [last] = await db.select().from(messages).where(eq(messages.conversationId, convId)).orderBy(desc(messages.createdAt)).limit(1);
    if (last?.role === "assistant") await db.delete(messages).where(eq(messages.id, last.id));
  } else {
    const [msg] = await db.insert(messages).values({ conversationId: convId, role: "user", content: content! }).returning({ id: messages.id });
    if (attachmentIds.length) {
      await db.update(schema.attachments).set({ messageId: msg.id })
        .where(and(inArray(schema.attachments.id, attachmentIds), eq(schema.attachments.userId, userId)));
    }
  }

  // ---- 🎨 Image mode: create a picture instead of a text answer ----
  if (mode === "image") {
    const [lastUser] = await db.select({ content: messages.content }).from(messages)
      .where(and(eq(messages.conversationId, convId), eq(messages.role, "user"))).orderBy(desc(messages.createdAt)).limit(1);
    const prompt = (content ?? lastUser?.content ?? "").slice(0, 4000);
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (o: unknown) => { try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(o)}\n\n`)); } catch {} };
        send({ t: "meta", conversationId: convId, title: conv!.title, assistant: conv!.assistant });
        try {
          const out = await createImage(prompt, aspect ?? "1:1");
          await finalizeMessage(eventId, out.model, out.usage);
          const [img] = await db.insert(schema.images).values({ userId, kind: "generated", mime: out.mime, data: out.data, prompt }).returning({ id: schema.images.id });
          const alt = prompt.replace(/[\[\]\n]/g, " ").slice(0, 120);
          const text = `![${alt}](/api/images/${img.id})${out.caption ? `\n\n${out.caption}` : ""}`;
          const [msg] = await db.insert(messages).values({ conversationId: convId, role: "assistant", content: text, model: out.model }).returning({ id: messages.id });
          await db.update(schema.images).set({ messageId: msg.id }).where(eq(schema.images.id, img.id));
          await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, convId));
          send({ t: "text", d: text });
        } catch (e) {
          await refundMessage(eventId);
          if (!(e instanceof ImageAIError)) console.error("[SI images] generation failed", e);
          send({ t: "error", d: e instanceof ImageAIError ? e.code : "image_failed" });
        }
        send({ t: "done" });
        try { controller.close(); } catch {}
      },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
  }

  // History comes from the database, never from the client. Longer memory on higher plans.
  const rows = (
    await db.select({ id: messages.id, role: messages.role, content: messages.content }).from(messages)
      .where(eq(messages.conversationId, convId)).orderBy(desc(messages.createdAt)).limit(plan.maxHistory)
  ).reverse();
  if (!rows.length || rows[rows.length - 1].role !== "user") return err(400, "bad_request");

  // Put attached files' text in front of the message they were sent with.
  const files = await db.select({ messageId: schema.attachments.messageId, name: schema.attachments.name, text: schema.attachments.text, truncated: schema.attachments.truncated })
    .from(schema.attachments).where(inArray(schema.attachments.messageId, rows.map((r) => r.id)));
  const history: ChatMessage[] = rows.map((r) => {
    const own = files.filter((f) => f.messageId === r.id);
    return { role: r.role as "user" | "assistant", content: own.length ? own.map((f) => fileBlock(f.name, f.text, f.truncated)).join("\n\n") + "\n\n" + r.content : r.content };
  });

  const prompt: ChatMessage[] = [
    { role: "system", content: systemPrompt({ assistantPrompt: assistantById(conv.assistant).prompt, aboutMe: user.aboutMe, responseStyle: user.responseStyle }) },
    ...history,
  ];
  const upstream = new AbortController();
  req.signal.addEventListener("abort", () => upstream.abort());

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)); } catch { /* client gone */ }
      };
      send({ t: "meta", conversationId: convId, title: conv!.title, assistant: conv!.assistant });

      // 🌐 Search first, then put the results in front of the user's latest message.
      let sources: Source[] = [];
      if (webSearch && searchEventId) {
        send({ t: "searching" });
        const last = prompt[prompt.length - 1];
        try {
          sources = await runWebSearch(rows[rows.length - 1].content);
          if (sources.length) prompt[prompt.length - 1] = { ...last, content: sourcesBlock(sources) + last.content };
          send({ t: "sources", d: sources.map(({ title, url }) => ({ title, url })) });
        } catch {
          await refundMessage(searchEventId);
          send({ t: "search_failed" }); // answer anyway, without the web
        }
      }

      let text = "";
      let reasoning = "";
      let usage = { inputTokens: 0, cachedTokens: 0, outputTokens: 0 };
      try {
        for await (const ev of streamChat(prompt, mode, upstream.signal)) {
          if (ev.type === "text") { text += ev.text; send({ t: "text", d: ev.text }); }
          else if (ev.type === "reasoning") { reasoning += ev.text; send({ t: "think", d: ev.text }); }
          else usage = ev;
        }
      } catch (e) {
        if (!upstream.signal.aborted) {
          const code = e instanceof AIError ? e.code : "upstream_error";
          if (!(e instanceof AIError)) console.error("[SI] stream error", e);
          send({ t: "error", d: code });
        }
      } finally {
        try {
          if (text) {
            await db.insert(messages).values({
              conversationId: convId, role: "assistant", content: text, reasoning: reasoning || null, model,
              sources: sources.length ? JSON.stringify(sources.map(({ title, url }) => ({ title, url }))) : null,
            });
          }
          await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, convId));
          // If the AI failed before writing anything, don't charge the user's daily quota.
          if (!text && !reasoning && !upstream.signal.aborted) {
            await refundMessage(eventId);
            if (searchEventId && sources.length) await refundMessage(searchEventId);
          } else await finalizeMessage(eventId, model, usage);
        } catch (e) { console.error("[SI] failed to save reply", e); }
        send({ t: "done" });
        try { controller.close(); } catch {}
      }
    },
    cancel() { upstream.abort(); },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
