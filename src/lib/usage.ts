import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { limitFor, planFor, type Plan, type UsageMode } from "@/lib/plans";
import { costMicros } from "@/lib/pricing";

const MODES: UsageMode[] = ["fast", "think", "vision", "image", "search"];
const zero = (): Record<UsageMode, number> => ({ fast: 0, think: 0, vision: 0, image: 0, search: 0 });

/** Limits reset every day at 00:00 UTC — the same moment for everyone worldwide. */
export function startOfUtcDay(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
export const nextResetAt = () => new Date(startOfUtcDay().getTime() + 864e5);

export async function usedToday(userId: string): Promise<Record<UsageMode, number>> {
  const db = await getDb();
  const rows = await db
    .select({ mode: schema.usageEvents.mode, n: sql<number>`count(*)::int` })
    .from(schema.usageEvents)
    .where(and(eq(schema.usageEvents.userId, userId), gte(schema.usageEvents.createdAt, startOfUtcDay())))
    .groupBy(schema.usageEvents.mode);
  const out = zero();
  for (const r of rows) if (MODES.includes(r.mode as UsageMode)) out[r.mode as UsageMode] = Number(r.n);
  return out;
}

export type UsageSummary = {
  plan: Plan;
  used: Record<UsageMode, number>;
  limits: Record<UsageMode, number>;
  resetsAt: string;
};

export async function usageSummary(user: User | null): Promise<UsageSummary> {
  const plan = planFor(user);
  return {
    plan,
    used: user ? await usedToday(user.id) : zero(),
    limits: { fast: plan.fastPerDay, think: plan.thinkPerDay, vision: plan.visionPerDay, image: plan.imagesPerDay, search: plan.searchPerDay },
    resetsAt: nextResetAt().toISOString(),
  };
}

/**
 * Checks the daily limit and, if allowed, records the action immediately (before the AI runs).
 * Counting up front means pressing Stop can't be used to get around the limit.
 * Returns the usage-event id to finalize later, or null when the limit is reached.
 */
export async function reserveMessage(user: User, mode: UsageMode, model: string): Promise<string | null> {
  const plan = planFor(user);
  const used = await usedToday(user.id);
  if (used[mode] >= limitFor(plan, mode)) return null;
  const db = await getDb();
  const [ev] = await db.insert(schema.usageEvents).values({ userId: user.id, model, mode }).returning({ id: schema.usageEvents.id });
  return ev.id;
}

/** Gives a reserved action back (the AI failed before doing anything). */
export async function refundMessage(eventId: string) {
  const db = await getDb();
  await db.delete(schema.usageEvents).where(eq(schema.usageEvents.id, eventId));
}

/** Stores the real token counts and cost once the reply has finished. */
export async function finalizeMessage(eventId: string, model: string, u: { inputTokens: number; cachedTokens?: number; outputTokens: number }) {
  const db = await getDb();
  const cached = u.cachedTokens ?? 0;
  await db.update(schema.usageEvents)
    .set({ inputTokens: u.inputTokens, cachedTokens: cached, outputTokens: u.outputTokens, costMicros: costMicros(model, u.inputTokens, cached, u.outputTokens) })
    .where(eq(schema.usageEvents.id, eventId));
}
