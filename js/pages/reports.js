/* Reports & profit — P&L (cash + accrual), doctors, procedures, patient profitability, receivables */
(function () {
  const { L, Lo, esc, icon, money, num, $, on, route } = UI;
  const D = () => window.Domain;
  const CAT = window.PTD_CATALOG;

  const presets = () => {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth();
    return {
      month: [new Date(y, m, 1), new Date(y, m + 1, 1), L("هذا الشهر", "This month")],
      last: [new Date(y, m - 1, 1), new Date(y, m, 1), L("الشهر الماضي", "Last month")],
      q: [new Date(y, m - 2, 1), new Date(y, m + 1, 1), L("آخر 3 أشهر", "Last 3 months")],
      year: [new Date(y, 0, 1), new Date(y + 1, 0, 1), L("هذه السنة", "This year")],
    };
  };

  route("/reports", async (_, q) => {
    if (!App.guard("reports.view")) return;
    const full = App.can("reports.all");
    const st = { preset: q.p || "month", tab: q.tab || (full ? "pnl" : "doctors"), from: null, to: null, sort: "margin" };
    const m = App.mount(App.header(L("التقارير والأرباح", "Reports & profit")) + UI.skeleton(8));
    let R;

    const load = async () => {
      const pr = presets()[st.preset] || [new Date(st.from), UI.addDays(new Date(st.to), 1)];
      const [from, to] = pr; const fI = from.toISOString(), tI = to.toISOString();
      const [items, visits, payments, expenses, labs, patients, plans, allItems, allPays, appts] = await Promise.all([
        DB.list("treatment_items", { gte: { completed_at: fI }, lt: { completed_at: tI } }),
        DB.list("visits", { gte: { created_at: fI }, lt: { created_at: tI } }),
        full ? DB.list("payments", { gte: { paid_at: fI }, lt: { paid_at: tI } }) : [],
        full ? DB.list("expenses", { gte: { spent_on: UI.ymd(from) }, lt: { spent_on: UI.ymd(to) } }) : [],
        DB.list("lab_orders", { gte: { sent_at: UI.ymd(from) }, lt: { sent_at: UI.ymd(to) } }),
        DB.list("patients", {}), full ? DB.list("treatment_plans", {}) : [], full ? DB.list("treatment_items", {}) : [], full ? DB.list("payments", {}) : [],
        DB.list("appointments", { gte: { starts_at: fI }, lt: { starts_at: tI } }),
      ]);
      const mine = (x) => full || x.doctor_id === App.uid;
      R = { from, to, items: items.filter(mine), visits: visits.filter(mine), payments, expenses, labs: labs.filter(mine), patients, plans, allItems, allPays, appts: appts.filter(mine) };
      render();
    };

    function compute() {
      const { items, visits, payments, expenses, labs } = R;
      const production = items.reduce((a, i) => a + Number(i.price), 0);
      const materials = visits.reduce((a, v) => a + Number(v.materials_cost), 0);
      const labCost = items.reduce((a, i) => a + Number(i.lab_cost || 0), 0);
      const collections = payments.reduce((a, p) => a + Number(p.amount), 0);
      const expByCat = expenses.reduce((m, e) => ((m[e.category] = (m[e.category] || 0) + Number(e.amount)), m), {});
      const expTotal = Object.values(expByCat).reduce((a, b) => a + b, 0);
      // doctors
      const docs = {};
      for (const d of App.doctors()) docs[d.id] = { d, production: 0, count: 0, materials: 0, lab: 0, sessions: 0, patients: new Set() };
      for (const i of items) { const x = docs[i.doctor_id]; if (!x) continue; x.production += Number(i.price); x.count++; x.lab += Number(i.lab_cost || 0); x.patients.add(i.patient_id); }
      for (const v of visits) { const x = docs[v.doctor_id]; if (!x) continue; x.materials += Number(v.materials_cost); x.sessions++; }
      for (const x of Object.values(docs)) { x.commission = Math.round(((x.production - x.lab) * Number(x.d.commission_pct || 0)) / 100); x.net = x.production - x.materials - x.lab - x.commission; }
      const commissions = Object.values(docs).reduce((a, x) => a + x.commission, 0);
      // fixed overhead = expenses that aren't materials/lab (those are already counted per case)
      const overhead = Object.entries(expByCat).filter(([k]) => !["materials", "lab"].includes(k)).reduce((a, [, v]) => a + v, 0);
      // procedures
      const procs = {};
      for (const i of items) { const k = i.procedure_id || i.name; (procs[k] ||= { name: D().itemName(i), count: 0, revenue: 0, materials: 0, lab: 0 }); procs[k].count++; procs[k].revenue += Number(i.price); procs[k].lab += Number(i.lab_cost || 0); }
      for (const v of visits) { const it = R.allItems.find((i) => i.id === v.item_id) || items.find((i) => i.id === v.item_id); if (!it) continue; const k = it.procedure_id || it.name; (procs[k] ||= { name: D().itemName(it), count: 0, revenue: 0, materials: 0, lab: 0 }); procs[k].materials += Number(v.materials_cost); }
      // patients
      const pts = {};
      for (const i of items) { (pts[i.patient_id] ||= { revenue: 0, materials: 0, lab: 0, n: 0 }); pts[i.patient_id].revenue += Number(i.price); pts[i.patient_id].lab += Number(i.lab_cost || 0); pts[i.patient_id].n++; }
      for (const v of visits) { (pts[v.patient_id] ||= { revenue: 0, materials: 0, lab: 0, n: 0 }); pts[v.patient_id].materials += Number(v.materials_cost); }
      // daily series
      const days = [];
      for (let d = new Date(R.from); d < R.to && d <= new Date(); d = UI.addDays(d, 1)) {
        const k = UI.ymd(d);
        days.push({ k, prod: items.filter((i) => UI.ymd(i.completed_at) === k).reduce((a, i) => a + Number(i.price), 0), coll: payments.filter((p) => UI.ymd(p.paid_at) === k).reduce((a, p) => a + Number(p.amount), 0) });
      }
      return { production, materials, labCost, collections, expByCat, expTotal, docs, commissions, overhead, procs, pts, days,
        accrualProfit: production - materials - labCost - commissions - overhead, cashProfit: collections - expTotal };
    }

    function chart(days) {
      if (!days.length) return "";
      const max = Math.max(1, ...days.map((d) => Math.max(d.prod, d.coll)));
      const W = 720, H = 180, bw = W / days.length;
      return `<svg class="bar-chart" viewBox="0 0 ${W} ${H + 22}" preserveAspectRatio="none" dir="ltr" role="img" aria-label="${L("الإنتاج والمقبوض يومياً", "Daily production and collections")}">
        ${[0.25, 0.5, 0.75, 1].map((f) => `<line x1="0" x2="${W}" y1="${H - H * f}" y2="${H - H * f}" class="grid"/>`).join("")}
        ${days.map((d, i) => `<g><title>${d.k}: ${L("إنتاج", "production")} ${num(d.prod)} · ${L("مقبوض", "collected")} ${num(d.coll)}</title>
          <rect x="${i * bw + bw * 0.12}" y="${H - (d.prod / max) * H}" width="${bw * 0.36}" height="${(d.prod / max) * H}" class="b1" rx="1.5"/>
          <rect x="${i * bw + bw * 0.52}" y="${H - (d.coll / max) * H}" width="${bw * 0.36}" height="${(d.coll / max) * H}" class="b2" rx="1.5"/>
          ${days.length <= 31 && (i % Math.ceil(days.length / 10) === 0) ? `<text x="${i * bw + bw / 2}" y="${H + 15}" text-anchor="middle">${Number(d.k.slice(8))}</text>` : ""}</g>`).join("")}
      </svg><div class="legend"><span><i class="lg-b1"></i>${L("الإنتاج (أعمال منجزة)", "Production (completed work)")}</span><span><i class="lg-b2"></i>${L("المقبوض", "Collections")}</span></div>`;
    }

    function render() {
      const c = compute();
      const P = Object.fromEntries(R.patients.map((p) => [p.id, p]));
      const tabs = full ? [["pnl", L("الأرباح والخسائر", "Profit & loss")], ["doctors", L("الأطباء", "Doctors")], ["procedures", L("الإجراءات", "Procedures")], ["patients", L("ربح كل مريض", "Per patient")], ["receivables", L("الديون", "Receivables")]]
        : [["doctors", L("إنتاجي", "My production")], ["procedures", L("إجراءاتي", "My procedures")], ["patients", L("مرضاي", "My patients")]];
      const range = presets()[st.preset]?.[2] || `${UI.dateShort(R.from)} – ${UI.dateShort(UI.addDays(R.to, -1))}`;
      let body = "";
      if (st.tab === "pnl") {
        body = `<div class="kpis">
          <div class="kpi"><div class="kpi-ic">${icon("tooth")}</div><div><span>${L("الإنتاج", "Production")}</span><b class="num">${money(c.production)}</b><small>${R.items.length} ${L("إجراء منجز", "procedures completed")}</small></div></div>
          <div class="kpi"><div class="kpi-ic">${icon("wallet")}</div><div><span>${L("المقبوض", "Collections")}</span><b class="num">${money(c.collections)}</b><small>${R.payments.length} ${L("دفعة", "payments")}</small></div></div>
          <div class="kpi"><div class="kpi-ic">${icon("receipt")}</div><div><span>${L("المصاريف", "Expenses")}</span><b class="num">${money(c.expTotal)}</b><small>${Object.keys(c.expByCat).length} ${L("بنود", "categories")}</small></div></div>
          <div class="kpi ${c.cashProfit >= 0 ? "good" : "bad"}"><div class="kpi-ic">${icon("chart")}</div><div><span>${L("صافي الربح النقدي", "Net cash profit")}</span><b class="num">${money(c.cashProfit)}</b><small>${L("المقبوض − المصاريف", "collections − expenses")}</small></div></div>
        </div>
        <section class="card"><header class="card-head"><h2>${L("يومياً", "Daily")}</h2></header>${chart(c.days)}</section>
        <div class="grid-2">
          <section class="card"><header class="card-head"><h2>${L("الربح على أساس العمل المنجز", "Profit on work done (accrual)")}</h2></header>
            <table class="table pnl"><tbody>
              <tr><td>${L("قيمة الأعمال المنجزة", "Completed work")}</td><td class="end num">${money(c.production)}</td></tr>
              <tr><td>− ${L("كلفة المواد المستهلكة", "Materials consumed")}</td><td class="end num">${money(c.materials)}</td></tr>
              <tr><td>− ${L("كلفة المختبر", "Lab costs")}</td><td class="end num">${money(c.labCost)}</td></tr>
              <tr class="sub"><td>${L("الهامش الإجمالي", "Gross margin")}</td><td class="end num">${money(c.production - c.materials - c.labCost)} <span class="muted">${c.production ? Math.round(((c.production - c.materials - c.labCost) / c.production) * 100) : 0}%</span></td></tr>
              <tr><td>− ${L("نسب الأطباء", "Doctor commissions")}</td><td class="end num">${money(c.commissions)}</td></tr>
              <tr><td>− ${L("مصاريف تشغيل (إيجار، رواتب، كهرباء…)", "Overheads (rent, salaries, utilities…)")}</td><td class="end num">${money(c.overhead)}</td></tr>
              <tr class="total ${c.accrualProfit >= 0 ? "ok" : "bad"}"><td>${L("صافي الربح", "Net profit")}</td><td class="end num">${money(c.accrualProfit)}</td></tr>
            </tbody></table>
            <p class="muted sm">${L("المواد والمختبر محسوبة حسب كل حالة، فما تنحسب مرتين مع مشتريات المواد بالمصاريف.", "Materials and lab are counted per case, so material purchases in expenses aren't double-counted.")}</p></section>
          <section class="card"><header class="card-head"><h2>${L("المصاريف حسب البند", "Expenses by category")}</h2><a class="link" href="#/expenses">${L("التفاصيل", "Details")}</a></header>
            <div class="bars">${Object.entries(c.expByCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="hbar"><span>${esc(Lo(CAT.EXPENSE_CATEGORIES[k]) || k)}</span><div><i style="width:${(v / Math.max(...Object.values(c.expByCat))) * 100}%"></i></div><b class="num">${money(v)}</b></div>`).join("") || `<p class="muted">—</p>`}</div></section>
        </div>`;
      }
      if (st.tab === "doctors") {
        const rows = Object.values(c.docs).filter((x) => full || x.d.id === App.uid);
        body = `<div class="card flush"><div class="table-wrap"><table class="table">
          <thead><tr><th>${L("الطبيب", "Doctor")}</th><th class="end">${L("مرضى", "Patients")}</th><th class="end">${L("جلسات", "Sessions")}</th><th class="end">${L("إجراءات منجزة", "Completed")}</th><th class="end">${L("الإنتاج", "Production")}</th><th class="end">${L("المواد", "Materials")}</th><th class="end">${L("المختبر", "Lab")}</th><th class="end">${L("النسبة", "Commission")}</th>${full ? `<th class="end">${L("صافي للعيادة", "Net to clinic")}</th>` : ""}</tr></thead>
          <tbody>${rows.map((x) => `<tr><td><div class="cell-person">${UI.avatar(x.d.full_name, x.d.color, "sm")}<b>${esc(x.d.full_name)}</b></div></td><td class="end num">${x.patients.size}</td><td class="end num">${x.sessions}</td><td class="end num">${x.count}</td>
            <td class="end num"><b>${money(x.production)}</b></td><td class="end num muted">${money(x.materials)}</td><td class="end num muted">${money(x.lab)}</td>
            <td class="end num">${money(x.commission)} <span class="muted sm">${num(x.d.commission_pct)}%</span></td>${full ? `<td class="end num ${x.net >= 0 ? "ok-t" : "bad-t"}">${money(x.net)}</td>` : ""}</tr>`).join("")}</tbody></table></div></div>
          <p class="muted sm">${L("النسبة = (الإنتاج − كلفة المختبر) × نسبة الطبيب. تتغير النسبة من الإعدادات ← الموظفين.", "Commission = (production − lab cost) × doctor %. Set % in Settings → Staff.")}</p>`;
      }
      if (st.tab === "procedures") {
        const rows = Object.values(c.procs).sort((a, b) => b.revenue - a.revenue);
        body = `<div class="card flush"><div class="table-wrap"><table class="table">
          <thead><tr><th>${L("الإجراء", "Procedure")}</th><th class="end">${L("العدد", "Count")}</th><th class="end">${L("الإيراد", "Revenue")}</th><th class="end">${L("المواد", "Materials")}</th><th class="end">${L("المختبر", "Lab")}</th><th class="end">${L("الهامش", "Margin")}</th><th class="end">%</th></tr></thead>
          <tbody>${rows.map((x) => { const mg = x.revenue - x.materials - x.lab; return `<tr><td><b>${esc(x.name)}</b></td><td class="end num">${x.count}</td><td class="end num">${money(x.revenue)}</td><td class="end num muted">${money(x.materials)}</td><td class="end num muted">${money(x.lab)}</td><td class="end num"><b>${money(mg)}</b></td><td class="end num ${x.revenue && mg / x.revenue < 0.5 ? "warn-t" : ""}">${x.revenue ? Math.round((mg / x.revenue) * 100) : 0}%</td></tr>`; }).join("") || `<tr><td colspan="7">${UI.empty(L("ماكو إجراءات منجزة بهذه الفترة", "No completed procedures in this period"))}</td></tr>`}</tbody></table></div></div>`;
      }
      if (st.tab === "patients") {
        let rows = Object.entries(c.pts).map(([id, x]) => ({ id, ...x, margin: x.revenue - x.materials - x.lab, p: P[id] })).filter((r) => r.p);
        rows.sort((a, b) => (st.sort === "revenue" ? b.revenue - a.revenue : st.sort === "materials" ? b.materials - a.materials : b.margin - a.margin));
        body = `<div class="toolbar"><select class="input sm" id="rsort">${UI.options([["margin", L("الأعلى ربحاً", "Highest margin")], ["revenue", L("الأعلى إيراداً", "Highest revenue")], ["materials", L("الأعلى كلفة مواد", "Highest materials")]], st.sort)}</select></div>
          <div class="card flush"><div class="table-wrap"><table class="table">
          <thead><tr><th>${L("المريض", "Patient")}</th><th class="end">${L("إجراءات", "Procedures")}</th><th class="end">${L("قيمة العمل", "Work value")}</th><th class="end">${L("المواد", "Materials")}</th><th class="end">${L("المختبر", "Lab")}</th><th class="end">${L("الربح", "Margin")}</th></tr></thead>
          <tbody>${rows.slice(0, 200).map((r) => `<tr data-go="/patients/${r.id}/sessions"><td><b>${esc(r.p.full_name)}</b> <span class="muted">#${r.p.file_no}</span></td><td class="end num">${r.n}</td><td class="end num">${money(r.revenue)}</td><td class="end num muted">${money(r.materials)}</td><td class="end num muted">${money(r.lab)}</td><td class="end num"><b class="${r.margin < 0 ? "bad-t" : ""}">${money(r.margin)}</b></td></tr>`).join("") || `<tr><td colspan="6">${UI.empty(L("ماكو بيانات", "No data"))}</td></tr>`}</tbody></table></div></div>
          <p class="muted sm">${L("ربح المريض = قيمة ما أُنجز له − المواد اللي انصرفت بجلساته − كلفة المختبر.", "Patient margin = value of work done − materials used in their sessions − lab costs.")}</p>`;
      }
      if (st.tab === "receivables") {
        const by = (arr) => arr.reduce((m, x) => ((m[x.patient_id] ||= []).push(x), m), {});
        const PL = by(R.plans), IT = by(R.allItems), PY = by(R.allPays);
        const rows = R.patients.map((p) => ({ p, led: D().ledger({ plans: PL[p.id] || [], items: IT[p.id] || [], payments: PY[p.id] || [] }), lastPay: (PY[p.id] || []).map((x) => x.paid_at).sort().pop() }))
          .filter((r) => r.led.balance > 0).sort((a, b) => b.led.balance - a.led.balance);
        const total = rows.reduce((a, r) => a + r.led.balance, 0), overdue = rows.filter((r) => r.led.doneValue > r.led.paid);
        body = `<div class="kpis sm"><div class="kpi bad"><div class="kpi-ic">${icon("wallet")}</div><div><span>${L("مجموع الديون المستحقة", "Total receivables")}</span><b class="num">${money(total)}</b><small>${rows.length} ${L("مريض", "patients")}</small></div></div>
          <div class="kpi warn"><div class="kpi-ic">${icon("alert")}</div><div><span>${L("عمل منجز غير مدفوع", "Completed but unpaid")}</span><b class="num">${money(overdue.reduce((a, r) => a + (r.led.doneValue - r.led.paid), 0))}</b><small>${overdue.length} ${L("مريض", "patients")}</small></div></div></div>
          <div class="card flush"><div class="table-wrap"><table class="table">
          <thead><tr><th>${L("المريض", "Patient")}</th><th>${L("الهاتف", "Phone")}</th><th class="end">${L("المتفق عليه", "Agreed")}</th><th class="end">${L("المنجز", "Done")}</th><th class="end">${L("المدفوع", "Paid")}</th><th class="end">${L("المتبقي", "Balance")}</th><th>${L("آخر دفعة", "Last payment")}</th><th></th></tr></thead>
          <tbody>${rows.map((r) => `<tr><td><a href="#/patients/${r.p.id}/billing"><b>${esc(r.p.full_name)}</b></a></td><td class="ltr num">${esc(r.p.phone)}</td><td class="end num">${money(r.led.charges)}</td><td class="end num">${money(r.led.doneValue)}</td><td class="end num">${money(r.led.paid)}</td>
            <td class="end num bad-t"><b>${money(r.led.balance)}</b></td><td>${r.lastPay ? UI.ago(r.lastPay) : "—"}</td>
            <td>${r.p.phone ? `<a class="icon-btn sm wa" target="_blank" rel="noopener" href="${D().waLink(r.p.phone, L(`مرحباً ${r.p.full_name}، نود تذكيركم بأن المبلغ المتبقي على حسابكم في ${App.clinic.name} هو ${money(r.led.balance)}. شكراً لكم.`, `Hello ${r.p.full_name}, a friendly reminder that your balance at ${App.clinic.name} is ${money(r.led.balance)}. Thank you.`))}">${icon("whatsapp")}</a>` : ""}</td></tr>`).join("") || `<tr><td colspan="8">${UI.empty(L("ماكو ديون 👌", "No receivables"))}</td></tr>`}</tbody></table></div></div>`;
      }
      m.innerHTML = App.header(L("التقارير والأرباح", "Reports & profit"), range,
        `<button class="btn ghost" data-csv>${icon("download")}CSV</button><button class="btn ghost" data-print>${icon("print")}${L("طباعة", "Print")}</button>`) + `
        <div class="toolbar">
          <div class="seg">${Object.entries(presets()).map(([k, v]) => `<button data-preset="${k}" class="${st.preset === k ? "on" : ""}">${v[2]}</button>`).join("")}</div>
          <input type="date" class="input sm" id="rfrom" value="${UI.ymd(R.from)}"><span class="muted">→</span><input type="date" class="input sm" id="rto" value="${UI.ymd(UI.addDays(R.to, -1))}">
        </div>
        <nav class="tabs inline">${tabs.map(([k, l]) => `<a href="#" data-tab="${k}" class="${st.tab === k ? "on" : ""}">${l}</a>`).join("")}</nav>
        <div id="rep">${body}</div>`;
      R.c = c;
    }

    function csv() {
      const rows = [...$("#rep", m).querySelectorAll("table tr")].map((tr) => [...tr.children].map((td) => `"${td.textContent.trim().replace(/"/g, '""')}"`).join(","));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(["﻿" + rows.join("\n")], { type: "text/csv;charset=utf-8" }));
      a.download = `paytekht-dental-${st.tab}-${UI.ymd(R.from)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    on(m, "click", "[data-preset]", (e, b) => { st.preset = b.dataset.preset; load(); });
    on(m, "change", "#rfrom, #rto", () => { st.preset = "custom"; st.from = $("#rfrom", m).value; st.to = $("#rto", m).value; if (st.from && st.to) load(); });
    on(m, "click", "[data-tab]", (e, a) => { e.preventDefault(); st.tab = a.dataset.tab; render(); });
    on(m, "change", "#rsort", (e, s) => { st.sort = s.value; render(); });
    on(m, "click", "[data-go]", (e, r) => UI.go(r.dataset.go));
    on(m, "click", "[data-csv]", csv);
    on(m, "click", "[data-print]", () => UI.printHTML(L("تقرير", "Report"), `<div class="pd"><header class="pd-head"><img src="assets/logo.png" alt=""><div><h1>${esc(App.clinic.name)}</h1><p>${presets()[st.preset]?.[2] || ""} · ${UI.dateShort(R.from)} – ${UI.dateShort(UI.addDays(R.to, -1))}</p></div></header>${$("#rep", m).innerHTML}</div>`));
    App.pageRefresh = load;
    await load().catch(UI.fail);
  });
})();
