import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { consumeToken } from "@/lib/auth/tokens";
import { env } from "@/lib/env";

export const runtime = "nodejs";

/** Target of the "Confirm email" link. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const userId = token ? await consumeToken(token, "verify_email") : null;
  if (userId) {
    const db = await getDb();
    await db.update(schema.users).set({ emailVerifiedAt: new Date() }).where(eq(schema.users.id, userId));
  }
  return NextResponse.redirect(new URL(userId ? "/?notice=verified" : "/?notice=invalid_link", env.APP_URL));
}
