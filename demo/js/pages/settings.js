/* Settings — clinic, procedures & protocols, staff, chairs, activity log, subscription · Platform console */
(function () {
  const { L, Lo, esc, icon, money, num, $, $$, on, route } = UI;
  const D = () => window.Domain;
  const CAT = window.PTD_CATALOG;
    const PLANS = { trial: ["تجريبي", "Trial"], basic: ["أساسي", "Basic"], pro: ["احترافي", "Pro"], enterprise: ["مجمع / متعدد الفروع", "Enterprise"] };

  route("/settings", (_, q) => settings(q.tab || (App.can("settings.clinic") ? "clinic" : "procedures")));
  route("/settings/:tab", (p) => settings(p.tab));

  function settings(tab) {
    const C = App.can("settings.clinic");
    const tabs = [
      ...(C ? [["clinic", "building", "العيادة", "Clinic"]] : []), ["procedures", "clipboard", "الإجراءات والبروتوكولات", "Procedures & protocols"],
      ...(App.can("staff.manage") ? [["staff", "users", "الموظفين والصلاحيات", "Staff & permissions"]] : []),
      ...(C ? [["chairs", "tooth", "الكراسي", "Chairs"]] : []),
      ...(App.can("audit.view") ? [["audit", "history", "سجل النشاط", "Activity log"]] : []),
      ...(App.role === "owner" ? [["subscription", "shield", "الاشتراك", "Subscription"]] : []),
    ];
    if (!tabs.find(([k]) => k === tab)) tab = tabs[0][0];
    const m = App.mount(App.header(L("الإعدادات", "Settings")) + `<nav class="tabs inline">${tabs.map(([k, ic, ar, en]) => `<a href="#/settings/${k}" class="${tab === k ? "on" : ""}">${icon(ic)}${L(ar, en)}</a>`).join("")}</nav><div id="set-body">${UI.skeleton(4)}</div>`);
    ({ clinic: clinicTab, procedures: procTab, staff: staffTab, chairs: chairsTab, audit: auditTab, subscription: subTab }[tab])($("#set-body", m)).catch?.(UI.fail);
  }

  /* ---------- clinic ---------- */
  async function clinicTab(el) {
    const c = App.clinic, s = c.settings || {};
    el.innerHTML = `<section class="card narrow"><form id="cf" class="form-grid">
      ${UI.field(L("اسم العيادة / المجمع", "Clinic name"), `<input class="input" name="name" value="${esc(c.name)}">`, "full")}
      ${UI.field(L("الهاتف", "Phone"), `<input class="input ltr" name="phone" value="${esc(c.phone)}">`)}
      ${UI.field(L("العملة", "Currency"), `<select class="input" name="currency">${UI.options([["IQD", L("دينار عراقي", "Iraqi dinar")], ["USD", L("دولار", "US dollar")]], c.currency)}</select>`)}
      ${UI.field(L("العنوان", "Address"), `<input class="input" name="address" value="${esc(c.address)}">`, "full")}
      ${UI.field(L("بداية الدوام", "Opens"), `<input class="input" type="time" name="open" value="${esc(s.open || "10:00")}">`)}
      ${UI.field(L("نهاية الدوام", "Closes"), `<input class="input" type="time" name="close" value="${esc(s.close || "22:00")}">`)}
      ${UI.field(L("فترة الجدول (دقيقة)", "Calendar slot (min)"), `<select class="input" name="slot">${UI.options([[10, 10], [15, 15], [20, 20], [30, 30]], s.slot || 15)}</select>`)}
      ${UI.field(L("تذييل الوصل", "Receipt footer"), `<input class="input" name="receipt_footer" value="${esc(s.receipt_footer || "")}">`, "full")}
    </form><footer class="card-foot"><button class="btn primary" data-save ${App.writable() ? "" : "disabled"}>${L("حفظ", "Save")}</button></footer></section>`;
    $("[data-save]", el).addEventListener("click", async () => {
      const v = UI.formData($("#cf", el));
      try {
        App.clinic = await DB.updateClinic(c.id, { name: v.name, phone: v.phone, address: v.address, currency: v.currency, settings: { ...s, open: v.open, close: v.close, slot: Number(v.slot), receipt_footer: v.receipt_footer } });
        UI.setCurrency(App.clinic.currency); UI.toast(L("تم الحفظ", "Saved"));
      } catch (x) { UI.fail(x); }
    });
  }

  /* ---------- procedures ---------- */
  async function procTab(el) {
    const st = { q: "", cat: "all" };
    const draw = () => {
      const owner = App.can("settings.owner") && App.writable();
      const list = App.ref.procedures.filter((p) => (st.cat === "all" || p.category === st.cat) && UI.matches(st.q, p.name_ar, p.name_en, p.code));
      const cats = [...new Set(App.ref.procedures.map((p) => p.category))];
      el.innerHTML = `<div class="toolbar"><div class="search-in">${icon("search")}<input class="input" id="sq" type="search" value="${esc(st.q)}" placeholder="${L("بحث…", "Search…")}"></div>
          <select class="input sm" id="sc"><option value="all">${L("كل الأقسام", "All categories")}</option>${UI.options(cats.map((c) => [c, Lo(CAT.CATEGORIES[c]) || c]), st.cat)}</select>
          ${owner ? `<button class="btn primary sm" data-new>${icon("plus")}${L("إجراء جديد", "New procedure")}</button>` : ""}</div>
        <div class="card flush"><div class="table-wrap"><table class="table">
          <thead><tr><th>${L("الإجراء", "Procedure")}</th><th>${L("القسم", "Category")}</th><th class="end">${L("السعر", "Price")}</th><th class="end">${L("الجلسات", "Sessions")}</th><th class="end">${L("المدة", "Duration")}</th><th>${L("البروتوكول", "Protocol")}</th><th>${L("المواد", "Materials")}</th><th></th></tr></thead>
          <tbody>${list.map((p) => `<tr class="${p.is_active ? "" : "struck"}"><td><b>${esc(D().procName(p))}</b><div class="muted sm">${esc(p.code)}${p.result_condition ? " · → " + esc(Lo(CAT.CONDITIONS[p.result_condition])) : ""}</div></td>
            <td>${esc(Lo(CAT.CATEGORIES[p.category]) || p.category)}</td><td class="end num">${money(p.price)}</td><td class="end num">${p.sessions}</td><td class="end num">${p.duration_min} ${L("د", "m")}</td>
            <td>${p.protocol?.length ? `${p.protocol.length} ${L("جلسة", "sessions")} · ${p.protocol.reduce((a, s) => a + s.steps.length, 0)} ${L("خطوة", "steps")}` : `<span class="muted">—</span>`}</td>
            <td>${p.materials?.length ? `${p.materials.length} ${L("مادة", "items")}` : `<span class="muted">—</span>`}</td>
            <td class="end"><button class="btn sm ghost" data-open="${p.id}">${owner ? icon("edit") + L("تعديل", "Edit") : L("عرض", "View")}</button></td></tr>`).join("")}</tbody></table></div></div>`;
      const sq = $("#sq", el); sq.focus(); sq.setSelectionRange(sq.value.length, sq.value.length);
    };
    on(el, "input", "#sq", (e, i) => { st.q = i.value; clearTimeout(st.t); st.t = setTimeout(draw, 150); });
    on(el, "change", "#sc", (e, s) => { st.cat = s.value; draw(); });
    on(el, "click", "[data-new]", () => procEditor(null, async () => { await App.refreshRefs(); draw(); }));
    on(el, "click", "[data-open]", (e, b) => procEditor(App.proc(b.dataset.open), async () => { await App.refreshRefs(); draw(); }));
    draw();
  }

  function procEditor(p, after) {
    const editing = !!p, ro = !(App.can("settings.owner") && App.writable());
    const P = p ? JSON.parse(JSON.stringify(p)) : { code: "", category: "general", name_ar: "", name_en: "", price: 0, sessions: 1, duration_min: 30, per_tooth: true, result_condition: "", lab_cost: 0, protocol: [], materials: [], is_active: true };
    const md = UI.modal({ title: editing ? esc(D().procName(p)) : L("إجراء جديد", "New procedure"), size: "xl", body: `<div id="pe"></div>`,
      foot: ro ? `<button class="btn ghost" data-close>${L("إغلاق", "Close")}</button>` : `${editing ? `<button class="btn danger" data-del>${icon("trash")}</button>` : ""}<span class="grow"></span><button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${L("حفظ", "Save")}</button>` });
    const dis = ro ? "disabled" : "";
    const draw = () => {
      // keep protocol length aligned with sessions
      while (P.protocol.length < P.sessions) P.protocol.push({ session: P.protocol.length + 1, title: { ar: `جلسة ${P.protocol.length + 1}`, en: `Session ${P.protocol.length + 1}` }, steps: [] });
      md.$("#pe").innerHTML = `<div class="pe-grid">
        <section><form id="pf" class="form-grid">
          ${UI.field(L("الاسم بالعربي", "Arabic name"), `<input class="input" name="name_ar" value="${esc(P.name_ar)}" ${dis}>`, "full")}
          ${UI.field(L("الاسم بالإنكليزي", "English name"), `<input class="input ltr" name="name_en" value="${esc(P.name_en)}" ${dis}>`, "full")}
          ${UI.field(L("الرمز", "Code"), `<input class="input ltr" name="code" value="${esc(P.code)}" ${dis}>`)}
          ${UI.field(L("القسم", "Category"), `<select class="input" name="category" ${dis}>${UI.options(Object.entries(CAT.CATEGORIES).map(([k, v]) => [k, Lo(v)]), P.category)}</select>`)}
          ${UI.field(L("السعر", "Price"), `<input class="input ltr" name="price" inputmode="numeric" value="${P.price}" ${dis}>`)}
          ${UI.field(L("كلفة المختبر", "Lab cost"), `<input class="input ltr" name="lab_cost" inputmode="numeric" value="${P.lab_cost || 0}" ${dis}>`)}
          ${UI.field(L("عدد الجلسات", "Sessions"), `<input class="input ltr" name="sessions" type="number" min="1" max="50" value="${P.sessions}" ${dis}>`)}
          ${UI.field(L("مدة الجلسة (دقيقة)", "Session length (min)"), `<input class="input ltr" name="duration_min" type="number" min="5" value="${P.duration_min}" ${dis}>`)}
          ${UI.field(L("حالة السن بعد الإنهاء", "Tooth status when done"), `<select class="input" name="result_condition" ${dis}><option value="">—</option>${UI.options(Object.entries(CAT.CONDITIONS).map(([k, v]) => [k, Lo(v)]), P.result_condition)}</select>`)}
          <label class="chk"><input type="checkbox" name="per_tooth" ${P.per_tooth ? "checked" : ""} ${dis}> ${L("يُطبّق على سن محدد", "Applies to a specific tooth")}</label>
          <label class="chk"><input type="checkbox" name="is_active" ${P.is_active ? "checked" : ""} ${dis}> ${L("فعّال", "Active")}</label>
        </form>
        <div class="sub-head">${L("المواد المستهلكة لكل جلسة", "Materials consumed per session")}</div>
        <table class="table compact"><tbody>${P.materials.map((mt, k) => `<tr><td>${esc(App.item(mt.item_id)?.name || "?")}</td><td style="width:90px"><input class="input sm ltr" type="number" step="0.01" min="0" data-mq="${k}" value="${mt.qty}" ${dis}></td><td class="muted sm">${esc(App.item(mt.item_id)?.unit || "")}</td>${ro ? "" : `<td><button class="icon-btn sm" data-mrm="${k}">${icon("x")}</button></td>`}</tr>`).join("") || `<tr><td class="muted">—</td></tr>`}</tbody></table>
        ${ro ? "" : `<select class="input sm" id="madd"><option value="">${L("+ إضافة مادة من المخزن…", "+ Add stock item…")}</option>${App.ref.items.filter((i) => i.is_active).map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join("")}</select>`}
        <p class="muted sm">${L("تنخصم تلقائياً من مخزن الطبيب عند كل جلسة (يگدر يعدّل الكمية وقتها).", "Deducted from the doctor's stock each session (editable at the time).")}</p></section>
        <section><div class="sub-head">${L("البروتوكول — خطوات كل جلسة", "Protocol — steps per session")}</div>
          ${P.protocol.slice(0, P.sessions).map((s, si) => `<div class="proto-s"><div class="proto-h"><b>${L("جلسة", "Session")} ${si + 1}</b>
            <input class="input sm" data-pt="${si}" value="${esc(Lo(s.title))}" placeholder="${L("عنوان الجلسة", "Session title")}" ${dis}></div>
            <ol>${s.steps.map((stp, k) => `<li><input class="input sm" data-ps="${si}:${k}" value="${esc(Lo(stp))}" ${dis}>${ro ? "" : `<button class="icon-btn sm" data-prm="${si}:${k}">${icon("x")}</button>`}</li>`).join("")}</ol>
            ${ro ? "" : `<button class="btn sm ghost" data-padd="${si}">${icon("plus")}${L("خطوة", "Step")}</button>`}</div>`).join("")}
        </section></div>`;
    };
    const sync = () => {
      const f = md.$("#pf"); if (!f) return; const v = UI.formData(f);
      Object.assign(P, { name_ar: v.name_ar, name_en: v.name_en, code: v.code, category: v.category, price: Number(v.price) || 0, lab_cost: Number(v.lab_cost) || 0,
        sessions: Math.max(1, Math.min(50, Number(v.sessions) || 1)), duration_min: Number(v.duration_min) || 30, result_condition: v.result_condition || null, per_tooth: v.per_tooth, is_active: v.is_active });
    };
    const setLo = (obj, val) => { obj = typeof obj === "object" && obj ? obj : { ar: obj || "", en: obj || "" }; obj[UI.lang === "en" ? "en" : "ar"] = val; return obj; };
    draw();
    on(md.el, "change", "#pf [name=sessions]", () => { sync(); draw(); });
    on(md.el, "input", "[data-mq]", (e, i) => (P.materials[i.dataset.mq].qty = Number(i.value) || 0));
    on(md.el, "click", "[data-mrm]", (e, b) => { sync(); P.materials.splice(b.dataset.mrm, 1); draw(); });
    on(md.el, "change", "#madd", (e, s) => { if (!s.value) return; sync(); P.materials.push({ item_id: s.value, qty: 1 }); draw(); });
    on(md.el, "input", "[data-pt]", (e, i) => (P.protocol[i.dataset.pt].title = setLo(P.protocol[i.dataset.pt].title, i.value)));
    on(md.el, "input", "[data-ps]", (e, i) => { const [a, b] = i.dataset.ps.split(":").map(Number); P.protocol[a].steps[b] = setLo(P.protocol[a].steps[b], i.value); });
    on(md.el, "click", "[data-padd]", (e, b) => { sync(); P.protocol[b.dataset.padd].steps.push({ ar: "", en: "" }); draw(); md.$$(`[data-ps^="${b.dataset.padd}:"]`).pop()?.focus(); });
    on(md.el, "click", "[data-prm]", (e, b) => { sync(); const [a, k] = b.dataset.prm.split(":").map(Number); P.protocol[a].steps.splice(k, 1); draw(); });
    md.$("[data-save]")?.addEventListener("click", async () => {
      sync();
      if (!P.name_ar) return UI.toast(L("الاسم بالعربي مطلوب", "Arabic name required"), "err");
      if (!P.code) P.code = (P.name_en || P.name_ar).toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 14) || "P-" + Date.now().toString(36).slice(-5).toUpperCase();
      const row = { ...P, protocol: P.protocol.slice(0, P.sessions).map((s, i) => ({ ...s, session: i + 1, steps: s.steps.filter((x) => Lo(x)) })) };
      delete row.id; delete row.clinic_id;
      try { editing ? await DB.update("procedures", p.id, row) : await DB.insert("procedures", row); md.close(); UI.toast(L("تم الحفظ", "Saved")); after(); } catch (x) { UI.fail(x); }
    });
    md.$("[data-del]")?.addEventListener("click", async () => {
      if (!(await UI.confirm(L("حذف الإجراء؟ الأفضل إلغاء تفعيله حتى تبقى السجلات القديمة مرتبطة.", "Delete? Deactivating keeps old records linked."), { danger: true }))) return;
      try { await DB.remove("procedures", p.id); md.close(); after(); } catch (x) { UI.fail(x); }
    });
  }

  /* ---------- staff & permissions ---------- */
  const PR = () => window.PTD_PERMS;
  const pl = (o) => (o && (o[UI.lang] || o.ar)) || "";
  async function staffTab(el) {
    let users = [], err = null;
    try { users = await DB.users.list(); } catch (x) { err = x.message; }
    const draw = () => {
      const custom = (u) => Object.keys(u.permissions || {}).length;
      el.innerHTML = `${err ? `<div class="alert-box">${icon("alert")}<div><b>${L("دالة إدارة الموظفين غير منشورة", "Staff function not deployed")}</b><span>${esc(err)} — ${L("راجع README (npm run setup ينشرها تلقائياً).", "See README (npm run setup deploys it).")}</span></div></div>` : ""}
        <div class="staff-head"><div><h2>${L("الموظفين", "Staff")}</h2><span class="muted">${users.filter((u) => u.is_active).length} ${L("حساب فعّال", "active accounts")} · ${L("كل موظف يدخل بحسابه، وأنت تحدد شنو يقدر يشوف ويسوي.", "Everyone signs in with their own account; you decide what each can see and do.")}</span></div>
          ${App.writable() ? `<button class="btn primary" data-new>${icon("plus")}${L("إضافة موظف", "Add staff")}</button>` : ""}</div>
        <div class="staff-grid">${users.map((u) => `<button class="staff-card ${u.is_active ? "" : "off"}" data-edit="${u.id}">
          ${UI.avatar(u.full_name, u.color)}<div class="sc-main"><b>${esc(u.full_name)}</b><span class="ltr">${esc(u.email || "")}</span>
          <div class="sc-tags">${UI.pill(App.roleName(u.role), u.role === "owner" ? "info" : "")}${App.isDoctorProfile(u) && u.role !== "doctor" ? UI.pill(L("يعالج مرضى", "Treats"), "") : ""}
            ${custom(u) ? UI.pill(L(`صلاحيات مخصصة (${custom(u)})`, `Custom access (${custom(u)})`), "warn") : ""}${u.is_active ? "" : UI.pill(L("موقوف", "Disabled"), "mute")}</div></div>
          <div class="sc-side"><b class="num">${PR().effective({ ...u, is_active: true }).size}</b><span>${L("صلاحية", "permissions")}</span><em>${u.last ? UI.ago(u.last) : L("لم يدخل", "never signed in")}</em></div></button>`).join("")}</div>
        <section class="card"><header class="card-head"><h2>${L("صلاحيات كل دور (الافتراضية)", "Default permissions by role")}</h2></header>${permMatrix()}</section>`;
    };
    const reload = async () => { try { users = await DB.users.list(); err = null; } catch (x) { err = x.message; } await App.refreshRefs(); draw(); };
    on(el, "click", "[data-new]", () => staffForm(null, reload));
    on(el, "click", "[data-edit]", (e, b) => staffForm(users.find((u) => u.id === b.dataset.edit), reload));
    draw();
  }
  function permMatrix() {
    const R = PR().ROLES, Y = `<span class="pm-y">${icon("check", "tiny")}</span>`, N = `<span class="pm-n">—</span>`;
    return `<div class="table-wrap"><table class="table compact perm"><thead><tr><th></th>${R.map((r) => `<th>${esc(App.roleName(r))}</th>`).join("")}</tr></thead>
      <tbody>${PR().GROUPS.map((g) => `<tr class="pm-g"><td colspan="${R.length + 1}">${esc(pl(g.label))}</td></tr>${g.perms.map((p) => `<tr><td>${esc(pl(p.label))}</td>${R.map((r) => `<td>${PR().PRESETS[r].includes(p.key) ? Y : N}</td>`).join("")}</tr>`).join("")}`).join("")}</tbody></table></div>
      <p class="muted sm">${L("هذي نقطة البداية لكل دور. تقدر تغير صلاحيات أي موظف لوحده من بطاقته. الصلاحيات مطبّقة بقاعدة البيانات نفسها، مو بس بالشاشة.", "These are the starting points; change any person's access from their card. Enforced by the database itself, not just the screen.")}</p>`;
  }
  function staffForm(u, after) {
    const editing = !!u; u = u || { role: "doctor", color: "#3E63DD", commission_pct: 0, is_active: true, permissions: {} };
    const isMe = u.id === App.uid, ownerLocked = u.role === "owner" && App.role !== "owner";
    const gen = () => { const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"; return [...crypto.getRandomValues(new Uint32Array(10))].map((x) => a[x % a.length]).join(""); };
    let role = u.role, chosen = PR().effective({ ...u, is_active: true });
    const md = UI.modal({ title: editing ? esc(u.full_name) : L("إضافة موظف", "Add staff"), size: "lg",
      body: `<div class="staff-form">
        <form id="sf" class="form-grid sf-info">
          <div class="sf-sec full">${L("بيانات الحساب", "Account")}</div>
          ${UI.field(L("الاسم الكامل", "Full name"), `<input class="input" name="full_name" value="${esc(u.full_name || "")}" placeholder="${L("د. … أو الاسم", "Dr. … or name")}" required>`, "full")}
          ${editing ? "" : UI.field(L("البريد الإلكتروني (للدخول)", "Email (for sign-in)"), `<input class="input ltr" type="email" name="email" required>`, "full")}
          ${editing ? "" : UI.field(L("كلمة المرور", "Password"), `<div class="inline"><input class="input ltr" name="password" value="${gen()}" required><button type="button" class="icon-btn" data-gen title="${L("توليد", "Generate")}">${icon("history")}</button></div>`, "full")}
          ${UI.field(L("الدور", "Role"), `<select class="input" name="role" ${isMe || ownerLocked ? "disabled" : ""}>${UI.options(PR().ROLES.filter((r) => r !== "owner" || App.role === "owner").map((r) => [r, App.roleName(r)]), u.role)}</select>`)}
          ${UI.field(L("الهاتف", "Phone"), `<input class="input ltr" name="phone" value="${esc(u.phone || "")}">`)}
          <label class="chk full"><input type="checkbox" name="is_doctor" ${u.is_doctor || u.role === "doctor" ? "checked" : ""}> ${L("يعالج مرضى (يظهر بجدول الأطباء وله درج مواد)", "Treats patients (appears in the doctors' schedule, has a stock drawer)")}</label>
          ${UI.field(L("نسبة الطبيب %", "Doctor commission %"), `<input class="input ltr" name="commission_pct" type="number" min="0" max="100" step="0.5" value="${u.commission_pct || 0}">`)}
          ${UI.field(L("لونه بالجدول", "Calendar colour"), `<input class="input color" type="color" name="color" value="${esc(u.color || "#3E63DD")}">`)}
        </form>
        <div class="sf-perms" id="sf-perms"></div></div>`,
      foot: `${editing && !isMe && !ownerLocked ? `<button class="btn ghost" data-reset>${L("كلمة مرور جديدة", "Reset password")}</button><button class="btn ${u.is_active ? "danger" : ""}" data-toggle>${u.is_active ? L("إيقاف الحساب", "Disable") : L("تفعيل", "Enable")}</button>` : ""}<span class="grow"></span>
        <button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save ${ownerLocked ? "disabled" : ""}>${L("حفظ", "Save")}</button>` });
    const drawPerms = () => {
      const base = new Set(PR().PRESETS[role] || []), diff = PR().ALL.filter((k) => chosen.has(k) !== base.has(k)).length, lock = role === "owner" || isMe || ownerLocked;
      md.$("#sf-perms").innerHTML = `<div class="sf-ph"><div><b>${L("الصلاحيات", "Permissions")}</b><span>${role === "owner" ? L("المدير عنده كل الصلاحيات دائماً.", "The owner always has every permission.")
          : isMe ? L("ما تقدر تغير صلاحياتك بنفسك.", "You can't change your own access.") : L(`تبدأ من صلاحيات دور «${App.roleName(role)}» — شغّل أو طفّي اللي تريده.`, `Starts from the «${App.roleName(role)}» role — switch anything on or off.`)}</span></div>
          ${diff && !lock ? `<button type="button" class="btn sm ghost" data-preset>${icon("history", "tiny")}${L(`إرجاع للافتراضي (${diff})`, `Reset to role (${diff})`)}</button>` : ""}</div>
        <div class="pg-grid">${PR().GROUPS.map((g) => { const on = g.perms.filter((p) => chosen.has(p.key)).length;
          return `<div class="pg"><div class="pg-h"><b>${esc(pl(g.label))}</b><span class="num">${on}/${g.perms.length}</span></div>
          ${g.perms.map((p) => { const v = chosen.has(p.key), changed = v !== base.has(p.key);
            return `<label class="sw-row ${changed ? "changed" : ""}"><span>${esc(pl(p.label))}${changed ? `<i title="${L("مختلف عن الدور", "Differs from role")}"></i>` : ""}</span>
              <input type="checkbox" class="switch" data-perm="${p.key}" ${v ? "checked" : ""} ${lock ? "disabled" : ""}></label>`; }).join("")}</div>`; }).join("")}</div>`;
    };
    drawPerms();
    md.$("#sf-perms").addEventListener("change", (e) => { const k = e.target.dataset.perm; if (!k) return; e.target.checked ? chosen.add(k) : chosen.delete(k); drawPerms(); });
    md.$("#sf-perms").addEventListener("click", (e) => { if (e.target.closest("[data-preset]")) { chosen = new Set(PR().PRESETS[role]); drawPerms(); } });
    md.$("[name=role]").addEventListener("change", (e) => { role = e.target.value; chosen = new Set(PR().PRESETS[role]); if (role === "doctor") md.$("[name=is_doctor]").checked = true; drawPerms(); });
    md.$("[data-gen]")?.addEventListener("click", () => (md.$("[name=password]").value = gen()));
    md.$("[data-save]").addEventListener("click", async () => {
      const v = UI.formData(md.$("#sf"));
      if (!v.full_name) return UI.toast(L("الاسم مطلوب", "Name required"), "err");
      const patch = { full_name: v.full_name, phone: v.phone, is_doctor: v.is_doctor, commission_pct: Number(v.commission_pct) || 0, color: v.color,
        ...(isMe || ownerLocked ? {} : { role, permissions: role === "owner" ? {} : PR().overrides(role, chosen) }) };
      try {
        if (editing) await DB.users.update(u.id, patch);
        else {
          if (!v.email || String(v.password).length < 8) return UI.toast(L("البريد وكلمة مرور 8 أحرف على الأقل", "Email and 8+ char password required"), "err");
          await DB.users.create({ ...patch, email: v.email, password: v.password });
          await navigator.clipboard?.writeText(`${v.email}\n${v.password}`).catch(() => {});
          UI.toast(L("تمت الإضافة — نسخنا بيانات الدخول، أرسلها للموظف", "Added — sign-in details copied; send them to the staff member"));
        }
        md.close(); after();
      } catch (x) { UI.fail(x); }
    });
    md.$("[data-toggle]")?.addEventListener("click", async () => { try { await DB.users.update(u.id, { is_active: !u.is_active }); md.close(); UI.toast(u.is_active ? L("تم إيقاف الحساب — خرج من كل الأجهزة", "Disabled — signed out everywhere") : L("تم التفعيل", "Enabled")); after(); } catch (x) { UI.fail(x); } });
    md.$("[data-reset]")?.addEventListener("click", async () => {
      const pw = gen();
      if (!(await UI.confirm(L(`كلمة المرور الجديدة:\n${pw}\n\nنعتمدها؟`, `New password:\n${pw}\n\nApply it?`)))) return;
      try { await DB.users.resetPassword(u.id, pw); await navigator.clipboard?.writeText(pw).catch(() => {}); UI.toast(L("تم التغيير ونسخها", "Changed and copied")); } catch (x) { UI.fail(x); }
    });
  }

  /* ---------- chairs ---------- */
  async function chairsTab(el) {
    const draw = () => {
      el.innerHTML = `<section class="card narrow"><div class="mini-list">${App.ref.chairs.map((c) => `<div class="mini-row"><input class="input" data-chair="${c.id}" value="${esc(c.name)}"><button class="icon-btn" data-cdel="${c.id}">${icon("trash")}</button></div>`).join("")}</div>
        <footer class="card-foot"><button class="btn" data-cadd>${icon("plus")}${L("كرسي", "Chair")}</button></footer></section>`;
    };
    on(el, "change", "[data-chair]", async (e, i) => { try { await DB.update("chairs", i.dataset.chair, { name: i.value }); await App.refreshRefs(); UI.toast(L("تم الحفظ", "Saved")); } catch (x) { UI.fail(x); } });
    on(el, "click", "[data-cdel]", async (e, b) => { if (!(await UI.confirm(L("حذف الكرسي؟", "Delete chair?"), { danger: true }))) return; try { await DB.remove("chairs", b.dataset.cdel); await App.refreshRefs(); draw(); } catch (x) { UI.fail(x); } });
    on(el, "click", "[data-cadd]", async () => { try { await DB.insert("chairs", { name: `${L("كرسي", "Chair")} ${App.ref.chairs.length + 1}`, sort: App.ref.chairs.length + 1 }); await App.refreshRefs(); draw(); } catch (x) { UI.fail(x); } });
    draw();
  }

  /* ---------- audit ---------- */
  async function auditTab(el) {
    const logs = await DB.list("audit_log", { order: "-at", limit: 300 });
    const T = { patients: L("مريض", "Patient"), appointments: L("موعد", "Appointment"), payments: L("دفعة", "Payment"), treatment_plans: L("خطة", "Plan"), treatment_items: L("إجراء", "Procedure"),
      visits: L("جلسة", "Session"), expenses: L("مصروف", "Expense"), procedures: L("سعر/بروتوكول", "Price/protocol"), inventory_items: L("مادة", "Item"), lab_orders: L("مختبر", "Lab"), tooth_conditions: L("مخطط", "Chart"), chairs: L("كرسي", "Chair"), stock_locations: L("مخزن", "Stock location") };
    const A = { INSERT: [L("إضافة", "Added"), "ok"], UPDATE: [L("تعديل", "Edited"), "info"], DELETE: [L("حذف", "Deleted"), "bad"] };
    const desc = (l) => { const r = l.new_row || l.old_row || {}; return r.full_name || r.name || r.reason || r.work || r.note || (r.amount ? money(r.amount) : "") || ""; };
    const diff = (l) => l.action !== "UPDATE" ? "" : Object.keys(l.new_row || {}).filter((k) => !["updated_at", "created_at"].includes(k) && JSON.stringify(l.old_row?.[k]) !== JSON.stringify(l.new_row[k])).slice(0, 4)
      .map((k) => `${k}: ${esc(JSON.stringify(l.old_row?.[k])).slice(0, 40)} → ${esc(JSON.stringify(l.new_row[k])).slice(0, 40)}`).join("<br>");
    el.innerHTML = `<div class="card flush"><div class="table-wrap"><table class="table compact"><thead><tr><th>${L("الوقت", "When")}</th><th>${L("المستخدم", "User")}</th><th>${L("العملية", "Action")}</th><th>${L("على", "On")}</th><th>${L("التفاصيل", "Details")}</th></tr></thead>
      <tbody>${logs.map((l) => `<tr><td class="nowrap">${UI.dateShort(l.at)} <span class="muted">${UI.time12(l.at)}</span></td><td>${esc(App.profile(l.actor)?.full_name || L("النظام", "System"))}</td>
        <td>${UI.pill(A[l.action]?.[0] || l.action, A[l.action]?.[1])}</td><td>${esc(T[l.tbl] || l.tbl)} · <b>${esc(desc(l))}</b></td><td class="diff">${diff(l)}</td></tr>`).join("") || `<tr><td colspan="5">${UI.empty(L("ماكو نشاط بعد", "No activity yet"))}</td></tr>`}</tbody></table></div></div>`;
  }

  /* ---------- subscription ---------- */
  async function subTab(el) {
    const c = App.clinic, days = Math.ceil((new Date(c.paid_until) - Date.now()) / 86400000);
    el.innerHTML = `<section class="card narrow">
      <div class="sub-card ${days <= 0 ? "bad" : days <= 7 ? "warn" : "ok"}"><span>${L("الباقة", "Plan")}</span><b>${L(...PLANS[c.plan])}</b>
        <span>${days > 0 ? L(`فعّال لغاية ${UI.dateLong(c.paid_until)} (${days} يوم)`, `Active until ${UI.dateLong(c.paid_until)} (${days} days)`) : L("منتهي — النظام للقراءة فقط", "Expired — read-only")}</span></div>
      <p>${L("للتجديد أو الترقية تواصل مع بايتخت:", "To renew or upgrade, contact Paytekht:")}</p>
      <p class="ltr"><b>0750 745 6252</b> · <b>0771 669 9136</b> · <b>0776 769 2212</b></p>
      <p class="muted sm">${L("عند انتهاء الاشتراك تبقى كل بياناتك محفوظة ومتاحة للقراءة، وتتفعل الإضافة والتعديل فور التجديد.", "When a subscription lapses your data stays safe and readable; editing resumes immediately on renewal.")}</p>
      ${DB.demo ? `<hr><button class="btn ghost" data-reset>${icon("history")}${L("إرجاع البيانات التجريبية للبداية", "Reset demo data")}</button>` : ""}
    </section>`;
    $("[data-reset]", el)?.addEventListener("click", async () => { if (await UI.confirm(L("ترجع كل البيانات التجريبية للبداية؟", "Reset all demo data?"), { danger: true })) { DB.reset(); location.reload(); } });
  }

  /* ======================= PLATFORM (Paytekht staff) ======================= */
  route("/platform", async () => {
    if (!App.me?.platform) return App.mount(UI.empty(L("للمشرفين فقط", "Admins only")));
    const m = App.mount(App.header(L("إدارة بايتخت — العيادات المشتركة", "Paytekht console — subscribed clinics")) + UI.skeleton(5));
    const load = async () => {
      const [clinics, counts] = await Promise.all([DB.platform.clinics(), DB.platform.counts()]);
      const now = Date.now(), active = clinics.filter((c) => c.status === "active" && new Date(c.paid_until) > now);
      m.innerHTML = App.header(L("إدارة بايتخت", "Paytekht console"), `${clinics.length} ${L("عيادة", "clinics")} · ${active.length} ${L("فعّالة", "active")}`) + `
        <div class="card flush"><div class="table-wrap"><table class="table"><thead><tr><th>${L("العيادة", "Clinic")}</th><th>${L("الهاتف", "Phone")}</th><th>${L("المستخدمين", "Users")}</th><th>${L("الباقة", "Plan")}</th><th>${L("فعّال لغاية", "Paid until")}</th><th>${L("الحالة", "Status")}</th><th></th></tr></thead>
        <tbody>${clinics.map((c) => { const d = Math.ceil((new Date(c.paid_until) - now) / 86400000); return `<tr><td><b>${esc(c.name)}</b><div class="muted sm">${UI.dateShort(c.created_at)}</div></td><td class="ltr">${esc(c.phone)}</td><td class="num">${counts[c.id] || 0}</td>
          <td><select class="input sm" data-plan="${c.id}">${UI.options(Object.entries(PLANS).map(([k, v]) => [k, L(...v)]), c.plan)}</select></td>
          <td class="${d <= 0 ? "bad-t" : d <= 7 ? "warn-t" : ""}">${UI.dateShort(c.paid_until)} <span class="muted">(${d})</span></td>
          <td>${c.status === "active" ? UI.pill(L("فعّال", "Active"), "ok") : UI.pill(L("موقوف", "Suspended"), "bad")}</td>
          <td class="end nowrap"><button class="btn sm" data-ext="${c.id}:30">+30</button><button class="btn sm" data-ext="${c.id}:365">+365</button><button class="btn sm ghost" data-susp="${c.id}">${c.status === "active" ? L("إيقاف", "Suspend") : L("تفعيل", "Activate")}</button></td></tr>`; }).join("")}</tbody></table></div></div>`;
      M = clinics;
    };
    let M = [];
    on(m, "click", "[data-ext]", async (e, b) => { const [id, d] = b.dataset.ext.split(":"); const c = M.find((x) => x.id === id); const base = Math.max(Date.now(), new Date(c.paid_until).getTime());
      try { await DB.platform.update(id, { paid_until: new Date(base + Number(d) * 86400000).toISOString(), status: "active" }); UI.toast(L("تم التمديد", "Extended")); load(); } catch (x) { UI.fail(x); } });
    on(m, "click", "[data-susp]", async (e, b) => { const c = M.find((x) => x.id === b.dataset.susp); try { await DB.platform.update(c.id, { status: c.status === "active" ? "suspended" : "active" }); load(); } catch (x) { UI.fail(x); } });
    on(m, "change", "[data-plan]", async (e, s) => { try { await DB.platform.update(s.dataset.plan, { plan: s.value }); UI.toast(L("تم", "Done")); } catch (x) { UI.fail(x); } });
    await load().catch(UI.fail);
  });
})();
