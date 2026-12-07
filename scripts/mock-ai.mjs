// Fake DeepSeek-compatible server for load testing (no cost). Streams ~40 tokens over ~2 seconds.
// Usage: node scripts/mock-ai.mjs  (port 4600) and set DEEPSEEK_BASE_URL=http://127.0.0.1:4600 + DEEPSEEK_API_KEY=anything
import http from "http";
const server = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c));
  req.on("end", () => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    let i = 0;
    const timer = setInterval(() => {
      if (i < 40) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `word${i} ` } }] })}\n\n`);
      else {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {} }], usage: { prompt_tokens: 120, completion_tokens: 40, prompt_cache_hit_tokens: 0 } })}\n\n`);
        res.end("data: [DONE]\n\n"); clearInterval(timer);
      }
      i++;
    }, 50);
    res.on("close", () => clearInterval(timer)); // (req "close" fires once the body is read in Node 24+)
  });
});
server.listen(4600, () => console.log("mock AI on 4600"));
