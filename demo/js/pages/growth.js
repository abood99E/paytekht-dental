/* Three Paytekht-only strengths:
   1) Revenue radar — money the clinic already earned the right to, sitting in unfinished plans, stalled treatments and lapsed patients;
      plus "fill the gap" when an appointment is cancelled.
   2) Predictive stock — what the appointment book will consume in the next 14 days, what runs out, and a one-tap order to Paytekht.
   3) Implant Passport — every implant recorded (brand, system, size, LOT); the patient gets a verifiable card. */
(function () {
  const { L, Lo, esc, icon, money, num, $, $$, on, route, toast, fail } = UI;
  const D = () => window.Domain;
  const CAT = () => window.PTD_CATALOG;
  const DAY = 86400000;
  const daysSince = (d) => Math.floor((Date.now() - new Date(d).getTime()) / DAY);
  const first = (n) => String(n || "").trim().split(/\s+/)[0] || "";

  /* =====================================================================
     1) REVENUE RADAR
     ===================================================================== */
  async function radarData() {
    const now = new Date();
    const [patients, plans, items, appts] = await Promise.all([
      DB.list("patients", {}), DB.list("treatment_plans", {}), DB.list("treatment_items", {}), DB.list("appointments", { order: "-starts_at" }),
    ]);
    const P = Object.fromEntries(patients.map((p) => [p.id, p]));
    const upcoming = appts.filter((a) => new Date(a.starts_at) > now && !["cancelled", "no_show"].includes(a.status));
    const future = new Set(upcoming.map((a) => a.patient_id));
    const futureItems = new Set(upcoming.map((a) => a.item_id).filter(Boolean));
    const lastVisit = {};
    for (const a of appts) if (a.status === "done" && !lastVisit[a.patient_id]) lastVisit[a.patient_id] = a.starts_at;
    const planOf = Object.fromEntries(plans.map((p) => [p.id, p]));
    const live = new Set(["accepted", "in_progress"]);

    // a) proposed plans nobody followed up
    const proposed = plans.filter((p) => p.status === "proposed" && daysSince(p.created_at) >= 3 && P[p.patient_id])
      .map((p) => ({ kind: "proposed", p: P[p.patient_id], plan: p, value: D().planTotals(p, items).net, age: daysSince(p.created_at) }));
    // b) accepted treatment with no appointment booked (stalled = started but quiet for 3+ weeks)
    const byPatient = {};
    for (const i of items) {
      const pl = planOf[i.plan_id];
      if (!pl || !live.has(pl.status) || !["planned", "in_progress"].includes(i.status) || futureItems.has(i.id) || !P[i.patient_id]) continue;
      const left = i.status === "in_progress" ? Number(i.price) * (1 - Math.min(i.sessions_done, i.sessions_total) / i.sessions_total) : Number(i.price);
      (byPatient[i.patient_id] ||= { kind: "unbooked", p: P[i.patient_id], items: [], value: 0, stalled: false, doctor_id: i.doctor_id }).items.push(i);
      byPatient[i.patient_id].value += left;
      if (i.status === "in_progress") byPatient[i.patient_id].stalled = true;
    }
    const unbooked = Object.values(byPatient).map((x) => ({ ...x, quiet: lastVisit[x.p.id] ? daysSince(lastVisit[x.p.id]) : null }));
    // c) lapsed patients: last visit 6+ months ago, nothing open, nothing booked → check-up & cleaning
    const recallValue = ["EXAM", "SCALE"].reduce((s, c) => s + Number(App.ref.procedures.find((p) => p.code === c)?.price || 0), 0);
    const openPat = new Set(Object.keys(byPatient));
    const recall = patients.filter((p) => lastVisit[p.id] && daysSince(lastVisit[p.id]) >= 180 && !future.has(p.id) && !openPat.has(p.id))
      .map((p) => ({ kind: "recall", p, value: recallValue, quiet: daysSince(lastVisit[p.id]) }));
    const sort = (a) => a.sort((x, y) => y.value - x.value);
    return { proposed: sort(proposed), unbooked: sort(unbooked), recall: recall.sort((a, b) => b.quiet - a.quiet), total: [...proposed, ...unbooked, ...recall].reduce((s, x) => s + x.value, 0) };
  }

  const msg = {
    proposed: (x) => L(`مرحباً ${first(x.p.full_name)}، نتمنى تكون بخير. خطة العلاج اللي سويناها إلك بـ${App.clinic.name} بعدها محفوظة، وإذا عندك أي سؤال عن الخطوات أو الكلفة أو التقسيط حاضرين. تحب نحجزلك موعد؟`,
      `Hi ${first(x.p.full_name)}, your treatment plan at ${App.clinic.name} is saved. Happy to answer any question about the steps, cost or instalments — shall we book you in?`),
    unbooked: (x) => L(`مرحباً ${first(x.p.full_name)}، نذكّرك إن علاجك بـ${App.clinic.name} (${x.items.map((i) => D().itemName(i)).join("، ")}) بعده ما كمل. حتى ما يتأثر السن، خلّينا نحجزلك أقرب موعد يناسبك.`,
      `Hi ${first(x.p.full_name)}, your treatment at ${App.clinic.name} (${x.items.map((i) => D().itemName(i)).join(", ")}) isn't finished yet. Let's book the next visit so the tooth isn't affected.`),
    recall: (x) => L(`مرحباً ${first(x.p.full_name)}، صار أكثر من 6 أشهر من آخر زيارة إلك بـ${App.clinic.name}. الفحص الدوري والتنظيف يحمون أسنانك من المشاكل قبل لا تبدي. تحب نحجزلك؟`,
      `Hi ${first(x.p.full_name)}, it's been over 6 months since your last visit to ${App.clinic.name}. A check-up and cleaning catch problems early — shall we book you in?`),
    gap: (x, a) => L(`مرحباً ${first(x.p.full_name)}، صار عدنا موعد فارغ ${UI.sameDay(a.starts_at, new Date()) ? "اليوم" : UI.dateLong(a.starts_at)} الساعة ${UI.time12(a.starts_at)}. تحب نكمّل بيه علاجك؟ رد علينا ونثبته إلك.`,
      `Hi ${first(x.p.full_name)}, a slot just opened ${UI.sameDay(a.starts_at, new Date()) ? "today" : "on " + UI.dateLong(a.starts_at)} at ${UI.time12(a.starts_at)}. Would you like to continue your treatment then? Reply and it's yours.`),
  };

  route("/opportunities", async () => {
    if (!App.can("billing.view") && !App.can("reports.all")) return App.guard("reports.all");
    const m = App.mount(App.header(L("رادار الإيرادات", "Revenue radar")) + UI.skeleton(6));
    let R, tab = null;
    const row = (x) => {
      const wa = x.p.phone ? D().waLink(x.p.phone, msg[x.kind](x)) : "";
      const what = x.kind === "proposed" ? `${L("خطة مقترحة", "Proposed plan")} · ${L("قبل", "")} ${x.age} ${L("يوم", "days ago")}`
        : x.kind === "unbooked" ? `${x.items.map((i) => esc(D().itemName(i)) + (i.tooth ? " " + i.tooth : "")).join("، ")}${x.quiet !== null ? ` · ${L("آخر زيارة قبل", "last visit")} ${x.quiet} ${L("يوم", "days ago")}` : ""}`
        : `${L("آخر زيارة قبل", "Last visit")} ${Math.round(x.quiet / 30)} ${L("شهر", "months ago")}`;
      return `<div class="rr-row">
        <div class="rr-main"><a href="#/patients/${x.p.id}" class="rr-name">${esc(x.p.full_name)}</a>
          <span>${what}${x.stalled ? ` <i class="rr-flag">${L("متوقف بنص العلاج", "stalled mid-treatment")}</i>` : ""}</span></div>
        <b class="num rr-val">${money(x.value)}</b>
        <div class="rr-acts">${wa ? `<a class="btn sm" target="_blank" rel="noopener" href="${wa}" data-log="${x.p.id}">${icon("whatsapp")}${L("تذكير", "Nudge")}</a>` : ""}
          ${App.can("appt.write") ? `<button class="btn sm primary" data-book="${x.p.id}">${icon("calendar")}${L("احجز", "Book")}</button>` : ""}</div></div>`;
    };
    const render = () => {
      const groups = [["unbooked", L("علاج مقبول بدون موعد", "Accepted, not booked"), "tooth"], ["proposed", L("خطط ما انقبلت بعد", "Plans not accepted yet"), "clipboard"], ["recall", L("مراجعة دورية متأخرة", "Overdue check-ups"), "history"]];
      const sum = (k) => R[k].reduce((s, x) => s + x.value, 0);
      m.innerHTML = App.header(L("رادار الإيرادات", "Revenue radar"),
        L("فلوس العيادة كاسبتها بالخطط والعلاجات، بس واقفة. تذكير واحد بالواتساب يرجّعها.", "Money the clinic has already won in plans and treatments — just sitting. One WhatsApp nudge brings it back.")) + `
        <div class="rr-hero"><div><span>${L("إيراد معلّق تكدر تسترجعه", "Recoverable revenue")}</span><b class="num">${money(R.total)}</b></div>
          <div class="rr-split">${groups.map(([k, t, ic]) => `<button class="rr-chip ${tab === k ? "on" : ""}" data-tab="${k}">${icon(ic)}<span>${t}</span><b class="num">${R[k].length} · ${money(sum(k))}</b></button>`).join("")}</div></div>
        <section class="card flush"><div class="rr-list">${R[tab].length ? R[tab].slice(0, 60).map(row).join("") : `<div class="pad">${UI.empty(L("ماكو شي هنا 👌", "Nothing here 👌"))}</div>`}</div></section>`;
    };
    const load = async () => { R = await radarData(); tab ||= ["unbooked", "proposed", "recall"].sort((a, b) => R[b].length - R[a].length)[0]; render(); };
    on(m, "click", "[data-tab]", (e, b) => { tab = b.dataset.tab; render(); });
    on(m, "click", "[data-book]", (e, b) => Pages.apptForm({ patient_id: b.dataset.book }, load));
    on(m, "click", "[data-log]", (e, b) => { DB.insert("messages", { patient_id: b.dataset.log, kind: "recovery", body: "", status: "sent", sent_at: new Date().toISOString() }).catch(() => {}); });
    App.pageRefresh = load;
    await load().catch(fail);
  });

  // dashboard tile for owners
  Pages.radarTile = async () => {
    if (!App.can("reports.all")) return "";
    const R = await radarData();
    if (!R.total) return "";
    return `<a class="card rr-tile" href="#/opportunities"><div class="rr-tile-ic">${icon("chart")}</div>
      <div><span>${L("إيراد معلّق تكدر تسترجعه", "Recoverable revenue")}</span><b class="num">${money(R.total)}</b>
      <em>${R.unbooked.length} ${L("علاج بدون موعد", "unbooked treatments")} · ${R.proposed.length} ${L("خطة ما انقبلت", "open proposals")} · ${R.recall.length} ${L("مراجعة متأخرة", "overdue check-ups")}</em></div>${icon(UI.isRTL() ? "chevL" : "chevR")}</a>`;
  };

  // an appointment was cancelled / no-show → offer the slot to patients who need it
  Pages.fillGap = async (a) => {
    if (!App.can("appt.write") || new Date(a.starts_at) < Date.now() - 15 * 60000) return;
    const R = await radarData();
    const c = R.unbooked.filter((x) => !a.doctor_id || x.doctor_id === a.doctor_id).slice(0, 6);
    if (!c.length) return;
    UI.modal({
      title: L("املأ الموعد الفارغ", "Fill the empty slot"), size: "md",
      body: `<p class="muted">${L(`انفتح موعد ${UI.time12(a.starts_at)} عند ${esc(App.profile(a.doctor_id)?.full_name || "")}. هذولة مرضى عدهم علاج مقبول وبدون موعد — ابعثلهم عرض الموعد:`, `A ${UI.time12(a.starts_at)} slot opened with ${esc(App.profile(a.doctor_id)?.full_name || "")}. These patients have accepted treatment and no booking — offer them the slot:`)}</p>
        <div class="rr-list">${c.map((x) => `<div class="rr-row"><div class="rr-main"><b class="rr-name">${esc(x.p.full_name)}</b><span>${x.items.map((i) => esc(D().itemName(i))).join("، ")}</span></div><b class="num rr-val">${money(x.value)}</b>
          <div class="rr-acts">${x.p.phone ? `<a class="btn sm primary" target="_blank" rel="noopener" href="${D().waLink(x.p.phone, msg.gap(x, a))}">${icon("whatsapp")}${L("اعرض الموعد", "Offer slot")}</a>` : ""}</div></div>`).join("")}</div>`,
    });
  };

  /* =====================================================================
     2) PREDICTIVE STOCK + ORDER FROM PAYTEKHT
     ===================================================================== */
  const HORIZON = 14;
  Pages.stockForecast = async (moves, lv) => {
    const now = new Date(), end = UI.addDays(now, HORIZON);
    const appts = await DB.list("appointments", { gte: { starts_at: now.toISOString() }, lt: { starts_at: end.toISOString() } });
    const live = appts.filter((a) => ["scheduled", "confirmed", "arrived"].includes(a.status));
    const items = await (live.some((a) => a.item_id) ? DB.list("treatment_items", { in: { id: live.map((a) => a.item_id).filter(Boolean) } }) : []);
    const exam = App.ref.procedures.find((p) => p.code === "EXAM");
    const need = {}, why = {};
    for (const a of live) {
      const it = items.find((i) => i.id === a.item_id), proc = it ? App.proc(it.procedure_id) : exam;
      for (const mt of proc?.materials || []) { need[mt.item_id] = (need[mt.item_id] || 0) + Number(mt.qty); (why[mt.item_id] ||= new Set()).add(D().procName(proc)); }
    }
    const since = Date.now() - 30 * DAY, burn = {};
    for (const x of moves) if (x.kind === "consume" && new Date(x.at).getTime() >= since) burn[x.item_id] = (burn[x.item_id] || 0) + -Number(x.qty) / 30;
    const rows = App.ref.items.filter((i) => i.is_active).map((i) => {
      const stock = lv.total(i.id), booked = need[i.id] || 0, daily = Math.max(burn[i.id] || 0, booked / HORIZON);
      const want = Math.max(booked, daily * HORIZON) + Number(i.min_qty || 0);
      const order = Math.max(0, Math.ceil(want - stock));
      return { i, stock, booked, daily, days: daily > 0 ? Math.floor(stock / daily) : null, order, why: [...(why[i.id] || [])].slice(0, 3) };
    }).filter((r) => r.booked > 0 || r.daily > 0).sort((a, b) => (a.days ?? 999) - (b.days ?? 999));
    return { rows, appts: live.length };
  };
  Pages.forecastTab = (F) => {
    const short = F.rows.filter((r) => r.order > 0);
    const dayCls = (d) => (d === null ? "" : d < 7 ? "bad-t" : d < HORIZON ? "warn-t" : "ok-t");
    return `<div class="fc-hero">
        <div><b>${L(`مخزونك يقرا مواعيدك`, "Your stock reads your appointment book")}</b>
          <span>${L(`حسبنا المواد اللي راح تحتاجها لـ ${F.appts} موعد محجوز بالـ${HORIZON} يوم الجاية، حسب بروتوكول كل إجراء، ويا معدل استهلاكك الفعلي.`, `Materials needed for the ${F.appts} appointments booked in the next ${HORIZON} days, from each procedure's protocol and your actual usage.`)}</span></div>
        ${short.length && App.can("inventory.write") ? `<button class="btn primary" data-order>${icon("cart")}${L(`اطلب ${short.length} مادة من بايتخت`, `Order ${short.length} items from Paytekht`)}</button>` : `<span class="pill ok">${L("المخزون يكفي", "Stock is enough")}</span>`}
      </div>
      <div class="card flush"><div class="table-wrap"><table class="table">
        <thead><tr><th></th><th>${L("المادة", "Item")}</th><th class="end">${L("الرصيد", "In stock")}</th><th class="end">${L(`تحتاجها المواعيد (${HORIZON} يوم)`, `Booked need (${HORIZON}d)`)}</th><th class="end">${L("يكفي لـ", "Lasts")}</th><th class="end">${L("المقترح للطلب", "Suggested order")}</th></tr></thead>
        <tbody>${F.rows.map((r) => `<tr class="${r.order ? "row-warn" : ""}">
          <td><input type="checkbox" data-fc="${r.i.id}" ${r.order ? "checked" : ""}></td>
          <td><b>${esc(r.i.name)}</b><div class="muted sm">${r.why.length ? esc(r.why.join("، ")) : esc(r.i.category || "")}</div></td>
          <td class="end num">${num(r.stock, 2)} <span class="muted sm">${esc(r.i.unit)}</span></td>
          <td class="end num">${num(r.booked, 2)}</td>
          <td class="end num ${dayCls(r.days)}"><b>${r.days === null ? "—" : r.days > 90 ? "90+" : r.days}</b> ${L("يوم", "d")}</td>
          <td class="end"><input class="input sm num fc-q" type="number" min="0" step="1" value="${r.order}" data-fq="${r.i.id}"></td></tr>`).join("") || `<tr><td colspan="6">${UI.empty(L("ماكو مواعيد محجوزة تحتاج مواد", "No booked appointments need materials"))}</td></tr>`}</tbody></table></div></div>`;
  };
  Pages.wireForecast = (root, getF) => {
    on(root, "click", "[data-order]", () => {
      const F = getF(); if (!F) return;
      const lines = F.rows.filter((r) => root.querySelector(`[data-fc="${r.i.id}"]`)?.checked).map((r) => ({ r, q: Number(root.querySelector(`[data-fq="${r.i.id}"]`)?.value) || 0 })).filter((x) => x.q > 0);
      if (!lines.length) return toast(L("حدد مادة وحدة على الأقل", "Pick at least one item"), "err");
      const text = `${L("طلب مواد — ", "Supply order — ")}${App.clinic.name}\n${UI.dateLong(new Date())}\n\n${lines.map(({ r, q }) => `• ${r.i.name}${r.i.sku ? ` (${r.i.sku})` : ""} × ${q} ${r.i.unit}`).join("\n")}\n\n${L("مرسل من Paytekht Dental", "Sent from Paytekht Dental")}`;
      const phone = (window.PTD_CONFIG || {}).PAYTEKHT_ORDER_PHONE;
      const md = UI.modal({
        title: L("طلب من بايتخت", "Order from Paytekht"), size: "md",
        body: `<textarea class="input" id="ord" rows="12">${esc(text)}</textarea>`,
        foot: `<button class="btn ghost" data-close>${L("إغلاق", "Close")}</button><button class="btn" data-copy>${icon("copy")}${L("نسخ", "Copy")}</button>
          ${phone ? `<a class="btn primary" target="_blank" rel="noopener" data-wa>${icon("whatsapp")}${L("إرسال لبايتخت", "Send to Paytekht")}</a>` : ""}`,
      });
      const upd = () => { const a = md.$("[data-wa]"); if (a) a.href = D().waLink(phone, md.$("#ord").value); };
      upd(); md.$("#ord").addEventListener("input", upd);
      md.$("[data-copy]").addEventListener("click", async () => { try { await navigator.clipboard.writeText(md.$("#ord").value); toast(L("تم النسخ", "Copied")); } catch {} });
    });
  };

  /* =====================================================================
     3) IMPLANT PASSPORT
     ===================================================================== */
  const brandOf = (name) => CAT().IMPLANT_BRANDS.find((b) => b.name === name);
  const passportURL = (r) => location.href.split("#")[0] + "#/v/" + r.token;
  Pages.implantForm = (patient, item, done, rec = null) => {
    const B = CAT().IMPLANT_BRANDS, r = rec || { brand: B[0].name, system: B[0].systems[0], diameter: 4.0, length: 10, tooth: item?.tooth || "", lot: "", torque: 35 };
    const sys = (b) => (brandOf(b)?.systems || []).map((s) => `<option ${s === r.system ? "selected" : ""}>${esc(s)}</option>`).join("");
    const md = UI.modal({
      title: `${icon("shield")} ${L("جواز الزرعة", "Implant passport")} — ${esc(patient.full_name)}`, size: "md",
      body: `<p class="muted sm">${L("سجّل الزرعة مرة وحدة: المريض ياخذ بطاقة برمز يتحقق بيه من نوع الزرعة ورقم التشغيلة (LOT) لأي طبيب يراجعه بالمستقبل.", "Record it once: the patient gets a card with a code that shows the implant's brand and LOT to any future dentist.")}</p>
      <form class="form-grid" id="if">
        ${UI.field(L("السن", "Tooth"), `<input class="input ltr" name="tooth" inputmode="numeric" value="${esc(r.tooth ?? "")}" required>`)}
        ${UI.field(L("الشركة", "Brand"), `<select class="input" name="brand">${B.map((b) => `<option ${b.name === r.brand ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select>`)}
        ${UI.field(L("النظام", "System"), `<input class="input ltr" name="system" list="isys" value="${esc(r.system || "")}"><datalist id="isys">${sys(r.brand)}</datalist>`)}
        ${UI.field(L("القطر (ملم)", "Diameter (mm)"), `<select class="input ltr" name="diameter">${CAT().IMPLANT_D.map((d) => `<option ${Number(r.diameter) === d ? "selected" : ""}>${d.toFixed(1)}</option>`).join("")}</select>`)}
        ${UI.field(L("الطول (ملم)", "Length (mm)"), `<select class="input ltr" name="length">${CAT().IMPLANT_L.map((d) => `<option ${Number(r.length) === d ? "selected" : ""}>${d}</option>`).join("")}</select>`)}
        ${UI.field(L("رقم التشغيلة LOT", "LOT number"), `<input class="input ltr" name="lot" value="${esc(r.lot || "")}" placeholder="${L("من ملصق العلبة", "from the box label")}" required>`)}
        ${UI.field(L("عزم التثبيت (N·cm)", "Insertion torque (N·cm)"), `<input class="input ltr" name="torque" type="number" min="5" max="80" value="${esc(r.torque ?? "")}">`)}
        ${UI.field(L("تاريخ الزرع", "Placed on"), `<input class="input ltr" type="date" name="placed_at" value="${esc(r.placed_at || UI.ymd(new Date()))}">`)}
      </form>`,
      foot: `<button class="btn ghost" data-close>${L("لاحقاً", "Later")}</button><button class="btn primary" data-ok>${icon("check")}${L("حفظ وإصدار البطاقة", "Save & issue card")}</button>`,
    });
    md.$("[name=brand]").addEventListener("change", (e) => { md.$("#isys").innerHTML = sys(e.target.value); md.$("[name=system]").value = brandOf(e.target.value)?.systems[0] || ""; });
    md.$("[data-ok]").addEventListener("click", async (e) => {
      const v = UI.formData(md.$("#if"));
      if (!v.tooth || !v.lot) return md.$(v.tooth ? "[name=lot]" : "[name=tooth]").focus();
      e.currentTarget.disabled = true;
      const row = { patient_id: patient.id, item_id: item?.id || rec?.item_id || null, tooth: Number(v.tooth), brand: v.brand, system: v.system, diameter: Number(v.diameter), length: Number(v.length), lot: v.lot.trim(), torque: Number(v.torque) || null, placed_at: v.placed_at };
      try { const saved = rec ? await DB.update("implant_records", rec.id, row) : await DB.insert("implant_records", row); md.close(); done && done(saved); Pages.implantCard(saved, patient); }
      catch (x) { e.currentTarget.disabled = false; fail(x); }
    });
  };
  const cardHTML = (r, patient, clinic) => {
    const b = brandOf(r.brand);
    return `<div class="ip-card">
      <div class="ip-top"><div><span>IMPLANT PASSPORT</span><b>${L("جواز الزرعة", "Implant passport")}</b></div>${b?.paytekht ? `<i class="ip-gen">${icon("shield")}${L("أصلية · بايتخت", "Genuine · Paytekht")}</i>` : ""}</div>
      <div class="ip-body">
        <div class="ip-tooth"><span>${L("السن", "Tooth")}</span><b class="num">${esc(r.tooth)}</b></div>
        <dl>
          <div><dt>${L("الزرعة", "Implant")}</dt><dd class="ltr">${esc(r.brand)} ${esc(r.system || "")}</dd></div>
          <div><dt>${L("المقاس", "Size")}</dt><dd class="ltr">Ø ${num(r.diameter, 1)} × ${num(r.length, 1)} mm</dd></div>
          <div><dt>LOT</dt><dd class="ltr">${esc(r.lot)}</dd></div>
          <div><dt>${L("التاريخ", "Placed")}</dt><dd>${UI.dateShort(r.placed_at)}</dd></div>
        </dl>
        <div class="ip-qr">${window.PTD_QUEUE.qrSVG(passportURL(r), { size: 150, margin: 1 })}</div>
      </div>
      <div class="ip-foot"><span>${esc(patient?.full_name || "")}</span><span>${esc(clinic)}</span></div>
    </div>`;
  };
  Pages.implantCard = (r, patient) => {
    const link = passportURL(r);
    const text = L(`مرحباً ${first(patient.full_name)}، هذا جواز الزرعة مالتك من ${App.clinic.name} (السن ${r.tooth} — ${r.brand} ${r.system || ""}، LOT ${r.lot}). احتفظ بيه، وورّيه لأي طبيب أسنان بالمستقبل:\n${link}`,
      `Hi ${first(patient.full_name)}, here is your implant passport from ${App.clinic.name} (tooth ${r.tooth} — ${r.brand} ${r.system || ""}, LOT ${r.lot}). Keep it and show it to any future dentist:\n${link}`);
    const md = UI.modal({
      title: L("بطاقة جواز الزرعة", "Implant passport card"), size: "md",
      body: cardHTML(r, patient, App.clinic.name),
      foot: `<button class="btn ghost" data-close>${L("إغلاق", "Close")}</button><button class="btn" data-print>${icon("print")}${L("طباعة البطاقة", "Print card")}</button>
        ${patient.phone ? `<a class="btn primary" target="_blank" rel="noopener" href="${D().waLink(patient.phone, text)}">${icon("whatsapp")}${L("إرسال للمريض", "Send to patient")}</a>` : ""}`,
    });
    md.$("[data-print]").addEventListener("click", () => UI.printHTML(L("جواز الزرعة", "Implant passport"), `<div class="ip-print">${cardHTML(r, patient, App.clinic.name)}</div>`));
  };
  // patient overview section
  Pages.implantSection = (S) => {
    const impProc = new Set(App.ref.procedures.filter((p) => p.code === "IMPLANT").map((p) => p.id));
    const pending = S.items.filter((i) => impProc.has(i.procedure_id) && i.sessions_done > 0 && !(S.implants || []).some((r) => r.item_id === i.id));
    if (!(S.implants || []).length && !pending.length) return "";
    const w = App.writable() && App.can("clinical.write");
    return `<section class="card"><header class="card-head"><h2>${icon("shield")} ${L("جواز الزرعة", "Implant passport")}</h2>${w ? `<button class="btn sm" data-imp-new>${icon("plus")}${L("زرعة", "Implant")}</button>` : ""}</header>
      <div class="mini-list">${(S.implants || []).map((r) => `<div class="mini-row"><div><b>${L("السن", "Tooth")} ${esc(r.tooth)} · <span class="ltr">${esc(r.brand)} ${esc(r.system || "")}</span>${brandOf(r.brand)?.paytekht ? ` <i class="ip-mini">${L("أصلية", "Genuine")}</i>` : ""}</b>
          <span class="ltr">Ø${num(r.diameter, 1)}×${num(r.length, 1)} · LOT ${esc(r.lot)} · ${UI.dateShort(r.placed_at)}</span></div><button class="icon-btn" data-imp-card="${r.id}" title="${L("البطاقة", "Card")}">${icon("image")}</button></div>`).join("")}
        ${pending.map((i) => `<div class="mini-row warn-row"><div><b>${L("زرعة بدون تسجيل", "Unregistered implant")} · ${L("السن", "Tooth")} ${i.tooth ?? "—"}</b><span>${L("سجّل الشركة ورقم التشغيلة حتى يطلع للمريض جوازه", "Record brand & LOT to issue the passport")}</span></div>${w ? `<button class="btn sm primary" data-imp-item="${i.id}">${L("سجّل", "Record")}</button>` : ""}</div>`).join("")}</div></section>`;
  };
  Pages.wireImplants = (root, getS, reload) => {
    on(root, "click", "[data-imp-new]", () => Pages.implantForm(getS().p, null, reload));
    on(root, "click", "[data-imp-item]", (e, b) => Pages.implantForm(getS().p, getS().items.find((i) => i.id === b.dataset.impItem), reload));
    on(root, "click", "[data-imp-card]", (e, b) => Pages.implantCard(getS().implants.find((r) => r.id === b.dataset.impCard), getS().p));
  };

  // public verification page (no sign-in): #/v/<token>
  Pages.verifyImplant = async (token) => {
    const root = $("#pub");
    $("#auth").classList.add("hidden"); $("#shell").classList.add("hidden"); root.classList.remove("hidden");
    document.documentElement.dataset.theme = "light";
    let r = null; try { r = await DB.pub.implant(token); } catch {}
    const b = r && brandOf(r.brand);
    root.innerHTML = `<div class="cp" dir="${UI.isRTL() ? "rtl" : "ltr"}">
      <header class="cp-head"><div class="cp-clinic"><span class="cp-emblem">${icon("shield")}</span><div><b>${L("جواز الزرعة", "Implant passport")}</b><span>Paytekht Dental</span></div></div></header>
      <main class="cp-main">${r ? `
        <div class="cp-card ip-verify">
          <div class="ip-ok">${icon("check")}<b>${L("زرعة مسجلة وموثقة", "Registered & verified implant")}</b>${b?.paytekht ? `<span>${L("منتج أصلي من توريد بايتخت", "Genuine product supplied by Paytekht")}</span>` : ""}</div>
          <dl class="kv">
            <div><dt>${L("المريض", "Patient")}</dt><dd>${esc(r.patient)}</dd></div>
            <div><dt>${L("السن", "Tooth")}</dt><dd class="num">${esc(r.tooth)}</dd></div>
            <div><dt>${L("الزرعة", "Implant")}</dt><dd class="ltr">${esc(r.brand)} ${esc(r.system || "")}</dd></div>
            <div><dt>${L("المقاس", "Size")}</dt><dd class="ltr">Ø ${num(r.diameter, 1)} × ${num(r.length, 1)} mm</dd></div>
            <div><dt>LOT</dt><dd class="ltr">${esc(r.lot)}</dd></div>
            <div><dt>${L("تاريخ الزرع", "Placed on")}</dt><dd>${UI.dateLong(r.placed_at)}</dd></div>
            <div><dt>${L("العيادة", "Clinic")}</dt><dd>${esc(r.clinic)}</dd></div>
            <div><dt>${L("الطبيب", "Dentist")}</dt><dd>${esc(r.doctor)}</dd></div>
          </dl>
          <p class="cp-muted sm">${L("للأطباء: هذي المعلومات تكفي لاختيار القطع التعويضية المتوافقة (Abutment / Screw).", "For dentists: enough to pick compatible abutments and screws.")}</p>
        </div>` : `<div class="cp-card cp-center">${icon("alert")}<h2>${L("الرمز غير صحيح", "Invalid code")}</h2></div>`}</main>
      <footer class="cp-foot">Paytekht Dental</footer></div>`;
  };
})();
