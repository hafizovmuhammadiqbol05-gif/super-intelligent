// Interactive helper: paste a service key, it is checked and saved into .env (never printed).
// Usage: node scripts/set-key.mjs
import fs from "fs";
import readline from "readline";

const SERVICES = [
  { key: "DEEPSEEK_API_KEY", name: "DeepSeek (AI chat)", prefix: "sk-", where: "https://platform.deepseek.com/api_keys → Create new API key" },
  { key: "GEMINI_API_KEY", name: "Google Gemini (photos & images)", prefix: "AIza", where: "https://aistudio.google.com/apikey → Create API key" },
  { key: "TAVILY_API_KEY", name: "Tavily (web search)", prefix: "tvly-", where: "https://app.tavily.com → copy the key on the home page" },
];

const rl = readline.createInterface({ input: process.stdin });
const lines = rl[Symbol.asyncIterator](); // buffers every line, so fast pastes are never lost
const ask = async (q) => { process.stdout.write(q); const { value, done } = await lines.next(); if (done) return ""; process.stdout.write(process.stdin.isTTY ? "" : "\n"); return value; };

function save(name, value) {
  const lines = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8").split(/\r?\n/) : [];
  const i = lines.findIndex((l) => l.trimStart().startsWith(name + "="));
  if (i >= 0) lines[i] = `${name}=${value}`; else lines.push(`${name}=${value}`);
  fs.writeFileSync(".env", lines.join("\n").replace(/\n*$/, "\n"));
}

console.log("\nSI key setup — paste a key and press Enter. Press Enter on an empty line to skip.\n");
for (const s of SERVICES) {
  console.log(`▶ ${s.name}\n  Get it at: ${s.where}`);
  for (;;) {
    const v = (await ask(`  Paste ${s.key}: `)).trim().replace(/^["']|["']$/g, "");
    if (!v) { console.log("  skipped\n"); break; }
    if (v.startsWith("sk-") && s.prefix !== "sk-") { console.log("  ✋ That is a DeepSeek key (starts with sk-). Copy the key from the site above instead.\n"); continue; }
    if (!v.startsWith(s.prefix)) { console.log(`  ✋ A ${s.name} key starts with "${s.prefix}". This one starts with "${v.slice(0, 4)}…". Please copy it again.\n`); continue; }
    if (/\s/.test(v)) { console.log("  ✋ The key contains spaces — copy it again.\n"); continue; }
    save(s.key, v);
    console.log("  ✅ saved to .env\n");
    break;
  }
}
rl.close();
console.log("Testing all keys…");
await import("./check-keys.mjs");
