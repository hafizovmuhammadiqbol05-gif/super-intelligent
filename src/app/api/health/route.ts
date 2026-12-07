import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { usingRedis } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const started = Date.now();

/** Used by uptime monitors and load balancers. Returns 503 if the database is down. */
export async function GET() {
  let database = false, dbMs = -1;
  try {
    const t = Date.now();
    const db = await getDb();
    await db.execute(sql`select 1`);
    dbMs = Date.now() - t; database = true;
  } catch (e) { console.error("[SI health] database check failed", (e as Error).message); }
  return NextResponse.json({
    ok: database, database, dbMs,
    aiConfigured: Boolean(env.DEEPSEEK_API_KEY),
    features: {
      images: Boolean(env.GEMINI_API_KEY), webSearch: Boolean(env.TAVILY_API_KEY), email: Boolean(env.RESEND_API_KEY),
      payments: Boolean(env.LEMONSQUEEZY_API_KEY), googleSignIn: Boolean(env.GOOGLE_CLIENT_ID), sharedRateLimits: usingRedis(),
    },
    uptimeSec: Math.round((Date.now() - started) / 1000),
  }, { status: database ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
