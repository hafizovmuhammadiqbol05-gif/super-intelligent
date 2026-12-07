import "server-only";
import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt, lt } from "drizzle-orm";
import { env } from "@/lib/env";
import { getDb, schema } from "@/lib/db";
import type { User } from "@/lib/db/schema";

const COOKIE = "si_session";
const LEGACY_COOKIE = "si_sid"; // Phase 1 cookie, migrated transparently
const SESSION_DAYS = 180;

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const randomToken = () => crypto.randomBytes(32).toString("base64url");

/** Public view of a user, safe to send to the browser. */
export type PublicUser = {
  id: string; email: string | null; name: string | null; image: string | null;
  plan: string; isAnonymous: boolean; hasPassword: boolean; emailVerified: boolean;
  aboutMe: string | null; responseStyle: string | null;
};
export function toPublic(u: User): PublicUser {
  return {
    id: u.id, email: u.email, name: u.name, image: u.image, plan: u.plan,
    isAnonymous: u.isAnonymous, hasPassword: !!u.passwordHash, emailVerified: !!u.emailVerifiedAt,
    aboutMe: u.aboutMe, responseStyle: u.responseStyle,
  };
}

function verifyLegacy(token: string | undefined): string | null {
  if (!token) return null;
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const value = token.slice(0, i);
  const mac = crypto.createHmac("sha256", env.SESSION_SECRET).update(value).digest("base64url");
  const a = Buffer.from(`${value}.${mac}`), b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? value : null;
}

/** Creates a new session for a user and sets the cookie. */
export async function startSession(userId: string) {
  const db = await getDb();
  const token = randomToken();
  const ua = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  await db.insert(schema.sessions).values({
    id: sha256(token), userId, userAgent: ua,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 864e5),
  });
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    path: "/", maxAge: SESSION_DAYS * 86400,
  });
  jar.delete(LEGACY_COOKIE);
}

/** Ends the current session (logout). */
export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  }
  jar.delete(COOKIE);
}

/** Ends every session of a user except, optionally, the current one (after a password change). */
export async function endOtherSessions(userId: string) {
  const db = await getDb();
  const token = (await cookies()).get(COOKIE)?.value;
  const all = await db.select({ id: schema.sessions.id }).from(schema.sessions).where(eq(schema.sessions.userId, userId));
  for (const s of all) if (!token || s.id !== sha256(token)) await db.delete(schema.sessions).where(eq(schema.sessions.id, s.id));
}

/** Returns the signed-in (or anonymous) user for this request, or null. */
export async function getUser(): Promise<User | null> {
  const jar = await cookies();
  const db = await getDb();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    const [row] = await db
      .select({ user: schema.users })
      .from(schema.sessions)
      .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
      .where(and(eq(schema.sessions.id, sha256(token)), gt(schema.sessions.expiresAt, new Date())))
      .limit(1);
    if (row) return row.user;
  }
  // Upgrade a Phase 1 cookie into a real session so nobody loses their chats.
  const legacyId = verifyLegacy(jar.get(LEGACY_COOKIE)?.value);
  if (legacyId) {
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, legacyId)).limit(1);
    if (u) {
      try { await startSession(u.id); } catch { /* cookies are read-only outside route handlers */ }
      return u;
    }
  }
  return null;
}

export async function getUserId(): Promise<string | null> {
  return (await getUser())?.id ?? null;
}

/** Returns the current user, creating an anonymous guest if needed. */
export async function getOrCreateUser(): Promise<User> {
  const existing = await getUser();
  if (existing) return existing;
  const db = await getDb();
  const [u] = await db.insert(schema.users).values({}).returning();
  await startSession(u.id);
  return u;
}
export async function getOrCreateUserId(): Promise<string> {
  return (await getOrCreateUser()).id;
}

/**
 * Called when a guest logs into an existing account: their guest chats move into
 * that account and the guest user is removed. Nothing the guest wrote is lost.
 */
export async function mergeGuestInto(guest: User | null, targetUserId: string) {
  if (!guest || !guest.isAnonymous || guest.id === targetUserId) return;
  const db = await getDb();
  await db.update(schema.conversations).set({ userId: targetUserId }).where(eq(schema.conversations.userId, guest.id));
  await db.update(schema.usageEvents).set({ userId: targetUserId }).where(eq(schema.usageEvents.userId, guest.id));
  await db.delete(schema.users).where(eq(schema.users.id, guest.id));
}

/** Housekeeping: remove expired sessions and tokens. */
export async function purgeExpired() {
  const db = await getDb();
  const now = new Date();
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, now));
  await db.delete(schema.authTokens).where(lt(schema.authTokens.expiresAt, now));
}
