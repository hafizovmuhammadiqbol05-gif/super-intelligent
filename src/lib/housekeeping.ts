import "server-only";
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

const DAY = 864e5;

/**
 * Keeps the database tidy so it doesn't grow forever. Safe to run on several servers at once
 * (every step is an idempotent delete). Runs at startup and every 6 hours (see instrumentation.ts).
 */
export async function runHousekeeping() {
  const db = await getDb();
  const now = Date.now();
  const s = schema;
  const out: Record<string, number> = {};
  const count = async (name: string, q: Promise<unknown[]>) => { out[name] = (await q).length; };

  // Expired logins, one-time tokens and invitations
  await count("sessions", db.delete(s.sessions).where(lt(s.sessions.expiresAt, new Date())).returning({ id: s.sessions.id }));
  await count("tokens", db.delete(s.authTokens).where(lt(s.authTokens.expiresAt, new Date())).returning({ id: s.authTokens.id }));
  await count("invites", db.delete(s.workspaceInvites).where(lt(s.workspaceInvites.expiresAt, new Date())).returning({ id: s.workspaceInvites.id }));

  // Files uploaded but never sent within 24h (and their photos)
  const orphans = await db.select({ id: s.attachments.id, imageId: s.attachments.imageId }).from(s.attachments)
    .where(and(isNull(s.attachments.messageId), lt(s.attachments.createdAt, new Date(now - DAY))));
  if (orphans.length) {
    await db.delete(s.attachments).where(inArray(s.attachments.id, orphans.map((o) => o.id)));
    const imgs = orphans.map((o) => o.imageId).filter((x): x is string => !!x);
    if (imgs.length) await db.delete(s.images).where(inArray(s.images.id, imgs));
  }
  out.orphanFiles = orphans.length;

  // Guests (no account) who haven't used SI for 90 days — their chats go with them (cascade)
  await count("inactiveGuests", db.delete(s.users).where(and(
    eq(s.users.isAnonymous, true),
    lt(s.users.createdAt, new Date(now - 90 * DAY)),
    sql`not exists (select 1 from ${s.usageEvents} u where u.user_id = ${s.users.id} and u.created_at > ${new Date(now - 90 * DAY)})`,
  )).returning({ id: s.users.id }));

  // Webhook delivery log older than 90 days (only needed to ignore retries)
  await count("webhookLog", db.delete(s.webhookEvents).where(lt(s.webhookEvents.receivedAt, new Date(now - 90 * DAY))).returning({ id: s.webhookEvents.id }));

  console.log(JSON.stringify({ level: "info", event: "housekeeping", at: new Date().toISOString(), removed: out }));
  return out;
}
