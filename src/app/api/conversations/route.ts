import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getUserId } from "@/lib/session";
import { deleteUploadedImages } from "@/lib/db/cleanup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List the current user's conversations, newest first. */
export async function GET() {
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ conversations: [] });
  const db = await getDb();
  const { conversations } = schema;
  const rows = await db
    .select({ id: conversations.id, title: conversations.title, updatedAt: conversations.updatedAt })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(500);
  return NextResponse.json({ conversations: rows });
}

/** Delete all of the current user's conversations. */
export async function DELETE() {
  const userId = await getUserId();
  if (userId) {
    const db = await getDb();
    const ids = (await db.select({ id: schema.conversations.id }).from(schema.conversations).where(eq(schema.conversations.userId, userId))).map((c) => c.id);
    await deleteUploadedImages(db, ids);
    await db.delete(schema.conversations).where(eq(schema.conversations.userId, userId));
  }
  return NextResponse.json({ ok: true });
}
