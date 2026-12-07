import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { fail, limit, parseBody } from "@/lib/api";
import { getUser } from "@/lib/session";
import { createApiKey, MAX_KEYS_PER_USER } from "@/lib/api-keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** List my API keys (never the secret itself). */
export async function GET() {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const db = await getDb();
  const k = schema.apiKeys;
  const keys = await db.select({ id: k.id, name: k.name, prefix: k.prefix, lastUsedAt: k.lastUsedAt, createdAt: k.createdAt })
    .from(k).where(and(eq(k.userId, user.id), isNull(k.revokedAt))).orderBy(desc(k.createdAt));
  return NextResponse.json({ keys });
}

/** Create a key. The full key is returned only in this response. */
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const limited = await limit([[`apikey-create:${user.id}`, 10, 3_600_000]]);
  if (limited) return limited;
  const body = await parseBody(req, z.object({ name: z.string().trim().min(1).max(60) }));
  if (body instanceof NextResponse) return body;
  const db = await getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.userId, user.id), isNull(schema.apiKeys.revokedAt)));
  if (Number(n) >= MAX_KEYS_PER_USER) return fail(400, "too_many_keys");
  return NextResponse.json(await createApiKey(user.id, body.name));
}

/** Revoke a key immediately. */
export async function DELETE(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const body = await parseBody(req, z.object({ id: z.string().uuid() }));
  if (body instanceof NextResponse) return body;
  const db = await getDb();
  await db.update(schema.apiKeys).set({ revokedAt: new Date() })
    .where(and(eq(schema.apiKeys.id, body.id), eq(schema.apiKeys.userId, user.id)));
  return NextResponse.json({ ok: true });
}
