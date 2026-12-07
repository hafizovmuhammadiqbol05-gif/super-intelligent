import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { usageSummary } from "@/lib/usage";
import { env } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The current user's plan, today's usage and when limits reset. Switched-off features show a limit of 0 (hidden in the app). */
export async function GET() {
  const user = await getUser();
  const s = await usageSummary(user);
  const limits = { ...s.limits };
  if (!env.GEMINI_API_KEY) { limits.vision = 0; limits.image = 0; }
  if (!env.TAVILY_API_KEY) limits.search = 0;
  return NextResponse.json({ plan: s.plan.id, used: s.used, limits, resetsAt: s.resetsAt });
}
