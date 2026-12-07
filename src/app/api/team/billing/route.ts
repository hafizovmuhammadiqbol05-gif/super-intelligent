import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, limit, parseBody } from "@/lib/api";
import { getUser } from "@/lib/session";
import { env } from "@/lib/env";
import { memberCount, myMembership } from "@/lib/teams";
import { grantsAccess, provider, workspaceSubscription } from "@/lib/billing";
import { MAX_SEATS } from "@/lib/plans";

export const runtime = "nodejs";

const Body = z.object({
  action: z.enum(["checkout", "portal"]),
  seats: z.number().int().min(1).max(MAX_SEATS).optional(),
  interval: z.enum(["month", "year"]).default("month"),
});

/** Team owner: buy seats (checkout) or manage the team subscription (portal: change seats, card, cancel). */
export async function POST(req: NextRequest) {
  const user = await getUser();
  if (!user || user.isAnonymous) return fail(401, "unauthorized");
  const m = await myMembership(user.id);
  if (!m || m.role !== "owner") return fail(403, "forbidden");
  if (!provider.isConfigured()) return fail(503, "billing_not_configured");
  const limited = await limit([[`team-billing:${user.id}`, 10, 600_000]]);
  if (limited) return limited;
  const body = await parseBody(req, Body);
  if (body instanceof NextResponse) return body;

  const sub = await workspaceSubscription(m.workspace.id);
  try {
    if (body.action === "portal") {
      if (!sub) return fail(404, "no_subscription");
      const url = await provider.customerPortalUrl(sub.providerSubscriptionId);
      return url ? NextResponse.json({ url }) : fail(502, "billing_provider_error");
    }
    if (sub && grantsAccess(sub)) return fail(409, "already_subscribed");
    const members = await memberCount(m.workspace.id);
    const seats = Math.max(body.seats ?? members, members); // never fewer seats than current members
    const variantId = provider.variantFor("team", body.interval);
    if (!variantId) return fail(400, "interval_unavailable");
    const url = await provider.createCheckout({
      variantId, userId: user.id, email: user.email, name: user.name, workspaceId: m.workspace.id, quantity: seats,
      redirectUrl: `${env.APP_URL}/?notice=upgraded`,
    });
    return NextResponse.json({ url, seats });
  } catch {
    return fail(502, "billing_provider_error");
  }
}
