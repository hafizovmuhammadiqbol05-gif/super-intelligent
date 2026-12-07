import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { fail, parseBody } from "@/lib/api";
import { getUser } from "@/lib/session";
import { myMembership } from "@/lib/teams";
import { syncUserPlan } from "@/lib/billing";

export const runtime = "nodejs";

/** Change a member's role. Only the owner can make or remove admins; the owner role can't change here. */
export async function PATCH(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const m = await myMembership(user.id);
  if (!m || m.role !== "owner") return fail(403, "forbidden");
  const body = await parseBody(req, z.object({ userId: z.string().uuid(), role: z.enum(["admin", "member"]) }));
  if (body instanceof NextResponse) return body;
  if (body.userId === user.id) return fail(400, "cannot_change_owner");
  const db = await getDb();
  await db.update(schema.workspaceMembers).set({ role: body.role })
    .where(and(eq(schema.workspaceMembers.workspaceId, m.workspace.id), eq(schema.workspaceMembers.userId, body.userId)));
  return NextResponse.json({ ok: true });
}

/**
 * Remove a member (owner/admin), or leave the team yourself (any member except the owner).
 * Admins can't remove other admins or the owner.
 */
export async function DELETE(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const m = await myMembership(user.id);
  if (!m) return fail(404, "not_found");
  const body = await parseBody(req, z.object({ userId: z.string().uuid() }));
  if (body instanceof NextResponse) return body;
  const db = await getDb();
  const [target] = await db.select({ role: schema.workspaceMembers.role }).from(schema.workspaceMembers)
    .where(and(eq(schema.workspaceMembers.workspaceId, m.workspace.id), eq(schema.workspaceMembers.userId, body.userId))).limit(1);
  if (!target) return fail(404, "not_found");
  if (target.role === "owner") return fail(400, "owner_cannot_leave");
  const self = body.userId === user.id;
  const allowed = self || m.role === "owner" || (m.role === "admin" && target.role === "member");
  if (!allowed) return fail(403, "forbidden");
  await db.delete(schema.workspaceMembers)
    .where(and(eq(schema.workspaceMembers.workspaceId, m.workspace.id), eq(schema.workspaceMembers.userId, body.userId)));
  await syncUserPlan(body.userId); // back to their own plan
  return NextResponse.json({ ok: true });
}
