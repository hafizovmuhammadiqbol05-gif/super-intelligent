import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { ACCOUNT_PLANS } from "@/lib/plans";

export const runtime = "nodejs";

const Body = z.object({ plan: z.enum(ACCOUNT_PLANS as [string, ...string[]]) });

/** Manually change a user's plan (gifts, testers, support). Payments automate this in Phase 5. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || !z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const db = await getDb();
  const [u] = await db.update(schema.users).set({ plan: body.data.plan })
    .where(and(eq(schema.users.id, id), eq(schema.users.isAnonymous, false)))
    .returning({ id: schema.users.id, plan: schema.users.plan });
  if (!u) return NextResponse.json({ error: "not_found" }, { status: 404 });
  console.log(`[SI admin] ${admin.email} set plan of ${id} to ${u.plan}`);
  return NextResponse.json({ user: u });
}
