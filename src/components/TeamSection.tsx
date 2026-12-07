"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client-api";
import { fmt } from "@/lib/i18n-plans";
import { PLANS } from "@/lib/plans";

type Member = { userId: string; name: string | null; email: string | null; image: string | null; role: "owner" | "admin" | "member" };
type Invite = { id: string; email: string; role: string };
type TeamData = {
  team: null | { id: string; name: string; seats: number; status: "active" | "inactive"; role: "owner" | "admin" | "member" };
  members?: Member[]; invites?: Invite[];
  subscription?: null | { active: boolean; quantity: number };
  billing: { configured: boolean; intervals: ("month" | "year")[] };
};

/** Settings section: create a team, invite people, manage roles, seats and billing. */
export function TeamSection({ t, toast, myId, onChanged }: { t: (k: string) => string; toast: (m: string) => void; myId: string; onChanged: () => void }) {
  const [data, setData] = useState<TeamData | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");
  const [seats, setSeats] = useState(5);
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const msg = (code: string) => { const k = "err_" + code; return t(k) === k ? t("err_generic") : t(k); };
  const load = useCallback(() => api<TeamData>("/api/team").then((d) => { setData(d); if (d.members) setSeats((s) => Math.max(s, d.members!.length)); }).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);

  async function run(key: string, fn: () => Promise<void>, refresh = true) {
    setBusy(key); setError("");
    try { await fn(); if (refresh) { await load(); onChanged(); } } catch (e: any) { setError(msg(e.code)); } finally { setBusy(""); }
  }
  const roleName = (r: string) => t(r === "owner" ? "roleOwner" : r === "admin" ? "roleAdmin" : "roleMember");

  if (!data) return null;
  const team = data.team;
  const price = PLANS.team;

  // ---- Not in a team: offer to create one ----
  if (!team) {
    return (
      <section className="settings-section">
        <h3>{t("team")}</h3>
        <p className="muted dev-desc">{t("teamDesc")} ${price.priceUsd}{t("perSeat")}</p>
        <form className="key-create" onSubmit={(e) => { e.preventDefault(); run("create", async () => { await api("/api/team", "POST", { name }); setName(""); }); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("teamNamePh")} minLength={2} maxLength={60} required aria-label={t("teamNamePh")} />
          <button className="btn btn-primary btn-sm" disabled={busy === "create" || name.trim().length < 2}>{t("createTeam")}</button>
        </form>
        {error && <div className="form-error" role="alert">{error}</div>}
      </section>
    );
  }

  const isOwner = team.role === "owner", isAdmin = isOwner || team.role === "admin";
  const members = data.members ?? [];
  const canBuy = data.billing.configured && data.billing.intervals.includes(interval);

  return (
    <section className="settings-section">
      <div className="plan-line">
        <h3>{t("team")}: {team.name}</h3>
        <span className={`badge${team.status === "active" ? " ok" : ""}`}>{roleName(team.role)}</span>
      </div>
      <p className={`sub-status${team.status === "active" ? "" : " warn-soft"}`}>
        {team.status === "active" ? t("teamActive") : t("teamInactive")}
        {team.status === "active" && <> · {fmt(t("seatsUsed"), { used: members.length, seats: team.seats })}</>}
      </p>

      {/* Billing (owner) */}
      {isOwner && (data.subscription?.active ? (
        <div className="row-actions" style={{ marginBottom: 12 }}>
          <button className="btn btn-outline btn-sm" disabled={busy === "portal"} onClick={() => run("portal", async () => {
            const r = await api("/api/team/billing", "POST", { action: "portal" }); location.href = r.url;
          }, false)}>{t("manageTeamBilling")}</button>
        </div>
      ) : (
        <div className="team-buy">
          <label>{t("seatsLabel")}
            <input type="number" min={Math.max(1, members.length)} max={500} value={seats} onChange={(e) => setSeats(Math.max(1, Number(e.target.value) || 1))} />
          </label>
          <div className="mode-switch interval-switch" role="radiogroup">
            {(["month", "year"] as const).map((i) => (
              <button key={i} type="button" role="radio" aria-checked={interval === i} className={interval === i ? "active" : ""} onClick={() => setInterval(i)}>
                {i === "month" ? t("monthly") : t("yearly")}
              </button>
            ))}
          </div>
          <strong className="team-total">${(interval === "year" ? price.priceYearlyUsd : price.priceUsd) * seats}{interval === "year" ? t("perYear") : t("perMonth")}</strong>
          <button className="btn btn-primary btn-sm" disabled={!canBuy || busy === "buy"} title={canBuy ? undefined : t("comingSoon")}
            onClick={() => run("buy", async () => { const r = await api("/api/team/billing", "POST", { action: "checkout", seats, interval }); location.href = r.url; }, false)}>
            {busy === "buy" ? t("redirecting") : canBuy ? t("buySeats") : t("comingSoon")}
          </button>
        </div>
      ))}

      {/* Members */}
      <h4 className="team-sub">{t("members")} ({members.length})</h4>
      <ul className="key-list">
        {members.map((m) => (
          <li key={m.userId}>
            <span><strong>{m.name || m.email || "—"}</strong>{m.userId === myId ? " 👤" : ""} {m.email && m.name && <small className="muted">{m.email}</small>}</span>
            <small className="muted">{roleName(m.role)}</small>
            {isOwner && m.role !== "owner" && (
              <button type="button" className="link" onClick={() => run("role" + m.userId, () => api("/api/team/members", "PATCH", { userId: m.userId, role: m.role === "admin" ? "member" : "admin" }))}>
                {m.role === "admin" ? t("makeMember") : t("makeAdmin")}
              </button>
            )}
            {m.role !== "owner" && m.userId !== myId && (isOwner || (team.role === "admin" && m.role === "member")) && (
              <button type="button" className="link danger-link" onClick={() => run("rm" + m.userId, () => api("/api/team/members", "DELETE", { userId: m.userId }))}>{t("remove")}</button>
            )}
          </li>
        ))}
      </ul>

      {/* Invites (owner/admin) */}
      {isAdmin && (
        <>
          <form className="key-create" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); run("invite", async () => {
            await api("/api/team/invites", "POST", { email, role: inviteRole }); setEmail(""); toast(t("inviteSent"));
          }); }}>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("invitePh")} required aria-label={t("invitePh")} />
            {isOwner && (
              <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as "member" | "admin")} aria-label="Role">
                <option value="member">{t("roleMember")}</option><option value="admin">{t("roleAdmin")}</option>
              </select>
            )}
            <button className="btn btn-outline btn-sm" disabled={busy === "invite"}>{t("invite")}</button>
          </form>
          {!!data.invites?.length && (
            <>
              <h4 className="team-sub">{t("pendingInvites")}</h4>
              <ul className="key-list">
                {data.invites.map((i) => (
                  <li key={i.id}>
                    <span>{i.email}</span><small className="muted">{roleName(i.role)}</small>
                    <button type="button" className="link danger-link" onClick={() => run("ci" + i.id, () => api("/api/team/invites", "DELETE", { id: i.id }))}>{t("cancelInvite")}</button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {error && <div className="form-error" role="alert" style={{ marginTop: 10 }}>{error}</div>}

      <div className="row-actions" style={{ marginTop: 14 }}>
        {isOwner ? (
          <button className="btn btn-outline btn-sm danger-text" onClick={() => confirm(t("confirmDeleteTeam")) && run("del", () => api("/api/team", "DELETE"))}>{t("deleteTeam")}</button>
        ) : (
          <button className="btn btn-outline btn-sm danger-text" onClick={() => confirm(t("confirmLeave")) && run("leave", () => api("/api/team/members", "DELETE", { userId: myId }))}>{t("leaveTeam")}</button>
        )}
      </div>
    </section>
  );
}
