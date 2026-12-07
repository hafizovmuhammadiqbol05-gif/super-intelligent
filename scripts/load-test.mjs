// Load test: N people chatting at the same moment, each a brand-new guest (new account row,
// limits check, history load, full streamed answer, saving). Usage:
//   node scripts/load-test.mjs [concurrent=200] [url=http://localhost:3002]
const N = Number(process.argv[2] ?? 200);
const U = process.argv[3] ?? "http://localhost:3002";

async function oneChat() {
  const t0 = performance.now();
  let first = 0;
  const r = await fetch(`${U}/api/chat`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "Hello! Tell me something interesting.", mode: "fast" }),
  });
  if (!r.ok || !r.body) return { ok: false, status: r.status, ms: performance.now() - t0 };
  const reader = r.body.getReader();
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!first) first = performance.now() - t0;
    text += new TextDecoder().decode(value);
  }
  return { ok: text.includes('"t":"done"') && !text.includes('"t":"error"'), status: r.status, ms: performance.now() - t0, firstMs: first };
}

const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? 0); };

console.log(`\nStarting ${N} chats at the same moment against ${U} …`);
const t0 = performance.now();
const results = await Promise.all(Array.from({ length: N }, () => oneChat().catch((e) => ({ ok: false, status: String(e.message), ms: 0 }))));
const secs = (performance.now() - t0) / 1000;
const ok = results.filter((r) => r.ok);
const fails = results.filter((r) => !r.ok);
console.log(`\n  Completed:            ${ok.length}/${N} chats in ${secs.toFixed(1)}s`);
console.log(`  First words appear:   median ${pct(ok.map((r) => r.firstMs), 50)} ms, 95% within ${pct(ok.map((r) => r.firstMs), 95)} ms`);
console.log(`  Full answer:          median ${pct(ok.map((r) => r.ms), 50)} ms, 95% within ${pct(ok.map((r) => r.ms), 95)} ms (the mock AI itself takes ~2000 ms)`);
if (fails.length) console.log(`  Failures:             ${fails.length} (${[...new Set(fails.map((f) => f.status))].join(", ")})`);
console.log("");
