/* Appointments — day grid by doctor, week view, booking with conflict checks, status workflow */
(function () {
  const { L, esc, icon, $, $$, on, route, go, html } = UI;
  const D = () => window.Domain;
  const state = { date: UI.startOfDay(new Date()), view: localStorage.getItem("ptd-cal-view") || (window.innerWidth < 860 ? "list" : "day"), doctor: null };
  const toMin = (s) => { const [h, m] = String(s || "10:00").split(":").map(Number); return h * 60 + (m || 0); };

  /* ---------- appointment row (dashboard / lists) ---------- */
  Pages.apptRow = (a, p, { actions = false, showDate = false } = {}) => {
    const doc = App.profile(a.doctor_id), st = D().APPT[a.status] || {};
    const alerts = p ? D().medicalAlerts(p) : [];
    return `<div class="appt-row ${st.cls}" data-appt="${a.id}">
      <div class="appt-time"><b>${UI.time12(a.starts_at)}</b><span>${showDate ? UI.dateShort(a.starts_at) : a.duration_min + L(" د", "m")}</span></div>
      <span class="appt-bar" style="--c:${esc(doc?.color || "#888")}"></span>
      <div class="appt-main">
        <a href="#/patients/${a.patient_id}" class="appt-name">${esc(p?.full_name || L("مريض", "Patient"))}${alerts.length ? `<span class="med-dot" title="${esc(alerts.join(" · "))}">${icon("alert")}</span>` : ""}</a>
        <span class="appt-sub">${esc(a.reason ? UI.translate(a.reason) : L("موعد", "Visit"))} · ${esc(doc?.full_name || "")}</span>
      </div>
      <span class="pill ${st.cls}">${D().label(D().APPT, a.status)}</span>
      ${actions ? `<div class="appt-acts">${apptButtons(a)}</div>` : ""}
    </div>`;
  };
  function apptButtons(a) {
    const b = [];
    const w = App.writable(), mineOrAny = App.role !== "doctor" || a.doctor_id === App.uid;
    if (w && App.can("appt.write") && mineOrAny) {
      if (["scheduled", "confirmed"].includes(a.status)) b.push(`<button class="btn sm" data-st="arrived" data-id="${a.id}">${icon("check")}${L("وصل", "Arrived")}</button>`);
      if (a.status === "arrived") b.push(`<button class="btn sm" data-st="in_chair" data-id="${a.id}">${icon("tooth")}${L("للكرسي", "To chair")}</button>`);
    }
    if (w && App.isDoctor && App.can("clinical.session") && ["arrived", "in_chair", "confirmed", "scheduled"].includes(a.status) && (a.doctor_id === App.uid || App.can("clinical.others")))
      b.push(`<button class="btn sm primary" data-session="${a.id}">${icon("play")}${L("بدء الجلسة", "Start session")}</button>`);
    if (w && a.status === "done" && App.can("payment.write")) b.push(`<button class="btn sm" data-appt-pay="${a.patient_id}">${icon("wallet")}${L("دفع", "Pay")}</button>`);
    b.push(`<button class="icon-btn" data-appt-open="${a.id}" title="${L("التفاصيل", "Details")}">${icon("chevD")}</button>`);
    return b.join("");
  }
  Pages.wireApptActions = (root, reload) => {
    on(root, "click", "[data-st]", async (e, btn) => {
      try { await DB.update("appointments", btn.dataset.id, { status: btn.dataset.st }); UI.toast(D().label(D().APPT, btn.dataset.st)); reload(); } catch (x) { UI.fail(x); }
    });
    on(root, "click", "[data-session]", async (e, btn) => { const a = await DB.get("appointments", btn.dataset.session); Pages.sessionFlow({ appointment: a, onDone: reload }); });
    on(root, "click", "[data-appt-pay]", (e, btn) => Pages.paymentForm({ patient_id: btn.dataset.apptPay }, reload));
    on(root, "click", "[data-appt-open]", (e, btn) => apptDetails(btn.dataset.apptOpen, reload));
  };

  /* ---------- details sheet ---------- */
  async function apptDetails(id, reload) {
    const a = await DB.get("appointments", id); if (!a) return;
    const p = await DB.get("patients", a.patient_id), doc = App.profile(a.doctor_id);
    const alerts = p ? D().medicalAlerts(p) : [];
    const canEdit = App.writable() && App.can("appt.write") && (App.role !== "doctor" || a.doctor_id === App.uid);
    const md = UI.modal({
      title: esc(p?.full_name || L("موعد", "Appointment")), size: "md",
      body: `
        ${alerts.length ? `<div class="alert-box">${icon("alert")}<div><b>${L("تنبيه طبي", "Medical alert")}</b><span>${esc(alerts.join(" · "))}</span></div></div>` : ""}
        <dl class="kv">
          <div><dt>${L("الموعد", "When")}</dt><dd>${UI.dateLong(a.starts_at)} — ${UI.time12(a.starts_at)} (${a.duration_min} ${L("دقيقة", "min")})</dd></div>
          <div><dt>${L("الطبيب", "Doctor")}</dt><dd>${esc(doc?.full_name || "—")}</dd></div>
          <div><dt>${L("الكرسي", "Chair")}</dt><dd>${esc(App.ref.chairs.find((c) => c.id === a.chair_id)?.name || "—")}</dd></div>
          <div><dt>${L("السبب", "Reason")}</dt><dd>${esc(a.reason ? UI.translate(a.reason) : "—")}</dd></div>
          <div><dt>${L("الحالة", "Status")}</dt><dd>${D().statusPill(D().APPT, a.status)}</dd></div>
          ${a.notes ? `<div><dt>${L("ملاحظات", "Notes")}</dt><dd>${esc(a.notes)}</dd></div>` : ""}
          <div><dt>${L("الهاتف", "Phone")}</dt><dd class="ltr">${esc(p?.phone || "—")}</dd></div>
        </dl>
        ${canEdit ? `<div class="status-grid">${Object.keys(D().APPT).map((s) => `<button class="btn sm ${a.status === s ? "on" : ""}" data-set="${s}">${D().label(D().APPT, s)}</button>`).join("")}</div>` : ""}`,
      foot: `
        <a class="btn ghost" href="#/patients/${a.patient_id}" data-close>${icon("user")}${L("ملف المريض", "Patient file")}</a>
        ${p?.phone ? `<a class="btn ghost" target="_blank" rel="noopener" href="${D().waLink(p.phone, D().reminderText(a, p, doc))}">${icon("whatsapp")}${L("تذكير", "Remind")}</a>` : ""}
        ${canEdit ? `<button class="btn ghost" data-edit>${icon("edit")}${L("تعديل", "Edit")}</button>` : ""}
        ${App.writable() && App.isDoctor && a.status !== "done" ? `<button class="btn primary" data-start>${icon("play")}${L("بدء الجلسة", "Start session")}</button>` : ""}`,
    });
    on(md.el, "click", "[data-set]", async (e, b) => { try { await DB.update("appointments", a.id, { status: b.dataset.set }); md.close(); UI.toast(L("تم التحديث", "Updated")); reload && reload();
      if (["cancelled", "no_show"].includes(b.dataset.set) && Pages.fillGap) Pages.fillGap(a); } catch (x) { UI.fail(x); } });
    md.$("[data-edit]")?.addEventListener("click", () => { md.close(); Pages.apptForm(a, reload); });
    md.$("[data-start]")?.addEventListener("click", () => { md.close(); Pages.sessionFlow({ appointment: a, onDone: reload }); });
  }
  Pages.apptDetails = apptDetails;

  /* ---------- booking form ---------- */
  Pages.apptForm = async (a = {}, after) => {
    const editing = !!a.id;
    const s = App.clinic.settings || {};
    const start = a.starts_at ? new Date(a.starts_at) : (() => { const d = new Date(); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); if (d.getHours() < toMin(s.open) / 60) d.setHours(Math.floor(toMin(s.open) / 60), 0); return d; })();
    const doctors = App.doctors();
    const defDoc = a.doctor_id || (App.isDoctor && !App.can("appt.all") ? App.uid : state.doctor || doctors[0]?.id);
    let patient = a.patient_id ? await DB.get("patients", a.patient_id) : null;
    const md = UI.modal({
      title: editing ? L("تعديل الموعد", "Edit appointment") : L("حجز موعد جديد", "Book appointment"), size: "md",
      body: `<form id="af" class="form-grid" novalidate>
        <div class="field full"><span>${L("المريض", "Patient")}</span>
          <div class="picker" id="pk">
            <div class="picked ${patient ? "" : "hidden"}" id="pk-picked"></div>
            <input class="input ${patient ? "hidden" : ""}" id="pk-q" placeholder="${L("اكتب الاسم أو الهاتف…", "Type name or phone…")}" autocomplete="off">
            <div class="pk-list hidden" id="pk-list"></div>
          </div></div>
        ${UI.field(L("الطبيب", "Doctor"), `<select class="input" name="doctor_id">${UI.options(doctors.map((d) => [d.id, d.full_name]), defDoc)}</select>`)}
        ${UI.field(L("الكرسي", "Chair"), `<select class="input" name="chair_id"><option value="">—</option>${UI.options(App.ref.chairs.map((c) => [c.id, c.name]), a.chair_id)}</select>`)}
        ${UI.field(L("التاريخ", "Date"), `<input class="input" type="date" name="date" value="${UI.ymd(start)}" required>`)}
        ${UI.field(L("الوقت", "Time"), `<input class="input" type="time" name="time" step="300" value="${UI.hm(start)}" required>`)}
        ${UI.field(L("المدة (دقيقة)", "Duration (min)"), `<select class="input" name="duration_min">${UI.options([10, 15, 20, 30, 45, 60, 75, 90, 120].map((v) => [v, v]), a.duration_min || 30)}</select>`)}
        <div class="field" id="item-wrap"><span>${L("لأي علاج؟", "For which treatment?")}</span><select class="input" name="item_id"><option value="">${L("— بدون ربط —", "— none —")}</option></select></div>
        ${UI.field(L("السبب", "Reason"), `<input class="input" name="reason" value="${esc(a.reason || "")}" placeholder="${L("كشفية، حشوة، جلسة عصب…", "Exam, filling, RCT session…")}">`, "full")}
        ${UI.field(L("ملاحظات", "Notes"), `<textarea class="input" name="notes" rows="2">${esc(a.notes || "")}</textarea>`, "full")}
        <div class="full conflict hidden" id="conflict"></div>
      </form>`,
      foot: `${editing && App.can("appt.delete") ? `<button class="btn danger" data-del>${icon("trash")}${L("حذف", "Delete")}</button>` : ""}<span class="grow"></span>
        <button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${editing ? L("حفظ", "Save") : L("حجز", "Book")}</button>`,
    });
    const f = md.$("#af");
    const pickedEl = md.$("#pk-picked"), qEl = md.$("#pk-q"), listEl = md.$("#pk-list");
    let pool = null;
    const showPicked = async () => {
      if (!patient) { pickedEl.classList.add("hidden"); qEl.classList.remove("hidden"); return; }
      const alerts = D().medicalAlerts(patient);
      pickedEl.innerHTML = `${UI.avatar(patient.full_name, patient.gender === "f" ? "#D6409F" : "#3E63DD", "sm")}<div><b>${esc(patient.full_name)}</b><span class="ltr">${esc(patient.phone)}</span>${alerts.length ? `<em class="warn-t">${icon("alert")}${esc(alerts.join(" · "))}</em>` : ""}</div>${editing ? "" : `<button type="button" class="icon-btn" data-unpick>${icon("x")}</button>`}`;
      pickedEl.classList.remove("hidden"); qEl.classList.add("hidden"); listEl.classList.add("hidden");
      // open treatment items for this patient
      const items = (await DB.list("treatment_items", { eq: { patient_id: patient.id }, order: "created_at" })).filter((i) => i.status === "planned" || i.status === "in_progress");
      const sel = f.item_id;
      sel.innerHTML = `<option value="">${L("— بدون ربط —", "— none —")}</option>` + items.map((i) => `<option value="${i.id}" ${i.id === a.item_id ? "selected" : ""}>${esc(D().itemName(i))} ${i.tooth ? "· " + i.tooth : ""} — ${L("جلسة", "session")} ${Math.min(i.sessions_done + 1, i.sessions_total)}/${i.sessions_total}</option>`).join("");
      sel.disabled = !items.length;
    };
    qEl.addEventListener("input", async () => {
      const q = qEl.value.trim(); if (!q) return listEl.classList.add("hidden");
      pool = pool || (await DB.list("patients", { order: "full_name" }));
      const res = pool.filter((p) => UI.matches(q, p.full_name, p.phone, p.file_no)).slice(0, 7);
      listEl.innerHTML = res.map((p) => `<button type="button" data-pick="${p.id}"><b>${esc(p.full_name)}</b><span class="ltr">${esc(p.phone)}</span><span>#${p.file_no}</span></button>`).join("") +
        (App.can("patient.write") ? `<button type="button" class="pk-new" data-pnew>${icon("plus")}${L("مريض جديد:", "New patient:")} <b>${esc(q)}</b></button>` : "");
      listEl.classList.remove("hidden");
    });
    on(md.el, "click", "[data-pick]", (e, b) => { patient = pool.find((p) => p.id === b.dataset.pick); showPicked(); checkConflict(); });
    on(md.el, "click", "[data-unpick]", () => { patient = null; showPicked(); qEl.value = ""; qEl.focus(); });
    on(md.el, "click", "[data-pnew]", () => Pages.patientForm({ full_name: qEl.value.trim() }, (p) => { patient = p; pool = null; showPicked(); }));
    f.item_id.addEventListener("change", () => {
      const it = patient && f.item_id.value ? f.item_id.selectedOptions[0].textContent.trim() : "";
      if (it && !f.reason.value) f.reason.value = it.replace(/\s+/g, " ");
      if (f.item_id.value) DB.get("treatment_items", f.item_id.value).then((i) => { const pr = App.proc(i?.procedure_id); if (pr) f.duration_min.value = String([10, 15, 20, 30, 45, 60, 75, 90, 120].find((v) => v >= pr.duration_min) || 60); if (i?.doctor_id) f.doctor_id.value = i.doctor_id; });
    });
    async function checkConflict() {
      const v = UI.formData(f); if (!v.date || !v.time) return;
      const st = new Date(`${v.date}T${v.time}`), en = new Date(st.getTime() + Number(v.duration_min) * 60000);
      const day = await DB.list("appointments", { gte: { starts_at: UI.startOfDay(st).toISOString() }, lt: { starts_at: UI.addDays(UI.startOfDay(st), 1).toISOString() } });
      const clash = day.filter((x) => x.id !== a.id && !["cancelled", "no_show"].includes(x.status)).filter((x) => {
        const xs = new Date(x.starts_at), xe = new Date(xs.getTime() + x.duration_min * 60000);
        return xs < en && xe > st && (x.doctor_id === v.doctor_id || (v.chair_id && x.chair_id === v.chair_id) || (patient && x.patient_id === patient.id));
      });
      const box = md.$("#conflict");
      if (!clash.length) { box.classList.add("hidden"); return; }
      const ps = await Promise.all(clash.map((x) => DB.get("patients", x.patient_id)));
      box.innerHTML = `${icon("alert")}<div><b>${L("تعارض بالجدول", "Schedule conflict")}</b>${clash.map((x, i) => `<span>${UI.time12(x.starts_at)} — ${esc(ps[i]?.full_name || "")} (${x.doctor_id === v.doctor_id ? L("نفس الطبيب", "same doctor") : x.chair_id === v.chair_id ? L("نفس الكرسي", "same chair") : L("نفس المريض", "same patient")})</span>`).join("")}<small>${L("تگدر تحجز رغم التعارض إذا مقصود.", "You can still book if intended.")}</small></div>`;
      box.classList.remove("hidden");
    }
    ["date", "time", "duration_min", "doctor_id", "chair_id"].forEach((n) => f[n].addEventListener("change", checkConflict));
    showPicked(); checkConflict();
    md.$("[data-save]").addEventListener("click", async () => {
      const v = UI.formData(f);
      if (!patient) return UI.toast(L("اختر المريض", "Choose a patient"), "err");
      if (!v.date || !v.time) return UI.toast(L("حدد التاريخ والوقت", "Set date and time"), "err");
      const row = { patient_id: patient.id, doctor_id: v.doctor_id || null, chair_id: v.chair_id || null, starts_at: new Date(`${v.date}T${v.time}`).toISOString(),
        duration_min: Number(v.duration_min), item_id: v.item_id || null, reason: v.reason, notes: v.notes };
      try {
        if (editing) await DB.update("appointments", a.id, row); else await DB.insert("appointments", row);
        UI.toast(editing ? L("تم تعديل الموعد", "Appointment updated") : L("تم الحجز", "Booked"));
        md.close(); after ? after() : (App.pageRefresh ? App.pageRefresh("appointments") : go("/calendar"));
      } catch (x) { UI.fail(x); }
    });
    md.$("[data-del]")?.addEventListener("click", async () => {
      if (!(await UI.confirm(L("حذف هذا الموعد نهائياً؟ (الأفضل تغيير حالته إلى ملغي)", "Delete this appointment? (Cancelling keeps history)"), { danger: true }))) return;
      try { await DB.remove("appointments", a.id); md.close(); UI.toast(L("تم الحذف", "Deleted")); after ? after() : App.pageRefresh?.(); } catch (x) { UI.fail(x); }
    });
  };

  /* ---------- calendar page ---------- */
  route("/calendar", async (_, q) => {
    if (q.date) state.date = UI.startOfDay(new Date(q.date));
    if (state.doctor === null) state.doctor = App.isDoctor && (App.focus || !App.can("appt.all")) ? App.uid : "all";
    const m = App.mount(`<div id="cal"></div>`);
    const render = async () => {
      const s = App.clinic.settings || {}, open = toMin(s.open || "10:00"), close = toMin(s.close || "22:00"), slot = Number(s.slot) || 15;
      const days = state.view === "week" ? Array.from({ length: 7 }, (_, i) => UI.addDays(state.date, i - ((state.date.getDay() + 1) % 7))) : [state.date];
      const from = days[0], to = UI.addDays(days[days.length - 1], 1);
      const [appts, patients] = await Promise.all([
        DB.list("appointments", { gte: { starts_at: from.toISOString() }, lt: { starts_at: to.toISOString() }, order: "starts_at" }),
        DB.list("patients", {}),
      ]);
      const P = Object.fromEntries(patients.map((p) => [p.id, p]));
      const doctors = App.doctors().filter((d) => state.doctor === "all" || d.id === state.doctor);
      const visible = appts.filter((a) => (state.doctor === "all" || a.doctor_id === state.doctor) && (state.showCancelled || a.status !== "cancelled"));
      const today = UI.sameDay(state.date, new Date());
      const counts = { all: visible.length, waiting: visible.filter((a) => a.status === "arrived").length, chair: visible.filter((a) => a.status === "in_chair").length, done: visible.filter((a) => a.status === "done").length };
      const rowH = Math.round(36 * (Number(App.clinic.settings?.slot) || 15) / 15), rows = Math.ceil((close - open) / slot);
      const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      $("#cal").innerHTML = `
        <div class="cal-head">
          <div class="cal-nav">
            <button class="icon-btn" data-nav="-1">${icon(UI.lang === "en" ? "chevL" : "chevR")}</button>
            <button class="btn sm ${today ? "on" : ""}" data-nav="0">${L("اليوم", "Today")}</button>
            <button class="icon-btn" data-nav="1">${icon(UI.lang === "en" ? "chevR" : "chevL")}</button>
            <h1>${state.view === "week" ? `${UI.dateShort(days[0])} – ${UI.dateShort(days[6])}` : UI.dateLong(state.date)}</h1>
            <input type="date" class="input sm" id="cal-date" value="${UI.ymd(state.date)}">
          </div>
          <div class="cal-tools">
            <div class="seg">${["day", "week", "list"].map((v) => `<button data-view="${v}" class="${state.view === v ? "on" : ""}">${{ day: L("يوم", "Day"), week: L("أسبوع", "Week"), list: L("قائمة", "List") }[v]}</button>`).join("")}</div>
            <select class="input sm" id="cal-doc"><option value="all">${L("كل الأطباء", "All doctors")}</option>${UI.options(App.doctors().map((d) => [d.id, d.full_name]), state.doctor)}</select>
            ${App.can("appt.write") && App.writable() ? `<button class="btn primary sm" data-new>${icon("plus")}${L("موعد", "Appointment")}</button>` : ""}
          </div>
        </div>
        <div class="cal-stats"><span><b class="num">${counts.all}</b> ${L("موعد", "appts")}</span><span class="s-arr"><b class="num">${counts.waiting}</b> ${L("بالانتظار", "waiting")}</span><span class="s-chair"><b class="num">${counts.chair}</b> ${L("على الكرسي", "in chair")}</span><span class="s-done"><b class="num">${counts.done}</b> ${L("انتهى", "done")}</span>
          <label class="chk sm"><input type="checkbox" id="cal-cxl" ${state.showCancelled ? "checked" : ""}> ${L("إظهار الملغية", "Show cancelled")}</label></div>
        ${state.view === "day" ? `
          <div class="grid-wrap"><div class="day-grid" style="--cols:${Math.max(1, doctors.length)};--rowH:${rowH}px">
            <div class="dg-corner"></div>
            ${doctors.map((d) => `<div class="dg-doc" style="--c:${esc(d.color)}">${UI.avatar(d.full_name, d.color, "sm")}<b>${esc(d.full_name)}</b><span>${visible.filter((a) => a.doctor_id === d.id).length}</span></div>`).join("")}
            <div class="dg-times">${Array.from({ length: rows }, (_, i) => { const t = open + i * slot; return `<div class="dg-t ${t % 60 ? "" : "hour"}">${t % 60 ? "" : UI.time12(new Date(2000, 0, 1, Math.floor(t / 60), t % 60))}</div>`; }).join("")}</div>
            ${doctors.map((d) => `<div class="dg-col" data-doc="${d.id}">
              ${Array.from({ length: rows }, (_, i) => `<div class="dg-cell ${(open + i * slot) % 60 ? "" : "hour"}" data-t="${open + i * slot}"></div>`).join("")}
              ${visible.filter((a) => a.doctor_id === d.id).map((a) => {
                const st = new Date(a.starts_at), sm = st.getHours() * 60 + st.getMinutes(), top = ((sm - open) / slot) * rowH, h = Math.max(rowH, (a.duration_min / slot) * rowH - 2);
                const p = P[a.patient_id]; const al = p && D().medicalAlerts(p).length;
                return `<button class="ev ${D().APPT[a.status]?.cls} ${h < 60 ? "short" : ""}" style="top:${top + 1}px;height:${h - 2}px;--c:${esc(d.color)}" data-appt-open="${a.id}" title="${esc(`${UI.time12(a.starts_at)} · ${p?.full_name || ""} · ${UI.translate(a.reason || "")}`)}">
                  <b>${al ? icon("alert", "tiny") : ""}<span class="ev-t num">${UI.time12(a.starts_at)}</span>${esc(p?.full_name || "")}</b>${h >= 60 ? `<span>${esc(UI.translate(a.reason))}</span>` : ""}</button>`; }).join("")}
              ${today && nowMin > open && nowMin < close ? `<div class="now-line" style="top:${((nowMin - open) / slot) * rowH}px"></div>` : ""}
            </div>`).join("")}
          </div></div>`
        : state.view === "week" ? `
          <div class="week">${days.map((d) => { const list = visible.filter((a) => UI.sameDay(a.starts_at, d));
            return `<div class="wk-day ${UI.sameDay(d, new Date()) ? "today" : ""}"><header data-goday="${UI.ymd(d)}"><b>${UI.dayName(d)}</b><span>${d.getDate()}</span><em>${list.length || ""}</em></header>
              ${list.map((a) => `<button class="wk-ev ${D().APPT[a.status]?.cls}" style="--c:${esc(App.profile(a.doctor_id)?.color || "#888")}" data-appt-open="${a.id}"><b>${UI.time12(a.starts_at)}</b><span>${esc(P[a.patient_id]?.full_name || "")}</span></button>`).join("")}</div>`; }).join("")}</div>`
        : `<div class="card"><div class="queue">${visible.length ? visible.map((a) => Pages.apptRow(a, P[a.patient_id], { actions: true })).join("") : UI.empty(L("ماكو مواعيد بهذا اليوم", "No appointments this day"))}</div></div>`}`;
    };
    on(m, "click", "[data-nav]", (e, b) => { const n = Number(b.dataset.nav); state.date = n === 0 ? UI.startOfDay(new Date()) : UI.addDays(state.date, n * (state.view === "week" ? 7 : 1)); render(); });
    on(m, "click", "[data-view]", (e, b) => { state.view = b.dataset.view; localStorage.setItem("ptd-cal-view", state.view); render(); });
    on(m, "click", "[data-goday]", (e, b) => { state.date = UI.startOfDay(new Date(b.dataset.goday)); state.view = "day"; render(); });
    on(m, "change", "#cal-doc", (e, s) => { state.doctor = s.value; render(); });
    on(m, "change", "#cal-date", (e, s) => { if (s.value) { state.date = UI.startOfDay(new Date(s.value + "T00:00")); render(); } });
    on(m, "change", "#cal-cxl", (e, s) => { state.showCancelled = s.checked; render(); });
    on(m, "click", "[data-new]", () => Pages.apptForm({ starts_at: (() => { const d = new Date(state.date); const n = new Date(); d.setHours(Math.max(n.getHours() + 1, 10), 0, 0, 0); return d; })(), doctor_id: state.doctor !== "all" ? state.doctor : undefined }, render));
    on(m, "click", ".dg-cell", (e, c) => {
      if (!App.can("appt.write") || !App.writable()) return;
      const t = Number(c.dataset.t), d = new Date(state.date); d.setHours(Math.floor(t / 60), t % 60, 0, 0);
      Pages.apptForm({ starts_at: d.toISOString(), doctor_id: c.closest(".dg-col").dataset.doc }, render);
    });
    Pages.wireApptActions(m, render);
    App.pageRefresh = render;
    await render().catch(UI.fail);
  });
})();
