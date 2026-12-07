"use client";
import { fmt } from "@/lib/i18n-plans";

type Counts = { fast: number; think: number; vision: number; image: number; search: number };
export type Usage = { plan: string; used: Counts; limits: Counts; resetsAt: string };

export function timeUntil(iso: string) {
  const ms = Math.max(0, new Date(iso).getTime() - Date.now());
  const h = Math.floor(ms / 3_600_000), m = Math.ceil((ms % 3_600_000) / 60_000);
  return h ? `${h}h ${m}m` : `${m}m`;
}

const ROWS: { key: keyof Counts; icon: string; label: string }[] = [
  { key: "fast", icon: "⚡", label: "fast" },
  { key: "think", icon: "🧠", label: "think" },
  { key: "vision", icon: "📷", label: "usage_vision" },
  { key: "image", icon: "🎨", label: "usage_image" },
  { key: "search", icon: "🌐", label: "usage_search" },
];

/** Progress bars for today's usage of each feature. */
export function UsageBars({ usage, t }: { usage: Usage; t: (k: string) => string }) {
  return (
    <div className="usage">
      {ROWS.filter((r) => (usage.limits[r.key] ?? 0) > 0).map(({ key, icon, label }) => {
        const used = usage.used[key] ?? 0, limit = usage.limits[key];
        const pct = Math.min(100, (used / Math.max(1, limit)) * 100);
        return (
          <div key={key} className="usage-row">
            <div className="usage-label">
              <span>{icon} {t(label)}</span>
              <span className="muted">{fmt(t("usedOf"), { used, limit })}</span>
            </div>
            <div className="usage-bar" role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit} aria-label={t(label)}>
              <span style={{ width: `${pct}%` }} className={pct >= 100 ? "full" : pct >= 80 ? "warn" : ""} />
            </div>
          </div>
        );
      })}
      <p className="muted usage-reset">{fmt(t("resetsIn"), { time: timeUntil(usage.resetsAt) })}</p>
    </div>
  );
}
