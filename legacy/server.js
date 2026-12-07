// SI — Super Intelligent AI
// Zero-dependency Node.js server: serves the web app and proxies chat to DeepSeek with streaming.
const http = require("http");
const fs = require("fs");
const path = require("path");

// ---- Load .env (no dependencies) ----
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const PORT = Number(process.env.PORT) || 3000;
const API_KEY = process.env.DEEPSEEK_API_KEY || "";
const BASE_URL = process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";
const MODELS = { fast: "deepseek-chat", think: "deepseek-reasoner" };
const PUBLIC_DIR = path.join(__dirname, "public");

const SYSTEM_PROMPT = `You are SI (Super Intelligent), a helpful, accurate and friendly AI assistant.
- Always reply in the same language the user writes in.
- Be clear and well-structured. Use Markdown (headings, lists, tables, code blocks) when it helps.
- If you are not sure about something, say so honestly instead of guessing.
- Today's date is ${new Date().toISOString().slice(0, 10)}.`;

// ---- Simple per-IP rate limiting ----
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MIN) || 20;
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  return list.length > RATE_LIMIT;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) if (!list.some((t) => now - t < 60_000)) hits.delete(ip);
}, 60_000).unref();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

function sendJSON(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("too_large")); req.destroy(); }
      else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function handleChat(req, res) {
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  if (rateLimited(ip)) return sendJSON(res, 429, { error: "rate_limited" });
  if (!API_KEY) return sendJSON(res, 500, { error: "missing_api_key" });

  let body;
  try { body = JSON.parse(await readBody(req)); }
  catch { return sendJSON(res, 400, { error: "bad_request" }); }

  // Validate and trim conversation
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, 32_000) }))
    .slice(-40);
  if (!messages.length || messages[messages.length - 1].role !== "user")
    return sendJSON(res, 400, { error: "bad_request" });

  const model = MODELS[body.mode] || MODELS.fast;
  const controller = new AbortController();
  res.on("close", () => controller.abort());

  let upstream;
  try {
    upstream = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify({
        model,
        stream: true,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      }),
      signal: controller.signal,
    });
  } catch (e) {
    if (controller.signal.aborted) return;
    return sendJSON(res, 502, { error: "upstream_unreachable" });
  }

  if (!upstream.ok) {
    const text = await upstream.text().catch(() => "");
    console.error("DeepSeek error", upstream.status, text.slice(0, 300));
    const code = upstream.status === 401 ? "invalid_api_key" : upstream.status === 402 ? "insufficient_balance" : "upstream_error";
    return sendJSON(res, 502, { error: code });
  }

  // Re-emit a simplified event stream: {t:"text"|"think", d:"..."}
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for await (const chunk of upstream.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        const s = line.trim();
        if (!s.startsWith("data:")) continue;
        const data = s.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const delta = JSON.parse(data).choices?.[0]?.delta || {};
          if (delta.reasoning_content) res.write(`data: ${JSON.stringify({ t: "think", d: delta.reasoning_content })}\n\n`);
          if (delta.content) res.write(`data: ${JSON.stringify({ t: "text", d: delta.content })}\n\n`);
        } catch { /* ignore keep-alive / partial lines */ }
      }
    }
    res.write(`data: ${JSON.stringify({ t: "done" })}\n\n`);
  } catch (e) {
    if (!controller.signal.aborted) res.write(`data: ${JSON.stringify({ t: "error", d: "stream_interrupted" })}\n\n`);
  }
  res.end();
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (urlPath === "/") urlPath = "/index.html";
  const filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      // SPA fallback
      return fs.readFile(path.join(PUBLIC_DIR, "index.html"), (e2, html) => {
        if (e2) { res.writeHead(404); return res.end("Not found"); }
        res.writeHead(200, { "Content-Type": MIME[".html"] });
        res.end(html);
      });
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/chat") return handleChat(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) sendJSON(res, 500, { error: "server_error" }); else res.end();
  });
  if (req.method === "GET" && req.url === "/api/health")
    return sendJSON(res, 200, { ok: true, configured: Boolean(API_KEY) });
  if (req.method === "GET") return serveStatic(req, res);
  res.writeHead(405); res.end();
});

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`Port ${PORT} is already in use. Change PORT in .env to another number (e.g. 3005).`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`SI is running at http://localhost:${PORT}`);
  if (!API_KEY) console.warn("WARNING: DEEPSEEK_API_KEY is not set. Add it to .env");
});
