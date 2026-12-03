/* Lab orders + Expenses */
(function () {
  const { L, Lo, esc, icon, money, num, $, $$, on, route } = UI;
  const D = () => window.Domain;
  const CAT = window.PTD_CATALOG;

  /* ======================= LAB ======================= */
  Pages.labTable = (labs, { patient = true, P = {} } = {}) => `<div class="table-wrap"><table class="table compact">
    <thead><tr>${patient ? `<th>${L("المريض", "Patient")}</th>` : ""}<th>${L("العمل", "Work")}</th><th>${L("المختبر", "Lab")}</th><th>${L("الطبيب", "Doctor")}</th><th>${L("أُرسل", "Sent")}</th><th>${L("موعد التسليم", "Due")}</th>${App.can("reports.all") ? `<th class="end">${L("الكلفة", "Cost")}</th>` : ""}<th>${L("الحالة", "Status")}</th><th></th></tr></thead>
    <tbody>${labs.map((l) => { const late = l.status === "sent" && l.due_at && l.due_at < UI.ymd(new Date());
      return `<tr class="${late ? "row-warn" : ""}">${patient ? `<td><a href="#/patients/${l.patient_id}/lab"><b>${esc(P[l.patient_id]?.full_name || "")}</b></a></td>` : ""}
      <td><b>${esc(UI.translate(l.work))}</b>${l.shade ? ` <span class="muted">· ${L("لون", "shade")} ${esc(l.shade)}</span>` : ""}${l.notes ? `<div class="muted sm">${esc(l.notes)}</div>` : ""}</td>
      <td>${esc(l.lab_name)}</td><td>${esc(App.profile(l.doctor_id)?.full_name || "")}</td><td>${UI.dateShort(l.sent_at)}</td>
      <td class="${late ? "bad-t" : ""}">${l.due_at ? UI.dateShort(l.due_at) : "—"}${late ? ` ${icon("alert", "tiny")}` : ""}</td>
      ${App.can("reports.all") ? `<td class="end num">${money(l.cost)}</td>` : ""}
      <td>${App.can("labs.write") && App.writable() ? `<select class="input sm" data-lab-st="${l.id}">${UI.options(Object.keys(D().LAB).map((k) => [k, D().label(D().LAB, k)]), l.status)}</select>` : D().statusPill(D().LAB, l.status)}</td>
      <td>${App.can("labs.write") && App.writable() ? `<button class="icon-btn sm" data-lab-edit="${l.id}">${icon("edit")}</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div>`;

  Pages.labForm = async (l = {}, after) => {
    const editing = !!l.id;
    const patients = await DB.list("patients", { order: "full_name" });
    const items = l.patient_id ? (await DB.list("treatment_items", { eq: { patient_id: l.patient_id } })).filter((i) => i.status !== "cancelled") : [];
    const labsUsed = [...new Set((await DB.list("lab_orders", {})).map((x) => x.lab_name))];
    const md = UI.modal({ title: editing ? L("تعديل طلب المختبر", "Edit lab order") : L("طلب مختبر جديد", "New lab order"), size: "md",
      body: `<form id="lf" class="form-grid">
        ${UI.field(L("المريض", "Patient"), `<select class="input" name="patient_id" ${l.patient_id ? "disabled" : ""}>${UI.options(patients.map((p) => [p.id, `${p.full_name} (#${p.file_no})`]), l.patient_id)}</select>`, "full")}
        ${items.length ? UI.field(L("مرتبط بعلاج", "Linked treatment"), `<select class="input" name="item_id"><option value="">—</option>${UI.options(items.map((i) => [i.id, D().itemName(i) + (i.tooth ? " · " + i.tooth : "")]), l.item_id)}</select>`, "full") : ""}
        ${UI.field(L("العمل المطلوب", "Work"), `<input class="input" name="work" value="${esc(l.work || "")}" placeholder="${L("تاج زيركون سن 36", "Zirconia crown #36")}" required>`, "full")}
        ${UI.field(L("المختبر", "Lab"), `<input class="input" name="lab_name" value="${esc(l.lab_name || labsUsed[0] || "")}" list="labl"><datalist id="labl">${labsUsed.map((x) => `<option>${esc(x)}</option>`).join("")}</datalist>`)}
        ${UI.field(L("اللون", "Shade"), `<input class="input ltr" name="shade" value="${esc(l.shade || "")}" placeholder="A2">`)}
        ${UI.field(L("الطبيب", "Doctor"), `<select class="input" name="doctor_id">${UI.options(App.doctors().map((d) => [d.id, d.full_name]), l.doctor_id || (App.isDoctor ? App.uid : App.doctors()[0]?.id))}</select>`)}
        ${UI.field(L("الكلفة", "Cost"), `<input class="input ltr" name="cost" inputmode="numeric" value="${l.cost ?? (l.item_id ? items.find((i) => i.id === l.item_id)?.lab_cost : "") ?? ""}">`)}
        ${UI.field(L("تاريخ الإرسال", "Sent"), `<input class="input" type="date" name="sent_at" value="${l.sent_at || UI.ymd(new Date())}">`)}
        ${UI.field(L("موعد التسليم", "Due"), `<input class="input" type="date" name="due_at" value="${l.due_at || UI.ymd(UI.addDays(new Date(), 7))}">`)}
        ${UI.field(L("ملاحظات", "Notes"), `<input class="input" name="notes" value="${esc(l.notes || "")}">`, "full")}
        ${!editing && App.can("expenses.all") ? `<label class="chk full"><input type="checkbox" name="as_expense" checked> ${L("سجّل الكلفة كمصروف مختبر", "Record the cost as a lab expense")}</label>` : ""}
      </form>`,
      foot: `${editing && App.role !== "secretary" ? `<button class="btn danger" data-del>${icon("trash")}</button>` : ""}<span class="grow"></span><button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${L("حفظ", "Save")}</button>` });
    md.$("[data-save]").addEventListener("click", async () => {
      const v = UI.formData(md.$("#lf"));
      if (!v.work || !v.lab_name) return UI.toast(L("اكتب العمل واسم المختبر", "Work and lab name are required"), "err");
      const row = { patient_id: l.patient_id || v.patient_id, item_id: v.item_id || null, work: v.work, lab_name: v.lab_name, shade: v.shade, doctor_id: v.doctor_id, cost: Number(v.cost) || 0, sent_at: v.sent_at, due_at: v.due_at || null, notes: v.notes };
      try {
        editing ? await DB.update("lab_orders", l.id, row) : await DB.insert("lab_orders", row);
        if (!editing && v.as_expense && row.cost) await DB.insert("expenses", { category: "lab", amount: row.cost, spent_on: row.sent_at, note: `${row.lab_name} — ${row.work}`, doctor_id: row.doctor_id });
        md.close(); UI.toast(L("تم الحفظ", "Saved")); after && after();
      } catch (x) { UI.fail(x); }
    });
    md.$("[data-del]")?.addEventListener("click", async () => { if (!(await UI.confirm(L("حذف الطلب؟", "Delete this order?"), { danger: true }))) return; try { await DB.remove("lab_orders", l.id); md.close(); after && after(); } catch (x) { UI.fail(x); } });
  };

  route("/labs", async () => {
    if (!App.guard("labs.view")) return;
    const st = { f: "open" };
    const m = App.mount(App.header(L("طلبات المختبر", "Lab orders")) + UI.skeleton(6));
    const load = async () => {
      const [labs, patients] = await Promise.all([DB.list("lab_orders", { order: "-sent_at" }), DB.list("patients", {})]);
      const P = Object.fromEntries(patients.map((p) => [p.id, p]));
      const today = UI.ymd(new Date());
      const list = labs.filter((l) => st.f === "all" || (st.f === "open" ? ["sent", "received", "remake"].includes(l.status) : st.f === "late" ? l.status === "sent" && l.due_at && l.due_at < today : l.status === st.f));
      const c = (f) => labs.filter(f).length;
      m.innerHTML = App.header(L("طلبات المختبر", "Lab orders"), `${c((l) => l.status === "sent")} ${L("بالمختبر", "at lab")} · ${c((l) => l.status === "received")} ${L("جاهزة للتسليم", "ready")}`,
        App.can("labs.write") && App.writable() ? `<button class="btn primary" data-new>${icon("plus")}${L("طلب جديد", "New order")}</button>` : "") + `
        <div class="toolbar"><div class="seg">${[["open", L("المفتوحة", "Open")], ["late", L("متأخرة", "Late")], ["received", L("وصلت", "Received")], ["delivered", L("سُلّمت", "Delivered")], ["all", L("الكل", "All")]].map(([k, l]) => `<button data-f="${k}" class="${st.f === k ? "on" : ""}">${l} <span class="muted">${k === "all" ? labs.length : k === "open" ? c((x) => ["sent", "received", "remake"].includes(x.status)) : k === "late" ? c((x) => x.status === "sent" && x.due_at && x.due_at < today) : c((x) => x.status === k)}</span></button>`).join("")}</div></div>
        <div class="card flush">${list.length ? Pages.labTable(list, { P }) : UI.empty(L("ماكو طلبات", "No orders"))}</div>`;
    };
    on(m, "click", "[data-f]", (e, b) => { st.f = b.dataset.f; load(); });
    on(m, "click", "[data-new]", async () => { const ps = await DB.list("patients", { order: "full_name" }); Pages.labForm({ patient_id: undefined }, load); });
    on(m, "change", "[data-lab-st]", async (e, s) => { try { await DB.update("lab_orders", s.dataset.labSt, { status: s.value }); UI.toast(L("تم التحديث", "Updated")); load(); } catch (x) { UI.fail(x); } });
    on(m, "click", "[data-lab-edit]", async (e, b) => Pages.labForm(await DB.get("lab_orders", b.dataset.labEdit), load));
    App.pageRefresh = load;
    await load().catch(UI.fail);
  });
  // lab events inside patient pages
  document.addEventListener("change", async (e) => {
    const s = e.target.closest("#tab-body [data-lab-st]"); if (!s) return;
    try { await DB.update("lab_orders", s.dataset.labSt, { status: s.value }); UI.toast(L("تم التحديث", "Updated")); } catch (x) { UI.fail(x); }
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("#tab-body [data-lab-edit]"); if (!b) return;
    Pages.labForm(await DB.get("lab_orders", b.dataset.labEdit), () => App.pageRefresh && App.pageRefresh());
  });

  /* ======================= EXPENSES ======================= */
  route("/expenses", async () => {
    if (!App.guard("expenses.view")) return;
    const now = new Date();
    const st = { month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`, cat: "all" };
    const m = App.mount(App.header(L("المصاريف", "Expenses")) + UI.skeleton(6));
    const load = async () => {
      const [y, mo] = st.month.split("-").map(Number);
      const from = `${st.month}-01`, to = UI.ymd(new Date(y, mo, 1));
      const all = App.can("expenses.all") ? await DB.list("expenses", { gte: { spent_on: from }, lt: { spent_on: to }, order: "-spent_on" }) : [];
      const list = all.filter((x) => st.cat === "all" || x.category === st.cat);
      const byCat = Object.entries(all.reduce((m, x) => ((m[x.category] = (m[x.category] || 0) + Number(x.amount)), m), {})).sort((a, b) => b[1] - a[1]);
      const total = all.reduce((a, x) => a + Number(x.amount), 0);
      const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, `${UI.monthName(d.getMonth())} ${d.getFullYear()}`]; });
      m.innerHTML = App.header(L("المصاريف", "Expenses"), App.can("expenses.all") ? `${L("مجموع الشهر", "Month total")}: <b class="num">${money(total)}</b>` : "",
        App.writable() ? `<button class="btn primary" data-new>${icon("plus")}${L("مصروف جديد", "New expense")}</button>` : "") + (App.can("expenses.all") ? `
        <div class="toolbar"><select class="input sm" id="em">${UI.options(months, st.month)}</select>
          <div class="seg"><button data-c="all" class="${st.cat === "all" ? "on" : ""}">${L("الكل", "All")}</button>${byCat.map(([k]) => `<button data-c="${k}" class="${st.cat === k ? "on" : ""}">${esc(Lo(CAT.EXPENSE_CATEGORIES[k]) || k)}</button>`).join("")}</div></div>
        <div class="grid-2 wide-left">
          <div class="card flush"><div class="table-wrap"><table class="table">
            <thead><tr><th>${L("التاريخ", "Date")}</th><th>${L("البند", "Category")}</th><th>${L("التفاصيل", "Details")}</th><th>${L("سجّله", "By")}</th><th class="end">${L("المبلغ", "Amount")}</th><th></th></tr></thead>
            <tbody>${list.map((x) => `<tr><td class="nowrap">${UI.dateShort(x.spent_on)}</td><td>${UI.pill(Lo(CAT.EXPENSE_CATEGORIES[x.category]) || x.category)}</td><td>${esc(x.note)}${x.doctor_id ? ` <span class="muted">· ${esc(App.profile(x.doctor_id)?.full_name || "")}</span>` : ""}</td><td class="muted">${esc(App.profile(x.by_user)?.full_name || "")}</td>
              <td class="end num">${money(x.amount)}</td><td class="end nowrap">${App.writable() ? `<button class="icon-btn sm" data-edit="${x.id}">${icon("edit")}</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="6">${UI.empty(L("ماكو مصاريف بهذا الشهر", "No expenses this month"))}</td></tr>`}</tbody></table></div></div>
          <section class="card"><header class="card-head"><h2>${L("حسب البند", "By category")}</h2></header>
            <div class="bars">${byCat.map(([k, v]) => `<div class="hbar"><span>${esc(Lo(CAT.EXPENSE_CATEGORIES[k]) || k)}</span><div><i style="width:${(v / (byCat[0]?.[1] || 1)) * 100}%"></i></div><b class="num">${money(v)}</b></div>`).join("") || `<p class="muted">—</p>`}</div></section>
        </div>` : `<div class="card">${UI.empty(L("تگدر تسجل المصاريف من هنا", "You can record expenses here"), L("قائمة المصاريف تظهر لمدير العيادة والمحاسب فقط.", "The expense list is visible to the owner and accountant only."), `<button class="btn primary" data-new>${icon("plus")}${L("مصروف جديد", "New expense")}</button>`)}</div>`);
      S = all;
    };
    let S = [];
    on(m, "change", "#em", (e, s) => { st.month = s.value; load(); });
    on(m, "click", "[data-c]", (e, b) => { st.cat = b.dataset.c; load(); });
    on(m, "click", "[data-new]", () => expenseForm({}, load));
    on(m, "click", "[data-edit]", (e, b) => expenseForm(S.find((x) => x.id === b.dataset.edit), load));
    App.pageRefresh = load;
    await load().catch(UI.fail);
  });

  function expenseForm(x = {}, after) {
    const editing = !!x.id;
    const md = UI.modal({ title: editing ? L("تعديل مصروف", "Edit expense") : L("مصروف جديد", "New expense"), size: "sm",
      body: `<form id="ef" class="form-grid one">
        ${UI.field(L("البند", "Category"), `<select class="input" name="category">${UI.options(Object.entries(CAT.EXPENSE_CATEGORIES).map(([k, v]) => [k, Lo(v)]), x.category || "other")}</select>`)}
        ${UI.field(L("المبلغ", "Amount"), `<input class="input ltr lg" name="amount" inputmode="numeric" value="${x.amount || ""}" required autofocus>`)}
        ${UI.field(L("التاريخ", "Date"), `<input class="input" type="date" name="spent_on" value="${x.spent_on || UI.ymd(new Date())}">`)}
        ${UI.field(L("التفاصيل", "Details"), `<input class="input" name="note" value="${esc(x.note || "")}">`)}
        ${UI.field(L("خاص بطبيب (اختياري)", "For a doctor (optional)"), `<select class="input" name="doctor_id"><option value="">—</option>${UI.options(App.doctors().map((d) => [d.id, d.full_name]), x.doctor_id)}</select>`)}
      </form>`,
      foot: `${editing && App.can("expenses.all") ? `<button class="btn danger" data-del>${icon("trash")}</button>` : ""}<span class="grow"></span><button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${L("حفظ", "Save")}</button>` });
    md.$("[data-save]").addEventListener("click", async () => {
      const v = UI.formData(md.$("#ef")), amount = Number(String(v.amount).replace(/[,\s]/g, ""));
      if (!amount || amount <= 0) return UI.toast(L("أدخل المبلغ", "Enter the amount"), "err");
      const row = { category: v.category, amount, spent_on: v.spent_on, note: v.note, doctor_id: v.doctor_id || null };
      try { editing ? await DB.update("expenses", x.id, row) : await DB.insert("expenses", row); md.close(); UI.toast(L("تم تسجيل المصروف", "Expense recorded")); after(); } catch (e) { UI.fail(e); }
    });
    md.$("[data-del]")?.addEventListener("click", async () => { if (!(await UI.confirm(L("حذف المصروف؟", "Delete this expense?"), { danger: true }))) return; try { await DB.remove("expenses", x.id); md.close(); after(); } catch (e) { UI.fail(e); } });
  }
})();
