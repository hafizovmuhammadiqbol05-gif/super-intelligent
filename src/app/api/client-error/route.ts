import { NextRequest, NextResponse } from "next/server";
import { clientIp } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Receives JavaScript errors from users' browsers and writes them to the server log,
 * so you hear about bugs without users having to report them. Rate-limited per IP.
 * (To use Sentry instead later, forward these to Sentry here.)
 */
export async function POST(req: NextRequest) {
  if (!(await rateLimit(`clienterr:${clientIp(req)}`, 20, 600_000)).ok) return new NextResponse(null, { status: 204 });
  const raw = (await req.text().catch(() => "")).slice(0, 4000);
  try {
    const e = JSON.parse(raw);
    console.error(JSON.stringify({
      level: "error", source: "browser", at: new Date().toISOString(),
      message: String(e.message ?? "").slice(0, 500), url: String(e.url ?? "").slice(0, 200),
      stack: String(e.stack ?? "").slice(0, 2000), ua: req.headers.get("user-agent")?.slice(0, 200),
    }));
  } catch { /* ignore malformed reports */ }
  return new NextResponse(null, { status: 204 });
}
