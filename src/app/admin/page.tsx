"use client";
import { useCallback, useEffect, useState } from "react";
import { PLANS, ACCOUNT_PLANS } from "@/lib/plans";

type Stats = {
  days: number;
  totals: { messages: number; thinkMessages: number; activeUsers: number; inputTokens: number; outputTokens: number; costUsd: number; accounts: number; guests: number; newAccounts: number; mrrUsd: number };
  byPlan: Record<string, number>;
  daily: { day: string; messages: number; activeUsers: number; costUsd: number }[];
  topUsers: { id: string; email: string | null; name: string | null; plan: string; isAnonymous: boolean; messages: number; costUsd: number }[];
};
type Row = { id: string; email: string; name: string | null; plan: string; createdAt: string; emailVerified: boolean; messages30d: number; cost30dUsd: number };

const usd = (n: number) => (n < 1 ? `$${n.toFixed(4)}` : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const int = (n: number) => n.toLocaleString("en-US");

/** Owner-only business dashboard: costs, usage, users and plans. */
export default function AdminPage() {
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [state, setState] = useState<"loading" | "ok" | "forbidden" | "error">("loading");
  const [metric, setMetric] = useState<"messages" | "costUsd" | "activeUsers">("messages");

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/stats?days=${days}`);
    if (r.status === 403) return setState("forbidden");
    if (!r.ok) return setState("error");
    setStats(await r.json());
    setState("ok");
  }, [days]);
  const loadUsers = useCallback(async () => {
    const r = await fetch(`/api/admin/users?q=${encodeURIComponent(q)}`);
    if (r.ok) setUsers((await r.json()).users);
  }, [q]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const id = setTimeout(loadUsers, 250); return () => clearTimeout(id); }, [loadUsers]);

  async function changePlan(id: string, plan: string) {
    const r = await fetch(`/api/admin/users/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan }) });
    if (r.ok) { setUsers((u) => u.map((x) => (x.id === id ? { ...x, plan } : x))); load(); }
    else alert("Could not change plan.");
  }

  if (state === "loading") return <main className="admin"><p className="muted">Loading…</p></main>;
  if (state === "forbidden") return (
    <main className="standalone"><div className="modal"><div className="auth">
      <h2>Admins only</h2>
      <p className="muted">Sign in with an email listed in ADMIN_EMAILS, and make sure it is verified.</p>
      <a className="btn btn-primary" href="/">Back to SI</a>
    </div></div></main>
  );
  if (state === "error" || !stats) return <main className="admin"><p className="form-error">Could not load the dashboard.</p></main>;

  const T = stats.totals;
  const max = Math.max(1e-9, ...stats.daily.map((d) => d[metric]));
  const costPerMsg = T.messages ? T.costUsd / T.messages : 0;
  const paying = (stats.byPlan.plus ?? 0) + (stats.byPlan.pro ?? 0);

  return (
    <main className="admin">
      <div className="admin-head">
        <h1><img src="/logo.svg" alt="" width={32} height={32} /> SI Admin</h1>
        <div style={{ display: "flex", gap: 10 }}>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
            <option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
          </select>
          <a className="btn btn-outline btn-sm" href="/">← Back to chat</a>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi"><span>AI cost</span><strong>{usd(T.costUsd)}</strong><small>{usd(costPerMsg)} per message</small></div>
        <div className="kpi"><span>Messages</span><strong>{int(T.messages)}</strong><small>{int(T.thinkMessages)} Deep Think</small></div>
        <div className="kpi"><span>Active users</span><strong>{int(T.activeUsers)}</strong><small>sent at least one message</small></div>
        <div className="kpi"><span>Accounts</span><strong>{int(T.accounts)}</strong><small>+{int(T.newAccounts)} new · {int(T.guests)} guests</small></div>
        <div className="kpi"><span>Paying users</span><strong>{int(paying)}</strong><small>Plus {stats.byPlan.plus ?? 0} · Pro {stats.byPlan.pro ?? 0}</small></div>
        <div className="kpi"><span>Monthly revenue (MRR)</span><strong>{usd(T.mrrUsd)}</strong><small>from current plans</small></div>
        <div className="kpi"><span>Tokens</span><strong>{int(T.inputTokens + T.outputTokens)}</strong><small>{int(T.inputTokens)} in · {int(T.outputTokens)} out</small></div>
      </div>

      <div className="two-col">
        <section className="panel">
          <div className="admin-head" style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>Daily</h2>
            <select value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)} aria-label="Metric">
              <option value="messages">Messages</option><option value="costUsd">AI cost</option><option value="activeUsers">Active users</option>
            </select>
          </div>
          {stats.daily.length ? (
            <div className="bars">
              {stats.daily.map((d) => (
                <div key={d.day} className="bar" title={`${d.day}: ${metric === "costUsd" ? usd(d.costUsd) : int(d[metric])}`}>
                  <span style={{ height: `${(d[metric] / max) * 100}%` }} />
                  <small>{d.day.slice(5)}</small>
                </div>
              ))}
            </div>
          ) : <p className="muted">No usage in this period yet.</p>}
        </section>

        <section className="panel">
          <h2>Plans</h2>
          <table><tbody>
            {ACCOUNT_PLANS.map((p) => (
              <tr key={p}><td>{PLANS[p].name}</td><td className="num">{int(stats.byPlan[p] ?? 0)}</td><td className="num muted">${PLANS[p].priceUsd}/mo</td></tr>
            ))}
            <tr><td>Guests</td><td className="num">{int(T.guests)}</td><td className="num muted">—</td></tr>
          </tbody></table>
        </section>
      </div>

      <section className="panel">
        <h2>Top users by cost</h2>
        {stats.topUsers.length ? (
          <table>
            <thead><tr><th>User</th><th>Plan</th><th className="num">Messages</th><th className="num">AI cost</th></tr></thead>
            <tbody>
              {stats.topUsers.map((u) => (
                <tr key={u.id}>
                  <td>{u.isAnonymous ? <span className="muted">Guest {u.id.slice(0, 8)}</span> : (u.email ?? u.name)}</td>
                  <td>{u.isAnonymous ? "Guest" : PLANS[u.plan as keyof typeof PLANS]?.name ?? u.plan}</td>
                  <td className="num">{int(u.messages)}</td><td className="num">{usd(u.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">No usage yet.</p>}
      </section>

      <section className="panel">
        <h2>Users</h2>
        <input className="search" type="search" placeholder="Search by email or name" value={q} onChange={(e) => setQ(e.target.value)} />
        <table>
          <thead><tr><th>Email</th><th>Name</th><th>Joined</th><th className="num">Messages (30d)</th><th className="num">Cost (30d)</th><th>Plan</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.email} {u.emailVerified ? "✓" : <span className="muted">(unverified)</span>}</td>
                <td>{u.name}</td>
                <td>{new Date(u.createdAt).toLocaleDateString()}</td>
                <td className="num">{int(u.messages30d)}</td>
                <td className="num">{usd(u.cost30dUsd)}</td>
                <td>
                  <select value={u.plan} onChange={(e) => changePlan(u.id, e.target.value)} aria-label={`Plan for ${u.email}`}>
                    {ACCOUNT_PLANS.map((p) => <option key={p} value={p}>{PLANS[p].name}</option>)}
                  </select>
                </td>
              </tr>
            ))}
            {!users.length && <tr><td colSpan={6} className="muted">No users found.</td></tr>}
          </tbody>
        </table>
      </section>
    </main>
  );
}
