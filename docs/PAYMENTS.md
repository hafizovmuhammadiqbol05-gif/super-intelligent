# Turning on payments (Lemon Squeezy)

SI uses **Lemon Squeezy** as its *merchant of record*: it charges customers in 100+ countries
(cards, PayPal, Apple Pay), calculates and pays sales tax/VAT everywhere, sends receipts,
and pays you out (bank payouts are listed as available for Uzbekistan; confirm for your country when you sign up).

## 1. Create your store
1. Sign up at https://app.lemonsqueezy.com and create a store.
2. Keep **Test mode** on while setting up: test payments use fake cards and move no real money.
3. Before going live, Lemon Squeezy reviews your store. They want a live website with
   pricing, **Terms of Service**, a **Privacy Policy** and a **Refund policy** (Phase 4 adds these).

## 2. Create the products
Create one product, **SI Subscription**, with four *subscription* variants:

| Variant | Price | Billing |
|---|---|---|
| Plus Monthly | $8 | every month |
| Plus Yearly | $80 | every year |
| Pro Monthly | $20 | every month |
| Pro Yearly | $200 | every year |

Each variant has an ID (shown in its URL or under *Variant ID*). The prices must match `src/lib/plans.ts`.

## 3. API key and store ID
- *Settings → API* → create an API key → `LEMONSQUEEZY_API_KEY`
- *Settings → Stores* → the numeric store ID → `LEMONSQUEEZY_STORE_ID`

## 4. Webhook (how SI learns someone paid)
*Settings → Webhooks → +*
- **URL:** `https://YOUR-DOMAIN/api/webhooks/lemonsqueezy` (needs a public address; see Phase 4)
- **Signing secret:** type a long random string, and put the same string in `LEMONSQUEEZY_WEBHOOK_SECRET`
- **Events:** tick every `subscription_*` event

## 5. Fill in `.env` and restart
```
LEMONSQUEEZY_API_KEY=...
LEMONSQUEEZY_STORE_ID=...
LEMONSQUEEZY_WEBHOOK_SECRET=...
LEMONSQUEEZY_VARIANT_PLUS_MONTHLY=...
LEMONSQUEEZY_VARIANT_PLUS_YEARLY=...
LEMONSQUEEZY_VARIANT_PRO_MONTHLY=...
LEMONSQUEEZY_VARIANT_PRO_YEARLY=...
```
The pricing screen switches from "Payments open soon" to real **Get Plus / Get Pro** buttons automatically.
Leave a variant empty to hide that option (for example, monthly only).

## 6. Test a purchase
In test mode, buy Plus with card `4242 4242 4242 4242`, any future date and any CVC.
Within seconds the user's plan in SI changes to Plus (Settings shows "Renews on …").
Then try cancelling from **Manage billing** and check that access lasts until the period ends.

## How it works
- **Checkout:** SI creates a personal checkout link that carries the user's id, so payments are always matched to the right account.
- **Webhooks** are verified with HMAC-SHA256 signatures, processed once only (retries are ignored), and retried by Lemon Squeezy if SI was temporarily down.
- **Access rules:** active, trial and past-due (grace period while the card is retried) keep the paid plan. Cancelled keeps it until the paid period ends. Unpaid, paused or expired drop to Free.
- **Manage billing** opens Lemon Squeezy's customer portal: change plan, update card, download invoices, cancel.
- **Deleting an account** cancels the subscription first, so nobody is charged after leaving.
- **Admin plan changes** (for gifts or testers) are overwritten the next time that user's subscription changes.
