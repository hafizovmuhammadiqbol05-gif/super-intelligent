import "server-only";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { randomToken, sha256 } from "@/lib/session";
import { emailLayout, sendEmail } from "@/lib/email";

export type Role = "owner" | "admin" | "member";
export const INVITE_DAYS = 7;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A person belongs to at most one team at a time (keeps billing and the UI simple). */
export async function myMembership(userId: string) {
  const db = await getDb();
  const [row] = await db.select({ workspace: schema.workspaces, role: schema.workspaceMembers.role })
    .from(schema.workspaceMembers)
    .innerJoin(schema.workspaces, eq(schema.workspaceMembers.workspaceId, schema.workspaces.id))
    .where(eq(schema.workspaceMembers.userId, userId)).limit(1);
  return row ? { workspace: row.workspace, role: row.role as Role } : null;
}

export async function memberCount(workspaceId: string) {
  const db = await getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.workspaceMembers)
    .where(eq(schema.workspaceMembers.workspaceId, workspaceId));
  return Number(n);
}

export async function teamDetails(workspaceId: string, includeInvites: boolean) {
  const db = await getDb();
  const members = await db.select({
    userId: schema.users.id, name: schema.users.name, email: schema.users.email, image: schema.users.image,
    role: schema.workspaceMembers.role, joinedAt: schema.workspaceMembers.joinedAt,
  }).from(schema.workspaceMembers).innerJoin(schema.users, eq(schema.workspaceMembers.userId, schema.users.id))
    .where(eq(schema.workspaceMembers.workspaceId, workspaceId)).orderBy(asc(schema.workspaceMembers.joinedAt));
  const invites = includeInvites
    ? await db.select({ id: schema.workspaceInvites.id, email: schema.workspaceInvites.email, role: schema.workspaceInvites.role, expiresAt: schema.workspaceInvites.expiresAt })
      .from(schema.workspaceInvites)
      .where(and(eq(schema.workspaceInvites.workspaceId, workspaceId), gt(schema.workspaceInvites.expiresAt, new Date())))
    : [];
  return { members, invites };
}

/** Creates (or refreshes) an invite and emails the join link. */
export async function inviteByEmail(workspace: { id: string; name: string }, inviter: User, email: string, role: Role) {
  const db = await getDb();
  await db.delete(schema.workspaceInvites)
    .where(and(eq(schema.workspaceInvites.workspaceId, workspace.id), eq(schema.workspaceInvites.email, email)));
  const token = randomToken();
  await db.insert(schema.workspaceInvites).values({
    workspaceId: workspace.id, email, role, tokenHash: sha256(token), invitedBy: inviter.id,
    expiresAt: new Date(Date.now() + INVITE_DAYS * 864e5),
  });
  const url = `${env.APP_URL}/join?token=${token}`;
  const who = inviter.name || inviter.email || "A teammate";
  await sendEmail(email, `${who} invited you to ${workspace.name} on SI`,
    `${who} invited you to join the team "${workspace.name}" on SI. Accept (valid ${INVITE_DAYS} days): ${url}`,
    emailLayout(`Join ${esc(workspace.name)} on SI`, `${esc(who)} invited you to join their team. You'll get SI's Team plan at no cost to you.`, { label: "Accept invitation", url }));
  return url;
}

export async function findInvite(token: string) {
  const db = await getDb();
  const [row] = await db.select({ invite: schema.workspaceInvites, workspace: schema.workspaces })
    .from(schema.workspaceInvites).innerJoin(schema.workspaces, eq(schema.workspaceInvites.workspaceId, schema.workspaces.id))
    .where(and(eq(schema.workspaceInvites.tokenHash, sha256(token)), gt(schema.workspaceInvites.expiresAt, new Date()))).limit(1);
  return row ?? null;
}
