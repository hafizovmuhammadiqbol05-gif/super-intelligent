import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { clientIp, fail, limit, parseBody } from "@/lib/api";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { consumeToken } from "@/lib/auth/tokens";
import { endSession, startSession, toPublic } from "@/lib/session";

export const runtime = "nodejs";

const Body = z.object({ token: z.string().min(10).max(200), password: z.string() });

export async function POST(req: NextRequest) {
  const limited = await limit([[`reset-ip:${clientIp(req)}`, 20, 3_600_000]]);
  if (limited) return limited;
  const body = await parseBody(req, Body);
  if (body instanceof NextResponse) return body;
  const problem = passwordProblem(body.password);
  if (problem) return fail(400, problem);

  const userId = await consumeToken(body.token, "reset_password");
  if (!userId) return fail(400, "invalid_token");

  const db = await getDb();
  const [user] = await db.update(schema.users)
    // Clicking the emailed link also proves the user owns the address.
    .set({ passwordHash: await hashPassword(body.password), emailVerifiedAt: new Date() })
    .where(eq(schema.users.id, userId)).returning();
  // Sign out everywhere (a reset usually means the old password may be compromised), then sign in here.
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
  await endSession();
  await startSession(userId);
  return NextResponse.json({ user: toPublic(user) });
}
