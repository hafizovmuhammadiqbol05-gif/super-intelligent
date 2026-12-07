import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { clientIp, fail, limit, parseBody } from "@/lib/api";
import { verifyPassword } from "@/lib/auth/password";
import { endSession, getUser, mergeGuestInto, startSession, toPublic } from "@/lib/session";

export const runtime = "nodejs";

const Body = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().max(200) });

export async function POST(req: NextRequest) {
  const body = await parseBody(req, Body);
  if (body instanceof NextResponse) return body;
  // Brute-force protection: per IP and per account.
  const limited = await limit([[`login-ip:${clientIp(req)}`, 30, 900_000], [`login-email:${body.email}`, 10, 900_000]]);
  if (limited) return limited;

  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, body.email)).limit(1);
  const ok = await verifyPassword(body.password, user?.passwordHash ?? null);
  if (!user || !ok) return fail(401, "invalid_credentials");

  const guest = await getUser();
  await mergeGuestInto(guest, user.id);
  await endSession();
  await startSession(user.id);
  return NextResponse.json({ user: toPublic(user) });
}
