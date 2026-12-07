import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { clientIp, limit, parseBody } from "@/lib/api";
import { sendResetEmail } from "@/lib/auth/tokens";

export const runtime = "nodejs";

const Body = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

/** Always answers "ok" so nobody can use this form to discover which emails have accounts. */
export async function POST(req: NextRequest) {
  const body = await parseBody(req, Body);
  if (body instanceof NextResponse) return body;
  const limited = await limit([[`forgot-ip:${clientIp(req)}`, 10, 3_600_000], [`forgot-email:${body.email}`, 3, 3_600_000]]);
  if (limited) return limited;

  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, body.email)).limit(1);
  if (user) await sendResetEmail(user).catch((e) => console.error("[SI] reset email failed", e));
  return NextResponse.json({ ok: true });
}
