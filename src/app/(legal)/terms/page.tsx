import type { Metadata } from "next";
import { env } from "@/lib/env";
import { PLANS } from "@/lib/plans";

export const metadata: Metadata = { title: "Terms of Service — SI" };
const UPDATED = "November 26, 2026";

// Template written for SI's actual features. Have a lawyer in your country review it before launch.
export default function Terms() {
  const name = env.LEGAL_NAME, email = env.CONTACT_EMAIL;
  return (
    <>
      <h1>Terms of Service</h1>
      <p className="muted">Last updated: {UPDATED}</p>
      <p>These Terms govern your use of SI (the &quot;Service&quot;), operated by {name} (&quot;we&quot;, &quot;us&quot;). By using SI you agree to these Terms. If you do not agree, please do not use the Service.</p>

      <h2>1. The Service</h2>
      <p>SI is an AI assistant that answers questions and helps with tasks. Answers are generated automatically by artificial-intelligence models and <strong>may be inaccurate, incomplete or out of date</strong>. Do not rely on SI for medical, legal, financial or other professional advice, and check important information independently.</p>

      <h2>2. Who can use SI</h2>
      <p>You must be at least 13 years old (or the minimum age required in your country) to use SI. If you are under 18, you need permission from a parent or guardian.</p>

      <h2>3. Your account</h2>
      <p>You are responsible for keeping your login details secure and for activity under your account. Tell us at {email} if you believe your account has been compromised.</p>

      <h2>4. Acceptable use</h2>
      <p>You agree not to use SI to:</p>
      <ul>
        <li>break any law or infringe anyone&apos;s rights;</li>
        <li>create content that sexually exploits minors, promotes violence or terrorism, or harasses others;</li>
        <li>create malware, phishing, spam, or attempt to gain unauthorized access to systems;</li>
        <li>generate content meant to deceive people, such as impersonation or fraud;</li>
        <li>overload, scrape or reverse-engineer the Service, or get around usage limits.</li>
      </ul>
      <p>We may suspend or close accounts that break these rules.</p>

      <h2>5. Your content</h2>
      <p>You own what you type into SI and the answers you receive, to the extent the law allows. You give us permission to store and process your content only to run, secure and improve the Service. We do not sell your content.</p>

      <h2>6. Plans, payments and cancellation</h2>
      <p>SI offers a free plan and paid plans (Plus at ${PLANS.plus.priceUsd}/month and Pro at ${PLANS.pro.priceUsd}/month, or discounted yearly). Each plan has daily usage limits shown on the pricing page; limits reset at 00:00 UTC. Paid plans renew automatically until cancelled.</p>
      <p>Payments are processed by our reseller and Merchant of Record, <strong>Lemon Squeezy</strong>, which handles billing, taxes and receipts. You can cancel at any time from <em>Settings → Manage billing</em>; you keep access until the end of the period you paid for. See our <a href="/refunds">Refund Policy</a>.</p>
      <p>We may change prices or limits with at least 14 days&apos; notice for existing subscribers.</p>

      <h2>7. Availability</h2>
      <p>We work to keep SI available, but we do not guarantee it will always be uninterrupted or error-free. Features may change over time.</p>

      <h2>8. Disclaimer and limitation of liability</h2>
      <p>The Service is provided &quot;as is&quot;. To the maximum extent permitted by law, we are not liable for indirect or consequential losses, or for decisions you make based on AI answers. Our total liability is limited to the amount you paid us in the 12 months before the claim.</p>

      <h2>9. Ending your use</h2>
      <p>You can delete your account at any time in <em>Settings</em>. This permanently deletes your chats and cancels any subscription.</p>

      <h2>10. Changes</h2>
      <p>We may update these Terms. If the changes are significant we will tell you in the app or by email before they take effect.</p>

      <h2>11. Contact</h2>
      <p>Questions? Email <a href={`mailto:${email}`}>{email}</a>.</p>
    </>
  );
}
