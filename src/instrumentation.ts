/**
 * Runs once when the server starts: logs startup, schedules housekeeping, and catches
 * server-side errors from every request as one-line JSON (searchable in hosting dashboards).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  console.log(JSON.stringify({ level: "info", event: "server_start", at: new Date().toISOString(), node: process.version }));
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { runHousekeeping } = await import("./lib/housekeeping");
  const run = () => runHousekeeping().catch((e) => console.error(JSON.stringify({ level: "error", event: "housekeeping_failed", message: String(e?.message ?? e) })));
  setTimeout(run, 30_000).unref?.();                  // shortly after start
  setInterval(run, 6 * 60 * 60 * 1000).unref?.();     // then every 6 hours
}

export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  const e = err as Error;
  console.error(JSON.stringify({
    level: "error", source: "server", at: new Date().toISOString(),
    method: request.method, path: request.path,
    message: e?.message?.slice(0, 500), stack: e?.stack?.slice(0, 2000),
  }));
}
