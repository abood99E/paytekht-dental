/* Clinical session — protocol checklist, materials consumed from the doctor's stock, notes, next visit */
(function () {
  const { L, Lo, esc, icon, money, num, $, $$, on } = UI;
  const D = () => window.Domain;

  Pages.sessionFlow = async ({ appointment = null, item = null, onDone } = {}) => {
    if (!App.isDoctor) return UI.toast(L("الجلسات للأطباء فقط", "Sessions are for doctors"), "err");
    const patientId = item?.patient_id || appointment?.patient_id;
    const patient = await DB.get("patients", patientId);
    if (appointment && ["scheduled", "confirmed", "arrived"].includes(appointment.status))
      DB.update("appointments", appointment.id, { status: "in_chair" }).catch(() => {});
    if (!item && appointment?.item_id) item = await DB.get("treatment_items", appointment.item_id);
    if (!item) return chooseItem({ appointment, patient, onDone });
    return sessionForm({ appointment, item, patient, onDone });
  };

  /* --- after-care instructions (catalog POSTOP) → WhatsApp --- */
  // quiet confirmation strip for the doctor view: one optional action, gone by itself in 7s
  function doneBar(patient, proc, msg) {
    document.querySelector(".done-bar")?.remove();
    const set = proc && Object.values(window.PTD_CATALOG.POSTOP).find((g) => g.codes.includes(proc.code));
    const el = document.createElement("div"); el.className = "done-bar";
    el.innerHTML = `<span>${icon("check")}${esc(msg)}</span>${set && patient.phone ? `<button class="btn sm">${icon("whatsapp")}${L("ابعث التعليمات", "Send after-care")}</button>` : ""}`;
    document.body.appendChild(el);
    const t = setTimeout(() => el.remove(), 7000);
    el.querySelector("button")?.addEventListener("click", () => { clearTimeout(t); el.remove(); Pages.postOp(patient, proc, () => {}); });
  }
  Pages.postOp = (patient, proc, then) => {
    const set = Object.values(window.PTD_CATALOG.POSTOP).find((g) => proc && g.codes.includes(proc.code));
    if (!set || !patient) return false;
    const first = String(patient.full_name || "").split(/\s+/)[0];
    const text = `${L(`مرحباً ${first}، هاي تعليمات ما بعد ${D().procName(proc)} من ${App.clinic.name}:`, `Hi ${first}, after-care for your ${D().procName(proc)} at ${App.clinic.name}:`)}\n\n${set.lines.map((x) => "• " + Lo(x)).join("\n")}\n\n${L("نتمنالك الشفاء العاجل 💙", "Wishing you a speedy recovery 💙")}`;
    const md = UI.modal({
      title: L("تعليمات ما بعد العلاج", "After-care instructions"), size: "md",
      body: `<p class="muted sm">${L("جاهزة بلغة الواجهة الحالية — عدّل إذا تحب وابعثها للمريض.", "Ready in the current language — edit if you like and send it.")}</p>
        <textarea class="input" id="po" rows="11">${esc(text)}</textarea>`,
      foot: `<button class="btn ghost" data-close>${L("تخطي", "Skip")}</button><button class="btn" data-copy>${icon("copy")}${L("نسخ", "Copy")}</button>
        ${patient.phone ? `<a class="btn primary" data-wa target="_blank" rel="noopener">${icon("whatsapp")}${L("إرسال واتساب", "Send on WhatsApp")}</a>` : ""}`,
    });
    const upd = () => { const a = md.$("[data-wa]"); if (a) a.href = D().waLink(patient.phone, md.$("#po").value); };
    upd(); md.$("#po").addEventListener("input", upd);
    md.$("[data-copy]").addEventListener("click", async () => { try { await navigator.clipboard.writeText(md.$("#po").value); UI.toast(L("تم النسخ", "Copied")); } catch {} });
    md.$("[data-wa]")?.addEventListener("click", () => { DB.insert("messages", { patient_id: patient.id, kind: "postop", body: md.$("#po").value, status: "sent", sent_at: new Date().toISOString() }).catch(() => {}); setTimeout(md.close, 200); });
    const obs = new MutationObserver(() => { if (!document.body.contains(md.el)) { obs.disconnect(); then && setTimeout(then, 150); } });
    obs.observe(document.body, { childList: true });
    return true;
  };

  /* --- the appointment isn't linked: pick an open treatment, or add a procedure now --- */
  async function chooseItem({ appointment, patient, onDone }) {
    const [items, plans] = await Promise.all([DB.list("treatment_items", { eq: { patient_id: patient.id }, order: "created_at" }), DB.list("treatment_plans", { eq: { patient_id: patient.id } })]);
    let open = items.filter((i) => ["planned", "in_progress"].includes(i.status) && plans.find((p) => p.id === i.plan_id && p.status !== "cancelled"))
      .sort((a, b) => (b.doctor_id === App.uid) - (a.doctor_id === App.uid) || (b.status === "in_progress") - (a.status === "in_progress"));
    // the doctor is mid-way through exactly one treatment on this patient → that's today's work
    const others = open.filter((i) => !canWork(i));
    open = open.filter(canWork);
    const going = open.filter((i) => i.status === "in_progress" && i.doctor_id === App.uid);
    if (App.focus && going.length === 1) { if (appointment) DB.update("appointments", appointment.id, { item_id: going[0].id }).catch(() => {}); return sessionForm({ appointment, item: going[0], patient, onDone }); }
    const md = UI.modal({
      title: `${L("جلسة", "Session")} — ${esc(patient.full_name)}`, size: "md",
      body: `${alertHTML(patient)}
        ${open.length ? `<div class="sub-head">${L("على أي علاج تشتغل اليوم؟", "Which treatment today?")}</div>
          <div class="pick-list">${open.map((i) => `<button class="pick" data-item="${i.id}"><b>${esc(D().itemName(i))}</b><span>${D().toothLabel(i)} · ${L("الجلسة", "session")} ${i.sessions_done + 1}/${i.sessions_total} · ${esc(App.profile(i.doctor_id)?.full_name || "")}</span>${plans.find((p) => p.id === i.plan_id)?.status === "proposed" ? `<em class="pick-note">${L("الخطة بعدها ما انقبلت", "plan not accepted yet")}</em>` : ""}</button>`).join("")}</div>` : `<p class="muted">${L("المريض ما عنده علاجات مفتوحة.", "No open treatments for this patient.")}</p>`}
        ${others.length ? `<p class="muted sm">${L("علاجات عند أطباء آخرين", "With other doctors")}: ${others.map((i) => `${esc(D().itemName(i))} (${esc(App.profile(i.doctor_id)?.full_name || "")})`).join("، ")}</p>` : ""}
        <details class="new-proc" ${open.length ? "" : "open"}><summary>${icon("plus")}${L("إجراء جديد غير موجود بالخطة", "A procedure not in the plan")}</summary>
        <div class="form-grid">
          ${UI.field(L("الإجراء", "Procedure"), `<select class="input" id="np">${App.ref.procedures.filter((p) => p.is_active).map((p) => `<option value="${p.id}">${esc(D().procName(p))} — ${money(p.price)}</option>`).join("")}</select>`)}
          ${UI.field(L("السن", "Tooth"), `<input class="input ltr" id="nt" inputmode="numeric" placeholder="36">`)}
        </div>
        <button class="btn primary" data-new>${icon("play")}${L("ابدأ بهذا الإجراء", "Start with this procedure")}</button></details>`,
      foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button>`,
    });
    on(md.el, "click", "[data-item]", (e, b) => { md.close(); sessionForm({ appointment, item: open.find((i) => i.id === b.dataset.item), patient, onDone }); });
    md.$("[data-new]").addEventListener("click", async () => {
      const pr = App.proc(md.$("#np").value), tooth = pr.per_tooth && md.$("#nt").value ? Number(md.$("#nt").value) : null;
      try {
        let plan = plans.find((p) => ["accepted", "in_progress"].includes(p.status));
        if (!plan) plan = await DB.insert("treatment_plans", { patient_id: patient.id, doctor_id: App.uid, title: L("علاج", "Treatment"), status: "accepted" });
        const it = await DB.insert("treatment_items", { plan_id: plan.id, patient_id: patient.id, procedure_id: pr.id, name: pr.name_ar, tooth, price: pr.price, sessions_total: pr.sessions, doctor_id: App.uid, lab_cost: pr.lab_cost || 0 });
        if (appointment) DB.update("appointments", appointment.id, { item_id: it.id }).catch(() => {});
        md.close(); sessionForm({ appointment, item: it, patient, onDone });
      } catch (x) { UI.fail(x); }
    });
  }

  // one-tap phrases for the clinical note
  const NOTE_CHIPS = [["تحمّل المريض جيداً", "Tolerated well"], ["بدون مضاعفات", "No complications"], ["تم أخذ أشعة", "X-ray taken"], ["حشوة مؤقتة", "Temporary filling placed"],
    ["تم شرح التعليمات للمريض", "Instructions explained"], ["المريض يشتكي من ألم", "Patient reports pain"], ["يحتاج متابعة", "Needs follow-up"]];
  const alertHTML = (p) => { const a = D().medicalAlerts(p); return a.length ? `<div class="alert-box">${icon("alert")}<div><b>${L("تنبيه طبي", "Medical alert")}</b><span>${esc(a.join(" · "))}${p.medications ? " · " + esc(p.medications) : ""}</span></div></div>` : ""; };

  /* --- the session itself --- */
  const canWork = (i) => !i.doctor_id || i.doctor_id === App.uid || App.can("clinical.others");
  async function sessionForm({ appointment, item, patient, onDone }) {
    if (!canWork(item)) return UI.toast(`${L("هذا العلاج عند", "This treatment belongs to")} ${App.profile(item.doctor_id)?.full_name || L("طبيب آخر", "another doctor")}`, "err");
    const proc = App.proc(item.procedure_id);
    const sessionNo = Math.min(item.sessions_done + 1, item.sessions_total);
    const proto = proc?.protocol?.[sessionNo - 1] || proc?.protocol?.[proc.protocol.length - 1];
    const last = sessionNo >= item.sessions_total;
    const loc = App.myLocation();
    const moves = loc ? await DB.list("stock_moves", { eq: { location_id: loc.id } }) : [];
    const lv = D().stockLevels(moves);
    const prevVisits = await DB.list("visits", { eq: { item_id: item.id }, order: "-created_at" });
    let mats = (proc?.materials || []).map((m) => ({ item_id: m.item_id, qty: m.qty }));
    const s = App.clinic.settings || {};
    const next = appointment ? new Date(appointment.starts_at) : new Date(); next.setDate(next.getDate() + 7);
    const showCost = App.can("reports.all");

    const matRows = () => mats.map((m, k) => { const it = App.item(m.item_id), have = loc ? lv.at(m.item_id, loc.id) : null;
      return `<tr data-k="${k}"><td>${esc(it?.name || "?")}<div class="muted sm">${esc(it?.unit || "")}</div></td>
        <td><input class="input ltr sm qty" data-qty="${k}" type="number" step="0.01" min="0" value="${m.qty}"></td>
        <td class="num ${have !== null && have < m.qty ? "bad-t" : "muted"}">${have === null ? "—" : num(have, 2)}</td>
        ${showCost ? `<td class="num muted">${money((it?.unit_cost || 0) * m.qty)}</td>` : ""}
        <td><button type="button" class="icon-btn sm" data-mrm="${k}">${icon("x")}</button></td></tr>`; }).join("");
    const shortN = loc ? mats.filter((m) => lv.at(m.item_id, loc.id) < Number(m.qty)).length : 0;
    const costTotal = () => mats.reduce((a, m) => a + (App.item(m.item_id)?.unit_cost || 0) * Number(m.qty || 0), 0);

    const md = UI.modal({
      title: `${esc(D().itemName(item))}${item.tooth ? ` · ${L("سن", "tooth")} ${item.tooth}` : ""}`, size: "lg",
      body: `
        <div class="sess-top">
          <div>${UI.avatar(patient.full_name, patient.gender === "f" ? "#D6409F" : "#3E63DD")}<div><b>${esc(patient.full_name)}</b><span>${L("ملف", "File")} #${patient.file_no}${patient.birth_date ? ` · ${UI.age(patient.birth_date)} ${L("سنة", "y")}` : ""}</span></div></div>
          <div class="sess-n"><span>${L("الجلسة", "Session")}</span><b class="num">${sessionNo}<small>/${item.sessions_total}</small></b>${last ? UI.pill(L("الجلسة الأخيرة", "Final session"), "ok") : ""}</div>
        </div>
        ${alertHTML(patient)}
        ${prevVisits.length ? `<details class="prev"><summary>${L("الجلسات السابقة", "Previous sessions")} (${prevVisits.length})</summary>${prevVisits.map((v) => `<p><b>${L("جلسة", "S")} ${v.session_no}</b> · ${UI.dateShort(v.created_at)} · ${esc(App.profile(v.doctor_id)?.full_name || "")}${v.notes ? " — " + esc(v.notes) : ""}</p>`).join("")}</details>` : ""}
        <div class="sess-grid">
          <section>
            <div class="sub-head">${L("بروتوكول الجلسة", "Session protocol")}${proto ? `: ${esc(Lo(proto.title))}` : ""}</div>
            ${proto ? `<div class="checklist" id="steps">${proto.steps.map((st, k) => `<label class="check-row"><input type="checkbox" value="${k}" checked><span>${esc(Lo(st))}</span></label>`).join("")}</div>
              <button type="button" class="btn sm ghost" data-allsteps>${L("إلغاء تحديد الكل", "Untick all")}</button>`
              : `<p class="muted">${L("ما في بروتوكول لهذا الإجراء. تگدر تضيفه من الإعدادات ← الإجراءات.", "No protocol yet. Add one in Settings → Procedures.")}</p>`}
            <div class="sub-head">${L("ملاحظات سريرية", "Clinical notes")}</div>
            <div class="chips" id="nchips">${NOTE_CHIPS.map((c) => `<button type="button" class="chip" data-chip>${esc(L(...c))}</button>`).join("")}</div>
            <textarea class="input" id="snotes" rows="3" placeholder="${L("اكتب أو اختار من فوك…", "Type, or tap a phrase above…")}"></textarea>
          </section>
          <section>
            ${!last && App.can("appt.write") ? `<div class="sub-head">${L("الجلسة الجاية", "Next session")}</div>
              <label class="next-line"><input type="checkbox" id="book-next" checked><span>${L("احجزها", "Book it")}: <b id="next-txt">${UI.dateLong(next)} · ${UI.time12(next)}</b></span><button type="button" class="link" data-chg>${L("تغيير", "Change")}</button></label>
              <div class="form-grid hidden" id="next-f"><input class="input" type="date" id="nd" value="${UI.ymd(next)}"><input class="input" type="time" id="nt" step="300" value="${UI.hm(next)}"></div>` : ""}
            ${last && proc?.result_condition && item.tooth ? `<p class="done-line">${icon("check")}${L("آخر جلسة — عند الإنهاء يتحدث مخطط الأسنان للسن", "Final session — the chart updates tooth")} ${item.tooth}</p>` : ""}
          </section>
        </div>
        <details class="mat-box" ${shortN ? "open" : ""}>
          <summary>${icon("box")}<span>${loc ? `${L("المواد تنخصم تلقائياً حسب البروتوكول", "Materials are deducted automatically from the protocol")} (${mats.length})` : L("المواد (ما عندك مخزن طبيب)", "Materials (no doctor stock)")}</span>${shortN ? `<i class="warn-t">${icon("alert", "tiny")}${shortN} ${L("ناقصة بمخزنك", "short in your stock")}</i>` : ""}<em>${L("تعديل", "Edit")}</em></summary>
          <div>
            <div class="table-wrap"><table class="table compact mats-table"><thead><tr><th>${L("المادة", "Item")}</th><th>${L("الكمية", "Qty")}</th><th>${L("متوفر", "Have")}</th>${showCost ? `<th>${L("الكلفة", "Cost")}</th>` : ""}<th></th></tr></thead><tbody id="mrows">${matRows()}</tbody></table></div>
            <div class="add-mat"><select class="input sm" id="madd"><option value="">${L("+ إضافة مادة…", "+ Add material…")}</option>${App.ref.items.filter((i) => i.is_active).map((i) => `<option value="${i.id}">${esc(i.name)}${loc ? ` (${num(lv.at(i.id, loc.id), 2)})` : ""}</option>`).join("")}</select></div>
            ${showCost ? `<p class="muted sm">${L("كلفة مواد الجلسة", "Session materials cost")}: <b class="num" id="mcost">${money(costTotal())}</b></p>` : ""}
          </div>
        </details>`,
      foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary lg" data-done>${icon("check")}${last ? L("إنهاء العلاج", "Complete treatment") : L("إنهاء الجلسة", "Complete session")}</button>`,
    });
    const refresh = () => { md.$("#mrows").innerHTML = matRows(); const c = md.$("#mcost"); if (c) c.textContent = money(costTotal()); };
    on(md.el, "input", "[data-qty]", (e, i) => { mats[Number(i.dataset.qty)].qty = Number(i.value) || 0; const c = md.$("#mcost"); if (c) c.textContent = money(costTotal()); });
    on(md.el, "click", "[data-mrm]", (e, b) => { mats.splice(Number(b.dataset.mrm), 1); refresh(); });
    md.$("#madd").addEventListener("change", (e) => { if (!e.target.value) return; const ex = mats.find((m) => m.item_id === e.target.value); if (ex) ex.qty += 1; else mats.push({ item_id: e.target.value, qty: 1 }); e.target.value = ""; refresh(); });
    md.$("[data-allsteps]")?.addEventListener("click", (e) => { const boxes = $$("#steps input", md.el); const all = boxes.every((b) => b.checked); boxes.forEach((b) => (b.checked = !all)); e.target.textContent = all ? L("تحديد الكل", "Tick all") : L("إلغاء تحديد الكل", "Untick all"); });
    on(md.el, "click", "[data-chip]", (e, b) => { const t = md.$("#snotes"); t.value = (t.value.trim() ? t.value.trim() + "، " : "") + b.textContent; b.classList.add("on"); });
    md.$("[data-chg]")?.addEventListener("click", (e) => { e.preventDefault(); md.$("#next-f").classList.toggle("hidden"); });
    const nextTxt = () => { const d = new Date(`${md.$("#nd").value}T${md.$("#nt").value}`); if (!isNaN(d)) md.$("#next-txt").textContent = `${UI.dateLong(d)} · ${UI.time12(d)}`; };
    md.$("#nd")?.addEventListener("change", nextTxt); md.$("#nt")?.addEventListener("change", nextTxt);
    md.$("[data-done]").addEventListener("click", async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      const stepsDone = $$("#steps input:checked", md.el).map((b) => Number(b.value));
      const short = loc ? mats.filter((m) => Number(m.qty) > 0 && lv.at(m.item_id, loc.id) < Number(m.qty)) : [];
      if (short.length && !App.focus && !(await UI.confirm(L(`هذه المواد غير كافية بمخزنك:\n${short.map((m) => `• ${App.item(m.item_id)?.name} (متوفر ${num(lv.at(m.item_id, loc.id), 2)})`).join("\n")}\n\nتكمل؟ الرصيد يصير سالب — بلّغ المساعد يحوّل لك.`, `Not enough in your stock:\n${short.map((m) => `• ${App.item(m.item_id)?.name} (have ${num(lv.at(m.item_id, loc.id), 2)})`).join("\n")}\n\nContinue? Your balance goes negative — ask the assistant to transfer more.`)))) { btn.disabled = false; return; }
      if (proto && !App.focus && stepsDone.length < proto.steps.length && !(await UI.confirm(L(`أكملت ${stepsDone.length} من ${proto.steps.length} خطوات. تنهي الجلسة؟`, `Completed ${stepsDone.length} of ${proto.steps.length} steps. Finish anyway?`)))) { btn.disabled = false; return; }
      try {
        const r = await D().completeSession({ item, appointment, doctorId: App.uid, stepsDone, notes: md.$("#snotes").value.trim(), materials: mats });
        if (!last && md.$("#book-next")?.checked) {
          const when = new Date(`${md.$("#nd").value}T${md.$("#nt").value}`);
          await DB.insert("appointments", { patient_id: patient.id, doctor_id: App.uid, chair_id: appointment?.chair_id || null, starts_at: when.toISOString(),
            duration_min: proc?.duration_min || 30, item_id: item.id, reason: `${item.name} (${L("جلسة", "session")} ${sessionNo + 1}/${item.sessions_total})` });
        }
        md.close();
        if (!App.focus) UI.toast(r.done ? L("تم إنهاء العلاج وتحديث مخطط الأسنان", "Treatment complete — chart updated") : L(`تم تسجيل الجلسة ${sessionNo}`, `Session ${sessionNo} recorded`));
        const pay = () => { if (r.done && App.can("payment.write")) Pages.paymentForm({ patient_id: patient.id }, onDone); };   // nudge: what this patient still owes
        // after-care for this procedure, ready to send on WhatsApp in one tap
        // implants: issue the Implant Passport (brand, size, LOT) right after the surgery session
        const needPassport = proc?.code === "IMPLANT" && sessionNo === 1 && Pages.implantForm && !(await DB.list("implant_records", { eq: { item_id: item.id } }).catch(() => [])).length;
        const next = needPassport ? () => Pages.implantForm(patient, item, () => {}) : pay;
        if (App.focus) {
          // doctor view: nothing pops up. Payment is the reception's job; after-care is an optional tap on a bar that fades away.
          if (needPassport) Pages.implantForm(patient, item, () => {});
          else doneBar(patient, proc, r.done ? L("خلص العلاج", "Treatment complete") : L(`انحفظت الجلسة ${sessionNo}`, `Session ${sessionNo} saved`));
        } else if (!Pages.postOp(patient, proc, next)) setTimeout(next, 300);
        onDone && onDone();
      } catch (x) { btn.disabled = false; UI.fail(x); }
    });
  }
})();
