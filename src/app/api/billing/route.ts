import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { currentSubscription, grantsAccess, provider } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Billing status for the pricing screen and Settings. */
export async function GET() {
  const user = await getUser();
  const configured = provider.isConfigured();
  const sub = user && !user.isAnonymous ? await currentSubscription(user.id) : null;
  return NextResponse.json({
    configured,
    intervals: configured ? { plus: provider.availableIntervals("plus"), pro: provider.availableIntervals("pro") } : { plus: [], pro: [] },
    subscription: sub && {
      plan: sub.plan, interval: sub.interval, status: sub.status, active: grantsAccess(sub),
      renewsAt: sub.renewsAt, endsAt: sub.endsAt, cardBrand: sub.cardBrand, cardLastFour: sub.cardLastFour,
    },
  });
}
