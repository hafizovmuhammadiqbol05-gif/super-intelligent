(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k, d) { try { const v = localStorage.getItem("si." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("si." + k, JSON.stringify(v)); } catch {} },
  };

  // ---------- State ----------
  let chats = store.get("chats", []);
  let currentId = null;
  let mode = store.get("mode", "fast");
  let lang = store.get("lang", detectLang());
  let theme = store.get("theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  let controller = null;

  function detectLang() {
    const code = (navigator.language || "en").slice(0, 2).toLowerCase();
    return window.I18N[code] ? code : "en";
  }
  const t = (k) => (window.I18N[lang] && window.I18N[lang][k]) ?? window.I18N.en[k] ?? k;
  const save = () => store.set("chats", chats);
  const current = () => chats.find((c) => c.id === currentId);

  // ---------- Markdown ----------
  marked.setOptions({ gfm: true, breaks: true });
  function renderMarkdown(el, text) {
    el.innerHTML = DOMPurify.sanitize(marked.parse(text || ""));
    el.querySelectorAll("a").forEach((a) => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
    el.querySelectorAll("pre > code").forEach((code) => {
      const pre = code.parentElement;
      const langName = (code.className.match(/language-(\w+)/) || [])[1] || "code";
      try { hljs.highlightElement(code); } catch {}
      const wrap = document.createElement("div");
      wrap.className = "codeblock";
      const head = document.createElement("div");
      head.className = "codeblock-head";
      head.innerHTML = `<span>${langName}</span>`;
      const btn = document.createElement("button");
      btn.textContent = t("copy");
      btn.onclick = () => copyText(code.innerText, btn);
      head.appendChild(btn);
      pre.replaceWith(wrap);
      wrap.append(head, pre);
    });
  }

  function copyText(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
      if (btn) { const old = btn.innerHTML; btn.textContent = t("copied"); setTimeout(() => (btn.innerHTML = old), 1500); }
      else toast(t("copied"));
    });
  }

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2200);
  }

  // ---------- i18n / theme ----------
  function applyLang() {
    const L = window.I18N[lang] || window.I18N.en;
    document.documentElement.lang = lang;
    document.documentElement.dir = L.rtl ? "rtl" : "ltr";
    document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
    document.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
    const sug = $("suggestions");
    sug.innerHTML = "";
    (L.s || window.I18N.en.s).forEach(([title, sub]) => {
      const b = document.createElement("button");
      b.className = "suggestion";
      b.innerHTML = `<strong></strong><span></span>`;
      b.querySelector("strong").textContent = title;
      b.querySelector("span").textContent = sub;
      b.onclick = () => send(`${title} ${sub}`);
      sug.appendChild(b);
    });
    renderHistory();
  }
  function applyTheme() {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#0b0d12" : "#ffffff";
    $("themeIcon").textContent = theme === "dark" ? "☀" : "☾";
  }

  // ---------- Sidebar history ----------
  function renderHistory() {
    const q = $("search").value.trim().toLowerCase();
    const list = $("history");
    list.innerHTML = "";
    const items = chats
      .filter((c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)))
      .sort((a, b) => b.updated - a.updated);
    if (!items.length) { list.innerHTML = `<div class="empty-history">${t("noChats")}</div>`; return; }
    const startToday = new Date().setHours(0, 0, 0, 0);
    const groupOf = (ts) => (ts >= startToday ? "today" : ts >= startToday - 864e5 ? "yesterday" : "older");
    let lastGroup = null;
    for (const c of items) {
      const g = groupOf(c.updated);
      if (g !== lastGroup) {
        const h = document.createElement("div");
        h.className = "history-group";
        h.textContent = t(g);
        list.appendChild(h);
        lastGroup = g;
      }
      const row = document.createElement("div");
      row.className = "history-item" + (c.id === currentId ? " active" : "");
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      row.innerHTML = `<span class="title"></span><button class="del" aria-label="Delete">🗑</button>`;
      row.querySelector(".title").textContent = c.title;
      row.onclick = () => openChat(c.id);
      row.onkeydown = (e) => { if (e.key === "Enter") openChat(c.id); };
      row.querySelector(".del").onclick = (e) => { e.stopPropagation(); deleteChat(c.id); };
      list.appendChild(row);
    }
  }

  function deleteChat(id) {
    chats = chats.filter((c) => c.id !== id);
    save();
    if (id === currentId) newChat(); else renderHistory();
  }

  // ---------- Chat rendering ----------
  function newChat() {
    stop();
    currentId = null;
    $("messages").innerHTML = "";
    $("welcome").hidden = false;
    renderHistory();
    closeSidebar();
    $("input").focus();
  }

  function openChat(id) {
    stop();
    currentId = id;
    const c = current();
    $("messages").innerHTML = "";
    $("welcome").hidden = true;
    c.messages.forEach((m, i) => (m.role === "user" ? addUser(m.content) : addAI(m, i === c.messages.length - 1)));
    renderHistory();
    closeSidebar();
    scrollDown(true);
  }

  function addUser(text) {
    const el = document.createElement("div");
    el.className = "msg user";
    el.innerHTML = `<div class="bubble"></div>`;
    el.querySelector(".bubble").textContent = text;
    $("messages").appendChild(el);
  }

  function addAI(m, isLast) {
    const el = document.createElement("div");
    el.className = "msg ai";
    el.innerHTML = `<img class="avatar" src="/logo.svg" alt="SI" />
      <div class="body">
        <details class="thinking" hidden><summary>${t("thoughts")}</summary><div class="think-text"></div></details>
        <div class="content"></div>
        <div class="actions" hidden>
          <button class="copy">⧉ ${t("copy")}</button>
          <button class="regen">↻ ${t("regenerate")}</button>
        </div>
      </div>`;
    $("messages").appendChild(el);
    const ui = {
      el,
      think: el.querySelector(".thinking"),
      thinkText: el.querySelector(".think-text"),
      content: el.querySelector(".content"),
      actions: el.querySelector(".actions"),
    };
    if (m) finishAI(ui, m, isLast);
    return ui;
  }

  function finishAI(ui, m, isLast) {
    if (m.think) { ui.think.hidden = false; ui.thinkText.textContent = m.think; }
    if (m.error) ui.content.innerHTML = `<div class="error-box"></div>`, ui.content.firstChild.textContent = m.error;
    else renderMarkdown(ui.content, m.content);
    ui.actions.hidden = false;
    ui.actions.querySelector(".copy").onclick = (e) => copyText(m.content, e.currentTarget);
    const regen = ui.actions.querySelector(".regen");
    regen.hidden = !isLast;
    regen.onclick = regenerate;
  }

  function scrollDown(force) {
    const chat = $("chat");
    if (force || chat.scrollHeight - chat.scrollTop - chat.clientHeight < 160) chat.scrollTop = chat.scrollHeight;
  }

  // ---------- Sending ----------
  async function send(text) {
    text = (text || "").trim();
    if (!text || controller) return;
    let c = current();
    if (!c) {
      c = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: text.slice(0, 60), updated: Date.now(), messages: [] };
      chats.push(c);
      currentId = c.id;
      $("welcome").hidden = true;
    }
    // hide regenerate on previous answers
    document.querySelectorAll(".msg.ai .regen").forEach((b) => (b.hidden = true));
    c.messages.push({ role: "user", content: text });
    c.updated = Date.now();
    save();
    renderHistory();
    addUser(text);
    $("input").value = "";
    autoGrow();
    await generate(c);
  }

  async function regenerate() {
    const c = current();
    if (!c || controller) return;
    if (c.messages.at(-1)?.role === "assistant") c.messages.pop();
    $("messages").lastElementChild?.remove();
    await generate(c);
  }

  async function generate(c) {
    const ui = addAI(null);
    ui.content.innerHTML = `<div class="dots"><span></span><span></span><span></span></div>`;
    scrollDown(true);
    setBusy(true);
    controller = new AbortController();
    const msg = { role: "assistant", content: "", think: "" };
    let pending = false;
    const paint = () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        if (msg.think) { ui.think.hidden = false; ui.thinkText.textContent = msg.think; if (!msg.content) ui.think.open = true; }
        if (msg.content) { renderMarkdown(ui.content, msg.content); ui.content.classList.add("cursor"); ui.think.open = false; }
        else if (msg.think) ui.content.innerHTML = `<span class="muted">${t("thinking")}</span>`;
        scrollDown();
      });
    };

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, messages: c.messages.filter((m) => !m.error).map(({ role, content }) => ({ role, content })) }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(t("err_" + data.error) !== "err_" + data.error ? t("err_" + data.error) : t("err_generic"));
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop();
        for (const p of parts) {
          if (!p.startsWith("data:")) continue;
          const ev = JSON.parse(p.slice(5));
          if (ev.t === "text") msg.content += ev.d;
          else if (ev.t === "think") msg.think += ev.d;
          else if (ev.t === "error") throw new Error(t("err_generic"));
        }
        paint();
      }
    } catch (e) {
      if (e.name === "AbortError") { if (!msg.content) msg.content = `*${t("stopped")}*`; }
      else if (!msg.content) msg.error = e.message || t("err_generic");
      else msg.content += `\n\n*${t("err_generic")}*`;
    }
    if (!msg.content && !msg.error) msg.error = t("err_generic");
    controller = null;
    setBusy(false);
    ui.content.classList.remove("cursor");
    if (!msg.think) delete msg.think;
    c.messages.push(msg);
    c.updated = Date.now();
    save();
    requestAnimationFrame(() => { finishAI(ui, msg, true); scrollDown(); });
  }

  function stop() { if (controller) controller.abort(); }
  function setBusy(busy) {
    $("sendIcon").toggleAttribute("hidden", busy);
    $("stopIcon").toggleAttribute("hidden", !busy);
    $("sendBtn").setAttribute("aria-label", busy ? "Stop" : "Send");
    updateSend();
  }
  function updateSend() { $("sendBtn").disabled = !controller && !$("input").value.trim(); }
  function autoGrow() {
    const el = $("input");
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
    updateSend();
  }

  // ---------- Voice input ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  function toggleMic() {
    if (!SR) return toast(t("noVoice"));
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = navigator.language || lang;
    rec.interimResults = true;
    const base = $("input").value;
    rec.onresult = (e) => {
      $("input").value = base + (base ? " " : "") + Array.from(e.results).map((r) => r[0].transcript).join("");
      autoGrow();
    };
    rec.onend = () => { rec = null; $("micBtn").classList.remove("listening"); };
    rec.start();
    $("micBtn").classList.add("listening");
  }

  // ---------- Mobile sidebar ----------
  function openSidebar() { $("sidebar").classList.add("open"); $("backdrop").classList.add("show"); }
  function closeSidebar() { $("sidebar").classList.remove("open"); $("backdrop").classList.remove("show"); }

  // ---------- Events ----------
  $("composer").onsubmit = (e) => { e.preventDefault(); controller ? stop() : send($("input").value); };
  $("input").addEventListener("input", autoGrow);
  $("input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!controller) send($("input").value); }
  });
  $("newChat").onclick = newChat;
  $("newChatTop").onclick = newChat;
  $("search").oninput = renderHistory;
  $("micBtn").onclick = toggleMic;
  $("openSidebar").onclick = openSidebar;
  $("closeSidebar").onclick = closeSidebar;
  $("backdrop").onclick = closeSidebar;
  $("themeToggle").onclick = () => { theme = theme === "dark" ? "light" : "dark"; store.set("theme", theme); applyTheme(); };
  $("clearAll").onclick = () => { if (confirm(t("confirmClear"))) { chats = []; save(); newChat(); } };
  document.querySelectorAll(".mode-switch button").forEach((b) => {
    b.onclick = () => {
      mode = b.dataset.mode;
      store.set("mode", mode);
      document.querySelectorAll(".mode-switch button").forEach((x) => {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-checked", x === b);
      });
    };
    if (b.dataset.mode === mode) b.click();
  });
  const langSel = $("lang");
  for (const [code, L] of Object.entries(window.I18N)) langSel.add(new Option(L.name, code));
  langSel.value = lang;
  langSel.onchange = () => { lang = langSel.value; store.set("lang", lang); applyLang(); };
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "o") { e.preventDefault(); newChat(); }
    if (e.key === "Escape") { closeSidebar(); stop(); }
  });

  applyTheme();
  applyLang();
  $("input").focus();
})();
