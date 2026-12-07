import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { fail, limit, parseBody } from "@/lib/api";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { endOtherSessions, getUser } from "@/lib/session";

export const runtime = "nodejs";

const Body = z.object({ current: z.string().max(200).optional(), password: z.string() });

/** Change password (or set one, for accounts created with Google). Signs out other devices. */
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const limited = await limit([[`pw:${user.id}`, 10, 900_000]]);
  if (limited) return limited;
  const body = await parseBody(req, Body);
  if (body instanceof NextResponse) return body;
  if (user.passwordHash && !(await verifyPassword(body.current ?? "", user.passwordHash))) return fail(401, "invalid_credentials");
  const problem = passwordProblem(body.password);
  if (problem) return fail(400, problem);
  const db = await getDb();
  await db.update(schema.users).set({ passwordHash: await hashPassword(body.password) }).where(eq(schema.users.id, user.id));
  await endOtherSessions(user.id);
  return NextResponse.json({ ok: true });
}
