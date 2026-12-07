import "server-only";
import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";

export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, ...extra }, { status });

export const clientIp = (req: NextRequest) =>
  req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";

/** Parses and validates a JSON body. Returns the data, or a 400 response. */
export async function parseBody<T extends z.ZodTypeAny>(req: NextRequest, schema: T): Promise<z.infer<T> | NextResponse> {
  const r = schema.safeParse(await req.json().catch(() => null));
  return r.success ? r.data : fail(400, "bad_request");
}

/** Applies several rate limits at once; returns a 429 response if any is exceeded. */
export async function limit(rules: [key: string, max: number, windowMs: number][]): Promise<NextResponse | null> {
  for (const [key, max, windowMs] of rules) {
    const r = await rateLimit(key, max, windowMs);
    if (!r.ok) return fail(429, "rate_limited", { retryAfter: r.retryAfter });
  }
  return null;
}
