import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getUserId } from "@/lib/session";
import { deleteUploadedImages } from "@/lib/db/cleanup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const Id = z.string().uuid();

async function owned(id: string) {
  const userId = await getUserId();
  if (!userId || !Id.safeParse(id).success) return null;
  const db = await getDb();
  const { conversations } = schema;
  const [c] = await db.select().from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId))).limit(1);
  return c ? { db, conv: c } : null;
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const o = await owned((await params).id);
  if (!o) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { messages, attachments } = schema;
  const rows = await o.db
    .select({ id: messages.id, role: messages.role, content: messages.content, reasoning: messages.reasoning, sources: messages.sources })
    .from(messages).where(eq(messages.conversationId, o.conv.id)).orderBy(asc(messages.createdAt));
  const files = rows.length
    ? await o.db.select({ messageId: attachments.messageId, id: attachments.id, name: attachments.name, size: attachments.size, truncated: attachments.truncated, imageId: attachments.imageId })
      .from(attachments).where(inArray(attachments.messageId, rows.map((r) => r.id)))
    : [];
  return NextResponse.json({
    conversation: { id: o.conv.id, title: o.conv.title, assistant: o.conv.assistant },
    messages: rows.map((r) => ({ ...r, sources: r.sources ? JSON.parse(r.sources) : undefined, files: files.filter((f) => f.messageId === r.id).map(({ messageId, ...f }) => f) })),
  });
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const o = await owned((await params).id);
  if (!o) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const body = z.object({ title: z.string().trim().min(1).max(120) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  await o.db.update(schema.conversations).set({ title: body.data.title }).where(eq(schema.conversations.id, o.conv.id));
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const o = await owned((await params).id);
  if (o) {
    await deleteUploadedImages(o.db, [o.conv.id]);
    await o.db.delete(schema.conversations).where(eq(schema.conversations.id, o.conv.id));
  }
  return NextResponse.json({ ok: true });
}
