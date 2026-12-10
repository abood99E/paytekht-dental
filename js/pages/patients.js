/* Patients — list, patient file (overview · chart · plans · sessions · billing · lab), plan builder, payments, printing */
(function () {
  const { L, Lo, esc, icon, money, num, $, $$, on, route, go } = UI;
  const D = () => window.Domain;
  const CAT = window.PTD_CATALOG;
  const genderColor = (g) => (g === "f" ? "#D6409F" : "#3E63DD");

  /* ======================= list ======================= */
  route("/patients", async (_, q) => {
    const st = { q: q.q || "", filter: q.f || "all", sort: "recent" };
    const m = App.mount(App.header(L("المرضى", "Patients"), "", App.can("patient.write") && App.writable() ? `<button class="btn primary" data-new>${icon("plus")}${L("مريض جديد", "New patient")}</button>` : "") + UI.skeleton(8));
    let data = null;
    const load = async () => {
      const billing = App.can("billing.view");
      const [patients, plans, items, payments, appts] = await Promise.all([
        DB.list("patients", { order: "-created_at" }), DB.list("treatment_plans", {}), DB.list("treatment_items", {}),
        billing ? DB.list("payments", {}) : [], DB.list("appointments", { order: "-starts_at" }),
      ]);
      const by = (arr, k = "patient_id") => arr.reduce((m, x) => ((m[x[k]] ||= []).push(x), m), {});
      const P = by(plans), I = by(items), PY = by(payments), A = by(appts);
      const now = new Date();
      data = patients.map((p) => {
        const led = D().ledger({ plans: P[p.id] || [], items: I[p.id] || [], payments: PY[p.id] || [] });
        const ap = A[p.id] || [];
        const last = ap.find((a) => new Date(a.starts_at) <= now && a.status === "done");
        const next = ap.filter((a) => new Date(a.starts_at) > now && !["cancelled", "no_show"].includes(a.status)).pop();
        return { ...p, led, last, next, active: (I[p.id] || []).some((i) => i.status === "in_progress" || i.status === "planned") };
      });
      render();
    };
    function render() {
      if (!data) return;
      const billing = App.can("billing.view");
      let rows = data.filter((p) => UI.matches(st.q, p.full_name, p.phone, p.file_no, p.address));
      if (st.filter === "debt") rows = rows.filter((p) => p.led.balance > 0);
      if (st.filter === "active") rows = rows.filter((p) => p.active);
      if (st.filter === "alert") rows = rows.filter((p) => D().medicalAlerts(p).length);
      if (st.filter === "new") rows = rows.filter((p) => Date.now() - new Date(p.created_at) < 30 * 86400000);
      if (st.sort === "name") rows.sort((a, b) => a.full_name.localeCompare(b.full_name, "ar"));
      if (st.sort === "balance") rows.sort((a, b) => b.led.balance - a.led.balance);
      if (st.sort === "last") rows.sort((a, b) => String(b.last?.starts_at || "").localeCompare(String(a.last?.starts_at || "")));
      const debt = data.reduce((s, p) => s + Math.max(0, p.led.balance), 0);
      m.innerHTML = App.header(L("المرضى", "Patients"), `${num(data.length)} ${L("مريض", "patients")}${billing ? ` · ${L("ديون مستحقة", "Outstanding")} <b class="num">${money(debt)}</b>` : ""}`,
        App.can("patient.write") && App.writable() ? `<button class="btn primary" data-new>${icon("plus")}${L("مريض جديد", "New patient")}</button>` : "") + `
        <div class="toolbar">
          <div class="search-in">${icon("search")}<input class="input" id="pq" type="search" value="${esc(st.q)}" placeholder="${L("بحث بالاسم، الهاتف، رقم الملف، المنطقة…", "Name, phone, file no, area…")}"></div>
          <div class="seg">${[["all", L("الكل", "All")], ["active", L("قيد العلاج", "In treatment")], ...(billing ? [["debt", L("عليهم ديون", "Owing")]] : []), ["alert", L("تنبيه طبي", "Medical alert")], ["new", L("جدد", "New")]].map(([k, l]) => `<button data-f="${k}" class="${st.filter === k ? "on" : ""}">${l}</button>`).join("")}</div>
          <select class="input sm" id="ps">${UI.options([["recent", L("الأحدث", "Newest")], ["last", L("آخر زيارة", "Last visit")], ["name", L("الاسم", "Name")], ...(billing ? [["balance", L("الأعلى ديناً", "Highest balance")]] : [])], st.sort)}</select>
        </div>
        <div class="card flush"><div class="table-wrap"><table class="table">
          <thead><tr><th>#</th><th>${L("المريض", "Patient")}</th><th>${L("الهاتف", "Phone")}</th><th>${L("العمر", "Age")}</th><th>${L("آخر زيارة", "Last visit")}</th><th>${L("الموعد القادم", "Next")}</th>${billing ? `<th class="end">${L("الرصيد", "Balance")}</th>` : ""}</tr></thead>
          <tbody>${rows.slice(0, 300).map((p) => `<tr data-go="/patients/${p.id}">
            <td class="num muted">${p.file_no}</td>
            <td><div class="cell-person">${UI.avatar(p.full_name, genderColor(p.gender), "sm")}<div><b>${esc(p.full_name)}</b>${D().medicalAlerts(p).length ? `<span class="warn-t sm">${icon("alert", "tiny")}${esc(D().medicalAlerts(p).slice(0, 2).join(" · "))}</span>` : p.active ? `<span class="muted sm">${L("قيد العلاج", "In treatment")}</span>` : ""}</div></div></td>
            <td class="ltr num">${esc(p.phone)}</td><td class="num">${p.birth_date ? UI.age(p.birth_date) : "—"}</td>
            <td>${p.last ? UI.dateShort(p.last.starts_at) : "—"}</td><td>${p.next ? UI.dateShort(p.next.starts_at) : "—"}</td>
            ${billing ? `<td class="end num ${p.led.balance > 0 ? "bad-t" : p.led.balance < 0 ? "ok-t" : "muted"}">${p.led.balance ? money(p.led.balance) : "—"}</td>` : ""}
          </tr>`).join("") || `<tr><td colspan="7">${UI.empty(L("ماكو نتائج", "No results"))}</td></tr>`}</tbody></table></div></div>
        ${rows.length > 300 ? `<p class="muted center">${L("يعرض أول 300 — استخدم البحث", "Showing first 300 — use search")}</p>` : ""}`;
      const pq = $("#pq", m); pq.focus(); pq.setSelectionRange(pq.value.length, pq.value.length);
    }
    on(m, "input", "#pq", (e, i) => { st.q = i.value; clearTimeout(st.t); st.t = setTimeout(render, 120); });
    on(m, "click", "[data-f]", (e, b) => { st.filter = b.dataset.f; render(); });
    on(m, "change", "#ps", (e, s) => { st.sort = s.value; render(); });
    on(m, "click", "[data-go]", (e, r) => go(r.dataset.go));
    on(m, "click", "[data-new]", () => Pages.patientForm(null, (p) => go("/patients/" + p.id)));
    App.pageRefresh = load;
    await load().catch(UI.fail);
  });

  /* ======================= patient form ======================= */
  Pages.patientForm = (p, after) => {
    const editing = !!p?.id; p = p || {};
    const md = UI.modal({
      title: editing ? L("تعديل بيانات المريض", "Edit patient") : L("مريض جديد", "New patient"), size: "lg",
      body: `<form id="pf" class="form-grid" novalidate>
        ${UI.field(L("الاسم الكامل *", "Full name *"), `<input class="input" name="full_name" value="${esc(p.full_name || "")}" required autofocus>`, "full")}
        ${UI.field(L("رقم الهاتف", "Phone"), `<input class="input ltr" name="phone" inputmode="tel" value="${esc(p.phone || "")}" placeholder="07xx xxx xxxx">`)}
        ${UI.field(L("الجنس", "Gender"), `<div class="seg full-w"><label><input type="radio" name="gender" value="m" ${p.gender === "m" ? "checked" : ""}>${L("ذكر", "Male")}</label><label><input type="radio" name="gender" value="f" ${p.gender === "f" ? "checked" : ""}>${L("أنثى", "Female")}</label></div>`)}
        ${UI.field(L("تاريخ الميلاد", "Date of birth"), `<input class="input" type="date" name="birth_date" value="${esc(p.birth_date || "")}">`)}
        ${UI.field(L("العنوان / المنطقة", "Address / area"), `<input class="input" name="address" value="${esc(p.address || "")}">`)}
        <div class="field full"><span>${L("التاريخ الطبي", "Medical history")}</span>
          <div class="chips-select">${Object.entries(CAT.MEDICAL).map(([k, v]) => `<label class="chip-check"><input type="checkbox" name="conditions" data-multi value="${k}" ${(p.conditions || []).includes(k) ? "checked" : ""}><span>${esc(Lo(v))}</span></label>`).join("")}</div></div>
        ${UI.field(L("الحساسية", "Allergies"), `<input class="input" name="allergies" value="${esc(p.allergies || "")}" placeholder="${L("بنسلين، لاتكس، بنج…", "Penicillin, latex, anaesthetic…")}">`)}
        ${UI.field(L("الأدوية الحالية", "Current medications"), `<input class="input" name="medications" value="${esc(p.medications || "")}">`)}
        ${UI.field(L("كيف عرف العيادة؟", "Referred by"), `<input class="input" name="referred_by" value="${esc(p.referred_by || "")}" list="refs"><datalist id="refs"><option>إنستغرام</option><option>فيسبوك</option><option>صديق</option><option>مريض سابق</option><option>إعلان</option></datalist>`)}
        ${UI.field(L("ملاحظات", "Notes"), `<textarea class="input" name="notes" rows="2">${esc(p.notes || "")}</textarea>`, "full")}
      </form>`,
      foot: `${editing && App.can("patient.delete") ? `<button class="btn danger" data-del>${icon("trash")}${L("حذف المريض", "Delete")}</button>` : ""}<span class="grow"></span><button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${L("حفظ", "Save")}</button>`,
    });
    const save = async () => {
      const v = UI.formData(md.$("#pf"));
      if (!v.full_name) return UI.toast(L("الاسم مطلوب", "Name is required"), "err");
      const row = { full_name: v.full_name, phone: v.phone, gender: v.gender || null, birth_date: v.birth_date || null, address: v.address, conditions: v.conditions || [],
        allergies: v.allergies, medications: v.medications, referred_by: v.referred_by, notes: v.notes };
      try {
        if (!editing && row.phone) {
          const dup = (await DB.list("patients", { eq: { phone: row.phone } }))[0];
          if (dup && !(await UI.confirm(L(`يوجد مريض بنفس الرقم: ${dup.full_name} (#${dup.file_no}). تضيف مريض جديد رغم ذلك؟`, `A patient with this phone exists: ${dup.full_name} (#${dup.file_no}). Add anyway?`)))) return;
        }
        const saved = editing ? await DB.update("patients", p.id, row) : await DB.insert("patients", row);
        UI.toast(editing ? L("تم الحفظ", "Saved") : L(`تمت إضافة المريض — ملف #${saved.file_no}`, `Patient added — file #${saved.file_no}`));
        md.close(); after && after(saved);
      } catch (x) { UI.fail(x); }
    };
    md.$("[data-save]").addEventListener("click", save);
    md.$("#pf").addEventListener("submit", (e) => { e.preventDefault(); save(); });
    md.$("[data-del]")?.addEventListener("click", async () => {
      if (!(await UI.confirm(L("حذف المريض وكل ملفه (المواعيد، الخطط، الدفعات) نهائياً؟", "Permanently delete this patient and their entire file?"), { danger: true, ok: L("حذف نهائي", "Delete forever") }))) return;
      try { await DB.remove("patients", p.id); md.close(); UI.toast(L("تم الحذف", "Deleted")); go("/patients"); } catch (x) { UI.fail(x); }
    });
  };

  /* ======================= patient file ======================= */
  const TABS = [
    ["overview", "user", "نظرة عامة", "Overview"], ["chart", "tooth", "المخطط والعلاج", "Chart & treatment"], ["plans", "clipboard", "خطط العلاج", "Treatment plans"],
    ["sessions", "history", "الجلسات", "Sessions"], ["billing", "wallet", "الحساب", "Billing"], ["lab", "flask", "المختبر", "Lab"],
  ];
    route("/patients/:id/:tab", (p) => patientPage(p.id, p.tab));
  route("/patients/:id", (p) => patientPage(p.id, App.isDoctor && (App.focus || !App.can("appt.all")) ? "chart" : "overview"));

  async function patientPage(id, tab) {
    const m = App.mount(UI.skeleton(6));
    let S = null;
    const load = async () => {
      const billing = App.can("billing.view");
      const [p, plans, items, visits, payments, appts, conds, labs] = await Promise.all([
        DB.get("patients", id), DB.list("treatment_plans", { eq: { patient_id: id }, order: "-created_at" }), DB.list("treatment_items", { eq: { patient_id: id }, order: "created_at" }),
        DB.list("visits", { eq: { patient_id: id }, order: "-created_at" }), billing ? DB.list("payments", { eq: { patient_id: id }, order: "-paid_at" }) : [],
        DB.list("appointments", { eq: { patient_id: id }, order: "-starts_at" }), DB.list("tooth_conditions", { eq: { patient_id: id }, order: "created_at" }),
        App.can("labs.view") ? DB.list("lab_orders", { eq: { patient_id: id }, order: "-created_at" }) : [],
      ]);
      const implants = await DB.list("implant_records", { eq: { patient_id: id }, order: "tooth" }).catch(() => []);
      if (!p) { m.innerHTML = UI.empty(L("المريض غير موجود", "Patient not found")); return; }
      S = { p, plans, items, visits, payments, appts, conds, labs, implants, led: D().ledger({ plans, items, payments }) };
      render();
    };
    function render() {
      const { p, led, appts } = S;
      const alerts = D().medicalAlerts(p);
      const next = appts.filter((a) => new Date(a.starts_at) > new Date() && !["cancelled", "no_show"].includes(a.status)).pop();
      const tabs = TABS.filter(([k]) => (k !== "billing" || (App.can("billing.view") && !App.focus)) && (k !== "lab" || App.can("labs.view")) && (k !== "plans" || !App.focus));
      const w = App.writable();
      m.innerHTML = `
        <div class="pt-head">
          <a class="back" href="#/patients">${icon(UI.lang === "en" ? "chevL" : "chevR")}${L("المرضى", "Patients")}</a>
          <div class="pt-id">
            ${UI.avatar(p.full_name, genderColor(p.gender), "lg")}
            <div class="pt-who"><h1>${esc(p.full_name)}</h1>
              <div class="pt-meta"><span>${L("ملف", "File")} <b class="num">#${p.file_no}</b></span>${p.birth_date ? `<span>${UI.age(p.birth_date)} ${L("سنة", "yrs")}</span>` : ""}${p.gender ? `<span>${p.gender === "f" ? L("أنثى", "Female") : L("ذكر", "Male")}</span>` : ""}
                ${p.phone ? `<a class="ltr" href="tel:${esc(p.phone)}">${icon("phone", "tiny")}${esc(p.phone)}</a><a target="_blank" rel="noopener" href="${D().waLink(p.phone, "")}">${icon("whatsapp", "tiny")}WhatsApp</a>` : ""}</div></div>
            <div class="pt-actions">
              ${w && App.can("appt.write") ? `<button class="btn" data-book>${icon("calendar")}${L("حجز موعد", "Book")}</button>` : ""}
              ${w && App.can("payment.write") ? `<button class="btn" data-pay>${icon("wallet")}${L("استلام دفعة", "Payment")}</button>` : ""}
              ${w && App.isDoctor ? `<button class="btn primary" data-plan-new>${icon("plus")}${L("خطة علاج", "Treatment plan")}</button>` : ""}
              ${w && App.can("patient.write") ? `<button class="icon-btn" data-edit title="${L("تعديل", "Edit")}">${icon("edit")}</button>` : ""}
            </div>
          </div>
          ${alerts.length ? `<div class="alert-box">${icon("alert")}<div><b>${L("تنبيه طبي — راجع قبل أي إجراء", "Medical alert — review before any procedure")}</b><span>${esc(alerts.join(" · "))}${p.medications ? ` · ${L("أدوية", "Meds")}: ${esc(p.medications)}` : ""}</span></div></div>` : ""}
          <div class="pt-stats">
            ${App.can("billing.view") && !App.focus ? `<div class="${led.balance > 0 ? "bad" : ""}"><span>${L("المتبقي عليه", "Balance due")}</span><b class="num">${money(led.balance)}</b></div><div><span>${L("المدفوع", "Paid")}</span><b class="num">${money(led.paid)}</b></div>` : ""}
            <div><span>${L("خطط العلاج", "Plans")}</span><b class="num">${S.plans.filter((x) => x.status !== "cancelled").length}</b></div>
            <div><span>${L("الجلسات", "Sessions")}</span><b class="num">${S.visits.length}</b></div>
            <div><span>${L("الموعد القادم", "Next visit")}</span><b>${next ? `${UI.dateShort(next.starts_at)} · ${UI.time12(next.starts_at)}` : "—"}</b></div>
          </div>
          <nav class="tabs">${tabs.map(([k, ic, ar, en]) => `<a href="#/patients/${p.id}/${k}" class="${tab === k ? "on" : ""}">${icon(ic)}${L(ar, en)}</a>`).join("")}</nav>
        </div>
        <div id="tab-body">${({ overview: tabOverview, chart: tabChart, plans: tabPlans, sessions: tabSessions, billing: tabBilling, lab: tabLab }[tab] || tabOverview)()}</div>`;
    }

    /* ---------- overview ---------- */
    function tabOverview() {
      const { p, appts } = S;
      const now = new Date();
      const upcoming = appts.filter((a) => new Date(a.starts_at) > now && !["cancelled"].includes(a.status)).reverse();
      const past = appts.filter((a) => new Date(a.starts_at) <= now).slice(0, 8);
      const open = S.items.filter((i) => i.status === "planned" || i.status === "in_progress");
      return `<div class="grid-2">
        <section class="card"><header class="card-head"><h2>${L("البيانات", "Details")}</h2></header>
          <dl class="kv">
            <div><dt>${L("الهاتف", "Phone")}</dt><dd class="ltr">${esc(p.phone || "—")}</dd></div>
            <div><dt>${L("تاريخ الميلاد", "Born")}</dt><dd>${p.birth_date ? UI.dateShort(p.birth_date) : "—"}</dd></div>
            <div><dt>${L("العنوان", "Address")}</dt><dd>${esc(p.address || "—")}</dd></div>
            <div><dt>${L("الأمراض", "Conditions")}</dt><dd>${(p.conditions || []).map((c) => UI.pill(Lo(CAT.MEDICAL[c]) || c, "warn")).join(" ") || L("لا يوجد", "None")}</dd></div>
            <div><dt>${L("الحساسية", "Allergies")}</dt><dd>${p.allergies ? `<b class="bad-t">${esc(p.allergies)}</b>` : L("لا يوجد", "None")}</dd></div>
            <div><dt>${L("الأدوية", "Medications")}</dt><dd>${esc(p.medications || "—")}</dd></div>
            <div><dt>${L("المصدر", "Referred by")}</dt><dd>${esc(p.referred_by || "—")}</dd></div>
            <div><dt>${L("مسجل منذ", "Since")}</dt><dd>${UI.dateShort(p.created_at)}</dd></div>
            ${p.notes ? `<div><dt>${L("ملاحظات", "Notes")}</dt><dd>${esc(p.notes)}</dd></div>` : ""}
          </dl></section>
        <div class="stack">
          ${Pages.implantSection ? Pages.implantSection(S) : ""}
          <section class="card"><header class="card-head"><h2>${L("علاجات مفتوحة", "Open treatments")}</h2><a class="link" href="#/patients/${p.id}/plans">${L("الخطط", "Plans")}</a></header>
            ${open.length ? `<div class="mini-list">${open.map((i) => itemMini(i)).join("")}</div>` : `<p class="muted">${L("ماكو علاجات مفتوحة.", "No open treatments.")}</p>`}</section>
          <section class="card"><header class="card-head"><h2>${L("المواعيد القادمة", "Upcoming")}</h2></header>
            ${upcoming.length ? `<div class="queue">${upcoming.map((a) => Pages.apptRow(a, p, { showDate: true, actions: true })).join("")}</div>` : `<p class="muted">${L("ماكو مواعيد قادمة.", "No upcoming appointments.")}</p>`}</section>
          <section class="card"><header class="card-head"><h2>${L("آخر الزيارات", "Recent visits")}</h2></header>
            ${past.length ? `<div class="queue">${past.map((a) => Pages.apptRow(a, p, { showDate: true })).join("")}</div>` : `<p class="muted">—</p>`}</section>
        </div></div>`;
    }
    function itemMini(i) {
      const pct = Math.round((Math.min(i.sessions_done, i.sessions_total) / i.sessions_total) * 100);
      return `<div class="mini-row"><div><b>${esc(D().itemName(i))}</b><span>${D().toothLabel(i)} · ${L("جلسة", "session")} ${i.sessions_done}/${i.sessions_total} · ${esc(App.profile(i.doctor_id)?.full_name || "")}</span>
        <div class="bar"><i style="width:${pct}%"></i></div></div>
        ${App.writable() && App.isDoctor && App.can("clinical.session") && (i.doctor_id === App.uid || !i.doctor_id || App.can("clinical.others")) ? `<button class="btn sm primary" data-item-session="${i.id}">${icon("play")}${L("جلسة", "Session")}</button>` : ""}</div>`;
    }

    /* ---------- chart: the clinical workstation (pages/clinical.js) ---------- */
    function tabChart() { return `<div id="clin">${Pages.clinical.html(S)}</div>`; }

    /* ---------- plans ---------- */
    function tabPlans() {
      const { plans, items } = S;
      if (!plans.length) return UI.empty(L("ماكو خطط علاج بعد", "No treatment plans yet"), L("الطبيب يسوي خطة: يختار الإجراءات لكل سن، والسعر وعدد الجلسات ينحسبون تلقائياً.", "The doctor builds a plan: procedures per tooth, with price and sessions filled in automatically."),
        App.isDoctor && App.writable() ? `<button class="btn primary" data-plan-new>${icon("plus")}${L("خطة جديدة", "New plan")}</button>` : "");
      const billing = App.can("billing.view");
      return plans.map((pl) => {
        const its = items.filter((i) => i.plan_id === pl.id), t = D().planTotals(pl, items);
        const canEdit = App.isDoctor && App.writable() && pl.status !== "cancelled";
        return `<section class="card plan">
          <header class="plan-head">
            <div><h2>${esc(pl.title ? UI.translate(pl.title) : L("خطة علاج", "Treatment plan"))} ${D().statusPill(D().PLAN, pl.status)}</h2>
              <span class="muted">${UI.dateShort(pl.created_at)} · ${esc(App.profile(pl.doctor_id)?.full_name || "")} · ${t.count} ${L("إجراء", "procedures")} · ${t.done}/${t.sessions} ${L("جلسة", "sessions")}</span>
              <div class="bar lg"><i style="width:${Math.round(t.progress * 100)}%"></i></div></div>
            <div class="plan-acts">
              ${canEdit && pl.status === "proposed" ? `<button class="btn sm primary" data-plan-accept="${pl.id}">${icon("check")}${L("موافقة المريض", "Patient accepts")}</button>` : ""}
              ${canEdit ? `<button class="btn sm" data-item-add="${pl.id}">${icon("plus")}${L("إجراء", "Procedure")}</button>` : ""}
              <button class="btn sm ghost" data-plan-print="${pl.id}">${icon("print")}${L("طباعة", "Print")}</button>
              ${canEdit ? `<button class="icon-btn" data-plan-edit="${pl.id}">${icon("edit")}</button>` : ""}
            </div>
          </header>
          <div class="table-wrap"><table class="table compact">
            <thead><tr><th>${L("الإجراء", "Procedure")}</th><th>${L("السن", "Tooth")}</th><th>${L("الجلسات", "Sessions")}</th><th>${L("الطبيب", "Doctor")}</th><th>${L("الحالة", "Status")}</th>${billing ? `<th class="end">${L("السعر", "Price")}</th>` : ""}<th></th></tr></thead>
            <tbody>${its.map((i) => `<tr class="${i.status === "cancelled" ? "struck" : ""}">
              <td><b>${esc(D().itemName(i))}</b>${i.notes ? `<div class="muted sm">${esc(i.notes)}</div>` : ""}</td>
              <td class="num">${i.tooth ? i.tooth + (i.surfaces?.length ? ` <span class="muted">${i.surfaces.join("")}</span>` : "") : "—"}</td>
              <td><div class="sess">${Array.from({ length: Math.min(i.sessions_total, 12) }, (_, k) => `<i class="${k < i.sessions_done ? "on" : ""}"></i>`).join("")}<span class="num">${i.sessions_done}/${i.sessions_total}</span></div></td>
              <td>${esc(App.profile(i.doctor_id)?.full_name || "—")}</td>
              <td>${D().statusPill(D().ITEM, i.status)}</td>
              ${billing ? `<td class="end num">${money(i.price)}</td>` : ""}
              <td class="end nowrap">
                ${App.writable() && App.isDoctor && App.can("clinical.session") && ["planned", "in_progress"].includes(i.status) && pl.status !== "proposed" && pl.status !== "cancelled" && (i.doctor_id === App.uid || !i.doctor_id || App.can("clinical.others")) ? `<button class="btn sm primary" data-item-session="${i.id}">${icon("play")}${L("جلسة", "Session")}</button>` : ""}
                ${canEdit && i.status !== "done" ? `<button class="icon-btn sm" data-item-edit="${i.id}">${icon("edit")}</button>` : ""}
              </td></tr>`).join("")}</tbody>
            ${billing ? `<tfoot><tr><td colspan="5">${L("المجموع", "Subtotal")}</td><td class="end num">${money(t.gross)}</td><td></td></tr>
              ${Number(pl.discount) ? `<tr><td colspan="5">${L("خصم", "Discount")}</td><td class="end num ok-t">− ${money(pl.discount)}</td><td></td></tr>` : ""}
              <tr class="total"><td colspan="5">${L("الصافي", "Net")}</td><td class="end num">${money(t.net)}</td><td></td></tr></tfoot>` : ""}
          </table></div>
          ${pl.notes ? `<p class="muted">${esc(pl.notes)}</p>` : ""}
        </section>`;
      }).join("");
    }

    /* ---------- sessions ---------- */
    function tabSessions() {
      if (!S.visits.length) return UI.empty(L("ماكو جلسات مسجلة", "No sessions recorded"), L("الجلسات تنسجل من زر \"بدء الجلسة\" بالموعد أو بخطة العلاج.", "Sessions are recorded from \"Start session\" on an appointment or plan."));
      const showCost = App.can("reports.all");
      return `<div class="timeline big">${S.visits.map((v) => {
        const it = S.items.find((i) => i.id === v.item_id), pr = it && App.proc(it.procedure_id);
        const proto = pr?.protocol?.[v.session_no - 1];
        return `<div class="tl"><i style="background:${esc(App.profile(v.doctor_id)?.color || "var(--brand)")}"></i>
          <div class="card tl-card"><header><b>${esc(it ? D().itemName(it) : L("جلسة", "Session"))}${it?.tooth ? ` · ${L("سن", "tooth")} ${it.tooth}` : ""}</b>
            <span>${L("جلسة", "Session")} ${v.session_no}${it ? "/" + it.sessions_total : ""} · ${UI.dateLong(v.created_at)} · ${esc(App.profile(v.doctor_id)?.full_name || "")}</span></header>
            ${proto ? `<div class="steps-done"><em>${esc(Lo(proto.title))}</em>${proto.steps.map((s, k) => `<span class="${(v.steps_done || []).includes(k) ? "on" : ""}">${icon((v.steps_done || []).includes(k) ? "check" : "x", "tiny")}${esc(Lo(s))}</span>`).join("")}</div>` : ""}
            ${v.notes ? `<p>${esc(v.notes)}</p>` : ""}
            ${v.materials?.length ? `<div class="mats">${v.materials.map((x) => `<span>${esc(x.name)} × ${num(x.qty, 2)}</span>`).join("")}${showCost ? `<b class="num">${L("كلفة المواد", "Materials")}: ${money(v.materials_cost)}</b>` : ""}</div>` : ""}
          </div></div>`; }).join("")}</div>`;
    }

    /* ---------- billing ---------- */
    function tabBilling() {
      const { plans, items, payments, led, p } = S;
      const live = plans.filter((x) => D().BILLABLE_PLAN.includes(x.status));
      return `<div class="grid-2">
        <section class="card">
          <header class="card-head"><h2>${L("ملخص الحساب", "Account summary")}</h2>${App.can("payment.write") && App.writable() ? `<button class="btn sm primary" data-pay>${icon("plus")}${L("دفعة", "Payment")}</button>` : ""}</header>
          <div class="money-sum">
            <div><span>${L("قيمة العلاج المتفق عليه", "Agreed treatment")}</span><b class="num">${money(led.charges)}</b></div>
            <div><span>${L("المنجز فعلياً", "Completed work")}</span><b class="num">${money(led.doneValue)}</b></div>
            <div><span>${L("المدفوع", "Paid")}</span><b class="num ok-t">${money(led.paid)}</b></div>
            <div class="big ${led.balance > 0 ? "bad" : "ok"}"><span>${led.balance >= 0 ? L("المتبقي", "Balance due") : L("رصيد زائد للمريض", "Credit")}</span><b class="num">${money(Math.abs(led.balance))}</b></div>
          </div>
          ${led.paid < led.doneValue ? `<p class="warn-t sm">${icon("alert", "tiny")}${L("المنجز أكثر من المدفوع بـ ", "Completed work exceeds payments by ")}${money(led.doneValue - led.paid)}</p>` : ""}
          <div class="sub-head">${L("حسب الخطة", "By plan")}</div>
          <div class="mini-list">${live.map((pl) => { const t = D().planTotals(pl, items), paid = payments.filter((x) => x.plan_id === pl.id).reduce((s, x) => s + Number(x.amount), 0);
            return `<div class="mini-row"><div><b>${esc(pl.title ? UI.translate(pl.title) : L("خطة", "Plan"))}</b><span>${UI.dateShort(pl.created_at)} · ${D().label(D().PLAN, pl.status)}</span></div><div class="end"><b class="num">${money(t.net)}</b><span class="muted sm num">${L("مدفوع", "paid")} ${money(paid)}</span></div></div>`; }).join("") || `<p class="muted">—</p>`}</div>
        </section>
        <section class="card">
          <header class="card-head"><h2>${L("الدفعات", "Payments")}</h2><span class="muted">${payments.length}</span></header>
          ${payments.length ? `<div class="table-wrap"><table class="table compact"><thead><tr><th>${L("التاريخ", "Date")}</th><th>${L("الطريقة", "Method")}</th><th>${L("استلمها", "By")}</th><th class="end">${L("المبلغ", "Amount")}</th><th></th></tr></thead>
            <tbody>${payments.map((x) => `<tr><td>${UI.dateShort(x.paid_at)} <span class="muted">${UI.time12(x.paid_at)}</span>${x.note ? `<div class="muted sm">${esc(x.note)}</div>` : ""}</td><td>${D().label(D().METHOD, x.method)}</td><td>${esc(App.profile(x.received_by)?.full_name || "")}</td>
              <td class="end num ${x.amount < 0 ? "bad-t" : ""}">${money(x.amount)}</td><td class="end nowrap"><button class="icon-btn sm" data-receipt="${x.id}" title="${L("وصل", "Receipt")}">${icon("receipt")}</button>${App.can("payment.delete") && App.writable() ? `<button class="icon-btn sm" data-pay-del="${x.id}">${icon("trash")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
            : `<p class="muted">${L("ماكو دفعات بعد.", "No payments yet.")}</p>`}
          <button class="btn ghost sm" data-statement>${icon("print")}${L("كشف حساب", "Statement")}</button>
        </section></div>`;
    }

    /* ---------- lab ---------- */
    function tabLab() {
      const add = App.can("labs.write") && App.writable() ? `<button class="btn primary sm" data-lab-new>${icon("plus")}${L("طلب مختبر", "Lab order")}</button>` : "";
      if (!S.labs.length) return UI.empty(L("ماكو طلبات مختبر", "No lab orders"), "", add);
      return `<section class="card"><header class="card-head"><h2>${L("طلبات المختبر", "Lab orders")}</h2>${add}</header>${Pages.labTable(S.labs, { patient: false })}</section>`;
    }

    /* ---------- events ---------- */
    on(m, "click", "[data-edit]", () => Pages.patientForm(S.p, load));
    on(m, "click", "[data-book]", () => Pages.apptForm({ patient_id: id }, load));
    on(m, "click", "[data-pay]", () => Pages.paymentForm({ patient_id: id, balance: S.led.balance, plans: S.plans }, load));
    on(m, "click", "[data-plan-new]", () => planForm({ patient_id: id }, load));
    on(m, "click", "[data-plan-edit]", (e, b) => planForm(S.plans.find((x) => x.id === b.dataset.planEdit), load));
    on(m, "click", "[data-plan-accept]", async (e, b) => { try { await DB.update("treatment_plans", b.dataset.planAccept, { status: "accepted" }); UI.toast(L("تمت الموافقة — صار جزء من حساب المريض", "Accepted — now billed to the patient")); load(); } catch (x) { UI.fail(x); } });
    on(m, "click", "[data-plan-print]", (e, b) => printPlan(S, b.dataset.planPrint));
    on(m, "click", "[data-item-add]", (e, b) => itemForm({ plan_id: b.dataset.itemAdd, patient_id: id }, load));
    on(m, "click", "[data-item-edit]", (e, b) => itemForm(S.items.find((x) => x.id === b.dataset.itemEdit), load));
    Pages.wireImplants && Pages.wireImplants(m, () => S, load);
    on(m, "click", "[data-item-session]", (e, b) => Pages.sessionFlow({ item: S.items.find((x) => x.id === b.dataset.itemSession), onDone: load }));
    on(m, "click", "[data-receipt]", (e, b) => printReceipt(S, b.dataset.receipt));
    on(m, "click", "[data-statement]", () => printStatement(S));
    on(m, "click", "[data-pay-del]", async (e, b) => { if (!(await UI.confirm(L("حذف هذه الدفعة؟", "Delete this payment?"), { danger: true }))) return; try { await DB.remove("payments", b.dataset.payDel); load(); } catch (x) { UI.fail(x); } });
    on(m, "click", "[data-lab-new]", () => Pages.labForm({ patient_id: id }, load));
    Pages.wireApptActions(m, load);
    Pages.clinical.wire(m, () => S, load);
    App.pageRefresh = load;
    await load().catch(UI.fail);
  }

  /* ======================= plan & item forms ======================= */
  function planForm(pl, after, opts = {}) {
    const editing = !!pl.id;
    const md = UI.modal({
      title: editing ? L("تعديل الخطة", "Edit plan") : L("خطة علاج جديدة", "New treatment plan"), size: "md",
      body: `<form id="plf" class="form-grid">
        ${UI.field(L("العنوان", "Title"), `<input class="input" name="title" value="${esc(pl.title || "")}" placeholder="${L("مثال: علاج الفك العلوي", "e.g. Upper arch rehabilitation")}">`, "full")}
        ${UI.field(L("الطبيب المسؤول", "Lead doctor"), `<select class="input" name="doctor_id">${UI.options(App.doctors().map((d) => [d.id, d.full_name]), pl.doctor_id || App.uid)}</select>`)}
        ${editing ? UI.field(L("الحالة", "Status"), `<select class="input" name="status">${UI.options(Object.keys(D().PLAN).map((k) => [k, D().label(D().PLAN, k)]), pl.status)}</select>`) : ""}
        ${App.can("billing.view") ? UI.field(L("خصم (مبلغ)", "Discount (amount)"), `<input class="input ltr" name="discount" inputmode="numeric" value="${pl.discount || 0}">`) : ""}
        ${UI.field(L("ملاحظات للمريض", "Notes"), `<textarea class="input" name="notes" rows="2">${esc(pl.notes || "")}</textarea>`, "full")}
      </form>`,
      foot: `${editing ? `<button class="btn danger" data-del>${icon("trash")}${L("حذف", "Delete")}</button>` : ""}<span class="grow"></span><button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${L("حفظ", "Save")}</button>`,
    });
    md.$("[data-save]").addEventListener("click", async () => {
      const v = UI.formData(md.$("#plf"));
      const row = { title: v.title, doctor_id: v.doctor_id, notes: v.notes, ...(v.discount !== undefined ? { discount: Number(String(v.discount).replace(/,/g, "")) || 0 } : {}), ...(v.status ? { status: v.status } : {}) };
      try {
        const saved = editing ? await DB.update("treatment_plans", pl.id, row) : await DB.insert("treatment_plans", { ...row, patient_id: pl.patient_id, status: "proposed" });
        md.close(); UI.toast(L("تم الحفظ", "Saved"));
        opts.onSaved && opts.onSaved(saved);
        if (!editing && !opts.noItem) itemForm({ plan_id: saved.id, patient_id: pl.patient_id }, after); else after();
      } catch (x) { UI.fail(x); }
    });
    md.$("[data-del]")?.addEventListener("click", async () => {
      if (!(await UI.confirm(L("حذف الخطة وكل إجراءاتها؟", "Delete the plan and all its procedures?"), { danger: true }))) return;
      try { await DB.remove("treatment_plans", pl.id); md.close(); after(); } catch (x) { UI.fail(x); }
    });
  }

  function itemForm(it, after) {
    const editing = !!it.id;
    const procs = App.ref.procedures.filter((p) => p.is_active || p.id === it.procedure_id);
    const groups = procs.reduce((m, p) => ((m[p.category] ||= []).push(p), m), {});
    const md = UI.modal({
      title: editing ? L("تعديل الإجراء", "Edit procedure") : L("إضافة إجراء للخطة", "Add procedure to plan"), size: "md",
      body: `<form id="itf" class="form-grid">
        <div class="field full"><span>${L("الإجراء", "Procedure")}</span>
          <input class="input" id="proc-q" placeholder="${L("ابحث: حشوة، عصب، تاج، قلع…", "Search: filling, RCT, crown…")}" autocomplete="off">
          <select class="input" name="procedure_id" size="7" required>${Object.entries(groups).map(([g, list]) => `<optgroup label="${esc(Lo(CAT.CATEGORIES[g]) || g)}">${list.map((p) => `<option value="${p.id}" ${p.id === it.procedure_id ? "selected" : ""} data-s="${esc(UI.norm(p.name_ar + " " + p.name_en + " " + p.code))}">${esc(D().procName(p))} — ${money(p.price)}${p.sessions > 1 ? ` · ${p.sessions} ${L("جلسات", "sessions")}` : ""}</option>`).join("")}</optgroup>`).join("")}</select></div>
        <div class="field" id="tooth-f"><span>${L("رقم السن (FDI)", "Tooth (FDI)")}</span><input class="input ltr" name="tooth" inputmode="numeric" value="${it.tooth || ""}" placeholder="36"></div>
        <div class="field" id="surf-f"><span>${L("الأسطح", "Surfaces")}</span><div class="surf-pick">${["M", "O", "D", "B", "L"].map((s) => `<label class="chip-check sm"><input type="checkbox" name="surfaces" data-multi value="${s}" ${(it.surfaces || []).includes(s) ? "checked" : ""}><span>${s}</span></label>`).join("")}</div></div>
        ${App.can("billing.view") ? UI.field(L("السعر", "Price"), `<input class="input ltr" name="price" inputmode="numeric" value="${it.price ?? ""}">`) : ""}
        ${UI.field(L("عدد الجلسات", "Sessions"), `<input class="input ltr" name="sessions_total" type="number" min="1" max="50" value="${it.sessions_total || ""}">`)}
        ${UI.field(L("الطبيب المعالج", "Treating doctor"), `<select class="input" name="doctor_id">${UI.options(App.doctors().map((d) => [d.id, d.full_name]), it.doctor_id || App.uid)}</select>`)}
        ${App.can("reports.all") ? UI.field(L("كلفة المختبر", "Lab cost"), `<input class="input ltr" name="lab_cost" inputmode="numeric" value="${it.lab_cost ?? ""}">`) : ""}
        ${editing ? UI.field(L("الحالة", "Status"), `<select class="input" name="status">${UI.options(Object.keys(D().ITEM).map((k) => [k, D().label(D().ITEM, k)]), it.status)}</select>`) : ""}
        ${UI.field(L("ملاحظة", "Note"), `<input class="input" name="notes" value="${esc(it.notes || "")}">`, "full")}
        <div class="full proto-preview" id="proto"></div>
      </form>`,
      foot: `${editing ? `<button class="btn danger" data-del>${icon("trash")}</button>` : ""}<span class="grow"></span><button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button>
        ${editing ? "" : `<button class="btn" data-save-more>${L("حفظ وإضافة آخر", "Save & add another")}</button>`}<button class="btn primary" data-save>${L("حفظ", "Save")}</button>`,
    });
    const f = md.$("#itf");
    const sync = (fill) => {
      const p = App.proc(f.procedure_id.value);
      md.$("#tooth-f").classList.toggle("hidden", p && !p.per_tooth); md.$("#surf-f").classList.toggle("hidden", p && !p.per_tooth);
      if (p && fill) { if (f.price) f.price.value = p.price; f.sessions_total.value = p.sessions; if (f.lab_cost) f.lab_cost.value = p.lab_cost || 0; }
      md.$("#proto").innerHTML = p?.protocol?.length ? `<div class="sub-head">${L("البروتوكول", "Protocol")}</div><ol class="proto-list">${p.protocol.slice(0, 6).map((s) => `<li><b>${L("جلسة", "Session")} ${s.session}: ${esc(Lo(s.title))}</b><span>${s.steps.map((x) => esc(Lo(x))).join(" · ")}</span></li>`).join("")}${p.protocol.length > 6 ? `<li class="muted">… ${p.protocol.length - 6} ${L("جلسات أخرى", "more sessions")}</li>` : ""}</ol>` : "";
    };
    f.procedure_id.addEventListener("change", () => sync(true));
    md.$("#proc-q").addEventListener("input", (e) => {
      const q = UI.norm(e.target.value);
      $$("option", f.procedure_id).forEach((o) => (o.hidden = q && !o.dataset.s.includes(q)));
      const first = $$("option", f.procedure_id).find((o) => !o.hidden); if (first && q) { f.procedure_id.value = first.value; sync(true); }
    });
    sync(!editing && !it.price);
    const save = async (more) => {
      const v = UI.formData(f); const p = App.proc(v.procedure_id);
      if (!p) return UI.toast(L("اختر الإجراء", "Choose a procedure"), "err");
      const tooth = p.per_tooth && v.tooth ? Number(v.tooth) : null;
      if (tooth && !/^(1[1-8]|2[1-8]|3[1-8]|4[1-8]|5[1-5]|6[1-5]|7[1-5]|8[1-5])$/.test(String(tooth))) return UI.toast(L("رقم السن غير صحيح (نظام FDI: 11–48 أو 51–85)", "Invalid FDI tooth number"), "err");
      const row = { procedure_id: p.id, name: p.name_ar, tooth, surfaces: p.per_tooth ? v.surfaces || [] : [], sessions_total: Math.max(1, Number(v.sessions_total) || p.sessions),
        doctor_id: v.doctor_id || null, notes: v.notes, ...(v.price !== undefined ? { price: Number(String(v.price).replace(/,/g, "")) || 0 } : editing ? {} : { price: p.price }),
        ...(v.lab_cost !== undefined ? { lab_cost: Number(String(v.lab_cost).replace(/,/g, "")) || 0 } : editing ? {} : { lab_cost: p.lab_cost || 0 }), ...(v.status ? { status: v.status } : {}) };
      try {
        if (editing) await DB.update("treatment_items", it.id, row); else await DB.insert("treatment_items", { ...row, plan_id: it.plan_id, patient_id: it.patient_id });
        UI.toast(L("تمت الإضافة للخطة", "Added to plan"));
        if (more) { f.tooth.value = ""; $$("[name=surfaces]", f).forEach((c) => (c.checked = false)); md.$("#proc-q").value = ""; md.$("#proc-q").dispatchEvent(new Event("input")); md.$("#proc-q").focus(); after(); }
        else { md.close(); after(); }
      } catch (x) { UI.fail(x); }
    };
    md.$("[data-save]").addEventListener("click", () => save(false));
    md.$("[data-save-more]")?.addEventListener("click", () => save(true));
    md.$("[data-del]")?.addEventListener("click", async () => {
      if (!(await UI.confirm(L("حذف هذا الإجراء من الخطة؟", "Remove this procedure from the plan?"), { danger: true }))) return;
      try { await DB.remove("treatment_items", it.id); md.close(); after(); } catch (x) { UI.fail(x); }
    });
  }

  Object.assign(Pages, { planForm, itemForm });

  /* ======================= payments ======================= */
  Pages.paymentForm = async ({ patient_id, balance, plans }, after) => {
    const p = await DB.get("patients", patient_id);
    if (balance === undefined) {
      const [pl, it, py] = await Promise.all([DB.list("treatment_plans", { eq: { patient_id } }), DB.list("treatment_items", { eq: { patient_id } }), DB.list("payments", { eq: { patient_id } })]);
      balance = D().ledger({ plans: pl, items: it, payments: py }).balance; plans = pl;
    }
    const live = (plans || []).filter((x) => D().BILLABLE_PLAN.includes(x.status));
    const md = UI.modal({
      title: L("استلام دفعة", "Receive payment") + " — " + esc(p.full_name), size: "sm",
      body: `<form id="pyf" class="form-grid one">
        <div class="due ${balance > 0 ? "bad" : ""}"><span>${L("المتبقي على المريض", "Balance due")}</span><b class="num">${money(balance)}</b></div>
        ${UI.field(L("المبلغ", "Amount"), `<input class="input ltr lg" name="amount" inputmode="numeric" value="${balance > 0 ? balance : ""}" required autofocus>`)}
        <div class="quick-amts">${[25000, 50000, 100000, 250000].map((v) => `<button type="button" class="btn sm" data-amt="${v}">${num(v)}</button>`).join("")}${balance > 0 ? `<button type="button" class="btn sm" data-amt="${balance}">${L("كامل المبلغ", "Full")}</button>` : ""}</div>
        ${UI.field(L("طريقة الدفع", "Method"), `<div class="seg full-w">${Object.keys(D().METHOD).map((k, i) => `<label><input type="radio" name="method" value="${k}" ${i ? "" : "checked"}>${D().label(D().METHOD, k)}</label>`).join("")}</div>`)}
        ${live.length ? UI.field(L("عن خطة", "For plan"), `<select class="input" name="plan_id"><option value="">—</option>${UI.options(live.map((x) => [x.id, (x.title ? UI.translate(x.title) : L("خطة", "Plan")) + " · " + UI.dateShort(x.created_at)]), live[0]?.id)}</select>`) : ""}
        ${UI.field(L("ملاحظة", "Note"), `<input class="input" name="note">`)}
        <label class="chk"><input type="checkbox" name="print" checked> ${L("طباعة وصل بعد الحفظ", "Print receipt after saving")}</label>
      </form>`,
      foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${icon("check")}${L("تسجيل الدفعة", "Record payment")}</button>`,
    });
    on(md.el, "click", "[data-amt]", (e, b) => (md.$("[name=amount]").value = b.dataset.amt));
    md.$("[data-save]").addEventListener("click", async () => {
      const v = UI.formData(md.$("#pyf")); const amount = Number(String(v.amount).replace(/[,\s]/g, ""));
      if (!amount) return UI.toast(L("أدخل المبلغ", "Enter the amount"), "err");
      try {
        const pay = await DB.insert("payments", { patient_id, amount, method: v.method || "cash", plan_id: v.plan_id || null, note: v.note });
        md.close(); UI.toast(L("تم تسجيل الدفعة", "Payment recorded"));
        if (v.print) printReceipt({ p, payments: [pay], balanceAfter: balance - amount }, pay.id);
        after && after();
      } catch (x) { UI.fail(x); }
    });
  };

  /* ======================= printing ======================= */
  const docHead = (title) => `<header class="pd-head"><img src="assets/logo.png" alt=""><div><h1>${esc(App.clinic.name)}</h1><p>${esc(App.clinic.address || "")} ${App.clinic.phone ? "· " + esc(App.clinic.phone) : ""}</p></div><h2>${title}</h2></header>`;
  function printReceipt(S, payId) {
    const pay = S.payments.find((x) => x.id === payId); if (!pay) return;
    const bal = S.balanceAfter ?? (S.led ? S.led.balance : null);
    UI.printHTML(L("وصل قبض", "Receipt"), `<div class="pd receipt">${docHead(L("وصل قبض", "Payment receipt"))}
      <dl class="pd-kv"><div><dt>${L("رقم الوصل", "No.")}</dt><dd class="num">${esc(String(pay.id).slice(-6).toUpperCase())}</dd></div><div><dt>${L("التاريخ", "Date")}</dt><dd>${UI.dateLong(pay.paid_at)} ${UI.time12(pay.paid_at)}</dd></div>
      <div><dt>${L("المريض", "Patient")}</dt><dd>${esc(S.p.full_name)} (#${S.p.file_no})</dd></div><div><dt>${L("طريقة الدفع", "Method")}</dt><dd>${D().label(D().METHOD, pay.method)}</dd></div>
      ${pay.note ? `<div><dt>${L("ملاحظة", "Note")}</dt><dd>${esc(pay.note)}</dd></div>` : ""}</dl>
      <div class="pd-amount"><span>${L("المبلغ المستلم", "Amount received")}</span><b class="num">${money(pay.amount)}</b></div>
      ${bal !== null ? `<p class="pd-bal">${L("المتبقي على الحساب", "Remaining balance")}: <b class="num">${money(bal)}</b></p>` : ""}
      <footer class="pd-foot"><span>${L("المستلم", "Received by")}: ${esc(App.profile(pay.received_by)?.full_name || App.me.profile.full_name)}</span><span>${esc(App.clinic.settings?.receipt_footer || "")}</span></footer></div>`);
  }
  function printStatement(S) {
    const rows = [
      ...S.plans.filter((x) => D().BILLABLE_PLAN.includes(x.status)).flatMap((pl) => S.items.filter((i) => i.plan_id === pl.id && i.status !== "cancelled").map((i) => ({ d: i.created_at, t: `${D().itemName(i)} ${i.tooth ? "· " + i.tooth : ""}`, debit: Number(i.price), credit: 0 }))
        .concat(Number(pl.discount) ? [{ d: pl.created_at, t: L("خصم", "Discount"), debit: 0, credit: Number(pl.discount) }] : [])),
      ...S.payments.map((x) => ({ d: x.paid_at, t: `${L("دفعة", "Payment")} — ${D().label(D().METHOD, x.method)}`, debit: 0, credit: Number(x.amount) })),
    ].sort((a, b) => String(a.d).localeCompare(String(b.d)));
    let run = 0;
    UI.printHTML(L("كشف حساب", "Statement"), `<div class="pd">${docHead(L("كشف حساب مريض", "Patient statement"))}
      <p><b>${esc(S.p.full_name)}</b> · ${L("ملف", "File")} #${S.p.file_no} · ${UI.dateLong(new Date())}</p>
      <table class="pd-table"><thead><tr><th>${L("التاريخ", "Date")}</th><th>${L("البيان", "Description")}</th><th>${L("مدين", "Debit")}</th><th>${L("دائن", "Credit")}</th><th>${L("الرصيد", "Balance")}</th></tr></thead>
      <tbody>${rows.map((r) => { run += r.debit - r.credit; return `<tr><td>${UI.dateShort(r.d)}</td><td>${esc(r.t)}</td><td class="num">${r.debit ? money(r.debit) : ""}</td><td class="num">${r.credit ? money(r.credit) : ""}</td><td class="num">${money(run)}</td></tr>`; }).join("")}</tbody></table>
      <div class="pd-amount"><span>${L("الرصيد النهائي", "Final balance")}</span><b class="num">${money(S.led.balance)}</b></div></div>`);
  }
  Pages.printPlan = printPlan;
  function printPlan(S, planId) {
    const pl = S.plans.find((x) => x.id === planId), its = S.items.filter((i) => i.plan_id === planId && i.status !== "cancelled").sort((a, b) => (a.phase || 2) - (b.phase || 2) || (a.tooth || 0) - (b.tooth || 0)), t = D().planTotals(pl, S.items);
    const phases = [...new Set(its.map((i) => i.phase || 2))];
    const region = (i) => i.tooth ? `${i.tooth}${i.surfaces?.length ? " " + i.surfaces.join("") : ""}` : ({ upper: L("علوي", "Upper"), lower: L("سفلي", "Lower") }[i.region] || L("كامل الفم", "Full mouth"));
    const valid = Number(App.clinic.settings?.quote_days || 30);
    let k = 0;
    UI.printHTML(L("خطة علاج", "Treatment plan"), `<div class="pd">${docHead(L("خطة علاج وعرض سعر", "Treatment plan & quotation"))}
      <p><b>${esc(S.p.full_name)}</b> · ${L("ملف", "File")} #${S.p.file_no} · ${L("الطبيب", "Doctor")}: ${esc(App.profile(pl.doctor_id)?.full_name || "")} · ${UI.dateLong(pl.created_at)}${pl.option_label ? ` · <b>${L("الخيار", "Option")} ${esc(pl.option_label)}</b>` : ""}</p>
      <div class="pd-chart">${Pages.odontogram({ conditions: S.conds, items: its, compact: true })}</div>
      <p class="pd-legend"><span class="sw l-ex"></span>${L("موجود", "Existing")} <span class="sw l-dn"></span>${L("منجز بالعيادة", "Done here")} <span class="sw l-pl"></span>${L("العلاج المقترح", "Proposed treatment")} <span class="sw l-fd"></span>${L("تشخيص", "Findings")}</p>
      <table class="pd-table"><thead><tr><th>#</th><th>${L("الإجراء", "Procedure")}</th><th>${L("السن", "Tooth")}</th><th>${L("الجلسات", "Sessions")}</th><th>${L("السعر", "Price")}</th></tr></thead>
      ${phases.map((ph) => `<tbody><tr class="pd-phase"><td colspan="5">${L("المرحلة", "Phase")} ${ph} — ${esc(L(...(D().PHASES[ph] || ["", ""])))}</td></tr>
        ${its.filter((i) => (i.phase || 2) === ph).map((i) => `<tr><td>${++k}</td><td>${esc(D().itemName(i))}${i.role === "pontic" ? ` (${L("دمية", "pontic")})` : ""}</td><td class="num">${region(i)}</td><td class="num">${i.sessions_total}</td><td class="num">${money(i.price)}</td></tr>`).join("")}</tbody>`).join("")}
      <tfoot><tr><td colspan="4">${L("المجموع", "Subtotal")}</td><td class="num">${money(t.gross)}</td></tr>${Number(pl.discount) ? `<tr><td colspan="4">${L("خصم", "Discount")}</td><td class="num">− ${money(pl.discount)}</td></tr>` : ""}<tr class="total"><td colspan="4">${L("الصافي", "Total")}</td><td class="num">${money(t.net)}</td></tr></tfoot></table>
      ${pl.notes ? `<p>${esc(pl.notes)}</p>` : ""}
      <p class="pd-note">${L(`عدد الجلسات المتوقع: ${t.sessions}. الأسعار صالحة لمدة ${valid} يوماً من تاريخ الخطة. قد تتغير الخطة حسب ما يظهر أثناء العلاج، وأي تغيير يُشرح للمريض قبل تنفيذه.`, `Expected sessions: ${t.sessions}. Prices valid for ${valid} days. The plan may change based on clinical findings; any change is explained before it is done.`)}</p>
      <footer class="pd-sign"><div>${pl.signature ? `<img src="${pl.signature}" alt=""><span>${esc(pl.accepted_name || "")} · ${UI.dateShort(pl.accepted_at)}</span>` : ""}${L("توقيع المريض", "Patient signature")}</div><div>${L("توقيع الطبيب", "Doctor signature")}</div></footer></div>`);
  }

})();
