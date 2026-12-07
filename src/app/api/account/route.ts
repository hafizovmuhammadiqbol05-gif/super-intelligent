import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { fail, parseBody } from "@/lib/api";
import { verifyPassword } from "@/lib/auth/password";
import { endSession, getUser, toPublic } from "@/lib/session";
import { sendVerificationEmail } from "@/lib/auth/tokens";
import { cancelAllFor, syncUserPlan } from "@/lib/billing";

export const runtime = "nodejs";

/** Update profile (name) and personalization (about me, response style). */
export async function PATCH(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const body = await parseBody(req, z.object({
    name: z.string().trim().min(1).max(80).optional(),
    aboutMe: z.string().trim().max(1500).optional(),
    responseStyle: z.string().trim().max(1500).optional(),
  }));
  if (body instanceof NextResponse) return body;
  const db = await getDb();
  const [u] = await db.update(schema.users).set({
    ...(body.name !== undefined && { name: body.name }),
    ...(body.aboutMe !== undefined && { aboutMe: body.aboutMe || null }),
    ...(body.responseStyle !== undefined && { responseStyle: body.responseStyle || null }),
  }).where(eq(schema.users.id, user.id)).returning();
  return NextResponse.json({ user: toPublic(u) });
}

/** Resend the verification email. */
export async function POST() {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  await sendVerificationEmail(user);
  return NextResponse.json({ ok: true });
}

/** Permanently delete the account and all its data (required by GDPR and app stores). */
export async function DELETE(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const body = await parseBody(req, z.object({ password: z.string().max(200).optional(), confirm: z.literal("DELETE") }));
  if (body instanceof NextResponse) return body;
  if (user.passwordHash && !(await verifyPassword(body.password ?? "", user.passwordHash))) return fail(401, "invalid_credentials");
  // Stop future charges before the account disappears.
  try { await cancelAllFor(user.id); } catch { return fail(502, "billing_cancel_failed"); }
  const db = await getDb();
  // If they own a team, it is deleted with them: remember its members so their plans can be recalculated.
  const owned = await db.select({ id: schema.workspaces.id }).from(schema.workspaces).where(eq(schema.workspaces.ownerId, user.id));
  const formerMembers = owned.length
    ? (await db.select({ userId: schema.workspaceMembers.userId }).from(schema.workspaceMembers)
        .where(inArray(schema.workspaceMembers.workspaceId, owned.map((w) => w.id)))).map((x) => x.userId).filter((id) => id !== user.id)
    : [];
  await endSession();
  await db.delete(schema.users).where(eq(schema.users.id, user.id)); // cascades to chats, sessions, usage, subscriptions, owned teams
  for (const id of formerMembers) await syncUserPlan(id);
  return NextResponse.json({ ok: true });
}
