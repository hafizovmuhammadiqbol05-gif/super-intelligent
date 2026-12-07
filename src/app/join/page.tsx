"use client";
import { useEffect, useState } from "react";
import { I18N } from "@/lib/i18n";
import { fmt } from "@/lib/i18n-plans";
import { api } from "@/lib/client-api";

/** Landing page for team invitation links: /join?token=… */
export default function JoinPage() {
  const [lang, setLang] = useState("en");
  const [token, setToken] = useState("");
  const [invite, setInvite] = useState<{ team: string; email: string } | null>(null);
  const [me, setMe] = useState<{ email: string | null; isAnonymous: boolean } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "invalid" | "joined">("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try { const l = JSON.parse(localStorage.getItem("si.lang") || '"en"'); if (I18N[l]) setLang(l); } catch {}
    const tk = new URLSearchParams(location.search).get("token") ?? "";
    setToken(tk);
    Promise.all([
      tk ? api<{ team: string; email: string }>(`/api/team/join?token=${encodeURIComponent(tk)}`).catch(() => null) : Promise.resolve(null),
      api<{ user: any }>("/api/auth/me").catch(() => ({ user: null })),
    ]).then(([inv, m]) => { setInvite(inv); setMe(m.user); setState(inv ? "ready" : "invalid"); });
  }, []);
  const L = I18N[lang] ?? I18N.en;
  const t = (k: string): string => L[k] ?? I18N.en[k] ?? k;

  async function join() {
    setBusy(true); setError("");
    try { await api("/api/team/join", "POST", { token }); setState("joined"); }
    catch (e: any) { const k = "err_" + e.code; setError(t(k) === k ? t("err_generic") : t(k)); }
    finally { setBusy(false); }
  }

  const signedInAsInvited = me && !me.isAnonymous && me.email?.toLowerCase() === invite?.email;
  return (
    <main className="standalone">
      <div className="modal">
        <div className="auth">
          <img src="/logo.svg" alt="" width={44} height={44} className="auth-logo" />
          {state === "loading" && <p className="muted">…</p>}
          {state === "invalid" && (<><h2>{t("team")}</h2><p className="form-error">{t("err_invalid_invite")}</p><a className="btn btn-outline" href="/">SI</a></>)}
          {state === "joined" && invite && (<><h2>🎉 {fmt(t("joined"), { team: invite.team })}</h2><a className="btn btn-primary" href="/">SI →</a></>)}
          {state === "ready" && invite && (
            <>
              <h2>{fmt(t("joinTitle"), { team: invite.team })}</h2>
              <p className="muted auth-sub">{fmt(t("joinSub"), { email: invite.email })}</p>
              {signedInAsInvited ? (
                <button className="btn btn-primary" onClick={join} disabled={busy}>{busy ? "…" : t("joinBtn")}</button>
              ) : (
                <>
                  <p className="muted">{fmt(t("joinSignIn"), { email: invite.email })}</p>
                  <a className="btn btn-primary" href={`/?next=${encodeURIComponent(`/join?token=${token}`)}`}>{t("signIn")} / {t("signUp")}</a>
                </>
              )}
              {error && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{error}</div>}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
