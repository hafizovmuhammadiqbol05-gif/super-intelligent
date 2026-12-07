import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { env } from "@/lib/env";
import { getDb, schema } from "@/lib/db";
import { endSession, getUser, mergeGuestInto, startSession } from "@/lib/session";

export const runtime = "nodejs";

const back = (notice?: string) => NextResponse.redirect(new URL(notice ? `/?notice=${notice}` : "/", env.APP_URL));

/** Step 2 of Google sign-in: Google sends the user back here with a code. */
export async function GET(req: NextRequest) {
  const jar = await cookies();
  const state = jar.get("si_oauth_state")?.value;
  const verifier = jar.get("si_oauth_verifier")?.value;
  jar.delete("si_oauth_state");
  jar.delete("si_oauth_verifier");
  const code = req.nextUrl.searchParams.get("code");
  if (!code || !state || !verifier || state !== req.nextUrl.searchParams.get("state")) return back("google_failed");

  // Exchange the code for tokens, then read the user's profile.
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, code_verifier: verifier, grant_type: "authorization_code",
      client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${env.APP_URL}/api/auth/google/callback`,
    }),
  });
  if (!tokenRes.ok) { console.error("[SI] google token", await tokenRes.text()); return back("google_failed"); }
  const { access_token } = await tokenRes.json();
  const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${access_token}` } });
  if (!profileRes.ok) return back("google_failed");
  const p: { sub: string; email?: string; email_verified?: boolean; name?: string; picture?: string } = await profileRes.json();
  const email = p.email_verified && p.email ? p.email.toLowerCase() : null;

  const db = await getDb();
  const { users } = schema;
  const current = await getUser();

  // 1) Existing Google-linked account  2) existing account with the same verified email (link it)
  let [user] = await db.select().from(users).where(eq(users.googleId, p.sub)).limit(1);
  if (!user && email) {
    [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (user) {
      // If that account never verified its email, someone else may have registered it first.
      // Google has proven ownership, so drop the unverified password to block account pre-hijacking.
      const passwordHash = user.emailVerifiedAt ? user.passwordHash : null;
      [user] = await db.update(users)
        .set({ googleId: p.sub, passwordHash, emailVerifiedAt: user.emailVerifiedAt ?? new Date(), image: user.image ?? p.picture ?? null })
        .where(eq(users.id, user.id)).returning();
    }
  }

  if (user) {
    await mergeGuestInto(current, user.id);
  } else if (current?.isAnonymous) {
    // 3) New account: upgrade the guest so their chats are kept.
    [user] = await db.update(users).set({
      googleId: p.sub, email, name: p.name ?? null, image: p.picture ?? null,
      emailVerifiedAt: email ? new Date() : null, isAnonymous: false,
    }).where(eq(users.id, current.id)).returning();
  } else {
    [user] = await db.insert(users).values({
      googleId: p.sub, email, name: p.name ?? null, image: p.picture ?? null,
      emailVerifiedAt: email ? new Date() : null, isAnonymous: false,
    }).returning();
  }

  await endSession();
  await startSession(user.id);
  return back("signed_in");
}
