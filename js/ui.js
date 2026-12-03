/* Paytekht Dental — UI toolkit: i18n, formatting, DOM, icons, modals, toasts, router, permissions */
(function () {
  /* ---------------- language ---------------- */
  // Arabic is the source text. English is written inline next to it; every other language is a dictionary
  // keyed by the Arabic text (js/i18n/<code>.js) plus patterns for sentences with values in them.
  const LANGS = {
    ar: { name: "العربية", dir: "rtl", short: "ع" },
    en: { name: "English", dir: "ltr", short: "EN" },
    ku: { name: "کوردی", dir: "rtl", short: "کو" },
  };
  let lang = (() => { try { const l = localStorage.getItem("ptd-lang"); return LANGS[l] ? l : "ar"; } catch { return "ar"; } })();
  const langCbs = [];
  const tcache = new Map();
  function translate(ar) {
    if (lang === "ar" || ar == null) return ar;
    const pack = (window.PTD_I18N || {})[lang]; if (!pack) return ar;
    const hit = pack.dict[ar]; if (hit !== undefined) return hit;
    if (tcache.has(ar)) return tcache.get(ar);
    let out = ar;
    pack._re ||= pack.patterns.map(([src, dst]) => [new RegExp("^" + src.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\d)\}/g, "([\\s\\S]*?)") + "$"), dst]);
    for (const [re, dst] of pack._re) { const m = ar.match(re); if (m) { out = dst.replace(/\{(\d)\}/g, (_, i) => translate(m[+i]) ?? ""); break; } }
    if (tcache.size > 3000) tcache.clear();
    tcache.set(ar, out); return out;
  }
  const L = (ar, en) => (lang === "en" ? en ?? ar : lang === "ar" ? ar : translate(ar));
  const Lo = (o) => (o ? (lang === "en" ? o.en ?? o.ar : lang === "ar" ? o.ar ?? o.en : o[lang] ?? translate(o.ar ?? o.en)) : "");   // {ar,en,…} object
  const applyDir = () => { document.documentElement.lang = lang === "ku" ? "ckb" : lang; document.documentElement.dir = LANGS[lang].dir; };
  function setLang(l) {
    lang = LANGS[l] ? l : "ar"; tcache.clear();
    try { localStorage.setItem("ptd-lang", lang); } catch {}
    applyDir(); langCbs.forEach((f) => f(lang));
  }
  applyDir();
  const isRTL = () => LANGS[lang].dir === "rtl";

  /* ---------------- theme ---------------- */
  function applyTheme(t) {
    t = t || localStorage.getItem("ptd-theme") || "dark";
    localStorage.setItem("ptd-theme", t); document.documentElement.dataset.theme = t;
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === "dark" ? "#0A0F1E" : "#F4F6FB";
  }
  applyTheme();

  /* ---------------- formatting ---------------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v, d = 0) => Number(v || 0).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  let currency = "IQD";
  const money = (v, cur = currency) => {
    if (v === null || v === undefined || v === "") return "—";
    if (cur === "USD") return "$" + num(v, 2);
    return lang === "en" ? "IQD " + num(v) : num(v) + " د.ع";
  };
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const hm = (d) => { d = new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const time12 = (d) => {
    d = new Date(d); let h = d.getHours(); const m = pad(d.getMinutes());
    const ap = h >= 12 ? L("م", "PM") : L("ص", "AM"); h = h % 12 || 12; return `${h}:${m} ${ap}`;
  };
  const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DAYS_KU = ["یەکشەممە", "دووشەممە", "سێشەممە", "چوارشەممە", "پێنجشەممە", "هەینی", "شەممە"];
  const MONTHS_KU = ["کانوونی دووەم", "شوبات", "ئازار", "نیسان", "ئایار", "حوزەیران", "تەممووز", "ئاب", "ئەیلوول", "تشرینی یەکەم", "تشرینی دووەم", "کانوونی یەکەم"];
  const MONTHS_AR = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
  const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dayName = (d) => ({ en: DAYS_EN, ku: DAYS_KU }[lang] || DAYS_AR)[new Date(d).getDay()];
  const monthName = (m) => ({ en: MONTHS_EN, ku: MONTHS_KU }[lang] || MONTHS_AR)[m];
  const dateLong = (d) => { d = new Date(d); return `${dayName(d)} ${d.getDate()} ${monthName(d.getMonth())} ${d.getFullYear()}`; };
  const dateShort = (d) => { if (!d) return "—"; d = new Date(d); return `${d.getDate()} ${monthName(d.getMonth())}${d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""}`; };
  const sameDay = (a, b) => ymd(a) === ymd(b);
  const startOfDay = (d) => { d = new Date(d); d.setHours(0, 0, 0, 0); return d; };
  const addDays = (d, n) => { d = new Date(d); d.setDate(d.getDate() + n); return d; };
  const ago = (d) => {
    const s = (Date.now() - new Date(d).getTime()) / 1000;
    if (s < 60) return L("الآن", "just now");
    if (s < 3600) return L(`قبل ${Math.floor(s / 60)} د`, `${Math.floor(s / 60)}m ago`);
    if (s < 86400) return L(`قبل ${Math.floor(s / 3600)} س`, `${Math.floor(s / 3600)}h ago`);
    if (s < 86400 * 7) return L(`قبل ${Math.floor(s / 86400)} يوم`, `${Math.floor(s / 86400)}d ago`);
    return dateShort(d);
  };
  const age = (bd) => { if (!bd) return ""; const b = new Date(bd), n = new Date(); let a = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--; return a; };
  const initials = (n) => { const w = String(n || "?").replace(/^(د\.|Dr\.?)\s*/i, "").trim().split(/\s+/); return /[\u0600-\u06FF]/.test(w[0]) ? w[0].slice(0, 2) : w.slice(0, 2).map((x) => x[0]).join("").toUpperCase(); };

  /* Arabic-aware normalization for search */
  const norm = (s) => String(s ?? "").toLowerCase().replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/گ/g, "ك")
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\s+/g, " ").trim();
  const matches = (q, ...fields) => { const n = norm(q); if (!n) return true; const hay = norm(fields.join(" ")); return n.split(" ").every((t) => hay.includes(t)); };

  /* ---------------- DOM ---------------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const html = (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? (Array.isArray(vals[i]) ? vals[i].join("") : vals[i] ?? "") : ""), "");
  const on = (root, evt, sel, fn) => root.addEventListener(evt, (e) => { const t = e.target.closest(sel); if (t && root.contains(t)) fn(e, t); });

  /* ---------------- icons (stroke, 24px grid) ---------------- */
  const P = {
    home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    calendar: "M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
    users: "M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM22 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8",
    tooth: "M12 5.5C10.5 4 8.6 3 7 3 4.5 3 3 5 3 8c0 2.5 1 4 1.6 6.5.6 2.6 1 6.5 2.9 6.5 1.6 0 1.8-3 2.5-5 .4-1.1.9-1.6 2-1.6s1.6.5 2 1.6c.7 2 .9 5 2.5 5 1.9 0 2.3-3.9 2.9-6.5C20 12 21 10.5 21 8c0-3-1.5-5-4-5-1.6 0-3.5 1-5 2.5z",
    box: "M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
    wallet: "M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zM16 14h.01",
    chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
    flask: "M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7 15h10",
    settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5",
    plus: "M12 5v14M5 12h14", x: "M18 6 6 18M6 6l12 12", check: "M20 6 9 17l-5-5",
    chevL: "M15 18l-6-6 6-6", chevR: "M9 18l6-6-6-6", chevD: "M6 9l6 6 6-6",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
    phone: "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z",
    alert: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01",
    play: "M6 4l14 8-14 8z", print: "M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z",
    whatsapp: "M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.6L3 21zM8.5 9.5c.3 2.8 3 5.4 5.9 5.9l1.1-1.2-1.7-.9-.8.8c-1.1-.4-2.3-1.6-2.7-2.7l.8-.8-.9-1.7z",
    edit: "M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z",
    trash: "M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
    logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
    menu: "M4 6h16M4 12h16M4 18h16", moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
    sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
    globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
    clipboard: "M9 4H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M9 2h6v4H9zM9 12h6M9 16h4",
    arrowUp: "M12 19V5M5 12l7-7 7 7", arrowDown: "M12 5v14M19 12l-7 7-7-7", swap: "M7 16V4M3 8l4-4 4 4M17 8v12M21 16l-4 4-4-4",
    download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
    shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    filter: "M22 3H2l8 9.5V19l4 2v-8.5z", heart: "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z",
    receipt: "M4 2v20l3-2 3 2 3-2 3 2 3-2V2l-3 2-3-2-3 2-3-2-3 2zM8 8h8M8 12h8M8 16h5",
    building: "M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2",
    history: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l4 2",
  };
  Object.assign(P, {
    message: "M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z",
    send: "M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z",
    pen: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z",
    image: "M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 9a1.5 1.5 0 1 0 0-.01",
    file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6ZM14 2v6h6M8 13h8M8 17h5",
    pill: "M10.5 20.5a5 5 0 0 1-7-7l10-10a5 5 0 0 1 7 7l-10 10ZM8.5 8.5l7 7",
    bell: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
    truck: "M1 3h15v13H1zM16 8h4l3 3v5h-7M5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
    cart: "M3 3h2l2.4 12.2a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 2-1.6L22 7H6M9 21h.01M19 21h.01",
    repeat: "M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3",
    lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
    cash: "M2 6h20v12H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 12h.01M18 12h.01",
    barcode: "M3 5v14M7 5v14M10 5v14M14 5v14M17 5v14M21 5v14",
    note: "M4 4h16v12l-4 4H4zM16 20v-4h4M8 9h8M8 13h5",
    gum: "M3 9c3-4 15-4 18 0M6 9v6a2 2 0 0 0 4 0v-3a2 2 0 0 1 4 0v3a2 2 0 0 0 4 0V9",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  });
  const icon = (name, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name] || ""}"/></svg>`;

  /* ---------------- toasts ---------------- */
  function toast(msg, kind = "") {
    let box = $("#toasts"); if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.appendChild(box); }
    const t = document.createElement("div"); t.className = "toast " + kind; t.setAttribute("role", "status");
    t.innerHTML = (kind === "err" ? icon("alert") : icon("check")) + `<span>${esc(msg)}</span>`;
    box.appendChild(t); requestAnimationFrame(() => t.classList.add("in"));
    setTimeout(() => { t.classList.remove("in"); setTimeout(() => t.remove(), 300); }, kind === "err" ? 5000 : 2600);
  }
  function fail(e) {
    console.error(e);
    const m = String(e?.message || e);
    const map = [
      [/subscription_expired|clinic_writable/i, L("انتهى اشتراك العيادة — النظام بوضع القراءة فقط. تواصل مع بايتخت للتجديد.", "Clinic subscription expired — read-only. Contact Paytekht to renew.")],
      [/permission denied|row-level security|forbidden/i, L("ما عندك صلاحية لهذا الإجراء.", "You don't have permission for this action.")],
      [/duplicate key|email_exists|already been registered/i, L("القيمة موجودة مسبقاً.", "This value already exists.")],
      [/JWT|not_authenticated/i, L("انتهت الجلسة، سجّل دخول من جديد.", "Session expired, please sign in again.")],
      [/Failed to fetch|NetworkError|Load failed/i, L("ماكو اتصال بالإنترنت.", "No internet connection.")],
    ];
    toast((map.find(([r]) => r.test(m)) || [, m])[1], "err");
  }

  /* ---------------- modal / drawer ---------------- */
  let stack = [];
  function modal({ title, body, foot = "", size = "", onOpen, kind = "modal" }) {
    const wrap = document.createElement("div");
    wrap.className = `overlay ${kind}`;
    wrap.innerHTML = `<div class="dialog ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="dlg-head"><h2>${title}</h2><button class="icon-btn" data-close aria-label="${L("إغلاق", "Close")}">${icon("x")}</button></header>
      <div class="dlg-body">${body}</div>${foot ? `<footer class="dlg-foot">${foot}</footer>` : ""}</div>`;
    document.body.appendChild(wrap);
    const prevFocus = document.activeElement;
    const close = () => { wrap.classList.remove("in"); stack = stack.filter((x) => x !== api); setTimeout(() => wrap.remove(), 200); prevFocus?.focus?.(); };
    const api = { el: wrap, $: (s) => $(s, wrap), $$: (s) => $$(s, wrap), close };
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap) close(); });
    on(wrap, "click", "[data-close]", close);
    stack.push(api);
    requestAnimationFrame(() => { wrap.classList.add("in"); (wrap.querySelector("[autofocus]") || wrap.querySelector("input,select,textarea"))?.focus(); });
    onOpen && onOpen(api);
    return api;
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && stack.length) stack[stack.length - 1].close(); });
  const closeAll = () => stack.slice().reverse().forEach((m) => m.close());
  function confirmBox(message, { ok = L("تأكيد", "Confirm"), danger = false } = {}) {
    return new Promise((res) => {
      const m = modal({ title: L("تأكيد", "Confirm"), size: "sm", body: `<p class="confirm-msg">${esc(message).replace(/\n/g, "<br>")}</p>`,
        foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn ${danger ? "danger-solid" : "primary"}" data-ok>${ok}</button>` });
      let done = false;
      m.$("[data-ok]").addEventListener("click", () => { done = true; m.close(); res(true); });
      const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) res(false); } });
      obs.observe(document.body, { childList: true });
    });
  }
  const formData = (form) => {
    const o = {};
    for (const el of form.elements) {
      if (!el.name || el.disabled) continue;
      if (el.type === "checkbox") { if (el.dataset.multi) { (o[el.name] ||= []); if (el.checked) o[el.name].push(el.value); } else o[el.name] = el.checked; }
      else if (el.type === "radio") { if (el.checked) o[el.name] = el.value; }
      else o[el.name] = el.value.trim();
    }
    return o;
  };

  /* ---------------- router ---------------- */
  const routes = [];
  const route = (pattern, handler) => routes.push({ re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), handler });
  const go = (path) => { if (location.hash !== "#" + path) location.hash = path; else dispatch(); };
  function dispatch() {
    const path = (location.hash || "#/dashboard").slice(1).split("?")[0];
    const q = Object.fromEntries(new URLSearchParams((location.hash.split("?")[1]) || ""));
    for (const r of routes) { const m = path.match(r.re); if (m) return r.handler({ ...(m.groups || {}) }, q, path); }
    go("/dashboard");
  }
  window.addEventListener("hashchange", () => (window.UI.onRoute ? window.UI.onRoute(dispatch) : dispatch()));

  /* ---------------- small widgets ---------------- */
  const avatar = (name, color = "#2E4BD8", size = "") => `<span class="avatar ${size}" style="--c:${esc(color)}">${esc(initials(name))}</span>`;
  const pill = (text, kind = "") => `<span class="pill ${kind}">${esc(text)}</span>`;
  const empty = (title, body = "", action = "") => `<div class="empty">${icon("clipboard")}<b>${title}</b>${body ? `<p>${body}</p>` : ""}${action}</div>`;
  const field = (label, input, cls = "") => `<label class="field ${cls}"><span>${label}</span>${input}</label>`;
  const options = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(l)}</option>`).join("");
  const skeleton = (n = 5) => `<div class="skel-list">${Array.from({ length: n }, () => `<div class="skel-row"><i></i><i></i><i></i></div>`).join("")}</div>`;

  function printHTML(title, body) {
    const w = window.open("", "_blank", "width=820,height=1000");
    if (!w) return toast(L("اسمح بالنوافذ المنبثقة للطباعة", "Allow pop-ups to print"), "err");
    w.document.write(`<!doctype html><html lang="${lang === "ku" ? "ckb" : lang}" dir="${LANGS[lang].dir}"><head><meta charset="utf-8"><title>${esc(title)}</title>
      ${document.getElementById("ptd-css") ? `<style>${document.getElementById("ptd-css").textContent}</style>` : `<link rel="stylesheet" href="${new URL("styles.css", location.href)}">`}</head><body class="print-doc">${body}
      <script>window.onload=()=>{setTimeout(()=>{window.print();},350)}<\/script></body></html>`);
    w.document.close();
  }

  window.UI = {
    L, Lo, translate, LANGS, isRTL, get lang() { return lang; }, setLang, onLang: (f) => langCbs.push(f), applyTheme,
    esc, num, money, setCurrency: (c) => (currency = c || "IQD"), ymd, hm, time12, dateLong, dateShort, dayName, monthName, sameDay, startOfDay, addDays, ago, age, initials,
    norm, matches, $, $$, html, on, icon, toast, fail, modal, closeAll, confirm: confirmBox, formData, route, go, dispatch,
    avatar, pill, empty, field, options, skeleton, printHTML,
  };
})();
