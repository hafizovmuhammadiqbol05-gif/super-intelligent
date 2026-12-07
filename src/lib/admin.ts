import "server-only";
import { env } from "@/lib/env";
import { getUser } from "@/lib/session";
import type { User } from "@/lib/db/schema";

const adminEmails = () => env.ADMIN_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

/**
 * Admins are listed in ADMIN_EMAILS. The email must also be VERIFIED,
 * otherwise anyone could sign up with the admin's address before the admin does.
 */
export function isAdmin(u: User | null): boolean {
  return !!u && !u.isAnonymous && !!u.email && !!u.emailVerifiedAt && adminEmails().includes(u.email.toLowerCase());
}

export async function requireAdmin(): Promise<User | null> {
  const u = await getUser();
  return isAdmin(u) ? u : null;
}
