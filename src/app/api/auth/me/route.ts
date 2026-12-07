import { NextResponse } from "next/server";
import { getUser, toPublic } from "@/lib/session";
import { isAdmin } from "@/lib/admin";
import { env } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const u = await getUser();
  return NextResponse.json({
    user: u ? toPublic(u) : null,
    isAdmin: isAdmin(u),
    googleEnabled: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  });
}
