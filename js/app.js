/* Paytekht Dental — app shell: boot, auth, navigation, permissions, shared cache, global search */
(function () {
  const { L, esc, icon, $, $$, on, toast, fail, go } = UI;
  const ALL = ["owner", "doctor", "secretary", "assistant", "accountant", "storekeeper"];
  const ROLE_NAMES = { owner: ["مدير العيادة", "Clinic owner"], doctor: ["طبيب", "Doctor"], secretary: ["سكرتير / استقبال", "Secretary / reception"], assistant: ["مساعد طبيب", "Dental assistant"], accountant: ["محاسب", "Accountant"], storekeeper: ["أمين مخزن", "Storekeeper"] };

  const App = (window.App = {
    me: null, clinic: null, ref: { profiles: [], procedures: [], chairs: [], items: [], locations: [] },
    roleName: (r) => L(...(ROLE_NAMES[r] || [r, r])), ROLE_NAMES,
    get role() { return this.me?.profile?.role; },
    get uid() { return this.me?.user?.id; },
    isDoctorProfile: (p) => !!p && p.is_active !== false && (p.role === "doctor" || p.is_doctor),
    get isDoctor() { return this.isDoctorProfile(this.me?.profile); },
    // Doctor view: a calm, 3-item interface (today · appointments · patients). Default for the doctor role; any doctor can switch.
    get focus() {
      if (!this.isDoctor || !this.clinic) return false;
      let v = null; try { v = localStorage.getItem("ptd-ui-" + this.uid); } catch {}
      return v ? v === "focus" : this.role === "doctor";
    },
    setFocus(on) { try { localStorage.setItem("ptd-ui-" + this.uid, on ? "focus" : "full"); } catch {} },
    doctors() { return this.ref.profiles.filter((p) => this.isDoctorProfile(p)); },
    profile(id) { return this.ref.profiles.find((p) => p.id === id); },
    proc(id) { return this.ref.procedures.find((p) => p.id === id); },
    item(id) { return this.ref.items.find((i) => i.id === id); },
    myLocation() { return this.ref.locations.find((l) => l.doctor_id === this.uid); },
    writable() { const c = this.clinic; return !!c && c.status === "active" && new Date(c.paid_until) > new Date(); },
    // what this person may do: role preset + the owner's per-person overrides (js/perms.js)
    get perms() { const p = this.me?.profile; if (this._permsFor !== p) { this._permsFor = p; this._perms = window.PTD_PERMS.effective(p); } return this._perms; },
    can(perm) {
      const A = {   // screen-level names → permissions
        "patient.view": ["patient.view"], "clinical.write": ["clinical.write"], "records.view": ["records.view"], "perio.write": ["clinical.write", "records.view"],
        "rx.view": ["rx.write", "patient.view"], "files.write": ["records.view", "patient.write"], "expenses.view": ["expenses.add", "expenses.all"],
        "messages.view": ["messages.send"], "templates.edit": ["settings.clinic"], "installments.write": ["payment.write"], "payouts": ["expenses.all"],
        "reports.view": ["reports.own", "reports.all"], "settings.owner": ["settings.clinic"], "settings.view": ["*"],
      };
      const need = A[perm] || [perm];
      return need.includes("*") ? !!this.me?.profile : need.some((k) => this.perms.has(k));
    },
    async refreshRefs() {
      const [profiles, procedures, chairs, items, locations] = await Promise.all([
        DB.list("profiles", { order: "full_name" }), DB.list("procedures", { order: ["sort", "name_ar"] }), DB.list("chairs", { order: "sort" }),
        DB.list("inventory_items", { order: "name" }), DB.list("stock_locations", { order: "name" }),
      ]);
      Object.assign(this.ref, { profiles, procedures, chairs, items, locations });
    },
    // pages register a refresh handler; realtime + tab focus call it
    pageRefresh: null,
  });

  // language menu: Arabic, English, Kurdish (more languages = one dictionary file each in js/i18n/)
  const langPicker = (cls, label) => `<details class="pop lang-pop"><summary class="${cls}" title="Language · اللغة · زمان">${icon("globe")}${label}</summary><div class="pop-body lang-list">${Object.entries(UI.LANGS).map(([k, v]) => `<button class="pop-item ${UI.lang === k ? "on" : ""}" data-setlang="${k}" lang="${k === "ku" ? "ckb" : k}" dir="${v.dir}">${v.name}</button>`).join("")}</div></details>`;
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-setlang]"); if (!b || b.closest("#auth")) return;
    UI.setLang(b.dataset.setlang); if (App.me) { renderShell(); UI.dispatch(); }
  });
  if (!window.__ptdPop) { window.__ptdPop = true; document.addEventListener("click", (e) => { for (const d of document.querySelectorAll("details.pop[open]")) if (!d.contains(e.target)) d.open = false; }); }

  /* ================= boot ================= */
  async function boot() {
    if ("serviceWorker" in navigator && location.protocol !== "file:" && !window.PTD_STANDALONE) navigator.serviceWorker.register("sw.js").catch(() => {});
    // patient's phone after scanning the clinic QR — public page, no sign-in
    const q = location.hash.match(/^#\/q\/([^/?]+)/);
    if (q && Pages.checkin) return Pages.checkin(decodeURIComponent(q[1]));
    const v = location.hash.match(/^#\/v\/([a-f0-9]{16,})/);          // implant passport check, also public
    if (v && Pages.verifyImplant) return Pages.verifyImplant(v[1]);
    let me = null;
    try { me = await DB.me(); } catch (e) { console.warn(e); }
    if (!me) return showAuth("login");
    if (!me.profile?.clinic_id) {
      if (me.platform) { App.me = me; return startShell(); }
      await DB.auth.signOut();
      return showAuth("login", L("هذا الحساب غير مرتبط بعيادة. تواصل مع بايتخت.", "This account isn't linked to a clinic. Contact Paytekht."));
    }
    if (me.profile.is_active === false) { await DB.auth.signOut(); return showAuth("login", L("هذا الحساب موقوف. راجع مدير العيادة.", "This account is disabled. Contact your clinic owner.")); }
    App.me = me; App.clinic = me.clinic; UI.setCurrency(me.clinic?.currency);
    try { await App.refreshRefs(); } catch (e) { return fail(e); }
    startShell();
  }

  /* ================= auth screens ================= */
  function showAuth(mode, msg = "") {
    $("#shell").classList.add("hidden");
    const el = $("#auth"); el.classList.remove("hidden");
    const demo = DB.demo;
    const accounts = demo ? DB.accounts() : [];
    el.innerHTML = `
      <div class="auth-side">
        <div class="auth-brand"><img src="assets/logo.png" alt="Paytekht"></div>
        <h1>${L("نظام إدارة عيادات الأسنان", "Dental clinic management")}</h1>
        <p>${L("المواعيد، ملف المريض ومخطط الأسنان، خطط العلاج والبروتوكولات، المخازن، والأرباح — بمكان واحد.", "Appointments, patient charts, treatment plans & protocols, stock and profit — in one place.")}</p>
        <ul class="auth-points">
          <li>${icon("calendar")}${L("جدول مواعيد لكل طبيب وكرسي", "Schedule per doctor and chair")}</li>
          <li>${icon("tooth")}${L("مخطط أسنان تفاعلي وخطة علاج لكل سن", "Interactive odontogram, per-tooth plans")}</li>
          <li>${icon("box")}${L("مخزن للعيادة ولكل طبيب يُخصم تلقائياً", "Clinic & per-doctor stock, auto-deducted")}</li>
          <li>${icon("chart")}${L("ربح كل مريض وكل طبيب وكل إجراء", "Profit per patient, doctor and procedure")}</li>
        </ul>
        <div class="auth-foot">Paytekht Dental · ${L("بايتخت — الشركة الطبية وطب الأسنان منذ 2005", "The Medical and Dental Company since 2005")}</div>
      </div>
      <div class="auth-main">
        <div class="auth-top">${langPicker("btn ghost sm", UI.LANGS[UI.lang].name)}</div>
        <div class="auth-card">
          ${mode === "login" ? `
            <h2>${L("تسجيل الدخول", "Sign in")}</h2>
            ${demo ? `<div class="demo-box"><b>${L("نسخة تجريبية", "Demo")}</b><p>${L("ادخل بأي دور حتى تشوف النظام من زاويته. كل البيانات تجريبية ومحفوظة على هذا الجهاز.", "Sign in as any role to see the system from that seat. Demo data, stored on this device.")}</p>
              <div class="demo-roles">${accounts.map((a) => `<button type="button" class="demo-role" data-demo="${esc(a.email)}"><b>${esc(App.roleName(a.role))}</b><span>${esc(a.name)}</span></button>`).join("")}</div></div>` : ""}
            <form id="login-form" novalidate>
              ${UI.field(L("البريد الإلكتروني", "Email"), `<input class="input ltr" type="email" name="email" autocomplete="username" required>`)}
              ${UI.field(L("كلمة المرور", "Password"), `<input class="input ltr" type="password" name="password" autocomplete="current-password" required>`)}
              <p class="form-err" id="auth-err">${esc(msg)}</p>
              <button class="btn primary block lg" type="submit">${L("دخول", "Sign in")}</button>
            </form>
            ${demo ? "" : `<p class="auth-switch">${L("الحسابات تصدرها بايتخت لكل عيادة مشتركة. للاشتراك أو استرجاع الدخول تواصل مع بايتخت.", "Accounts are issued by Paytekht to each subscribed clinic. To subscribe or recover access, contact Paytekht.")}</p>`}`
          : `
            <h2>${mode === "finish" ? L("أكمل تسجيل عيادتك", "Finish setting up your clinic") : L("تسجيل عيادة جديدة", "Register a new clinic")}</h2>
            <p class="muted">${L("تبدأ بفترة تجريبية 14 يوم. بعدها تضيف أطباءك وموظفينك من الإعدادات.", "Starts with a 14-day trial. Add your doctors and staff from Settings.")}</p>
            <form id="signup-form" novalidate>
              ${UI.field(L("اسم العيادة", "Clinic name"), `<input class="input" name="clinic" required minlength="2">`)}
              ${UI.field(L("اسمك (مدير العيادة)", "Your name (owner)"), `<input class="input" name="name" required>`)}
              ${UI.field(L("رقم الهاتف", "Phone"), `<input class="input ltr" name="phone" inputmode="tel">`)}
              ${mode === "finish" ? "" : UI.field(L("البريد الإلكتروني", "Email"), `<input class="input ltr" type="email" name="email" required>`) + UI.field(L("كلمة المرور (8+)", "Password (8+)"), `<input class="input ltr" type="password" name="password" minlength="8" required>`)}
              <p class="form-err" id="auth-err">${esc(msg)}</p>
              <button class="btn primary block lg" type="submit">${mode === "finish" ? L("إنشاء العيادة", "Create clinic") : L("إنشاء الحساب", "Create account")}</button>
            </form>
            ${mode === "finish" ? `<p class="auth-switch"><a href="#" data-signout>${L("تسجيل الخروج", "Sign out")}</a></p>` : `<p class="auth-switch">${L("عندك حساب؟", "Have an account?")} <a href="#" data-mode="login">${L("دخول", "Sign in")}</a></p>`}`}
        </div>
      </div>`;
    const err = (m) => ($("#auth-err").textContent = m);
    on(el, "click", "[data-setlang]", (e, b) => { UI.setLang(b.dataset.setlang); showAuth(mode); });
    on(el, "click", "[data-mode]", (e, b) => { e.preventDefault(); showAuth(b.dataset.mode); });
    on(el, "click", "[data-signout]", async (e) => { e.preventDefault(); await DB.auth.signOut(); showAuth("login"); });
    on(el, "click", "[data-demo]", (e, b) => { const f = $("#login-form"); f.email.value = b.dataset.demo; f.password.value = "demo1234"; f.requestSubmit(); });
    $("#login-form")?.addEventListener("submit", async (e) => {
      e.preventDefault(); const f = UI.formData(e.target); const btn = e.target.querySelector("[type=submit]"); btn.disabled = true;
      try { await DB.auth.signIn(f.email, f.password); el.classList.add("hidden"); await boot(); }
      catch (x) { err(/invalid/i.test(x.message) ? L("البريد أو كلمة المرور غير صحيحة.", "Incorrect email or password.") : /banned/i.test(x.message) ? L("هذا الحساب موقوف.", "This account is disabled.") : x.message); }
      finally { btn.disabled = false; }
    });
    $("#signup-form")?.addEventListener("submit", async (e) => {
      e.preventDefault(); const f = UI.formData(e.target); const btn = e.target.querySelector("[type=submit]");
      if (!f.clinic || !f.name) return err(L("اسم العيادة واسمك مطلوبين.", "Clinic name and your name are required."));
      btn.disabled = true;
      try {
        if (mode === "finish") await DB.auth.finishSignup(f); else await DB.auth.signUp(f);
        el.classList.add("hidden"); await boot();
      } catch (x) {
        err(x.message === "check_email" ? L("أرسلنا رابط تفعيل لبريدك. فعّله وسجّل دخول حتى نكمل إنشاء العيادة.", "We sent a confirmation link. Confirm it, then sign in to finish.") : x.message);
      } finally { btn.disabled = false; }
    });
  }

  /* ================= shell ================= */
  const NAV = [
    { id: "dashboard", icon: "home", ar: "الرئيسية", en: "Dashboard", show: () => true },
    { id: "calendar", icon: "calendar", ar: "المواعيد", en: "Appointments", show: () => App.can("patient.view") },
    { id: "queue", icon: "bell", ar: "قاعة الانتظار", en: "Waiting room", show: () => !!App.clinic && (App.can("appt.view") || App.can("clinical.session")) },
    { id: "patients", icon: "users", ar: "المرضى", en: "Patients", show: () => App.can("patient.view") },
    { id: "opportunities", icon: "chart", ar: "رادار الإيرادات", en: "Revenue radar", show: () => !!App.clinic && (App.can("reports.all") || App.can("billing.view")) },
    { id: "messages", icon: "message", ar: "الرسائل والتذكير", en: "Messages & reminders", show: () => App.can("messages.view") && !!Pages.messages },
    { id: "labs", icon: "flask", ar: "المختبر", en: "Lab orders", show: () => App.can("labs.view") },
    { id: "inventory", icon: "box", ar: "المخازن", en: "Inventory", show: () => App.can("inventory.view") },
    { id: "expenses", icon: "wallet", ar: "المالية والمصاريف", en: "Finance & expenses", show: () => App.can("expenses.view") },
    { id: "reports", icon: "chart", ar: "التقارير والأرباح", en: "Reports & profit", show: () => App.can("reports.view") },
    { id: "settings", icon: "settings", ar: "الإعدادات", en: "Settings", show: () => !!App.clinic },
    { id: "platform", icon: "building", ar: "إدارة بايتخت", en: "Paytekht admin", show: () => App.me?.platform && !DB.demo },
  ];
  // the doctor view keeps only these, renamed for the doctor
  const FOCUS = { dashboard: ["يومي", "My day"], calendar: ["مواعيدي", "My appointments"], patients: ["المرضى", "Patients"] };
  let unsub = null;
  function startShell() {
    $("#auth").classList.add("hidden");
    const sh = $("#shell"); sh.classList.remove("hidden");
    renderShell();
    if (unsub) unsub();
    let t; unsub = DB.subscribe((table) => { clearTimeout(t); t = setTimeout(() => App.pageRefresh && App.pageRefresh(table), 350); });
    if (!location.hash || location.hash === "#/") history.replaceState(null, "", "#" + (App.clinic ? "/dashboard" : "/platform"));
    UI.onRoute(UI.dispatch);
  }
  function renderShell() {
    const p = App.me.profile || {}, c = App.clinic;
    const daysLeft = c ? Math.ceil((new Date(c.paid_until) - Date.now()) / 86400000) : 99;
    $("#shell").innerHTML = `
      <aside class="side" id="side">
        <div class="side-brand"><img src="assets/logo.png" alt="Paytekht"><span>Dental</span></div>
        <div class="side-clinic"><b>${esc(c?.name || L("لوحة بايتخت", "Paytekht console"))}</b>${c ? `<span>${esc(App.roleName(p.role))}</span>` : ""}</div>
        <nav class="side-nav" id="side-nav">${NAV.filter((n) => n.show() && (!App.focus || FOCUS[n.id])).map((n) => { const f = App.focus && FOCUS[n.id]; return `<a href="#/${n.id}" data-nav="${n.id}">${icon(n.icon)}<span>${f ? L(f[0], f[1]) : L(n.ar, n.en)}</span></a>`; }).join("")}</nav>
        ${App.isDoctor && App.clinic ? `<button class="mode-switch" data-act="mode">${icon(App.focus ? "menu" : "tooth")}<span>${App.focus ? L("عرض كل الأقسام", "Show all sections") : L("واجهة الطبيب المبسطة", "Simple doctor view")}</span></button>` : ""}
        <div class="side-foot">
          <div class="me">${UI.avatar(p.full_name || App.me.user.email, p.color)}<div><b>${esc(p.full_name || App.me.user.email)}</b><span class="ltr">${esc(App.me.user.email)}</span></div></div>
          <div class="side-tools">
            ${langPicker("icon-btn", "")}
            <button class="icon-btn" data-act="theme" title="${L("المظهر", "Theme")}">${icon(document.documentElement.dataset.theme === "dark" ? "sun" : "moon")}</button>
            <button class="icon-btn" data-act="logout" title="${L("تسجيل الخروج", "Sign out")}">${icon("logout")}</button>
          </div>
        </div>
      </aside>
      <div class="side-scrim" id="side-scrim"></div>
      <div class="frame">
        <header class="topbar">
          <button class="icon-btn only-mobile" data-act="menu" aria-label="menu">${icon("menu")}</button>
          <div class="gsearch" id="gsearch">
            ${icon("search")}
            <input id="gq" type="search" placeholder="${L("ابحث عن مريض بالاسم أو الهاتف أو رقم الملف…", "Search patient by name, phone or file no…")}" autocomplete="off">
            <kbd class="only-desktop">Ctrl K</kbd>
            <div class="gresults hidden" id="gresults"></div>
          </div>
          <div class="top-actions">
            ${App.can("patient.write") && App.writable() ? `<button class="btn ghost sm only-desktop" data-act="new-patient">${icon("plus")}${L("مريض جديد", "New patient")}</button>` : ""}
            ${App.can("appt.write") && App.writable() ? `<button class="btn primary sm" data-act="new-appt">${icon("calendar")}<span class="only-desktop">${L("حجز موعد", "Book")}</span></button>` : ""}
          </div>
        </header>
        ${c && daysLeft <= 7 ? `<div class="sub-banner ${daysLeft <= 0 ? "bad" : ""}">${icon("alert")}${daysLeft <= 0
          ? L("انتهى اشتراك العيادة. النظام يعمل للقراءة فقط — تواصل مع بايتخت للتجديد.", "Subscription expired. Read-only mode — contact Paytekht to renew.")
          : L(`يتبقى ${daysLeft} يوم على انتهاء الاشتراك.`, `${daysLeft} days left on your subscription.`)}</div>` : ""}
        ${DB.demo ? `<div class="demo-ribbon">${L("نسخة تجريبية — البيانات وهمية ومحفوظة على هذا الجهاز", "Demo — sample data stored on this device")}</div>` : ""}
        <main id="main" class="main" tabindex="-1"></main>
      </div>
      <nav class="tabbar only-mobile" id="tabbar">${NAV.filter((n) => n.show() && (!App.focus || FOCUS[n.id])).slice(0, 4).map((n) => { const f = App.focus && FOCUS[n.id]; return `<a href="#/${n.id}" data-nav="${n.id}">${icon(n.icon)}<span>${f ? L(f[0], f[1]) : L(n.ar, n.en)}</span></a>`; }).join("")}
        <button data-act="menu">${icon("menu")}<span>${L("المزيد", "More")}</span></button></nav>`;
    wireShell();
  }
  let shellWired = false;
  function wireShell() {
    const sh = $("#shell");
    if (!shellWired) { shellWired = true; wireShellOnce(sh); }
    wireSearch();
  }
  function wireShellOnce(sh) {
    on(sh, "click", "[data-act]", async (e, b) => {
      const a = b.dataset.act;
      if (a === "lang") { renderShell(); UI.dispatch(); }
      if (a === "mode") { App.setFocus(!App.focus); renderShell(); if (App.focus && !/^#\/(dashboard|calendar|patients)/.test(location.hash)) location.hash = "#/dashboard"; else UI.dispatch(); }
      if (a === "theme") { UI.applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"); renderShell(); UI.dispatch(); }
      if (a === "logout") { if (unsub) unsub(); await DB.auth.signOut(); App.me = null; location.hash = ""; showAuth("login"); }
      if (a === "menu") $("#side").classList.toggle("open"), $("#side-scrim").classList.toggle("open");
      if (a === "new-patient") Pages.patientForm(null, (p) => go("/patients/" + p.id));
      if (a === "new-appt") Pages.apptForm({});
    });
    on(sh, "click", "#side-scrim, .side-nav a", () => { $("#side").classList.remove("open"); $("#side-scrim").classList.remove("open"); });
    document.addEventListener("click", (e) => { if (!e.target.closest("#gsearch")) $("#gresults")?.classList.add("hidden"); });
  }
  function wireSearch() {
    const gq = $("#gq"), box = $("#gresults");
    let tmr, pool = null, sel = 0;
    const run = async () => {
      const q = gq.value.trim();
      if (!q) { box.classList.add("hidden"); return; }
      if (!pool || DB.demo) pool = await DB.list("patients", { order: "full_name" }).catch(() => []);
      const res = pool.filter((p) => UI.matches(q, p.full_name, p.phone, p.file_no)).slice(0, 8);
      sel = 0;
      box.innerHTML = res.length ? res.map((p, i) => `<a href="#/patients/${p.id}" class="${i ? "" : "on"}" data-i="${i}">${UI.avatar(p.full_name, p.gender === "f" ? "#D6409F" : "#3E63DD", "sm")}
        <div><b>${esc(p.full_name)}</b><span><span class="ltr">${esc(p.phone)}</span> · ${L("ملف", "File")} #${p.file_no}${p.birth_date ? ` · ${UI.age(p.birth_date)} ${L("سنة", "y")}` : ""}</span></div>
        ${(p.conditions?.length || p.allergies) ? `<span class="med-dot" title="${L("تنبيه طبي", "Medical alert")}">${icon("alert")}</span>` : ""}</a>`).join("")
        : `<div class="gempty">${L("ماكو مريض بهذا الاسم.", "No patient found.")} ${App.can("patient.write") ? `<button class="btn sm" data-gnew>${icon("plus")}${L("إضافة", "Add")} "${esc(q)}"</button>` : ""}</div>`;
      box.classList.remove("hidden");
    };
    gq.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(run, 120); });
    gq.addEventListener("focus", () => { pool = null; if (gq.value) run(); });
    gq.addEventListener("keydown", (e) => {
      const items = $$("a", box);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; items.forEach((a, i) => a.classList.toggle("on", i === sel)); }
      if (e.key === "Enter" && items[sel]) { e.preventDefault(); location.hash = items[sel].getAttribute("href").slice(1); gq.value = ""; box.classList.add("hidden"); gq.blur(); }
      if (e.key === "Escape") { gq.value = ""; box.classList.add("hidden"); gq.blur(); }
    });
    on(box, "click", "a", () => { gq.value = ""; box.classList.add("hidden"); });
    on(box, "click", "[data-gnew]", () => { const name = gq.value.trim(); gq.value = ""; box.classList.add("hidden"); Pages.patientForm({ full_name: name }, (p) => go("/patients/" + p.id)); });
  }
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && $("#gq")) { e.preventDefault(); $("#gq").focus(); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && App.me && App.pageRefresh) App.pageRefresh("*"); });

  // highlight current nav + render page container
  UI.onRoute = (dispatch) => {
    if (!App.me) return;
    const id = (location.hash.slice(2).split(/[/?]/)[0]) || "dashboard";
    $$("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === id));
    App.pageRefresh = null;
    UI.closeAll();
    dispatch();
    $("#main")?.scrollTo?.(0, 0); window.scrollTo(0, 0);
  };
  window.addEventListener("load", boot);
  // page helpers
  window.Pages = window.Pages || {};
  // every page gets a fresh <main> so event handlers from the previous page can never pile up
  App.mount = (html) => {
    const old = $("#main"), m = document.createElement("main");
    m.id = "main"; m.className = "main"; m.tabIndex = -1; m.innerHTML = html;
    old.replaceWith(m); return m;
  };
  App.header = (title, sub = "", actions = "") => `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div><div class="page-actions">${actions}</div></div>`;
  App.guard = (perm) => { if (!App.can(perm)) { App.mount(UI.empty(L("ما عندك صلاحية لهذه الصفحة", "You don't have access to this page"))); return false; } return true; };
})();
