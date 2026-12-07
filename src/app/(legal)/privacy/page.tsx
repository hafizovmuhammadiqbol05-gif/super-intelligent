import type { Metadata } from "next";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Privacy Policy — SI" };
const UPDATED = "November 26, 2026";

// Describes exactly what SI's code collects. Update it whenever you add a new data source or service.
export default function Privacy() {
  const name = env.LEGAL_NAME, email = env.CONTACT_EMAIL;
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className="muted">Last updated: {UPDATED}</p>
      <p>This policy explains what information SI collects, why, and the choices you have. SI is operated by {name}. Contact: <a href={`mailto:${email}`}>{email}</a>.</p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your name, email address and password (stored only as a secure scrambled hash), or your Google profile name, email and picture if you sign in with Google.</li>
        <li><strong>Your chats:</strong> the messages you send and the answers SI gives, so you can see your history on any device.</li>
        <li><strong>Usage data:</strong> how many messages you send and the amount of AI processing used, to apply plan limits and manage costs.</li>
        <li><strong>Technical data:</strong> your IP address and browser type, used briefly for security and abuse prevention.</li>
        <li><strong>Payment status:</strong> your plan, subscription status, renewal date, and card brand and last four digits. Full card details are handled by Lemon Squeezy and never reach our servers.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>to provide the Service and generate answers;</li>
        <li>to keep your account secure and prevent abuse;</li>
        <li>to apply plan limits and process subscriptions;</li>
        <li>to send essential emails (email confirmation, password reset). We do not send marketing emails without your consent.</li>
      </ul>
      <p>We do <strong>not</strong> sell your personal data, and we do not use your chats for advertising.</p>

      <h2>Services that process data for us</h2>
      <ul>
        <li><strong>DeepSeek</strong>: the AI model provider. Your messages are sent to DeepSeek to generate answers.</li>
        <li><strong>Lemon Squeezy</strong>: payments, taxes and invoices (Merchant of Record).</li>
        <li><strong>Resend</strong>: sending account emails.</li>
        <li><strong>Google</strong>: only if you choose &quot;Continue with Google&quot;.</li>
        <li><strong>Our hosting and database providers</strong>: to run SI and store data.</li>
      </ul>
      <p>Some of these providers are located outside your country, including in the United States and China. Where required, we rely on appropriate safeguards for international transfers.</p>

      <h2>Cookies and local storage</h2>
      <p>SI uses one essential cookie to keep you signed in, plus short-lived cookies during Google sign-in. Your browser also stores your preferences (language, theme, mode). We do not use advertising or tracking cookies, so no cookie banner is needed.</p>

      <h2>How long we keep data</h2>
      <p>We keep your account and chats until you delete them. Deleting a chat removes it immediately. Deleting your account permanently removes your account, chats and usage history from our database; copies in encrypted backups expire on our database provider&apos;s backup schedule.</p>

      <h2>Your rights</h2>
      <p>Depending on where you live (for example under the GDPR in Europe), you can ask to access, correct, export or delete your data, or object to how it is used. You can delete chats and your whole account yourself in the app. For anything else, email <a href={`mailto:${email}`}>{email}</a>; we answer within 30 days.</p>

      <h2>Security</h2>
      <p>We use encrypted connections (HTTPS), hashed passwords, signed sessions and access controls. No system is perfectly secure, but we work to protect your data.</p>

      <h2>Children</h2>
      <p>SI is not intended for children under 13. If you believe a child has given us data, contact us and we will delete it.</p>

      <h2>Changes</h2>
      <p>We will update this page when our practices change and tell you about significant changes in the app.</p>
    </>
  );
}
