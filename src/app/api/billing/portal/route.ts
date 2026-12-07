import { NextResponse } from "next/server";
import { fail } from "@/lib/api";
import { getUser } from "@/lib/session";
import { currentSubscription, provider } from "@/lib/billing";

export const runtime = "nodejs";

/** Returns a link to the customer portal: change plan, update card, invoices, cancel. */
export async function POST() {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const sub = await currentSubscription(user.id);
  if (!sub) return fail(404, "no_subscription");
  try {
    const url = await provider.customerPortalUrl(sub.providerSubscriptionId);
    return url ? NextResponse.json({ url }) : fail(502, "billing_provider_error");
  } catch {
    return fail(502, "billing_provider_error");
  }
}
