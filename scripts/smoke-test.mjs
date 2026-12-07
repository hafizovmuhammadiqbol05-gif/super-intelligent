// SI smoke test — checks every major feature end to end against a running SI.
// Run before every launch/update:   npm run smoke            (or: node scripts/smoke-test.mjs https://your-domain.com)
// Uses a throwaway account that is deleted at the end. Uses ~6 real AI messages.
const U = (process.argv[2] ?? "http://localhost:3002").replace(/\/$/, "");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`  ${ok ? "✅" : "❌"} ${name}${detail ? `  — ${detail}` : ""}`); };
const client = () => {
  let cookie = "";
  const req = async (path, method = "GET", body, form = false, headers = {}) => {
    const r = await fetch(U + path, { method, headers: { cookie, ...headers, ...(body && !form ? { "Content-Type": "application/json" } : {}) }, body: body ? (form ? body : JSON.stringify(body)) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0];
    return r;
  };
  const json = async (...a) => { const r = await req(...a); return [r.status, await r.json().catch(() => null), r]; };
  const chat = async (body) => {
    const r = await req("/api/chat", "POST", { mode: "fast", ...body });
    const t = await r.text();
    const ev = [...t.matchAll(/^data: (.*)$/gm)].map((m) => { try { return JSON.parse(m[1]); } catch { return {}; } });
    return { status: r.status, conv: ev.find((e) => e.t === "meta")?.conversationId, text: ev.filter((e) => e.t === "text").map((e) => e.d).join(""), error: ev.find((e) => e.t === "error")?.d ?? (r.status !== 200 ? t.slice(0, 120) : undefined) };
  };
  return { req, json, chat };
};

console.log(`\nSI smoke test → ${U}\n`);
const ts = Date.now(), email = `smoke-${ts}@example.com`, pw = "SmokeTest123!";
const a = client();

// 1. Basics
const [hs, health] = await a.json("/api/health");
check("Health check", hs === 200 && health?.database, `db ${health?.dbMs}ms`);
for (const p of ["/", "/terms", "/privacy", "/refunds", "/developers", "/manifest.webmanifest", "/sw.js", "/robots.txt"]) {
  const r = await a.req(p); check(`Page ${p}`, r.status === 200);
}
const home = await a.req("/");
check("Security headers", !!home.headers.get("x-content-type-options") && !!home.headers.get("x-frame-options"));

// 2. Guest chat
const g = await a.chat({ content: "Reply with exactly the word: pong" });
check("Guest chat (AI answers)", g.status === 200 && /pong/i.test(g.text), g.error ?? g.text.slice(0, 40));

// 3. Accounts
let [s] = await a.json("/api/auth/signup", "POST", { name: "Smoke Test", email, password: pw });
check("Sign up", s === 200);
const [, convs] = await a.json("/api/conversations");
check("Guest chat kept after sign-up", convs?.conversations?.some((c) => c.id === g.conv));
[s] = await a.json("/api/auth/logout", "POST"); check("Log out", s === 200);
[s] = await a.json("/api/auth/login", "POST", { email, password: "wrong-password1" }); check("Wrong password rejected", s === 401);
[s] = await a.json("/api/auth/login", "POST", { email, password: pw }); check("Log in", s === 200);

// 4. Files + assistants + personalization
const f = new FormData(); f.append("file", new Blob(["Project codename: NAVOI-7\n"], { type: "text/plain" }), "notes.txt");
const [fs, file] = await a.json("/api/files", "POST", f, true);
check("Upload a file", fs === 200 && !!file?.id);
const fc = await a.chat({ content: "What is the project codename in my file? Answer with the codename only.", attachmentIds: [file?.id] });
check("AI reads the file", /NAVOI-7/i.test(fc.text), fc.error ?? fc.text.slice(0, 40));
const tc = await a.chat({ content: "What is 2+2? One word.", assistant: "tutor" });
check("Specialist assistant", tc.status === 200 && !!tc.text, tc.error);
[s] = await a.json("/api/account", "PATCH", { aboutMe: "My favourite city is Khiva." });
const pc = await a.chat({ content: "What is my favourite city? One word." });
check("Personalization remembered", /khiva/i.test(pc.text), pc.error ?? pc.text.slice(0, 40));

// 5. Plans & usage
const [, usage] = await a.json("/api/usage");
check("Usage counted", usage?.used?.fast >= 4, JSON.stringify(usage?.used));

// 6. Developer API (OpenAI-compatible)
const [ks, key] = await a.json("/api/account/api-keys", "POST", { name: "smoke" });
check("Create API key", ks === 200 && key?.key?.startsWith("si_live_"));
const api = await fetch(`${U}/api/v1/chat/completions`, { method: "POST", headers: { Authorization: `Bearer ${key?.key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "si-fast", messages: [{ role: "user", content: "Reply with: ok" }] }) });
const apiJson = await api.json().catch(() => ({}));
check("API chat completion", api.status === 200 && !!apiJson.choices?.[0]?.message?.content, apiJson.error?.message);
const bad = await fetch(`${U}/api/v1/models`, { headers: {} }); check("API models list", bad.status === 200);

// 7. Teams
[s] = await a.json("/api/team", "POST", { name: "Smoke Team" }); check("Create team", s === 200);
[s] = await a.json("/api/team/invites", "POST", { email: `invitee-${ts}@example.com` }); check("Invite teammate", s === 200);
[s] = await a.json("/api/team", "DELETE"); check("Delete team", s === 200);

// 8. Clean up
[s] = await a.json("/api/account", "DELETE", { password: pw, confirm: "DELETE" }); check("Delete account (cleanup)", s === 200);

console.log(`\n${fail ? "❌" : "✅"} ${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
