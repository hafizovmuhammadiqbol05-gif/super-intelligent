import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { fail, limit, clientIp, parseBody } from "@/lib/api";
import { getUser } from "@/lib/session";
import { findInvite, memberCount, myMembership } from "@/lib/teams";
import { syncUserPlan } from "@/lib/billing";

export const runtime = "nodejs";

/** Look up an invite (for the join page): team name and invited email. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const found = token ? await findInvite(token) : null;
  if (!found) return fail(404, "invalid_invite");
  return NextResponse.json({ team: found.workspace.name, email: found.invite.email });
}

/** Accept an invite. You must be signed in with the email address the invite was sent to. */
export async function POST(req: NextRequest) {
  const limited = await limit([[`join:${clientIp(req)}`, 20, 600_000]]);
  if (limited) return limited;
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "signup_required");
  const body = await parseBody(req, z.object({ token: z.string().min(10).max(200) }));
  if (body instanceof NextResponse) return body;
  const found = await findInvite(body.token);
  if (!found) return fail(404, "invalid_invite");
  if ((user.email ?? "").toLowerCase() !== found.invite.email) return fail(403, "invite_wrong_email", { email: found.invite.email });
  if (await myMembership(user.id)) return fail(409, "already_in_team");
  const ws = found.workspace;
  if (ws.status === "active" && (await memberCount(ws.id)) >= ws.seats) return fail(409, "seats_full");

  const db = await getDb();
  await db.insert(schema.workspaceMembers).values({ workspaceId: ws.id, userId: user.id, role: found.invite.role });
  await db.delete(schema.workspaceInvites).where(eq(schema.workspaceInvites.id, found.invite.id));
  const plan = await syncUserPlan(user.id);
  return NextResponse.json({ ok: true, team: ws.name, plan });
}
