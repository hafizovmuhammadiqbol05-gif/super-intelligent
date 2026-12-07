import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Search registered users (by email or name) with their last-30-day usage. */
export async function GET(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const db = await getDb();
  const { users, usageEvents } = schema;
  const since = new Date(Date.now() - 30 * 864e5);
  const like = `%${q.replace(/[%_\\]/g, (c) => "\\" + c)}%`;

  const rows = await db.select({
    id: users.id, email: users.email, name: users.name, plan: users.plan, createdAt: users.createdAt,
    emailVerified: sql<boolean>`${users.emailVerifiedAt} is not null`,
    messages30d: sql<number>`(select count(*) from ${usageEvents} where ${usageEvents.userId} = ${users.id} and ${usageEvents.createdAt} >= ${since})`,
    cost30dMicros: sql<number>`(select coalesce(sum(${usageEvents.costMicros}), 0) from ${usageEvents} where ${usageEvents.userId} = ${users.id} and ${usageEvents.createdAt} >= ${since})`,
  }).from(users)
    .where(and(eq(users.isAnonymous, false), q ? or(ilike(users.email, like), ilike(users.name, like)) : undefined))
    .orderBy(desc(users.createdAt)).limit(50);

  return NextResponse.json({
    users: rows.map((r) => ({ ...r, messages30d: Number(r.messages30d), cost30dUsd: Number(r.cost30dMicros) / 1e6, cost30dMicros: undefined })),
  });
}
