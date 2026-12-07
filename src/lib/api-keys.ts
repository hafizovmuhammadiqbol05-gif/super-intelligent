import "server-only";
import crypto from "crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { sha256 } from "@/lib/session";
import type { User } from "@/lib/db/schema";

export const MAX_KEYS_PER_USER = 10;

/** Creates a key like si_live_XXXXXXXX… and returns it ONCE (only its hash is stored). */
export async function createApiKey(userId: string, name: string) {
  const secret = "si_live_" + crypto.randomBytes(24).toString("base64url");
  const db = await getDb();
  const [row] = await db.insert(schema.apiKeys).values({
    userId, name, prefix: secret.slice(0, 12), keyHash: sha256(secret),
  }).returning({ id: schema.apiKeys.id, name: schema.apiKeys.name, prefix: schema.apiKeys.prefix, createdAt: schema.apiKeys.createdAt });
  return { ...row, key: secret };
}

/** Finds the user behind an "Authorization: Bearer si_live_…" header, or null. */
export async function userFromApiKey(authHeader: string | null): Promise<{ user: User; keyId: string } | null> {
  const token = authHeader?.match(/^Bearer\s+(si_live_[A-Za-z0-9_-]{20,})$/)?.[1];
  if (!token) return null;
  const db = await getDb();
  const [row] = await db.select({ user: schema.users, keyId: schema.apiKeys.id })
    .from(schema.apiKeys).innerJoin(schema.users, eq(schema.apiKeys.userId, schema.users.id))
    .where(and(eq(schema.apiKeys.keyHash, sha256(token)), isNull(schema.apiKeys.revokedAt))).limit(1);
  if (!row || row.user.isAnonymous) return null;
  db.update(schema.apiKeys).set({ lastUsedAt: new Date() }).where(eq(schema.apiKeys.id, row.keyId)).catch(() => {});
  return row;
}
