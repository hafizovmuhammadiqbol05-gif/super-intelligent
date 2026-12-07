"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client-api";

type Key = { id: string; name: string; prefix: string; lastUsedAt: string | null; createdAt: string };

/** Settings section: create, list and revoke developer API keys. */
export function ApiKeys({ t, toast }: { t: (k: string) => string; toast: (m: string) => void }) {
  const [keys, setKeys] = useState<Key[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api<{ keys: Key[] }>("/api/account/api-keys").then((r) => setKeys(r.keys)).catch(() => {});
  useEffect(() => { load(); }, []);
  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(document.documentElement.lang || undefined) : t("never"));

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await api<{ key: string }>("/api/account/api-keys", "POST", { name });
      setCreated(r.key); setName(""); load();
    } catch (err: any) { const k = "err_" + err.code; setError(t(k) === k ? t("err_generic") : t(k)); }
    finally { setBusy(false); }
  }
  async function revoke(id: string) {
    if (!confirm(t("confirmRevoke"))) return;
    await api("/api/account/api-keys", "DELETE", { id }).catch(() => {});
    load();
  }

  return (
    <section className="settings-section">
      <div className="plan-line">
        <h3>{t("devApi")}</h3>
        <a className="link" href="/developers" target="_blank">{t("apiDocs")} ↗</a>
      </div>
      <p className="muted dev-desc">{t("devApiDesc")}</p>
      {created && (
        <div className="key-reveal" role="status">
          <p>{t("keyShownOnce")}</p>
          <div className="key-box">
            <code>{created}</code>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigator.clipboard.writeText(created).then(() => toast(t("copied")))}>{t("copy")}</button>
          </div>
        </div>
      )}
      <form className="key-create" onSubmit={create}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("keyNamePh")} maxLength={60} required aria-label={t("keyNamePh")} />
        <button className="btn btn-outline btn-sm" disabled={busy || !name.trim()}>{t("createKey")}</button>
      </form>
      {error && <div className="form-error" role="alert">{error}</div>}
      <ul className="key-list">
        {!keys.length && <li className="muted">{t("noKeys")}</li>}
        {keys.map((k) => (
          <li key={k.id}>
            <span><strong>{k.name}</strong> <code>{k.prefix}…</code></span>
            <small className="muted">{t("lastUsed")}: {date(k.lastUsedAt)}</small>
            <button type="button" className="link danger-link" onClick={() => revoke(k.id)}>{t("revoke")}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
