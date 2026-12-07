"use client";
import { useEffect, useState } from "react";
import { I18N } from "@/lib/i18n";
import { api } from "@/lib/client-api";

/** Landing page for the password-reset link sent by email. */
export default function ResetPage() {
  const [lang, setLang] = useState("en");
  const [token, setToken] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try { const l = JSON.parse(localStorage.getItem("si.lang") || '"en"'); if (I18N[l]) setLang(l); } catch {}
    setToken(new URLSearchParams(location.search).get("token") ?? "");
  }, []);
  const L = I18N[lang] ?? I18N.en;
  const t = (k: string): string => L[k] ?? I18N.en[k] ?? k;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError("");
    try {
      await api("/api/auth/reset", "POST", { token, password: pw });
      location.href = "/";
    } catch (err: any) {
      const k = "err_" + err.code;
      setError(t(k) === k ? t("err_generic") : t(k));
      setLoading(false);
    }
  }

  return (
    <main className="standalone">
      <div className="modal">
        <div className="auth">
          <img src="/logo.svg" alt="" width={44} height={44} className="auth-logo" />
          <h2>{t("setNewPassword")}</h2>
          <form className="form" onSubmit={submit}>
            <label>{t("newPassword")}
              <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={8} autoComplete="new-password" autoFocus />
              <small className="muted">{t("passwordHint")}</small>
            </label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="btn btn-primary" disabled={loading || !token}>{t("savePassword")}</button>
          </form>
          <p className="auth-switch"><a className="link" href="/">← SI</a></p>
        </div>
      </div>
    </main>
  );
}
