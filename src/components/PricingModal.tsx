"use client";
import { useEffect, useState } from "react";
import { PLANS, type PlanId } from "@/lib/plans";
import { fmt } from "@/lib/i18n-plans";
import { api } from "@/lib/client-api";
import { Modal } from "./Modal";

const SHOWN: PlanId[] = ["free", "plus", "pro"];
const DESC: Record<string, string> = { free: "planFreeDesc", plus: "planPlusDesc", pro: "planProDesc" };
type Interval = "month" | "year";
export type Billing = {
  configured: boolean;
  intervals: { plus: Interval[]; pro: Interval[] };
  subscription: null | { plan: string; interval: Interval; status: string; active: boolean; renewsAt: string | null; endsAt: string | null };
};

/** Plan comparison with monthly/yearly switch and secure checkout. */
export function PricingModal({ currentPlan, t, lang, onClose, onSignUp, onTeam, features = { images: true, webSearch: true } }: {
  features?: { images: boolean; webSearch: boolean };
  currentPlan: string; t: (k: string) => string; lang: string; onClose: () => void; onSignUp: () => void; onTeam?: () => void;
}) {
  const [interval, setInterval] = useState<Interval>("month");
  const [billing, setBilling] = useState<Billing | null>(null);
  const [busy, setBusy] = useState<string>("");
  const [error, setError] = useState("");
  const num = (n: number) => n.toLocaleString(lang);
  const money = (n: number) => n.toLocaleString(lang, { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 });
  const errMsg = (code: string) => { const k = "err_" + code; return t(k) === k ? t("err_generic") : t(k); };

  useEffect(() => { api<Billing>("/api/billing").then(setBilling).catch(() => setBilling(null)); }, []);
  const hasActive = !!billing?.subscription?.active;

  async function checkout(plan: "plus" | "pro") {
    if (currentPlan === "guest") return onSignUp();
    setBusy(plan); setError("");
    try {
      const { url } = await api<{ url: string }>("/api/billing/checkout", "POST", { plan, interval });
      location.href = url;
    } catch (e: any) { setError(errMsg(e.code)); setBusy(""); }
  }
  async function portal() {
    setBusy("portal"); setError("");
    try { const { url } = await api<{ url: string }>("/api/billing/portal", "POST"); location.href = url; }
    catch (e: any) { setError(errMsg(e.code)); setBusy(""); }
  }

  return (
    <Modal onClose={onClose} label={t("plansTitle")} wide>
      <div className="pricing-head">
        <h2>{t("plansTitle")}</h2>
        <p className="muted">{t("plansSub")}</p>
        <div className="mode-switch interval-switch" role="radiogroup" aria-label={t("plansTitle")}>
          {(["month", "year"] as Interval[]).map((i) => (
            <button key={i} role="radio" aria-checked={interval === i} className={interval === i ? "active" : ""} onClick={() => setInterval(i)}>
              {i === "month" ? t("monthly") : <>{t("yearly")} <span className="save-pill">{t("save2")}</span></>}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="pricing">
        {SHOWN.map((id) => {
          const p = PLANS[id];
          const current = currentPlan === id;
          const yearly = interval === "year" && id !== "free";
          const paid = id === "plus" || id === "pro";
          const canBuy = paid && !!billing?.configured && billing.intervals[id as "plus" | "pro"].includes(interval);
          return (
            <div key={id} className={`plan-card${id === "plus" ? " featured" : ""}${current ? " current" : ""}`}>
              <div className="plan-top">
                <h3>{t("plan_" + id)}</h3>
                {current && <span className="badge ok">{t("currentBadge")}</span>}
              </div>
              <p className="muted plan-desc">{t(DESC[id])}</p>
              <div className="plan-price">
                <strong>{money(yearly ? p.priceYearlyUsd / 12 : p.priceUsd)}</strong><span className="muted">{t("perMonth")}</span>
                {yearly && <div className="muted billed-yearly">{fmt(t("billedYearly"), { price: money(p.priceYearlyUsd) })}</div>}
              </div>
              <ul>
                <li>{fmt(t("featFast"), { n: num(p.fastPerDay) })}</li>
                <li>{fmt(t("featThink"), { n: num(p.thinkPerDay) })}</li>
                <li>{fmt(t("featMemory"), { n: num(p.maxHistory) })}</li>
                <li>{fmt(t("featLong"), { n: num(p.maxInputChars) })}</li>
                {features.webSearch && <li>{fmt(t("featSearch"), { n: num(p.searchPerDay) })}</li>}
                {features.images && <li>{fmt(t("featVision"), { n: num(p.visionPerDay) })}</li>}
                {features.images && <li>{p.imagesPerDay ? fmt(t("featImages"), { n: num(p.imagesPerDay) }) : t("featNoImages")}</li>}
              </ul>
              {!paid ? (
                currentPlan === "guest"
                  ? <button className="btn btn-outline btn-sm" onClick={onSignUp}>{t("signUp")}</button>
                  : <button className="btn btn-outline btn-sm" disabled>{current ? t("currentBadge") : t("plan_free")}</button>
              ) : hasActive ? (
                <button className={`btn btn-sm ${current ? "btn-outline" : "btn-primary"}`} onClick={portal} disabled={busy !== ""}>
                  {busy === "portal" ? t("redirecting") : current ? t("manageBilling") : t("upgrade")}
                </button>
              ) : canBuy ? (
                <button className={`btn btn-sm ${id === "plus" ? "btn-primary" : "btn-outline"}`} onClick={() => checkout(id as "plus" | "pro")} disabled={busy !== ""}>
                  {busy === id ? t("redirecting") : currentPlan === "guest" ? t("signUp") : fmt(t("getPlan"), { plan: t("plan_" + id) })}
                </button>
              ) : (
                <button className="btn btn-sm btn-outline" disabled>{current ? t("currentBadge") : t("comingSoon")}</button>
              )}
            </div>
          );
        })}
      </div>
      <div className="team-banner">
        <div>
          <strong>👥 {t("plan_team")}</strong> · {money(interval === "year" ? PLANS.team.priceYearlyUsd / 12 : PLANS.team.priceUsd)}{t("perSeat")}
          <div className="muted">{t("planTeamDesc")}: {fmt(t("featFast"), { n: num(PLANS.team.fastPerDay) })}, {fmt(t("featThink"), { n: num(PLANS.team.thinkPerDay) })}{features.images && <>, {fmt(t("featImages"), { n: num(PLANS.team.imagesPerDay) })}</>}</div>
        </div>
        {currentPlan === "guest"
          ? <button className="btn btn-outline btn-sm" onClick={onSignUp}>{t("signUp")}</button>
          : onTeam && <button className="btn btn-outline btn-sm" onClick={onTeam}>{t("teamCta")}</button>}
      </div>
      {billing?.configured && <p className="muted secure-note">🔒 {t("securePay")}</p>}
    </Modal>
  );
}
