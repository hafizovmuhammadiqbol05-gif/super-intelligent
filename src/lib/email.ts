import "server-only";
import { env } from "@/lib/env";

/**
 * Sends a transactional email through Resend (https://resend.com).
 * Without RESEND_API_KEY (local development) the email is printed to the server log instead,
 * so you can still click password-reset links while testing.
 */
export async function sendEmail(to: string, subject: string, text: string, html: string) {
  if (!env.RESEND_API_KEY) {
    console.log(`\n[SI email — dev mode, not sent]\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to, subject, text, html }),
  });
  if (!res.ok) console.error("[SI] email failed", res.status, await res.text().catch(() => ""));
}

export function emailLayout(title: string, body: string, button?: { label: string; url: string }) {
  const btn = button
    ? `<p style="margin:28px 0"><a href="${button.url}" style="background:#6d4aff;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600">${button.label}</a></p>`
    : "";
  return `<div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#14161b">
    <div style="font-weight:700;font-size:22px;margin-bottom:18px">SI</div>
    <h1 style="font-size:20px">${title}</h1><p style="line-height:1.6">${body}</p>${btn}
    <p style="color:#6b7280;font-size:13px">If you didn't request this, you can safely ignore this email.</p></div>`;
}
