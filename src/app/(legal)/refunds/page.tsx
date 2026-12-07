import type { Metadata } from "next";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Refund Policy — SI" };
const UPDATED = "November 26, 2026";

export default function Refunds() {
  const email = env.CONTACT_EMAIL;
  return (
    <>
      <h1>Refund Policy</h1>
      <p className="muted">Last updated: {UPDATED}</p>

      <h2>Cancel anytime</h2>
      <p>You can cancel your Plus or Pro subscription at any time in <em>Settings → Manage billing</em>. After cancelling, you keep your paid plan until the end of the current billing period, and you will not be charged again.</p>

      <h2>14-day refund</h2>
      <p>If you are not happy with your first payment for a plan, email <a href={`mailto:${email}`}>{email}</a> within <strong>14 days</strong> of the charge and we will refund it in full. This applies to your first monthly or yearly payment for each plan.</p>

      <h2>Renewals</h2>
      <p>Renewal payments are generally not refundable, but if you forgot to cancel and have barely used SI since the renewal, contact us within 7 days and we will look at it fairly.</p>

      <h2>Your legal rights</h2>
      <p>Nothing in this policy limits rights you have under consumer-protection laws in your country.</p>

      <h2>How refunds are paid</h2>
      <p>Refunds are processed by our payment partner Lemon Squeezy to the original payment method. They usually appear within 5–10 business days, depending on your bank.</p>
    </>
  );
}
