/* Dashboard — adapts to role: owner/accountant see money, secretary the queue, doctor their chair, assistant stock & labs */
(function () {
  const { L, esc, icon, money, num, $, on, route, go } = UI;
  const D = () => window.Domain;

  route("/dashboard", async () => {
    if (App.focus && Pages.doctorToday) { const fm = App.mount(UI.skeleton(4)); return Pages.doctorToday(fm); }
    const m = App.mount(App.header(L("الرئيسية", "Dashboard"), UI.dateLong(new Date())) + UI.skeleton(6));
    const load = async () => {
      const today0 = UI.startOfDay(new Date()), tomorrow0 = UI.addDays(today0, 1), month0 = UI.addDays(today0, -29);
      const canMoney = App.can("billing.view"), canAll = App.can("reports.all"), canStock = App.can("inventory.view"), canLabs = App.can("labs.view");
      const [appts, tomorrowAppts, patients, payToday, payMonth, expMonth, itemsMonth, moves, labs] = await Promise.all([
        DB.list("appointments", { gte: { starts_at: today0.toISOString() }, lt: { starts_at: tomorrow0.toISOString() }, order: "starts_at" }),
        DB.list("appointments", { gte: { starts_at: tomorrow0.toISOString() }, lt: { starts_at: UI.addDays(tomorrow0, 1).toISOString() }, order: "starts_at" }),
        DB.list("patients", {}),
        canMoney ? DB.list("payments", { gte: { paid_at: today0.toISOString() } }) : [],
        canAll ? DB.list("payments", { gte: { paid_at: month0.toISOString() } }) : [],
        canAll ? DB.list("expenses", { gte: { spent_on: UI.ymd(month0) } }) : [],
        App.isDoctor || canAll ? DB.list("treatment_items", { gte: { completed_at: month0.toISOString() } }) : [],
        canStock ? DB.list("stock_moves", {}) : [],
        canLabs ? DB.list("lab_orders", { in: { status: ["sent", "received"] }, order: "due_at" }) : [],
      ]);
      const P = Object.fromEntries(patients.map((p) => [p.id, p]));
      const npCard = Pages.nextPatientCard ? await Pages.nextPatientCard().catch(() => "") : "";
      const rrTile = Pages.radarTile ? await Pages.radarTile().catch(() => "") : "";
      const mine = App.isDoctor && !App.can("appt.all");
      const shown = mine ? appts.filter((a) => a.doctor_id === App.uid) : appts;
      const live = shown.filter((a) => !["cancelled"].includes(a.status));
      const waiting = live.filter((a) => a.status === "arrived"), inChair = live.filter((a) => a.status === "in_chair");
      const doneN = live.filter((a) => a.status === "done").length;
      const collectedToday = payToday.reduce((s, p) => s + Number(p.amount), 0);

      // ---------- KPIs
      const kpis = [];
      kpis.push([L("مواعيد اليوم", "Today's appointments"), num(live.length), `${doneN} ${L("انتهى", "done")} · ${waiting.length} ${L("بالانتظار", "waiting")}`, "calendar", "/calendar"]);
      if (canMoney) kpis.push([L("المقبوض اليوم", "Collected today"), money(collectedToday), `${payToday.length} ${L("دفعة", "payments")}`, "wallet", ""]);
      if (canAll) {
        const coll = payMonth.reduce((s, p) => s + Number(p.amount), 0), exp = expMonth.reduce((s, e) => s + Number(e.amount), 0);
        kpis.push([L("الصافي — آخر 30 يوم", "Net — last 30 days"), money(coll - exp), `${L("مقبوض", "in")} ${money(coll)} · ${L("مصاريف", "out")} ${money(exp)}`, "chart", "/reports", coll - exp < 0 ? "bad" : "good"]);
      }
      if (App.isDoctor) {
        const prod = itemsMonth.filter((i) => i.doctor_id === App.uid).reduce((s, i) => s + Number(i.price), 0);
        kpis.push([L("إنتاجي — آخر 30 يوم", "My production — 30 days"), money(prod), `${itemsMonth.filter((i) => i.doctor_id === App.uid).length} ${L("إجراء منجز", "procedures done")}`, "tooth", "/reports"]);
      }
      let low = [];
      if (canStock) {
        const lv = D().stockLevels(moves);
        low = App.ref.items.filter((i) => i.is_active && lv.total(i.id) <= Number(i.min_qty));
        if (kpis.length < 4) kpis.push([L("مواد قاربت تنفد", "Low stock items"), num(low.length), low.length ? low.slice(0, 2).map((i) => i.name).join("، ") : L("المخزون بخير", "Stock is fine"), "box", "/inventory?f=low", low.length ? "warn" : ""]);
      }
      if (canLabs) {
        const due = labs.filter((l) => l.status === "received" || (l.due_at && l.due_at <= UI.ymd(new Date())));
        if (kpis.length < 4) kpis.push([L("طلبات المختبر", "Lab orders"), num(labs.length), `${due.length} ${L("جاهزة أو مستحقة", "ready or due")}`, "flask", "/labs"]);
      }

      const tomorrowUnconf = tomorrowAppts.filter((a) => a.status === "scheduled" && (!mine || a.doctor_id === App.uid));
      m.innerHTML = App.header(
        L(`أهلاً ${esc(App.me.profile.full_name.split(" ").slice(0, 2).join(" "))}`, `Welcome, ${esc(App.me.profile.full_name.split(" ").slice(0, 2).join(" "))}`),
        `${UI.dateLong(new Date())} · ${esc(App.clinic.name)}`) + `
        ${npCard}
        <div class="kpis">${kpis.map(([t, v, s, ic, href, tone]) => `<${href ? `a href="#${href}"` : "div"} class="kpi ${tone || ""}"><div class="kpi-ic">${icon(ic)}</div><div><span>${t}</span><b class="num">${v}</b><small>${esc(s)}</small></div></${href ? "a" : "div"}>`).join("")}</div>
        ${rrTile}
        <div class="dash-grid">
          <section class="card span2">
            <header class="card-head"><h2>${mine ? L("مواعيدي اليوم", "My day") : L("طابور اليوم", "Today's queue")}</h2><a class="link" href="#/calendar">${L("الجدول الكامل", "Full schedule")} ${icon(UI.lang === "en" ? "chevR" : "chevL")}</a></header>
            ${waiting.length || inChair.length ? `<div class="now-strip">
              ${inChair.map((a) => `<div class="now chair">${icon("tooth")}<b>${esc(P[a.patient_id]?.full_name || "")}</b><span>${L("على الكرسي", "In chair")} · ${esc(App.profile(a.doctor_id)?.full_name || "")}</span></div>`).join("")}
              ${waiting.map((a) => `<div class="now wait">${icon("clock")}<b>${esc(P[a.patient_id]?.full_name || "")}</b><span>${L("بالانتظار", "Waiting")} · ${UI.time12(a.starts_at)}</span></div>`).join("")}</div>` : ""}
            <div class="queue">${live.length ? live.map((a) => Pages.apptRow(a, P[a.patient_id], { actions: true })).join("") : UI.empty(L("ماكو مواعيد اليوم", "No appointments today"), "", App.can("appt.write") ? `<button class="btn" data-new-appt>${icon("plus")}${L("حجز موعد", "Book")}</button>` : "")}</div>
          </section>
          <div class="dash-col">
            ${tomorrowUnconf.length && App.can("appt.write") ? `<section class="card">
              <header class="card-head"><h2>${L("تذكير مواعيد الغد", "Remind tomorrow")}</h2><span class="pill warn">${tomorrowUnconf.length}</span></header>
              <p class="muted sm">${L("مواعيد غير مؤكدة. أرسل تذكير واتساب بكبسة.", "Unconfirmed. Send a WhatsApp reminder in one tap.")}</p>
              <div class="mini-list">${tomorrowUnconf.slice(0, 8).map((a) => { const p = P[a.patient_id]; return p ? `<div class="mini-row"><div><b>${esc(p.full_name)}</b><span>${UI.time12(a.starts_at)} · ${esc(App.profile(a.doctor_id)?.full_name || "")}</span></div>
                <a class="icon-btn wa" target="_blank" rel="noopener" href="${D().waLink(p.phone, D().reminderText(a, p, App.profile(a.doctor_id)))}" title="WhatsApp">${icon("whatsapp")}</a>
                <button class="icon-btn" data-confirm="${a.id}" title="${L("تأكيد", "Confirm")}">${icon("check")}</button></div>` : ""; }).join("")}</div>
            </section>` : ""}
            ${low.length ? `<section class="card"><header class="card-head"><h2>${L("نواقص المخزن", "Low stock")}</h2><a class="link" href="#/inventory?f=low">${L("المخزن", "Inventory")}</a></header>
              <div class="mini-list">${low.slice(0, 6).map((i) => `<div class="mini-row"><div><b>${esc(i.name)}</b><span>${L("الحد الأدنى", "Min")} ${num(i.min_qty)} ${esc(i.unit)}</span></div></div>`).join("")}</div>
              <p class="muted sm">${L("تقدر تطلبها من بايتخت.", "Reorder from Paytekht.")}</p></section>` : ""}
            ${canLabs && labs.length ? `<section class="card"><header class="card-head"><h2>${L("المختبر", "Lab")}</h2><a class="link" href="#/labs">${L("الكل", "All")}</a></header>
              <div class="mini-list">${labs.slice(0, 5).map((l) => `<div class="mini-row"><div><b>${esc(P[l.patient_id]?.full_name || "")}</b><span>${esc(UI.translate(l.work))} · ${l.due_at ? UI.dateShort(l.due_at) : ""}</span></div>${D().statusPill(D().LAB, l.status)}</div>`).join("")}</div></section>` : ""}
            ${canMoney && payToday.length ? `<section class="card"><header class="card-head"><h2>${L("دفعات اليوم", "Today's payments")}</h2><b class="num">${money(collectedToday)}</b></header>
              <div class="mini-list">${payToday.slice(-6).reverse().map((p) => `<a class="mini-row" href="#/patients/${p.patient_id}/billing"><div><b>${esc(P[p.patient_id]?.full_name || "")}</b><span>${UI.time12(p.paid_at)} · ${D().label(D().METHOD, p.method)}</span></div><b class="num">${money(p.amount)}</b></a>`).join("")}</div></section>` : ""}
          </div>
        </div>`;
    };
    on(m, "click", "[data-new-appt]", () => Pages.apptForm({}));
    on(m, "click", "[data-confirm]", async (e, b) => { try { await DB.update("appointments", b.dataset.confirm, { status: "confirmed" }); UI.toast(L("تم التأكيد", "Confirmed")); load(); } catch (x) { UI.fail(x); } });
    Pages.wireApptActions(m, load);
    Pages.wireNextPatient && Pages.wireNextPatient(m, load);
    App.pageRefresh = load;
    await load().catch(UI.fail);
  });
})();
