// Checks every service key in .env with a tiny real request, and prints what works.
// Usage:  npm run check-keys
import fs from "fs";

const env = {};
for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const ok = (name, msg) => console.log(`  ✅ ${name.padEnd(27)} ${msg}`);
const bad = (name, msg) => console.log(`  ❌ ${name.padEnd(27)} ${msg}`);
const off = (name, msg) => console.log(`  ⚪ ${name.padEnd(27)} ${msg}`);
const t = (ms) => AbortSignal.timeout(ms);

async function check(name, key, fn, hint) {
  if (!env[key]) return off(name, `not set (${key}) — ${hint}`);
  try { const r = await fn(env[key]); r === true ? ok(name, "working") : bad(name, r); }
  catch (e) { bad(name, `request failed: ${e.message}`); }
}

console.log("\nSI service check\n");

await check("AI chat (DeepSeek)", "DEEPSEEK_API_KEY", async (k) => {
  const r = await fetch("https://api.deepseek.com/user/balance", { headers: { Authorization: `Bearer ${k}` }, signal: t(15000) });
  if (r.status === 401) return "key rejected — copy it again from platform.deepseek.com";
  if (!r.ok) return `HTTP ${r.status}`;
  const j = await r.json();
  const bal = j.balance_infos?.[0];
  return j.is_available === false ? `key works but balance is empty (${bal?.total_balance ?? 0} ${bal?.currency ?? ""}) — top up` : true;
}, "required");

await check("Photos & images (Gemini)", "GEMINI_API_KEY", async (k) => {
  const base = env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
  const model = env.GEMINI_VISION_MODEL || "gemini-2.5-flash";
  const r = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": k }, signal: t(30000),
    body: JSON.stringify({ contents: [{ parts: [{ text: "Reply with the word OK." }] }] }),
  });
  if (r.status === 400 || r.status === 403) return `key rejected (HTTP ${r.status}) — create a new key in AI Studio`;
  if (r.status === 404) return `model "${model}" not found — check GEMINI_VISION_MODEL`;
  if (r.status === 429) return "key works, but quota is used up — try later or enable billing";
  return r.ok ? true : `HTTP ${r.status}`;
}, "get one at aistudio.google.com/apikey");

await check("Web search (Tavily)", "TAVILY_API_KEY", async (k) => {
  const r = await fetch(`${env.TAVILY_BASE_URL || "https://api.tavily.com"}/search`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${k}` }, signal: t(20000),
    body: JSON.stringify({ query: "capital of Uzbekistan", max_results: 1 }),
  });
  if (r.status === 401) return "key rejected — copy it again from app.tavily.com";
  if (r.status === 432 || r.status === 429) return "key works, but monthly credits are used up";
  return r.ok ? true : `HTTP ${r.status}`;
}, "get one at app.tavily.com");

await check("Emails (Resend)", "RESEND_API_KEY", async (k) => {
  const r = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${k}` }, signal: t(15000) });
  if (r.status === 401 || r.status === 403) return "key rejected";
  return r.ok ? true : `HTTP ${r.status}`;
}, "optional locally — emails print to server.log");

await check("Payments (Lemon Squeezy)", "LEMONSQUEEZY_API_KEY", async (k) => {
  const r = await fetch("https://api.lemonsqueezy.com/v1/users/me", { headers: { Authorization: `Bearer ${k}`, Accept: "application/vnd.api+json" }, signal: t(15000) });
  if (r.status === 401) return "key rejected";
  return r.ok ? true : `HTTP ${r.status}`;
}, "see docs/PAYMENTS.md");

if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) ok("Google sign-in", "configured (test it by signing in)");
else off("Google sign-in", "not set — optional, see docs/DEPLOY.md step 5");

console.log("\nAfter changing .env, restart SI (stop.bat, then start.bat).\n");
