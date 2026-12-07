import "server-only";
import { env } from "@/lib/env";

/**
 * Rate limiter with two stores:
 * - Redis (Upstash REST) when UPSTASH_REDIS_REST_URL/TOKEN are set: shared by ALL servers — needed
 *   once SI runs on more than one machine.
 * - In-memory sliding window otherwise: correct for a single server and for local development.
 * If Redis is unreachable we fall back to memory (fail open), so an outage never blocks every user.
 */
type Result = { ok: boolean; retryAfter: number };
const hits = new Map<string, number[]>();

function memory(key: string, limit: number, windowMs: number): Result {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    hits.set(key, list);
    return { ok: false, retryAfter: Math.ceil((windowMs - (now - list[0])) / 1000) };
  }
  list.push(now);
  hits.set(key, list);
  return { ok: true, retryAfter: 0 };
}

/** Fixed-window counter in Redis: INCR the key for this window, set its expiry on first use. */
async function redis(key: string, limit: number, windowMs: number): Promise<Result> {
  const windowId = Math.floor(Date.now() / windowMs);
  const k = `rl:${key}:${windowId}`;
  const res = await fetch(`${env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify([["INCR", k], ["PEXPIRE", k, String(windowMs), "NX"]]),
    signal: AbortSignal.timeout(1500),
  });
  if (!res.ok) throw new Error(`redis ${res.status}`);
  const [[, count]] = (await res.json()).map((r: { result: number }) => [null, r.result]);
  const ok = Number(count) <= limit;
  return { ok, retryAfter: ok ? 0 : Math.ceil(((windowId + 1) * windowMs - Date.now()) / 1000) };
}

export const usingRedis = () => Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);

export async function rateLimit(key: string, limit: number, windowMs = 60_000): Promise<Result> {
  if (usingRedis()) {
    try { return await redis(key, limit, windowMs); }
    catch (e) { console.error("[SI] rate limiter: Redis unavailable, using memory", (e as Error).message); }
  }
  return memory(key, limit, windowMs);
}

// Periodic cleanup so memory stays bounded.
const g = globalThis as unknown as { __siRlTimer?: NodeJS.Timeout };
if (!g.__siRlTimer) {
  g.__siRlTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, list] of hits) if (!list.some((t) => now - t < 3_600_000)) hits.delete(k);
  }, 60_000);
  g.__siRlTimer.unref?.();
}
