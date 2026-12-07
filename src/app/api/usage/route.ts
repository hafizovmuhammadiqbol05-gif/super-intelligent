import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { usageSummary } from "@/lib/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The current user's plan, today's usage and when limits reset. */
export async function GET() {
  const user = await getUser();
  const s = await usageSummary(user);
  return NextResponse.json({ plan: s.plan.id, used: s.used, limits: s.limits, resetsAt: s.resetsAt });
}
