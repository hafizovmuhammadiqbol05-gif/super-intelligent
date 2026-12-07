import "server-only";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { Subscription } from "@/lib/db/schema";
import { PLAN_RANK } from "@/lib/plans";
import * as ls from "./lemonsqueezy";

/**
 * Provider-neutral billing layer. The rest of the app only talks to this file,
 * so switching from Lemon Squeezy to Paddle later means writing one new adapter.
 */
export const provider = ls;
export const PROVIDER_NAME = "lemonsqueezy";

/** Statuses that still give access. "cancelled" keeps access until the paid period ends. */
const PAYING = ["on_trial", "active", "past_due"];

export function grantsAccess(s: Pick<Subscription, "status" | "endsAt">, now = new Date()) {
  if (PAYING.includes(s.status)) return true;
  return s.status === "cancelled" && !!s.endsAt && s.endsAt > now;
}

/**
 * Recalculates a user's plan: the best of their personal subscription
 * and the Team plan from any active workspace they belong to.
 */
export async function syncUserPlan(userId: string) {
  const db = await getDb();
  const personal = await db.select().from(schema.subscriptions)
    .where(and(eq(schema.subscriptions.userId, userId), isNull(schema.subscriptions.workspaceId)));
  const candidates = personal.filter((s) => grantsAccess(s)).map((s) => s.plan);
  const [team] = await db.select({ id: schema.workspaces.id }).from(schema.workspaceMembers)
    .innerJoin(schema.workspaces, eq(schema.workspaceMembers.workspaceId, schema.workspaces.id))
    .where(and(eq(schema.workspaceMembers.userId, userId), eq(schema.workspaces.status, "active"))).limit(1);
  if (team) candidates.push("team");
  const plan = candidates.sort((a, b) => (PLAN_RANK[b] ?? 0) - (PLAN_RANK[a] ?? 0))[0] ?? "free";
  await db.update(schema.users).set({ plan }).where(eq(schema.users.id, userId));
  return plan;
}

/** Re-syncs every member of a workspace (after payment changes, joins and removals). */
export async function syncWorkspaceMembers(workspaceId: string) {
  const db = await getDb();
  const members = await db.select({ userId: schema.workspaceMembers.userId }).from(schema.workspaceMembers)
    .where(eq(schema.workspaceMembers.workspaceId, workspaceId));
  for (const m of members) await syncUserPlan(m.userId);
}

/** Updates a workspace's seats/status from its team subscription(s), then its members' plans. */
export async function syncWorkspace(workspaceId: string) {
  const db = await getDb();
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.workspaceId, workspaceId));
  const live = subs.filter((s) => grantsAccess(s));
  const seats = live.reduce((n, s) => n + s.quantity, 0);
  await db.update(schema.workspaces).set({ status: live.length ? "active" : "inactive", seats })
    .where(eq(schema.workspaces.id, workspaceId));
  await syncWorkspaceMembers(workspaceId);
}

/** The personal subscription shown in Settings: the active one, otherwise the most recent. */
export async function currentSubscription(userId: string): Promise<Subscription | null> {
  const db = await getDb();
  const subs = await db.select().from(schema.subscriptions)
    .where(and(eq(schema.subscriptions.userId, userId), isNull(schema.subscriptions.workspaceId)))
    .orderBy(desc(schema.subscriptions.updatedAt));
  return subs.find((s) => grantsAccess(s)) ?? subs[0] ?? null;
}

/** A workspace's team subscription, if any. */
export async function workspaceSubscription(workspaceId: string): Promise<Subscription | null> {
  const db = await getDb();
  const subs = await db.select().from(schema.subscriptions)
    .where(eq(schema.subscriptions.workspaceId, workspaceId)).orderBy(desc(schema.subscriptions.updatedAt));
  return subs.find((s) => grantsAccess(s)) ?? subs[0] ?? null;
}

const LIVE = ["on_trial", "active", "past_due", "paused", "unpaid"];

/** Cancels every live subscription a user pays for, personal and team (account deletion). */
export async function cancelAllFor(userId: string) {
  const db = await getDb();
  const live = await db.select().from(schema.subscriptions)
    .where(and(eq(schema.subscriptions.userId, userId), inArray(schema.subscriptions.status, LIVE)));
  for (const s of live) await provider.cancelSubscription(s.providerSubscriptionId);
}

/** Cancels a workspace's team subscription (when the team is deleted). */
export async function cancelWorkspaceBilling(workspaceId: string) {
  const db = await getDb();
  const live = await db.select().from(schema.subscriptions)
    .where(and(eq(schema.subscriptions.workspaceId, workspaceId), inArray(schema.subscriptions.status, LIVE)));
  for (const s of live) await provider.cancelSubscription(s.providerSubscriptionId);
}
