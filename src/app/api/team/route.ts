import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { fail, limit, parseBody } from "@/lib/api";
import { getUser } from "@/lib/session";
import { myMembership, teamDetails } from "@/lib/teams";
import { cancelWorkspaceBilling, grantsAccess, provider, syncUserPlan, workspaceSubscription } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function signedIn() {
  const u = await getUser();
  return u && !u.isAnonymous ? u : null;
}

/** My team (or null), with members, pending invites (admins) and billing status. */
export async function GET() {
  const user = await signedIn();
  if (!user) return fail(401, "unauthorized");
  const m = await myMembership(user.id);
  const billing = { configured: provider.isConfigured(), intervals: provider.isConfigured() ? provider.availableIntervals("team") : [] };
  if (!m) return NextResponse.json({ team: null, billing });
  const isAdmin = m.role === "owner" || m.role === "admin";
  const { members, invites } = await teamDetails(m.workspace.id, isAdmin);
  const sub = m.role === "owner" ? await workspaceSubscription(m.workspace.id) : null;
  return NextResponse.json({
    team: { id: m.workspace.id, name: m.workspace.name, seats: m.workspace.seats, status: m.workspace.status, role: m.role },
    members: members.map((x) => ({ ...x, email: isAdmin || x.userId === user.id ? x.email : null })),
    invites,
    subscription: sub && { status: sub.status, active: grantsAccess(sub), interval: sub.interval, renewsAt: sub.renewsAt, endsAt: sub.endsAt, quantity: sub.quantity },
    billing,
  });
}

/** Create a team (you become its owner). */
export async function POST(req: NextRequest) {
  const user = await signedIn();
  if (!user) return fail(401, "unauthorized");
  const limited = await limit([[`team-create:${user.id}`, 5, 3_600_000]]);
  if (limited) return limited;
  const body = await parseBody(req, z.object({ name: z.string().trim().min(2).max(60) }));
  if (body instanceof NextResponse) return body;
  if (await myMembership(user.id)) return fail(409, "already_in_team");
  const db = await getDb();
  const [ws] = await db.insert(schema.workspaces).values({ name: body.name, ownerId: user.id }).returning();
  await db.insert(schema.workspaceMembers).values({ workspaceId: ws.id, userId: user.id, role: "owner" });
  return NextResponse.json({ ok: true, id: ws.id });
}

/** Rename the team (owner or admin). */
export async function PATCH(req: NextRequest) {
  const user = await signedIn();
  if (!user) return fail(401, "unauthorized");
  const m = await myMembership(user.id);
  if (!m || m.role === "member") return fail(403, "forbidden");
  const body = await parseBody(req, z.object({ name: z.string().trim().min(2).max(60) }));
  if (body instanceof NextResponse) return body;
  const db = await getDb();
  await db.update(schema.workspaces).set({ name: body.name }).where(eq(schema.workspaces.id, m.workspace.id));
  return NextResponse.json({ ok: true });
}

/** Delete the team (owner only). Cancels team billing; members go back to their own plans. */
export async function DELETE() {
  const user = await signedIn();
  if (!user) return fail(401, "unauthorized");
  const m = await myMembership(user.id);
  if (!m || m.role !== "owner") return fail(403, "forbidden");
  try { await cancelWorkspaceBilling(m.workspace.id); } catch { return fail(502, "billing_cancel_failed"); }
  const db = await getDb();
  const members = await db.select({ userId: schema.workspaceMembers.userId }).from(schema.workspaceMembers)
    .where(eq(schema.workspaceMembers.workspaceId, m.workspace.id));
  await db.delete(schema.workspaces).where(eq(schema.workspaces.id, m.workspace.id));
  for (const x of members) await syncUserPlan(x.userId);
  return NextResponse.json({ ok: true });
}
