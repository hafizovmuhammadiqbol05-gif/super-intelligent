import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { clientIp, fail, limit, parseBody } from "@/lib/api";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { getUser, startSession, endSession, toPublic } from "@/lib/session";
import { sendVerificationEmail } from "@/lib/auth/tokens";

export const runtime = "nodejs";

const Body = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string(),
});

export async function POST(req: NextRequest) {
  const limited = await limit([[`signup:${clientIp(req)}`, 10, 3_600_000]]);
  if (limited) return limited;
  const body = await parseBody(req, Body);
  if (body instanceof NextResponse) return body;

  const problem = passwordProblem(body.password);
  if (problem) return fail(400, problem);

  const db = await getDb();
  const [taken] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, body.email)).limit(1);
  if (taken) return fail(409, "email_taken");

  const passwordHash = await hashPassword(body.password);
  const current = await getUser();
  let user;
  if (current?.isAnonymous) {
    // Upgrade the guest in place: all their chats stay with them.
    [user] = await db.update(schema.users)
      .set({ name: body.name, email: body.email, passwordHash, isAnonymous: false })
      .where(eq(schema.users.id, current.id)).returning();
    await endSession();
  } else {
    if (current) await endSession();
    [user] = await db.insert(schema.users)
      .values({ name: body.name, email: body.email, passwordHash, isAnonymous: false }).returning();
  }
  await startSession(user.id);
  await sendVerificationEmail(user).catch((e) => console.error("[SI] verify email failed", e));
  return NextResponse.json({ user: toPublic(user) });
}
