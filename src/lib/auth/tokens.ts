import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { User } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { randomToken, sha256 } from "@/lib/session";
import { emailLayout, sendEmail } from "@/lib/email";

type TokenType = "reset_password" | "verify_email";
const LIFETIME: Record<TokenType, number> = { reset_password: 60 * 60_000, verify_email: 7 * 864e5 };

export async function createToken(userId: string, type: TokenType): Promise<string> {
  const db = await getDb();
  // Only one live token of each type per user.
  await db.delete(schema.authTokens).where(and(eq(schema.authTokens.userId, userId), eq(schema.authTokens.type, type)));
  const token = randomToken();
  await db.insert(schema.authTokens).values({ id: sha256(token), userId, type, expiresAt: new Date(Date.now() + LIFETIME[type]) });
  return token;
}

/** Validates and consumes a token. Returns the user id, or null if invalid/expired. */
export async function consumeToken(token: string, type: TokenType): Promise<string | null> {
  const db = await getDb();
  const [row] = await db.delete(schema.authTokens)
    .where(and(eq(schema.authTokens.id, sha256(token)), eq(schema.authTokens.type, type), gt(schema.authTokens.expiresAt, new Date())))
    .returning({ userId: schema.authTokens.userId });
  return row?.userId ?? null;
}

export async function sendVerificationEmail(user: User) {
  if (!user.email || user.emailVerifiedAt) return;
  const token = await createToken(user.id, "verify_email");
  const url = `${env.APP_URL}/api/auth/verify?token=${token}`;
  await sendEmail(user.email, "Confirm your SI email",
    `Hi ${user.name ?? ""}, confirm your email for SI: ${url}`,
    emailLayout("Welcome to SI", `Hi ${escapeHtml(user.name ?? "")}, please confirm your email address.`, { label: "Confirm email", url }));
}

export async function sendResetEmail(user: User) {
  if (!user.email) return;
  const token = await createToken(user.id, "reset_password");
  const url = `${env.APP_URL}/reset?token=${token}`;
  await sendEmail(user.email, "Reset your SI password",
    `Reset your SI password (valid for 1 hour): ${url}`,
    emailLayout("Reset your password", "Click the button below to choose a new password. The link is valid for 1 hour.", { label: "Reset password", url }));
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
