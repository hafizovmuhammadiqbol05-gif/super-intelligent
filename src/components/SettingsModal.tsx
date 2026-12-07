"use client";
import { useEffect, useState } from "react";
import { api, type PublicUser } from "@/lib/client-api";
import { fmt } from "@/lib/i18n-plans";
import { Modal } from "./Modal";
import { UsageBars, type Usage } from "./Usage";
import type { Billing } from "./PricingModal";
import { ApiKeys } from "./ApiKeys";
import { TeamSection } from "./TeamSection";

export function SettingsModal({ user, usage, t, onClose, onUser, onSignedOut, onUpgrade, onTeamChanged, toast }: {
  user: PublicUser; usage: Usage | null; t: (k: string) => string; onClose: () => void;
  onUser: (u: PublicUser) => void; onSignedOut: () => void; onUpgrade: () => void; onTeamChanged: () => void; toast: (m: string) => void;
}) {
  const [name, setName] = useState(user.name ?? "");
  const [aboutMe, setAboutMe] = useState(user.aboutMe ?? "");
  const [style, setStyle] = useState(user.responseStyle ?? "");
  const personalChanged = aboutMe !== (user.aboutMe ?? "") || style !== (user.responseStyle ?? "");
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [delPw, setDelPw] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<{ where: string; msg: string } | null>(null);
  const [busy, setBusy] = useState("");

  const [sub, setSub] = useState<Billing["subscription"]>(null);
  useEffect(() => { api<Billing>("/api/billing").then((b) => setSub(b.subscription)).catch(() => {}); }, []);
  const date = (iso: string) => new Date(iso).toLocaleDateString(document.documentElement.lang || undefined, { year: "numeric", month: "long", day: "numeric" });

  const msg = (code: string) => { const k = "err_" + code; return t(k) === k ? t("err_generic") : t(k); };
  async function run(where: string, fn: () => Promise<void>) {
    setBusy(where); setError(null);
    try { await fn(); } catch (e: any) { setError({ where, msg: msg(e.code) }); } finally { setBusy(""); }
  }
  const err = (where: string) => error?.where === where && <div className="form-error" role="alert">{error.msg}</div>;

  return (
    <Modal onClose={onClose} label={t("settings")} wide>
      <h2 className="settings-title">{t("settings")}</h2>

      {usage && (
        <section className="settings-section">
          <div className="plan-line">
            <h3>{t("planUsage")}</h3>
            <span className="badge plan-badge">{t("plan_" + usage.plan)}</span>
          </div>
          <UsageBars usage={usage} t={t} />
          {sub && (
            <p className={`sub-status${sub.status === "past_due" || sub.status === "unpaid" ? " warn" : ""}`}>
              {sub.status === "past_due" || sub.status === "unpaid" ? t("subPastDue")
                : sub.status === "cancelled" && sub.endsAt ? fmt(t("subEnds"), { date: date(sub.endsAt) })
                : sub.renewsAt ? `${t(sub.interval === "year" ? "yearly" : "monthly")} · ${fmt(t("subRenews"), { date: date(sub.renewsAt) })}` : null}
            </p>
          )}
          <div className="row-actions">
            {sub ? (
              <button className="btn btn-primary btn-sm" disabled={busy === "portal"} onClick={() => run("portal", async () => {
                const { url } = await api("/api/billing/portal", "POST"); location.href = url;
              })}>{busy === "portal" ? t("redirecting") : t("manageBilling")}</button>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={onUpgrade}>{usage.plan === "pro" ? t("seePlans") : t("upgrade")}</button>
            )}
            {sub && <button className="btn btn-outline btn-sm" onClick={onUpgrade}>{t("seePlans")}</button>}
          </div>
          {err("portal")}
        </section>
      )}

      <section className="settings-section">
        <h3>{t("personalization")}</h3>
        <form className="form" onSubmit={(e) => { e.preventDefault(); run("personal", async () => {
          const r = await api("/api/account", "PATCH", { aboutMe, responseStyle: style }); onUser(r.user); toast(t("saved"));
        }); }}>
          <label>{t("aboutMeLabel")}
            <textarea rows={3} maxLength={1500} value={aboutMe} onChange={(e) => setAboutMe(e.target.value)} placeholder={t("aboutMePh")} />
          </label>
          <label>{t("styleLabel")}
            <textarea rows={3} maxLength={1500} value={style} onChange={(e) => setStyle(e.target.value)} placeholder={t("stylePh")} />
            <small className="muted">{t("personalizationHint")}</small>
          </label>
          {err("personal")}
          <button className="btn btn-primary btn-sm" disabled={busy === "personal" || !personalChanged}>{t("save")}</button>
        </form>
      </section>

      <section className="settings-section">
        <h3>{t("profile")}</h3>
        <form className="form" onSubmit={(e) => { e.preventDefault(); run("name", async () => { const r = await api("/api/account", "PATCH", { name }); onUser(r.user); toast(t("saved")); }); }}>
          <label>{t("fullName")}<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></label>
          <div className="field-static">
            <span>{t("email")}</span>
            <span>{user.email}{" "}
              <span className={`badge${user.emailVerified ? " ok" : ""}`}>{user.emailVerified ? t("verified") : t("notVerified")}</span>
              {!user.emailVerified && (
                <button type="button" className="link" onClick={() => run("verify", async () => { await api("/api/account", "POST"); toast(t("emailSent")); })}>{t("resend")}</button>
              )}
            </span>
          </div>
          {err("name")}
          <button className="btn btn-primary btn-sm" disabled={busy === "name" || !name.trim() || name === user.name}>{t("save")}</button>
        </form>
      </section>

      <section className="settings-section">
        <h3>{user.hasPassword ? t("changePassword") : t("setPassword")}</h3>
        <form className="form" onSubmit={(e) => { e.preventDefault(); run("pw", async () => {
          await api("/api/account/password", "POST", { current, password: pw });
          setCurrent(""); setPw(""); toast(t("passwordChanged")); onUser({ ...user, hasPassword: true });
        }); }}>
          {user.hasPassword && <label>{t("currentPassword")}<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" /></label>}
          <label>{t("newPassword")}<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} autoComplete="new-password" />
            <small className="muted">{t("passwordHint")}</small></label>
          {err("pw")}
          <button className="btn btn-primary btn-sm" disabled={busy === "pw"}>{t("save")}</button>
        </form>
      </section>

      <TeamSection t={t} toast={toast} myId={user.id} onChanged={onTeamChanged} />

      <ApiKeys t={t} toast={toast} />

      <section className="settings-section">
        <button className="btn btn-outline btn-sm" onClick={() => run("out", async () => { await api("/api/auth/logout", "POST"); onSignedOut(); })}>{t("signOut")}</button>
      </section>

      <section className="settings-section danger-zone">
        <h3>{t("dangerZone")}</h3>
        <p className="muted">{t("deleteWarn")}</p>
        <form className="form" onSubmit={(e) => { e.preventDefault(); run("del", async () => {
          await api("/api/account", "DELETE", { password: delPw || undefined, confirm: confirmText });
          onSignedOut();
        }); }}>
          {user.hasPassword && <label>{t("password")}<input type="password" value={delPw} onChange={(e) => setDelPw(e.target.value)} required autoComplete="current-password" /></label>}
          <label>{t("deleteConfirm")}<input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="DELETE" /></label>
          {err("del")}
          <button className="btn btn-danger btn-sm" disabled={confirmText !== "DELETE" || busy === "del"}>{t("deleteBtn")}</button>
        </form>
      </section>
    </Modal>
  );
}
