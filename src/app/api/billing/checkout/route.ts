import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, limit, parseBody } from "@/lib/api";
import { getUser } from "@/lib/session";
import { env } from "@/lib/env";
import { currentSubscription, grantsAccess, provider } from "@/lib/billing";

export const runtime = "nodejs";

const Body = z.object({ plan: z.enum(["plus", "pro"]), interval: z.enum(["month", "year"]).default("month") });

/** Starts a checkout and returns the payment page URL. */
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "signup_required");
  if (!provider.isConfigured()) return fail(503, "billing_not_configured");
  const limited = await limit([[`checkout:${user.id}`, 10, 600_000]]);
  if (limited) return limited;
  const body = await parseBody(req, Body);
  if (body instanceof NextResponse) return body;

  // Already subscribed? Changing plan happens in the customer portal, so nobody pays twice.
  const sub = await currentSubscription(user.id);
  if (sub && grantsAccess(sub)) return fail(409, "already_subscribed");

  const variantId = provider.variantFor(body.plan, body.interval);
  if (!variantId) return fail(400, "interval_unavailable");
  try {
    const url = await provider.createCheckout({
      variantId, userId: user.id, email: user.email, name: user.name,
      redirectUrl: `${env.APP_URL}/?notice=upgraded`,
    });
    return NextResponse.json({ url });
  } catch {
    return fail(502, "billing_provider_error");
  }
}
