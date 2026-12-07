import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { PLANS, type PlanId } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Business dashboard numbers: usage, costs, users and revenue potential. */
export async function GET(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const days = Math.min(90, Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 30));
  const since = new Date(Date.now() - days * 864e5);
  const db = await getDb();
  const { users, usageEvents } = schema;
  const n = (v: unknown) => Number(v ?? 0);

  const [totals] = await db.select({
    messages: sql<number>`count(*)`,
    thinkMessages: sql<number>`count(*) filter (where ${usageEvents.mode} = 'think')`,
    activeUsers: sql<number>`count(distinct ${usageEvents.userId})`,
    inputTokens: sql<number>`coalesce(sum(${usageEvents.inputTokens}), 0)`,
    outputTokens: sql<number>`coalesce(sum(${usageEvents.outputTokens}), 0)`,
    costMicros: sql<number>`coalesce(sum(${usageEvents.costMicros}), 0)`,
  }).from(usageEvents).where(gte(usageEvents.createdAt, since));

  const [people] = await db.select({
    accounts: sql<number>`count(*) filter (where not ${users.isAnonymous})`,
    guests: sql<number>`count(*) filter (where ${users.isAnonymous})`,
    newAccounts: sql<number>`count(*) filter (where not ${users.isAnonymous} and ${users.createdAt} >= ${since})`,
  }).from(users);

  const byPlanRows = await db.select({ plan: users.plan, count: sql<number>`count(*)` })
    .from(users).where(eq(users.isAnonymous, false)).groupBy(users.plan);
  const byPlan = Object.fromEntries(byPlanRows.map((r) => [r.plan, n(r.count)]));
  // Personal plans are counted per user; teams are counted per paid seat (members of a team aren't billed individually).
  const personalMrr = Object.entries(byPlan).filter(([p]) => p !== "team").reduce((s, [p, c]) => s + (PLANS[p as PlanId]?.priceUsd ?? 0) * c, 0);
  const [teams] = await db.select({ seats: sql<number>`coalesce(sum(${schema.workspaces.seats}), 0)`, count: sql<number>`count(*)` })
    .from(schema.workspaces).where(eq(schema.workspaces.status, "active"));
  const mrrUsd = personalMrr + n(teams.seats) * PLANS.team.priceUsd;

  const daily = await db.select({
    day: sql<string>`to_char(date_trunc('day', ${usageEvents.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`,
    messages: sql<number>`count(*)`,
    activeUsers: sql<number>`count(distinct ${usageEvents.userId})`,
    costMicros: sql<number>`coalesce(sum(${usageEvents.costMicros}), 0)`,
  }).from(usageEvents).where(gte(usageEvents.createdAt, since))
    .groupBy(sql`1`).orderBy(sql`1`);

  const topUsers = await db.select({
    id: users.id, email: users.email, name: users.name, plan: users.plan, isAnonymous: users.isAnonymous,
    messages: sql<number>`count(*)`,
    costMicros: sql<number>`coalesce(sum(${usageEvents.costMicros}), 0)`,
  }).from(usageEvents).innerJoin(users, eq(usageEvents.userId, users.id))
    .where(and(gte(usageEvents.createdAt, since)))
    .groupBy(users.id).orderBy(desc(sql`coalesce(sum(${usageEvents.costMicros}), 0)`)).limit(10);

  return NextResponse.json({
    days,
    totals: {
      messages: n(totals.messages), thinkMessages: n(totals.thinkMessages), activeUsers: n(totals.activeUsers),
      inputTokens: n(totals.inputTokens), outputTokens: n(totals.outputTokens), costUsd: n(totals.costMicros) / 1e6,
      accounts: n(people.accounts), guests: n(people.guests), newAccounts: n(people.newAccounts),
      mrrUsd, activeTeams: n(teams.count), teamSeats: n(teams.seats),
    },
    byPlan,
    daily: daily.map((d) => ({ day: d.day, messages: n(d.messages), activeUsers: n(d.activeUsers), costUsd: n(d.costMicros) / 1e6 })),
    topUsers: topUsers.map((u) => ({ ...u, messages: n(u.messages), costUsd: n(u.costMicros) / 1e6, costMicros: undefined })),
  });
}
