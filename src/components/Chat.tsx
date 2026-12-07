"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { I18N } from "@/lib/i18n";
import { Markdown } from "./Markdown";
import { AuthModal } from "./AuthModal";
import { SettingsModal } from "./SettingsModal";
import { PricingModal } from "./PricingModal";
import { timeUntil, type Usage } from "./Usage";
import { fmt } from "@/lib/i18n-plans";
import { ASSISTANTS, assistantById } from "@/lib/assistants";
import { ACCEPT, IMAGE_EXT } from "@/lib/file-types";
import { MAX_FILES_PER_MESSAGE, MAX_UPLOAD_BYTES } from "@/lib/plans";
import type { PublicUser } from "@/lib/client-api";

type Mode = "fast" | "think" | "image";
const MODES: { id: Mode; icon: string }[] = [{ id: "fast", icon: "⚡" }, { id: "think", icon: "🧠" }, { id: "image", icon: "🎨" }];
const ASPECT_OPTIONS = ["1:1", "16:9", "9:16"] as const;

/** Resizes a photo to at most 1600px (keeps GIFs as they are). Falls back to the original on any error. */
async function shrinkImage(file: File): Promise<File> {
  if (file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1_500_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}
type ConvSummary = { id: string; title: string; updatedAt: string };
type LimitInfo = { mode: Mode | "search" | "vision"; limit: number; plan: string; resetsAt: string };
type FileInfo = { name: string; size: number; truncated?: boolean; imageId?: string | null; preview?: string };
type PendingFile = FileInfo & { localId: string; status: "uploading" | "ready" | "error"; id?: string; error?: string };
type UIMessage = {
  key: string; role: "user" | "assistant"; content: string; reasoning?: string | null;
  error?: string; limit?: LimitInfo; streaming?: boolean; files?: FileInfo[]; imaging?: boolean;
  searching?: boolean; sources?: { title: string; url: string }[];
};
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

// ---------- small helpers ----------
const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem("si." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem("si." + k, JSON.stringify(v)); } catch {} },
};
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
function detectLang() {
  const code = (navigator.language || "en").slice(0, 2).toLowerCase();
  return I18N[code] ? code : "en";
}

export default function Chat() {
  const [lang, setLang] = useState<string>(() => store.get("lang", detectLang()));
  const [theme, setTheme] = useState<string>(() => document.documentElement.dataset.theme || "dark");
  const [mode, setMode] = useState<Mode>(() => store.get("mode", "fast"));
  const [convs, setConvs] = useState<ConvSummary[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<UIMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [listening, setListening] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [authView, setAuthView] = useState<null | "login" | "signup">(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [features, setFeatures] = useState({ images: false, webSearch: false }); // off until their keys are in .env
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [assistant, setAssistant] = useState<string>("general");     // chosen for the next new chat
  const [convAssistant, setConvAssistant] = useState<string | null>(null); // assistant of the open chat
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [aspect, setAspect] = useState<(typeof ASPECT_OPTIONS)[number]>("1:1");
  const [webOn, setWebOn] = useState<boolean>(() => store.get("web", false));
  useEffect(() => { if (!features.images && mode === "image") setMode("fast"); }, [features.images, mode]);
  const installEvt = useRef<any>(null);
  const [canInstall, setCanInstall] = useState(false);
  useEffect(() => { store.set("web", webOn); }, [webOn]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const abortRef = useRef<AbortController | null>(null);
  const chatRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<any>(null);

  const L = I18N[lang] ?? I18N.en;
  const t = useCallback((k: string): string => L[k] ?? I18N.en[k] ?? k, [L]);
  const errText = (code?: string) => (code && (L["err_" + code] ?? I18N.en["err_" + code])) || t("err_generic");

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    window.clearTimeout((toast as any)._t);
    (toast as any)._t = window.setTimeout(() => setToastMsg(""), 2200);
  }, []);

  // ---------- install as an app (PWA) ----------
  const isStandalone = matchMedia("(display-mode: standalone)").matches || !!(navigator as any).standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); installEvt.current = e; setCanInstall(true); };
    const onInstalled = () => { installEvt.current = null; setCanInstall(false); };
    addEventListener("beforeinstallprompt", onPrompt);
    addEventListener("appinstalled", onInstalled);
    return () => { removeEventListener("beforeinstallprompt", onPrompt); removeEventListener("appinstalled", onInstalled); };
  }, []);
  const install = useCallback(async () => {
    if (installEvt.current) {
      installEvt.current.prompt();
      const { outcome } = await installEvt.current.userChoice;
      if (outcome === "accepted") { installEvt.current = null; setCanInstall(false); }
    } else if (isIOS) toast(t("iosInstall"));
  }, [isIOS, toast, t]);

  // ---------- preferences ----------
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = L.rtl ? "rtl" : "ltr";
    store.set("lang", lang);
  }, [lang, L]);
  useEffect(() => { document.documentElement.dataset.theme = theme; store.set("theme", theme); }, [theme]);
  useEffect(() => { store.set("mode", mode); }, [mode]);

  // ---------- data ----------
  const loadConvs = useCallback(async () => {
    const r = await fetch("/api/conversations").then((r) => r.json()).catch(() => null);
    if (r?.conversations) setConvs(r.conversations);
  }, []);
  const loadMe = useCallback(async () => {
    const r = await fetch("/api/auth/me").then((r) => r.json()).catch(() => null);
    if (r) { setUser(r.user); setGoogleEnabled(r.googleEnabled); setIsAdmin(!!r.isAdmin); if (r.features) setFeatures(r.features); }
  }, []);
  const loadUsage = useCallback(async () => {
    const r = await fetch("/api/usage").then((r) => r.json()).catch(() => null);
    if (r?.limits) setUsage(r);
  }, []);
  useEffect(() => { loadMe(); loadConvs(); loadUsage(); inputRef.current?.focus(); }, [loadMe, loadConvs, loadUsage]);

  // Show messages passed back from email links / Google sign-in (?notice=...), then clean the URL.
  useEffect(() => {
    const notice = new URLSearchParams(location.search).get("notice");
    if (notice) { toast(t("notice_" + notice)); history.replaceState(null, "", "/"); }
    // Back from checkout: the payment webhook may arrive a few seconds later, so refresh the plan a few times.
    if (notice === "upgraded") {
      let n = 0;
      const id = window.setInterval(() => { loadMe(); loadUsage(); if (++n >= 8) window.clearInterval(id); }, 3000);
      return () => window.clearInterval(id);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ?next=/join?token=… : open sign-up, then return there afterwards (same-site paths only).
  const nextRef = useRef<string | null>(null);
  useEffect(() => {
    const next = new URLSearchParams(location.search).get("next");
    if (next && next.startsWith("/") && !next.startsWith("//")) { nextRef.current = next; setAuthView("signup"); }
  }, []);

  /** After login/signup/logout: refresh who we are and which chats we can see. */
  const onAuthChanged = useCallback(async (u: PublicUser | null) => {
    if (u && nextRef.current) { location.href = nextRef.current; return; }
    setUser(u); setAuthView(null); setSettingsOpen(false);
    abortRef.current?.abort();
    setCurrentId(null); setMsgs([]);
    await Promise.all([loadMe(), loadConvs(), loadUsage()]);
  }, [loadMe, loadConvs, loadUsage]);

  const scrollDown = useCallback((force = false) => {
    const el = chatRef.current;
    if (el && (force || el.scrollHeight - el.scrollTop - el.clientHeight < 160)) el.scrollTop = el.scrollHeight;
  }, []);
  useEffect(() => { scrollDown(); }, [msgs, scrollDown]);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const newChat = useCallback(() => {
    stop();
    setCurrentId(null);
    setMsgs([]);
    setPending([]);
    setConvAssistant(null);
    setSidebarOpen(false);
    inputRef.current?.focus();
  }, [stop]);

  const openChat = useCallback(async (id: string) => {
    stop();
    setSidebarOpen(false);
    const r = await fetch(`/api/conversations/${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!r) { toast(t("err_generic")); loadConvs(); return; }
    setCurrentId(id);
    setConvAssistant(r.conversation.assistant ?? "general");
    setPending([]);
    setMsgs(r.messages.map((m: any) => ({ key: m.id, role: m.role, content: m.content, reasoning: m.reasoning, files: m.files, sources: m.sources })));
    requestAnimationFrame(() => scrollDown(true));
  }, [stop, toast, t, loadConvs, scrollDown]);

  const deleteChat = useCallback(async (id: string) => {
    await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    setConvs((c) => c.filter((x) => x.id !== id));
    if (id === currentId) newChat();
  }, [currentId, newChat]);

  const clearAll = useCallback(async () => {
    if (!confirm(t("confirmClear"))) return;
    await fetch("/api/conversations", { method: "DELETE" });
    setConvs([]);
    newChat();
  }, [t, newChat]);

  // ---------- streaming ----------
  const generate = useCallback(async (body: Record<string, unknown>) => {
    const key = uid();
    setMsgs((m) => [...m, { key, role: "assistant", content: "", reasoning: "", streaming: true, imaging: mode === "image" }]);
    const patch = (fn: (m: UIMessage) => UIMessage) => setMsgs((list) => list.map((m) => (m.key === key ? fn(m) : m)));
    setBusy(true);
    const ac = new AbortController();
    abortRef.current = ac;
    requestAnimationFrame(() => scrollDown(true));

    let gotText = false;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, _pending: undefined, mode, ...(mode === "image" ? { aspect } : { webSearch: webOn }) }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        if (data.error === "limit_reached") {
          // The message wasn't sent: take it back out of the chat and return it to the input box.
          setMsgs((list) => {
            const i = list.findIndex((m) => m.key === key);
            const prev = list[i - 1];
            const dropUser = typeof body.content === "string" && prev?.role === "user" && prev.content === body.content;
            return list.filter((_, j) => !(dropUser && j === i - 1));
          });
          if (typeof body.content === "string") setInput(body.content);
          if (Array.isArray(body._pending)) setPending(body._pending as PendingFile[]); // files weren't used, give them back
          patch((m) => ({ ...m, limit: { mode: data.mode, limit: data.limit, plan: data.plan, resetsAt: data.resetsAt } }));
          return;
        }
        throw Object.assign(new Error(), { code: data.error });
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const p of parts) {
          if (!p.startsWith("data:")) continue;
          const ev = JSON.parse(p.slice(5));
          if (ev.t === "meta") {
            setCurrentId(ev.conversationId);
            if (ev.assistant) setConvAssistant(ev.assistant);
            setConvs((c) => [{ id: ev.conversationId, title: ev.title, updatedAt: new Date().toISOString() }, ...c.filter((x) => x.id !== ev.conversationId)]);
          } else if (ev.t === "searching") patch((m) => ({ ...m, searching: true }));
          else if (ev.t === "sources") patch((m) => ({ ...m, searching: false, sources: ev.d }));
          else if (ev.t === "search_failed") { patch((m) => ({ ...m, searching: false })); toast(t("searchFailed")); }
          else if (ev.t === "text") { gotText = true; patch((m) => ({ ...m, searching: false, content: m.content + ev.d })); }
          else if (ev.t === "think") patch((m) => ({ ...m, reasoning: (m.reasoning ?? "") + ev.d }));
          else if (ev.t === "error") patch((m) => ({ ...m, error: gotText ? undefined : errText(ev.d), content: gotText ? m.content + `\n\n*${t("err_generic")}*` : m.content }));
        }
      }
    } catch (e: any) {
      if (e?.name === "AbortError") patch((m) => ({ ...m, content: m.content || `*${t("stopped")}*` }));
      else patch((m) => ({ ...m, error: errText(e?.code) }));
    } finally {
      patch((m) => ({ ...m, streaming: false, error: !m.content && !m.error && !m.limit ? t("err_generic") : m.error }));
      abortRef.current = null;
      setBusy(false);
      loadUsage();
    }
  }, [mode, aspect, webOn, scrollDown, t, loadUsage]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = useCallback((raw: string) => {
    const ready = pending.filter((f) => f.status === "ready");
    if (abortRef.current || pending.some((f) => f.status === "uploading")) return;
    const text = raw.trim() || (ready.length ? t("filesOnly") : "");
    if (!text) return;
    if (mode === "image" && ready.length) return toast(t("err_bad_attachment"));
    const files = ready.map((f) => ({ name: f.name, size: f.size, truncated: f.truncated, imageId: f.imageId, preview: f.preview }));
    setMsgs((m) => [...m, { key: uid(), role: "user", content: text, files }]);
    setInput("");
    setPending([]);
    generate({
      conversationId: currentId ?? undefined, content: text,
      attachmentIds: ready.map((f) => f.id!),
      ...(currentId ? {} : { assistant }),
      _pending: ready,
    });
  }, [currentId, generate, pending, assistant, t, mode, toast]);

  // ---------- file attachments ----------
  const addFiles = useCallback(async (list: FileList | File[]) => {
    const incoming = Array.from(list);
    if (!incoming.length) return;
    const room = MAX_FILES_PER_MESSAGE - pending.length;
    if (incoming.length > room) toast(t("tooManyFiles"));
    for (const original of incoming.slice(0, Math.max(0, room))) {
      const localId = uid();
      const isImage = original.type.startsWith("image/");
      if (isImage && !features.images) { setPending((p) => [...p, { localId, name: original.name, size: original.size, status: "error", error: t("err_images_not_configured") }]); continue; }
      // Photos are shrunk in the browser first: faster uploads, cheaper analysis, less storage.
      const file = isImage ? await shrinkImage(original) : original;
      const preview = isImage ? URL.createObjectURL(file) : undefined;
      if (file.size > MAX_UPLOAD_BYTES) {
        setPending((p) => [...p, { localId, name: file.name, size: file.size, status: "error", error: t("err_file_too_large") }]);
        continue;
      }
      setPending((p) => [...p, { localId, name: file.name, size: file.size, status: "uploading", preview }]);
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/files", { method: "POST", body: form }).catch(() => null);
      const data = res ? await res.json().catch(() => ({})) : {};
      setPending((p) => p.map((f) => f.localId !== localId ? f
        : res?.ok ? { ...f, status: "ready", id: data.id, truncated: data.truncated, imageId: data.imageId }
        : { ...f, status: "error", error: errText(data.error) }));
      if (isImage) loadUsage();
    }
  }, [pending.length, toast, t]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- read aloud (browser speech, free and works offline) ----------
  const speak = useCallback((key: string, text: string) => {
    const synth = window.speechSynthesis;
    if (!synth) return toast(t("noVoice"));
    if (speakingKey === key) { synth.cancel(); setSpeakingKey(null); return; }
    synth.cancel();
    const plain = text.replace(/```[\s\S]*?```/g, " ").replace(/[#*_`>|~-]+/g, " ").replace(/\[(.*?)\]\(.*?\)/g, "$1");
    const u = new SpeechSynthesisUtterance(plain);
    u.lang = lang;
    u.onend = u.onerror = () => setSpeakingKey((k) => (k === key ? null : k));
    setSpeakingKey(key);
    synth.speak(u);
  }, [speakingKey, lang, toast, t]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const regenerate = useCallback(() => {
    if (!currentId || abortRef.current) return;
    setMsgs((m) => (m[m.length - 1]?.role === "assistant" ? m.slice(0, -1) : m));
    generate({ conversationId: currentId, regenerate: true });
  }, [currentId, generate]);

  const copy = useCallback((text: string) => navigator.clipboard.writeText(text).then(() => toast(t("copied"))), [toast, t]);

  // ---------- voice input ----------
  const toggleMic = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return toast(t("noVoice"));
    if (recRef.current) { recRef.current.stop(); return; }
    const rec = new SR();
    rec.lang = navigator.language || lang;
    rec.interimResults = true;
    const base = input;
    rec.onresult = (e: any) => setInput(base + (base ? " " : "") + Array.from(e.results).map((r: any) => r[0].transcript).join(""));
    rec.onend = () => { recRef.current = null; setListening(false); };
    recRef.current = rec;
    rec.start();
    setListening(true);
  }, [input, lang, toast, t]);

  // ---------- keyboard shortcuts ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "o") { e.preventDefault(); newChat(); }
      if (e.key === "Escape") { setSidebarOpen(false); stop(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [newChat, stop]);

  // auto-grow textarea
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }, [input]);

  // ---------- history grouping ----------
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const startToday = new Date().setHours(0, 0, 0, 0);
    const out: { label: string; items: ConvSummary[] }[] = [];
    for (const c of convs) {
      if (q && !c.title.toLowerCase().includes(q)) continue;
      const ts = new Date(c.updatedAt).getTime();
      const label = ts >= startToday ? "today" : ts >= startToday - 864e5 ? "yesterday" : "older";
      const g = out.find((x) => x.label === label) ?? out[out.push({ label, items: [] }) - 1];
      g.items.push(c);
    }
    return out;
  }, [convs, search]);

  const suggestions: [string, string][] = L.s ?? I18N.en.s;
  const lastIdx = msgs.length - 1;

  return (
    <>
      <a href="#input" className="skip-link">{t("skip")}</a>
      <div className="app">
        <aside className={`sidebar${sidebarOpen ? " open" : ""}`} aria-label="Conversations">
          <div className="sidebar-head">
            <div className="brand"><img src="/logo.svg" alt="" width={28} height={28} /><span>SI</span></div>
            <button className="icon-btn only-mobile" onClick={() => setSidebarOpen(false)} aria-label="Close menu">✕</button>
          </div>
          <button className="new-chat" onClick={newChat}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg>
            <span>{t("newChat")}</span>
          </button>
          <input className="search" type="search" placeholder={t("search")} aria-label={t("search")} value={search} onChange={(e) => setSearch(e.target.value)} />
          <nav className="history">
            {!groups.length && <div className="empty-history">{t("noChats")}</div>}
            {groups.map((g) => (
              <div key={g.label}>
                <div className="history-group">{t(g.label)}</div>
                {g.items.map((c) => (
                  <div key={c.id} role="button" tabIndex={0}
                    className={`history-item${c.id === currentId ? " active" : ""}`}
                    onClick={() => openChat(c.id)} onKeyDown={(e) => e.key === "Enter" && openChat(c.id)}>
                    <span className="title">{c.title}</span>
                    <button className="del" aria-label="Delete" onClick={(e) => { e.stopPropagation(); deleteChat(c.id); }}>🗑</button>
                  </div>
                ))}
              </div>
            ))}
          </nav>
          {(!user || user.isAnonymous) && (
            <div className="guest-card">
              <p>{t("guestNudge")}</p>
              <div className="guest-actions">
                <button className="btn btn-primary btn-sm" onClick={() => setAuthView("signup")}>{t("signUp")}</button>
                <button className="btn btn-outline btn-sm" onClick={() => setAuthView("login")}>{t("signIn")}</button>
              </div>
            </div>
          )}
          <div className="sidebar-foot">
            {user && !user.isAnonymous && (
              <button className="account-btn" onClick={() => setSettingsOpen(true)} aria-label={t("settings")}>
                {user.image
                  ? <img src={user.image} alt="" className="account-avatar" referrerPolicy="no-referrer" />
                  : <span className="account-avatar">{(user.name || user.email || "?").trim()[0]?.toUpperCase()}</span>}
                <span className="account-info">
                  <strong>{user.name || user.email}</strong>
                  <small>{t("plan_" + user.plan)}</small>
                </span>
                <span aria-hidden="true">⚙</span>
              </button>
            )}
            {user && !user.isAnonymous && user.plan !== "pro" && (
              <button className="foot-btn upgrade-btn" onClick={() => setPricingOpen(true)}>✦ {t("upgrade")}</button>
            )}
            {isAdmin && <a className="foot-btn" href="/admin">📊 {t("admin")}</a>}
            {!isStandalone && (canInstall || isIOS) && (
              <button className="foot-btn install-btn" onClick={install}>📲 {t("installApp")}</button>
            )}
            <label className="field">
              <span>{t("language")}</span>
              <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label={t("language")}>
                {Object.entries(I18N).map(([code, d]) => <option key={code} value={code}>{d.name}</option>)}
              </select>
            </label>
            <button className="foot-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              <span>{theme === "dark" ? "☀" : "☾"}</span> <span>{t("theme")}</span>
            </button>
            <button className="foot-btn danger" onClick={clearAll}>{t("clearAll")}</button>
            <div className="legal-links">
              <a href="/terms">{t("terms")}</a><a href="/privacy">{t("privacy")}</a><a href="/refunds">{t("refunds")}</a>
            </div>
          </div>
        </aside>
        <div className={`backdrop${sidebarOpen ? " show" : ""}`} onClick={() => setSidebarOpen(false)} />

        <main className={`main${dragging ? " dragging" : ""}`}
          onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(true); } }}
          onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
          onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}>
          {dragging && <div className="drop-overlay"><span>📎 {t("dropFiles")}</span></div>}
          <header className="topbar">
            <button className="icon-btn only-mobile" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <div className="mode-switch" role="radiogroup" aria-label="Mode">
              {MODES.filter(({ id }) => id !== "image" || features.images).map(({ id: m, icon }) => (
                <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? "active" : ""} onClick={() => setMode(m)}>
                  <span>{icon}</span> <span className="mode-label">{t(m)}</span>
                </button>
              ))}
            </div>
            {convAssistant && convAssistant !== "general" && msgs.length > 0 && (
              <span className="asst-badge" title={t("asst_" + convAssistant + "_d")}>{assistantById(convAssistant).icon} {t("asst_" + convAssistant)}</span>
            )}
            <button className="icon-btn" onClick={newChat} aria-label={t("newChat")}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
            </button>
          </header>

          <section className="chat" ref={chatRef} aria-live="polite">
            {!msgs.length && (
              <div className="welcome">
                <img src="/logo.svg" alt="" width={64} height={64} className="welcome-logo" />
                <h1>{t("hello")}</h1>
                <p className="muted">{t("sub")}</p>
                <div className="assistants" role="radiogroup" aria-label="Assistant">
                  {ASSISTANTS.map((a) => (
                    <button key={a.id} role="radio" aria-checked={assistant === a.id}
                      className={`asst${assistant === a.id ? " active" : ""}`} onClick={() => { setAssistant(a.id); inputRef.current?.focus(); }}
                      title={t("asst_" + a.id + "_d")}>
                      <span className="asst-icon">{a.icon}</span>
                      <span className="asst-text"><strong>{t("asst_" + a.id)}</strong><small>{t("asst_" + a.id + "_d")}</small></span>
                    </button>
                  ))}
                </div>
                <div className="suggestions">
                  {suggestions.map(([title, sub]) => (
                    <button key={title} className="suggestion" onClick={() => send(`${title} ${sub}`)}>
                      <strong>{title}</strong><span>{sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="messages">
              {msgs.map((m, i) =>
                m.role === "user" ? (
                  <div key={m.key} className="msg user">
                    <div className="user-col">
                      {!!m.files?.length && (
                        <div className="file-chips sent">
                          {m.files.map((f, j) => (
                            <span key={j} className="file-chip" title={f.truncated ? t("fileTruncated") : undefined}>
                              {f.imageId || f.preview
                                ? <img className="file-thumb" src={f.preview ?? `/api/images/${f.imageId}`} alt="" />
                                : <span className="file-ico">📄</span>}
                              <span className="file-name">{f.name}</span>
                              <small>{fileSize(f.size)}{f.truncated ? " ✂" : ""}</small>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="bubble">{m.content}</div>
                    </div>
                  </div>
                ) : (
                  <div key={m.key} className="msg ai">
                    <img className="avatar" src="/logo.svg" alt="SI" />
                    <div className="body">
                      {!!m.reasoning && (
                        <details className="thinking" open={m.streaming && !m.content}>
                          <summary>{t("thoughts")}</summary>
                          <div className="think-text">{m.reasoning}</div>
                        </details>
                      )}
                      {m.limit ? (
                        <div className="limit-card" role="alert">
                          <strong>{t("limitTitle")}</strong>
                          <p>{fmt(t("limitBody"), { n: m.limit.limit, mode: t(m.limit.mode === "search" ? "searchMode" : m.limit.mode) })} {fmt(t("limitResets"), { time: timeUntil(m.limit.resetsAt) })}</p>
                          {m.limit.plan === "guest" && <p>{t("limitGuest")}</p>}
                          <div className="limit-actions">
                            {m.limit.plan === "guest"
                              ? <button className="btn btn-primary btn-sm" onClick={() => setAuthView("signup")}>{t("signUp")}</button>
                              : m.limit.plan !== "pro" && <button className="btn btn-primary btn-sm" onClick={() => setPricingOpen(true)}>{t("upgrade")}</button>}
                            {m.limit.mode === "think" && (usage?.used.fast ?? 0) < (usage?.limits.fast ?? 1) && (
                              <button className="btn btn-outline btn-sm" onClick={() => setMode("fast")}>⚡ {t("tryFast")}</button>
                            )}
                          </div>
                        </div>
                      ) : m.error ? (
                        <div className="content"><div className="error-box">{m.error}</div></div>
                      ) : m.content ? (
                        <Markdown text={m.content} className={`content${m.streaming ? " cursor" : ""}`} />
                      ) : m.reasoning ? (
                        <div className="content"><span className="muted">{t("thinking")}</span></div>
                      ) : (
                        m.imaging
                          ? <div className="content"><div className="image-placeholder"><span className="spinner" /> {t("creatingImage")}</div></div>
                          : m.searching
                            ? <div className="content"><div className="searching"><span className="spinner" /> 🌐 {t("searching")}</div></div>
                            : <div className="content"><div className="dots"><span /><span /><span /></div></div>
                      )}
                      {!!m.sources?.length && (
                        <div className="sources" aria-label={t("sources")}>
                          <span className="sources-title">{t("sources")}</span>
                          <div className="source-list">
                            {m.sources.map((s, j) => (
                              <a key={s.url + j} className="source" href={s.url} target="_blank" rel="noopener noreferrer" title={s.title}>
                                <span className="source-n">{j + 1}</span>
                                <span className="source-text"><strong>{s.title}</strong><small>{hostOf(s.url)}</small></span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                      {!m.streaming && (
                        <div className="actions">
                          {!m.error && !m.limit && <button onClick={() => copy(m.content)}>⧉ {t("copy")}</button>}
                          {!m.error && !m.limit && m.content && (
                            <button onClick={() => speak(m.key, m.content)} aria-pressed={speakingKey === m.key}>
                              {speakingKey === m.key ? `■ ${t("stopReading")}` : `🔊 ${t("readAloud")}`}
                            </button>
                          )}
                          {i === lastIdx && !m.limit && <button onClick={regenerate} disabled={busy}>↻ {t("regenerate")}</button>}
                        </div>
                      )}
                    </div>
                  </div>
                ),
              )}
            </div>
          </section>

          <footer className="composer-wrap">
            {pending.length > 0 && (
              <div className="file-chips pending">
                {pending.map((f) => (
                  <span key={f.localId} className={`file-chip ${f.status}`} title={f.error ?? (f.truncated ? t("fileTruncated") : undefined)}>
                    {f.preview && f.status !== "error"
                      ? <span className="thumb-wrap"><img className="file-thumb" src={f.preview} alt="" />{f.status === "uploading" && <span className="spinner on-thumb" />}</span>
                      : <span className="file-ico">{f.status === "uploading" ? <span className="spinner" /> : f.status === "error" ? "⚠" : "📄"}</span>}
                    <span className="file-name">{f.name}</span>
                    <small>{f.status === "uploading" ? (f.preview ? t("analyzingPhoto") : t("uploading")) : f.status === "error" ? f.error : fileSize(f.size) + (f.truncated ? " ✂" : "")}</small>
                    <button type="button" aria-label={t("removeFile")} onClick={() => setPending((p) => p.filter((x) => x.localId !== f.localId))}>✕</button>
                  </span>
                ))}
              </div>
            )}
            {mode === "image" && (
              <div className="aspect-row" role="radiogroup" aria-label="Shape">
                {ASPECT_OPTIONS.map((a) => (
                  <button key={a} type="button" role="radio" aria-checked={aspect === a} className={`aspect${aspect === a ? " active" : ""}`} onClick={() => setAspect(a)}>
                    <span className={`aspect-box r${a.replace(":", "x")}`} /> {a}
                  </button>
                ))}
                {usage && usage.limits.image === 0 && <span className="muted aspect-note">{t("imageGuest")}</span>}
              </div>
            )}
            <form className="composer" onSubmit={(e) => { e.preventDefault(); busy ? stop() : send(input); }}>
              <input ref={fileInputRef} type="file" multiple accept={features.images ? ACCEPT : ACCEPT.split(",").filter((x) => !IMAGE_EXT.includes(x)).join(",")} hidden
                onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
              <button type="button" className="icon-btn attach" onClick={() => fileInputRef.current?.click()} aria-label={t("attach")} title={t("attach")}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" /></svg>
              </button>
              {mode !== "image" && features.webSearch && (
                <button type="button" className={`web-toggle${webOn ? " on" : ""}`} onClick={() => setWebOn((v) => !v)}
                  aria-pressed={webOn} title={t("webTitle")} aria-label={t("webTitle")}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" /></svg>
                  <span>{t("web")}</span>
                </button>
              )}
              <textarea id="input" ref={inputRef} rows={1} value={input} placeholder={mode === "image" ? t("imagePh") : t("placeholder")} aria-label={t("placeholder")}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) send(input); }
                }} />
              <button type="button" className={`icon-btn mic${listening ? " listening" : ""}`} onClick={toggleMic} aria-label="Voice input" title="Voice input">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v5" /></svg>
              </button>
              <button type="submit" className="send" aria-label={busy ? "Stop" : "Send"}
                disabled={!busy && ((!input.trim() && !pending.some((f) => f.status === "ready")) || pending.some((f) => f.status === "uploading"))}>
                {busy ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="2" /></svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                )}
              </button>
            </form>
            <p className="disclaimer">
              {usage && usage.limits[mode] - usage.used[mode] <= 5
                ? <span className="left-today">{fmt(t("leftToday"), { n: Math.max(0, usage.limits[mode] - usage.used[mode]) })} · {t(mode)}</span>
                : t("disclaimer")}
            </p>
          </footer>
        </main>
      </div>
      {authView && (
        <AuthModal initial={authView} googleEnabled={googleEnabled} t={t} onClose={() => setAuthView(null)} onAuthed={onAuthChanged} />
      )}
      {settingsOpen && user && !user.isAnonymous && (
        <SettingsModal user={user} usage={usage} t={t} toast={toast} onClose={() => setSettingsOpen(false)}
          onUser={setUser} onSignedOut={() => onAuthChanged(null)}
          onUpgrade={() => { setSettingsOpen(false); setPricingOpen(true); }}
          onTeamChanged={() => { loadMe(); loadUsage(); }} />
      )}
      {pricingOpen && (
        <PricingModal features={features} currentPlan={usage?.plan ?? (user && !user.isAnonymous ? user.plan : "guest")} t={t} lang={lang}
          onClose={() => setPricingOpen(false)} onSignUp={() => { setPricingOpen(false); setAuthView("signup"); }}
          onTeam={() => { setPricingOpen(false); setSettingsOpen(true); }} />
      )}
      <div className={`toast${toastMsg ? " show" : ""}`} role="status">{toastMsg}</div>
    </>
  );
}
