import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, gt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { fail, limit, parseBody } from "@/lib/api";
import { getUser } from "@/lib/session";
import { inviteByEmail, memberCount, myMembership } from "@/lib/teams";
import { MAX_SEATS } from "@/lib/plans";

export const runtime = "nodejs";

/** Invite someone by email (owner or admin). */
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const m = await myMembership(user.id);
  if (!m || m.role === "member") return fail(403, "forbidden");
  const limited = await limit([[`invite:${user.id}`, 50, 3_600_000]]);
  if (limited) return limited;
  const body = await parseBody(req, z.object({
    email: z.string().trim().toLowerCase().email().max(254),
    role: z.enum(["admin", "member"]).default("member"),
  }));
  if (body instanceof NextResponse) return body;
  if (body.role === "admin" && m.role !== "owner") return fail(403, "forbidden");

  const db = await getDb();
  // Already a member?
  const [existing] = await db.select({ id: schema.users.id }).from(schema.workspaceMembers)
    .innerJoin(schema.users, eq(schema.workspaceMembers.userId, schema.users.id))
    .where(and(eq(schema.workspaceMembers.workspaceId, m.workspace.id), eq(schema.users.email, body.email))).limit(1);
  if (existing) return fail(409, "already_member");

  // Seats: a paid team can't have more people (members + pending invites) than seats.
  const [{ pending }] = await db.select({ pending: sql<number>`count(*)::int` }).from(schema.workspaceInvites)
    .where(and(eq(schema.workspaceInvites.workspaceId, m.workspace.id), gt(schema.workspaceInvites.expiresAt, new Date())));
  const capacity = m.workspace.status === "active" ? m.workspace.seats : MAX_SEATS;
  if ((await memberCount(m.workspace.id)) + Number(pending) >= capacity) return fail(409, "seats_full");

  await inviteByEmail(m.workspace, user, body.email, body.role);
  return NextResponse.json({ ok: true });
}

/** Cancel a pending invite (owner or admin). */
export async function DELETE(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const m = await myMembership(user.id);
  if (!m || m.role === "member") return fail(403, "forbidden");
  const body = await parseBody(req, z.object({ id: z.string().uuid() }));
  if (body instanceof NextResponse) return body;
  const db = await getDb();
  await db.delete(schema.workspaceInvites)
    .where(and(eq(schema.workspaceInvites.id, body.id), eq(schema.workspaceInvites.workspaceId, m.workspace.id)));
  return NextResponse.json({ ok: true });
}
