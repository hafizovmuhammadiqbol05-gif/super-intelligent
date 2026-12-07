"use client";
import { useState } from "react";
import { api, type PublicUser } from "@/lib/client-api";
import { Modal } from "./Modal";

type View = "login" | "signup" | "forgot";

export function AuthModal({ initial, googleEnabled, t, onClose, onAuthed }: {
  initial: View; googleEnabled: boolean; t: (k: string) => string;
  onClose: () => void; onAuthed: (u: PublicUser) => void;
}) {
  const [view, setView] = useState<View>(initial);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);

  const go = (v: View) => { setView(v); setError(""); setInfo(""); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(""); setInfo("");
    try {
      if (view === "forgot") {
        await api("/api/auth/forgot", "POST", { email });
        setInfo(t("linkSent"));
      } else {
        const r = await api<{ user: PublicUser }>(`/api/auth/${view}`, "POST", view === "signup" ? { name, email, password } : { email, password });
        onAuthed(r.user);
      }
    } catch (err: any) {
      const k = "err_" + err.code;
      setError(t(k) === k ? t("err_generic") : t(k));
    } finally { setLoading(false); }
  }

  const title = view === "login" ? t("welcomeBack") : view === "signup" ? t("createAccount") : t("resetTitle");

  return (
    <Modal onClose={onClose} label={title}>
      <div className="auth">
        <img src="/logo.svg" alt="" width={44} height={44} className="auth-logo" />
        <h2>{title}</h2>
        <p className="muted auth-sub">{view === "forgot" ? t("resetSub") : t("authSub")}</p>

        {view !== "forgot" && googleEnabled && (
          <>
            <a className="btn btn-google" href="/api/auth/google">
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
              {t("continueGoogle")}
            </a>
            <div className="divider"><span>{t("or")}</span></div>
          </>
        )}

        <form onSubmit={submit} className="form">
          {view === "signup" && (
            <label>{t("fullName")}<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="name" autoFocus /></label>
          )}
          <label>{t("email")}<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" autoFocus={view !== "signup"} /></label>
          {view !== "forgot" && (
            <label>
              <span className="label-row">{t("password")}
                {view === "login" && <button type="button" className="link" onClick={() => go("forgot")}>{t("forgot")}</button>}
              </span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={view === "signup" ? 8 : 1}
                autoComplete={view === "signup" ? "new-password" : "current-password"} />
              {view === "signup" && <small className="muted">{t("passwordHint")}</small>}
            </label>
          )}
          {error && <div className="form-error" role="alert">{error}</div>}
          {info && <div className="form-info" role="status">{info}</div>}
          <button className="btn btn-primary" disabled={loading}>
            {loading ? "…" : view === "login" ? t("signIn") : view === "signup" ? t("signUp") : t("sendLink")}
          </button>
        </form>

        {view === "signup" && (
          <p className="auth-legal muted">
            {t("agree")} <a href="/terms" target="_blank">{t("terms")}</a> · <a href="/privacy" target="_blank">{t("privacy")}</a>
          </p>
        )}
        <p className="auth-switch muted">
          {view === "login" && <>{t("noAccount")} <button className="link" onClick={() => go("signup")}>{t("signUp")}</button></>}
          {view === "signup" && <>{t("haveAccount")} <button className="link" onClick={() => go("login")}>{t("signIn")}</button></>}
          {view === "forgot" && <button className="link" onClick={() => go("login")}>← {t("backToLogin")}</button>}
        </p>
      </div>
    </Modal>
  );
}
