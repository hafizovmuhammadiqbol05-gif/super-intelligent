import "server-only";
import crypto from "crypto";
import { env } from "@/lib/env";

/**
 * Lemon Squeezy adapter. Lemon Squeezy is the "merchant of record": it charges the customer,
 * handles sales tax/VAT in every country, and pays you out. Docs: https://docs.lemonsqueezy.com/api
 */
const API = "https://api.lemonsqueezy.com/v1";
export type Interval = "month" | "year";
type PaidPlan = "plus" | "pro" | "team";

function variants(): { id: string; plan: PaidPlan; interval: Interval }[] {
  return [
    { id: env.LEMONSQUEEZY_VARIANT_PLUS_MONTHLY, plan: "plus", interval: "month" },
    { id: env.LEMONSQUEEZY_VARIANT_PLUS_YEARLY, plan: "plus", interval: "year" },
    { id: env.LEMONSQUEEZY_VARIANT_PRO_MONTHLY, plan: "pro", interval: "month" },
    { id: env.LEMONSQUEEZY_VARIANT_PRO_YEARLY, plan: "pro", interval: "year" },
    { id: env.LEMONSQUEEZY_VARIANT_TEAM_MONTHLY, plan: "team", interval: "month" },
    { id: env.LEMONSQUEEZY_VARIANT_TEAM_YEARLY, plan: "team", interval: "year" },
  ].filter((v) => v.id) as { id: string; plan: PaidPlan; interval: Interval }[];
}

export const isConfigured = () =>
  Boolean(env.LEMONSQUEEZY_API_KEY && env.LEMONSQUEEZY_STORE_ID && env.LEMONSQUEEZY_WEBHOOK_SECRET && variants().length);

/** Which intervals are sellable for a plan (only those whose variant IDs are set). */
export function availableIntervals(plan: PaidPlan): Interval[] {
  return variants().filter((v) => v.plan === plan).map((v) => v.interval);
}

export const variantFor = (plan: PaidPlan, interval: Interval) => variants().find((v) => v.plan === plan && v.interval === interval)?.id;
export const planForVariant = (variantId: string | number) => variants().find((v) => v.id === String(variantId));

async function call<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.api+json",
      "Content-Type": "application/vnd.api+json",
      Authorization: `Bearer ${env.LEMONSQUEEZY_API_KEY}`,
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    console.error(`[SI billing] Lemon Squeezy ${init.method ?? "GET"} ${path} → ${res.status}`, (await res.text()).slice(0, 500));
    throw new Error("billing_provider_error");
  }
  return res.status === 204 ? (null as T) : res.json();
}

/** Creates a hosted checkout page for this user and returns its URL. */
export async function createCheckout(opts: {
  variantId: string; userId: string; email: string | null; name: string | null; redirectUrl: string;
  workspaceId?: string; quantity?: number; // team checkouts: one seat per unit
}) {
  const r = await call("/checkouts", {
    method: "POST",
    body: JSON.stringify({
      data: {
        type: "checkouts",
        attributes: {
          checkout_data: {
            email: opts.email ?? undefined,
            name: opts.name ?? undefined,
            // comes back in every webhook so we know who (and which team) paid
            custom: { user_id: opts.userId, ...(opts.workspaceId && { workspace_id: opts.workspaceId }) },
            ...(opts.quantity && opts.quantity > 1 && { variant_quantities: [{ variant_id: Number(opts.variantId), quantity: opts.quantity }] }),
          },
          product_options: { redirect_url: opts.redirectUrl, enabled_variants: [Number(opts.variantId)] },
          checkout_options: { embed: false, media: false, logo: true },
        },
        relationships: {
          store: { data: { type: "stores", id: env.LEMONSQUEEZY_STORE_ID } },
          variant: { data: { type: "variants", id: opts.variantId } },
        },
      },
    }),
  });
  return r.data.attributes.url as string;
}

/** Fresh, signed link to the customer portal (update card, change plan, cancel, invoices). */
export async function customerPortalUrl(subscriptionId: string): Promise<string | null> {
  const r = await call(`/subscriptions/${subscriptionId}`);
  return r.data?.attributes?.urls?.customer_portal ?? null;
}

/** Cancels a subscription (used when someone deletes their account). */
export async function cancelSubscription(subscriptionId: string) {
  await call(`/subscriptions/${subscriptionId}`, { method: "DELETE" });
}

/** Verifies that a webhook really came from Lemon Squeezy (HMAC-SHA256 of the raw body). */
export function verifySignature(rawBody: string, signature: string | null): boolean {
  if (!signature || !env.LEMONSQUEEZY_WEBHOOK_SECRET) return false;
  const expected = crypto.createHmac("sha256", env.LEMONSQUEEZY_WEBHOOK_SECRET).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8"), b = Buffer.from(signature, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
