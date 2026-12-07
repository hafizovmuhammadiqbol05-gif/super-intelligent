import type { Metadata } from "next";
import { env } from "@/lib/env";
import { PLANS } from "@/lib/plans";

export const metadata: Metadata = { title: "Developer API — SI", description: "Build with SI: an OpenAI-compatible chat API." };

/** Public API documentation. Uses the shared legal-page layout (header, nav, footer). */
export default function Developers() {
  const base = `${env.APP_URL}/api/v1`;
  const curl = `curl ${base}/chat/completions \\
  -H "Authorization: Bearer $SI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "si-fast",
    "messages": [{ "role": "user", "content": "Explain photosynthesis in one sentence." }]
  }'`;
  const python = `from openai import OpenAI   # pip install openai

client = OpenAI(base_url="${base}", api_key="si_live_...")

reply = client.chat.completions.create(
    model="si-fast",
    messages=[{"role": "user", "content": "Write a haiku about Samarkand."}],
)
print(reply.choices[0].message.content)`;
  const js = `import OpenAI from "openai";   // npm install openai

const client = new OpenAI({ baseURL: "${base}", apiKey: process.env.SI_API_KEY });

const stream = await client.chat.completions.create({
  model: "si-think",
  messages: [{ role: "user", content: "Plan a 3-day trip to Bukhara." }],
  stream: true,
});
for await (const chunk of stream) process.stdout.write(chunk.choices[0]?.delta?.content ?? "");`;

  return (
    <>
      <h1>SI Developer API</h1>
      <p>Add SI&apos;s intelligence to your own website, app or bot. The API is <strong>OpenAI-compatible</strong>: if your code already works with OpenAI, change the base URL and the key, and it works with SI.</p>

      <h2>1. Get a key</h2>
      <p>Sign in to SI → <em>Settings → Developer API → Create key</em>. Keys start with <code>si_live_</code> and are shown once, so store them as a secret (environment variable) and never put them in website code that visitors can see.</p>

      <h2>2. Base URL and models</h2>
      <p>Base URL: <code>{base}</code></p>
      <table>
        <thead><tr><th>Model</th><th>Best for</th></tr></thead>
        <tbody>
          <tr><td><code>si-fast</code></td><td>Quick everyday answers, chat, writing, translation</td></tr>
          <tr><td><code>si-think</code></td><td>Hard problems: maths, logic, planning, code. The reasoning is returned in <code>reasoning_content</code>.</td></tr>
        </tbody>
      </table>

      <h2>3. Examples</h2>
      <h3>curl</h3>
      <pre className="doc-code"><code>{curl}</code></pre>
      <h3>Python</h3>
      <pre className="doc-code"><code>{python}</code></pre>
      <h3>JavaScript (streaming)</h3>
      <pre className="doc-code"><code>{js}</code></pre>

      <h2>Endpoints</h2>
      <ul>
        <li><code>POST /api/v1/chat/completions</code>: send <code>model</code> and <code>messages</code> (roles <code>system</code>, <code>user</code>, <code>assistant</code>). Set <code>&quot;stream&quot;: true</code> for live tokens. Other OpenAI options are accepted and ignored.</li>
        <li><code>GET /api/v1/models</code>: lists the models.</li>
      </ul>

      <h2>Limits</h2>
      <p>API calls use the same daily allowance as your SI plan (resets 00:00 UTC), and each key can make up to 60 requests per minute.</p>
      <table>
        <thead><tr><th>Plan</th><th>si-fast / day</th><th>si-think / day</th></tr></thead>
        <tbody>
          {(["free", "plus", "pro"] as const).map((p) => (
            <tr key={p}><td>{PLANS[p].name}</td><td>{PLANS[p].fastPerDay.toLocaleString("en-US")}</td><td>{PLANS[p].thinkPerDay.toLocaleString("en-US")}</td></tr>
          ))}
        </tbody>
      </table>

      <h2>Errors</h2>
      <p>Errors use OpenAI&apos;s format <code>{`{ "error": { "message", "type", "code" } }`}</code>: <code>401 invalid_api_key</code>, <code>404 model_not_found</code>, <code>429 rate_limited</code> or <code>daily_limit_reached</code>, <code>400 invalid_request</code>, <code>5xx upstream_error</code>.</p>

      <h2>Support</h2>
      <p>Questions or higher limits: <a href={`mailto:${env.CONTACT_EMAIL}`}>{env.CONTACT_EMAIL}</a>.</p>
    </>
  );
}
