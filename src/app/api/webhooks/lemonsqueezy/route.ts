import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { sha256 } from "@/lib/session";
import { PROVIDER_NAME, syncUserPlan, syncWorkspace } from "@/lib/billing";
import { planForVariant, verifySignature } from "@/lib/billing/lemonsqueezy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lemon Squeezy calls this URL whenever a subscription changes.
 * Set it in Lemon Squeezy → Settings → Webhooks: <APP_URL>/api/webhooks/lemonsqueezy
 * with the "subscription_*" events and the same signing secret as LEMONSQUEEZY_WEBHOOK_SECRET.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-signature"))) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  let payload: any;
  try { payload = JSON.parse(raw); } catch { return NextResponse.json({ error: "bad_request" }, { status: 400 }); }
  const eventName: string = payload?.meta?.event_name ?? "";
  const db = await getDb();

  // Idempotency: Lemon Squeezy retries deliveries, so never apply the same one twice.
  const eventId = sha256(raw);
  const inserted = await db.insert(schema.webhookEvents)
    .values({ id: eventId, provider: PROVIDER_NAME, eventName })
    .onConflictDoNothing().returning({ id: schema.webhookEvents.id });
  if (!inserted.length) return NextResponse.json({ ok: true, duplicate: true });

  if (!eventName.startsWith("subscription_") || payload?.data?.type !== "subscriptions") {
    return NextResponse.json({ ok: true, ignored: eventName });
  }

  try {
    const a = payload.data.attributes;
    const subId = String(payload.data.id);
    const variant = planForVariant(a.variant_id);
    if (!variant) {
      console.error(`[SI billing] Unknown variant ${a.variant_id}. Check the LEMONSQUEEZY_VARIANT_* settings.`);
      return NextResponse.json({ ok: true, ignored: "unknown_variant" });
    }

    // Who is this? Prefer the user id we attached at checkout; fall back to the email.
    const { subscriptions, users } = schema;
    const [existing] = await db.select().from(subscriptions).where(eq(subscriptions.providerSubscriptionId, subId)).limit(1);
    let userId: string | undefined = existing?.userId ?? payload.meta?.custom_data?.user_id;
    if (userId) {
      const [u] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
      userId = u?.id;
    }
    if (!userId && a.user_email) {
      const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, String(a.user_email).toLowerCase())).limit(1);
      userId = u?.id;
    }
    if (!userId) {
      console.error(`[SI billing] Subscription ${subId} has no matching user (${a.user_email}).`);
      return NextResponse.json({ ok: true, ignored: "no_user" });
    }

    // Team subscriptions carry the workspace id; quantity = number of seats.
    let workspaceId: string | null = existing?.workspaceId ?? null;
    if (!workspaceId && variant.plan === "team" && payload.meta?.custom_data?.workspace_id) {
      const [w] = await db.select({ id: schema.workspaces.id }).from(schema.workspaces)
        .where(eq(schema.workspaces.id, String(payload.meta.custom_data.workspace_id))).limit(1);
      workspaceId = w?.id ?? null;
    }
    if (variant.plan === "team" && !workspaceId) {
      console.error(`[SI billing] Team subscription ${subId} has no matching workspace.`);
      return NextResponse.json({ ok: true, ignored: "no_workspace" });
    }
    const quantity = Math.max(1, Number(a.first_subscription_item?.quantity ?? a.quantity ?? 1) || 1);

    const values = {
      userId,
      workspaceId,
      quantity,
      provider: PROVIDER_NAME,
      providerSubscriptionId: subId,
      providerCustomerId: a.customer_id != null ? String(a.customer_id) : null,
      plan: variant.plan,
      interval: variant.interval,
      status: String(a.status),
      renewsAt: a.renews_at ? new Date(a.renews_at) : null,
      endsAt: a.ends_at ? new Date(a.ends_at) : null,
      cardBrand: a.card_brand ?? null,
      cardLastFour: a.card_last_four ?? null,
      updatedAt: new Date(),
    };
    await db.insert(subscriptions).values(values)
      .onConflictDoUpdate({ target: subscriptions.providerSubscriptionId, set: values });

    if (workspaceId) {
      await syncWorkspace(workspaceId);
      console.log(`[SI billing] ${eventName}: team subscription ${subId} is ${values.status} (${quantity} seats) for workspace ${workspaceId}`);
    } else {
      const plan = await syncUserPlan(userId);
      console.log(`[SI billing] ${eventName}: subscription ${subId} is ${values.status}; user ${userId} is now on ${plan}`);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    // Let Lemon Squeezy retry, and forget this delivery so the retry is processed.
    console.error("[SI billing] webhook failed", e);
    await db.delete(schema.webhookEvents).where(eq(schema.webhookEvents.id, eventId));
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
