/* Clinical workstation — the doctor works from the chart:
   select teeth → record findings (diagnosis mode) or pick a procedure (treatment mode) → the system resolves the right
   variant for each tooth, shows its protocol, sessions, materials and price → adds it to the plan in the right phase.
   Plans support phases, alternative options (A/B/C), patient signature on acceptance and a printable quotation. */
(function () {
  const { L, Lo, esc, money, num, icon, $, $$, on } = UI;
  const CAT = window.PTD_CATALOG;
  const D = () => window.Domain;
  const states = {};
  const stOf = (pid) => (states[pid] ||= { sel: new Set(), mode: "treat", dent: null, layers: { existing: true, done: true, planned: true, findings: true }, cat: "all", q: "", proc: null, planId: null, surf: {}, focus: null });
  const OPEN_PLAN = ["proposed", "accepted", "in_progress"];
  const canClin = () => App.can("clinical.write") && App.writable();
  const procList = () => App.ref.procedures.filter((p) => p.is_active !== false);

  function html(S) {
    const st = stOf(S.p.id);
    if (!st.dent) st.dent = S.p.birth_date && UI.age(S.p.birth_date) < 6 ? "primary" : "adult";
    const plans = S.plans.filter((x) => x.status !== "cancelled");
    if (!st.planId || !plans.some((x) => x.id === st.planId)) st.planId = (plans.find((x) => OPEN_PLAN.includes(x.status)) || plans[0])?.id || null;
    const clin = canClin();
    const items = S.items.filter((i) => S.plans.some((p) => p.id === i.plan_id && (["accepted", "in_progress", "completed"].includes(p.status) || p.id === st.planId)));
    return `<div class="clin">
      <div class="clin-layout">
        <section class="card clin-chart">
          <div class="clin-bar">
            ${clin ? `<div class="seg mode-seg">${[["find", "search", L("تشخيص", "Diagnose")], ["treat", "clipboard", L("علاج", "Treat")]].map(([k, ic, l]) => `<button data-mode="${k}" class="${st.mode === k ? "on" : ""}">${icon(ic, "tiny")}${l}</button>`).join("")}</div>` : `<b>${L("مخطط الأسنان", "Dental chart")}</b>`}
            <span class="grow"></span>
            ${st.sel.size ? `<button class="btn sm ghost" data-qsel="none">${icon("x", "tiny")}${L("إلغاء التحديد", "Clear")}</button>` : ""}
            <details class="pop"><summary class="btn sm">${icon("tooth", "tiny")}${L("تحديد سريع", "Select")}</summary>
              <div class="pop-body grid3">${[["all", L("كل الأسنان", "All teeth")], ["upper", L("الفك العلوي", "Upper arch")], ["lower", L("الفك السفلي", "Lower arch")], ["q1", L("ربع 1", "Q1")], ["q2", L("ربع 2", "Q2")], ["q3", L("ربع 3", "Q3")], ["q4", L("ربع 4", "Q4")]].map(([k, l]) => `<button class="pop-item" data-qsel="${k}">${l}</button>`).join("")}</div></details>
            <details class="pop"><summary class="btn sm">${icon("filter", "tiny")}${L("العرض", "View")}</summary>
              <div class="pop-body">
                <div class="pop-label">${L("الأسنان", "Dentition")}</div>
                <div class="seg full">${[["adult", L("دائمة", "Permanent")], ["primary", L("لبنية", "Primary")]].map(([k, l]) => `<button data-dent="${k}" class="${st.dent === k ? "on" : ""}">${l}</button>`).join("")}</div>
                <div class="pop-label">${L("الطبقات", "Layers")}</div>
                ${[["existing", "l-ex", L("موجود سابقاً", "Existing")], ["done", "l-dn", L("منجز بالعيادة", "Done here")], ["planned", "l-pl", L("مخطط", "Planned")], ["findings", "l-fd", L("تشخيص", "Findings")]].map(([k, c, l]) => `<label class="layer-row ${c}"><input type="checkbox" data-layer="${k}" ${st.layers[k] ? "checked" : ""}><i></i>${l}</label>`).join("")}
              </div></details>
          </div>
          <div class="odonto-wrap">${Pages.odontogram({ conditions: S.conds, items, selected: st.sel, dentition: st.dent, layers: st.layers, selSurfaces: st.surf, focus: st.focus })}</div>
          ${Pages.chartLegend()}
        </section>
        <aside class="card clin-side">${clin ? (st.mode === "find" ? findPanel(S, st) : treatPanel(S, st)) : readPanel(S, st)}</aside>
      </div>
      <section class="card clin-plan">${planPanel(S, st)}</section>
    </div>`;
  }

  /* ---------- selection summary ---------- */
  function selHead(S, st, hint) {
    if (!st.sel.size) return `<div class="side-empty">${toothArt()}<b>${L("اختر سناً من المخطط", "Pick a tooth on the chart")}</b><span>${hint}</span></div>`;
    const teeth = [...st.sel].sort((a, b) => a - b);
    if (teeth.length === 1) {
      const t = teeth[0], s = Pages.toothState(S.conds.filter((c) => c.tooth === t)), sm = Pages.summary(s);
      return `<div class="tooth-head"><span class="tooth-badge">${t}</span><div><b>${esc(Pages.toothName(t))}</b>
        <div class="tooth-tags">${sm.length ? sm.map((x) => UI.pill(x.text, x.cls)).join("") : UI.pill(L("سليم", "Sound"), "ok")}</div></div>
        <button class="icon-btn sm" data-unsel="${t}" aria-label="${L("إلغاء", "Clear")}">${icon("x", "tiny")}</button></div>`;
    }
    return `<div class="tooth-head multi"><span class="tooth-badge">${teeth.length}</span><div><b>${L(`${teeth.length} أسنان محددة`, `${teeth.length} teeth selected`)}</b>
      <div class="sel-chips">${teeth.map((t) => `<span class="sel-chip"><b class="num">${t}</b>${(st.surf[t] || []).length ? `<em>${st.surf[t].join("")}</em>` : ""}<button data-unsel="${t}" aria-label="${L("إزالة", "Remove")}">${icon("x", "tiny")}</button></span>`).join("")}</div></div></div>`;
  }
  const toothArt = () => `<svg class="side-art" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3c-2.5 0-4 2-4 4.5 0 3 1.2 4.5 2 7.5.6 2.5 1 6 2.5 6s1.6-3.5 2.2-5.5c.3-1 1.3-1 1.6 0 .6 2 .8 5.5 2.2 5.5s1.9-3.5 2.5-6c.8-3 2-4.5 2-7.5C21 5 19.5 3 17 3c-2 0-3 1-5 1S9 3 7 3Z"/></svg>`;
  function readPanel(S, st) {
    const t = [...st.sel][0];
    return `<header class="card-head"><h2>${L("حالة السن", "Tooth status")}</h2></header>${selHead(S, st, L("اختر سناً لعرض حالته وسجله.", "Pick a tooth to see its status and history."))}${t ? history(S, t) : ""}`;
  }
  function history(S, t) {
    const recs = S.conds.filter((c) => c.tooth === t).slice().reverse(), its = S.items.filter((i) => i.tooth === t && i.status !== "cancelled");
    return `<div class="sub-head">${L("سجل السن", "Tooth history")} ${t}</div>
      ${its.length ? `<div class="mini-list">${its.map((i) => `<div class="mini-row"><div><b>${esc(D().itemName(i))}</b><span>${D().label(D().ITEM, i.status)} · ${i.sessions_done}/${i.sessions_total} · ${UI.dateShort(i.created_at)}</span></div></div>`).join("")}</div>` : ""}
      ${recs.length ? `<div class="timeline">${recs.map((r) => `<div class="tl"><i style="background:${CAT.CONDITIONS[r.condition]?.color || "var(--ok)"}"></i><div><b>${esc(Lo(CAT.CONDITIONS[r.condition]) || L("سليم", "Sound"))}${r.surfaces?.length ? ` <span class="muted">(${r.surfaces.join("")})</span>` : ""}</b><span>${UI.dateShort(r.created_at)} · ${esc(App.profile(r.recorded_by)?.full_name || "")}${r.note ? " · " + esc(r.note) : ""}</span></div>
        ${canClin() ? `<button class="icon-btn sm" data-cond-del="${r.id}" title="${L("حذف", "Delete")}">${icon("trash")}</button>` : ""}</div>`).join("")}</div>` : `<p class="muted sm">${L("لا يوجد سجل لهذا السن.", "No records for this tooth.")}</p>`}`;
  }

  /* ---------- diagnosis mode ---------- */
  const FIND_ORDER = ["caries", "fracture", "abscess", "mobility", "impacted", "missing", "filled", "temp", "sealant", "crown", "veneer", "bridge", "rct", "post", "implant", "pulpotomy"];
  function findPanel(S, st) {
    const one = st.sel.size === 1 ? [...st.sel][0] : null;
    if (!st.sel.size) return selHead(S, st, L("حدد سن أو أكثر، بعدين سجّل التسوس أو الحشوات أو أي حالة موجودة.", "Select one or more teeth, then record caries, fillings or any existing work."));
    return `${selHead(S, st)}
      <div class="side-sec"><div class="side-label">${L("الأسطح", "Surfaces")} <span class="muted">${L("— للتسوس والحشوات", "— for caries & fillings")}</span></div>
      <div class="surf-pick">${["M", "O", "D", "B", "L"].map((s) => { const on = [...st.sel].every((t) => (st.surf[t] || []).includes(s));
        return `<button class="surf-btn ${on ? "on" : ""}" data-surf="${s}" title="${esc(L(...Pages.SURF_NAMES[s]))}">${s}</button>`; }).join("")}</div></div>
      <div class="side-sec"><div class="side-label">${L("تشخيص", "Findings")}</div>
      <div class="cond-list">${FIND_ORDER.filter((k) => Pages.FINDINGS.has(k) || k === "missing").map((k) => condBtn(k)).join("")}</div></div>
      <div class="side-sec"><div class="side-label">${L("علاج موجود سابقاً", "Existing work")}</div>
      <div class="cond-list">${FIND_ORDER.filter((k) => CAT.CONDITIONS[k] && !Pages.FINDINGS.has(k) && k !== "missing").map((k) => condBtn(k)).join("")}
        <button class="cond-btn" data-cond="healthy" style="--c:var(--ok)"><i></i>${L("سليم / مسح", "Sound / clear")}</button></div></div>
      <input class="input" id="cond-note" placeholder="${L("ملاحظة (اختياري)", "Note (optional)")}">
      ${one ? `<details class="hist"><summary>${L("سجل السن", "Tooth history")}</summary>${history(S, one)}</details>` : ""}`;
  }
  const condBtn = (k) => `<button class="cond-btn" data-cond="${k}" style="--c:${CAT.CONDITIONS[k].color}"><i></i>${esc(Lo(CAT.CONDITIONS[k]))}</button>`;

  /* ---------- treatment mode ---------- */
  function treatPanel(S, st) {
    const teeth = [...st.sel].sort((a, b) => a - b);
    const sugg = teeth.flatMap((t) => D().suggest(t, Pages.toothState(S.conds.filter((c) => c.tooth === t))).map((x) => ({ ...x, tooth: t })))
      .filter((x) => !S.items.some((i) => i.tooth === x.tooth && i.procedure_id === x.proc.id && ["planned", "in_progress"].includes(i.status)));
    const cur = st.proc && App.proc(st.proc);
    if (cur) return selHead(S, st) + preview(S, st, cur);
    return `${selHead(S, st, L("حدد السن واختار الإجراء — النظام يختار نوع العلاج المناسب لكل سن ويبين البروتوكول والسعر.", "Select a tooth and choose a procedure — the right variant, protocol and price are picked for each tooth."))}
      ${sugg.length ? `<div class="side-sec"><div class="side-label">${L("مقترح حسب التشخيص", "Suggested")}</div>
        <div class="sugg">${sugg.map((x) => `<button class="sugg-btn" data-sugg="${x.proc.id}" data-tooth="${x.tooth}" data-surfs="${x.surfaces.join("")}"><span class="sg-t num">${x.tooth}</span><span class="sg-m"><b>${esc(D().procName(x.proc))}</b><em>${esc(x.reason)}</em></span>${App.can("billing.view") ? `<span class="num sg-p">${money(x.proc.price)}</span>` : ""}</button>`).join("")}</div></div>` : ""}
      <button class="btn primary block lg-btn" data-pick-proc>${icon("plus")}${st.sel.size ? L("اختيار إجراء", "Choose a procedure") : L("إجراء عام (تنظيف، أشعة، طقم…)", "Whole-mouth procedure (scaling, OPG…)")}</button>`;
  }

  // full procedure list in its own window: search first, then categories
  function procPicker(st, onPick) {
    const cats = [...new Set(procList().map((p) => p.category))];
    let cat = "all", q = "";
    const md = UI.modal({ title: L("اختيار إجراء", "Choose a procedure"), size: "md", body: `<input class="input" id="pp-q" placeholder="${L("ابحث: عصب، حشوة، تاج، زراعة، قلع…", "Search: RCT, filling, crown, implant…")}" autocomplete="off">
      <div class="cat-tabs" id="pp-cats"></div><div class="pp-list" id="pp-list"></div>` });
    const draw = () => {
      md.$("#pp-cats").innerHTML = [["all", L("الكل", "All")], ...cats.map((c) => [c, Lo(CAT.CATEGORIES[c]) || c])].map(([k, l]) => `<button class="${cat === k ? "on" : ""}" data-c="${k}">${esc(l)}</button>`).join("");
      const nq = UI.norm(q), list = procList().filter((p) => (cat === "all" || p.category === cat) && (!nq || UI.norm(`${p.name_ar} ${p.name_en} ${p.code}`).includes(nq)));
      md.$("#pp-list").innerHTML = list.map((p) => { const need = p.per_tooth && !st.sel.size;
        return `<button class="pp-row ${need ? "need" : ""}" data-p="${p.id}"><span class="pp-m"><b>${esc(D().procName(p))}</b><em>${esc(Lo(CAT.CATEGORIES[p.category]) || "")} · ${p.sessions} ${L("جلسة", "session(s)")} · ${p.per_tooth ? L("لكل سن", "per tooth") : L("عام", "whole mouth")}</em></span>${App.can("billing.view") ? `<span class="num">${money(p.price)}</span>` : ""}</button>`; }).join("") || `<p class="muted center">${L("ما لقيت إجراء بهذا الاسم.", "No matching procedure.")}</p>`;
    };
    draw();
    md.$("#pp-q").addEventListener("input", (e) => { q = e.target.value; draw(); });
    md.el.addEventListener("click", (e) => {
      const c = e.target.closest("[data-c]"); if (c) { cat = c.dataset.c; draw(); return; }
      const r = e.target.closest("[data-p]"); if (!r) return;
      const p = App.proc(r.dataset.p);
      if (p.per_tooth && !st.sel.size) return UI.toast(L("هذا الإجراء لكل سن — حدد السن من المخطط أولاً", "Per-tooth procedure — select the tooth first"), "err");
      md.close(); onPick(p.id);
    });
    setTimeout(() => md.$("#pp-q").focus(), 60);
  }

  // what exactly will be added: one line per tooth, with the variant chosen for that tooth
  function lines(S, st, proc) {
    const teeth = [...st.sel].sort((a, b) => a - b);
    if (!proc.per_tooth) {
      const up = teeth.length && teeth.every((t) => Pages.isUpper(t)), lo = teeth.length && teeth.every((t) => !Pages.isUpper(t));
      return [{ proc, tooth: null, surfaces: [], region: up ? "upper" : lo ? "lower" : "full" }];
    }
    const group = proc.code === "BRIDGE" && teeth.length > 1 ? "BR-" + Math.random().toString(36).slice(2, 8) : "";
    return teeth.map((t) => {
      const surfaces = st.surf[t] || [];
      const tst = Pages.toothState(S.conds.filter((c) => c.tooth === t));
      const extracting = S.items.some((i) => i.tooth === t && App.proc(i.procedure_id)?.result_condition === "missing" && ["planned", "in_progress"].includes(i.status));
      const absent = tst.missing && !tst.implant && !tst.pontic;
      const replaces = ["implant", "bridge"].includes(proc.result_condition) || ["DENT-PD", "SPACE-M"].includes(proc.code);
      return { proc: D().resolveProc(proc, t, surfaces), tooth: t, surfaces, group, role: group ? (absent || extracting ? "pontic" : "abutment") : "", bad: absent && !replaces };
    });
  }
  const REGION = { upper: ["الفك العلوي", "Upper arch"], lower: ["الفك السفلي", "Lower arch"], full: ["كامل الفم", "Full mouth"] };
  function preview(S, st, proc) {
    const all = lines(S, st, proc), ln = all.filter((x) => !x.bad), bad = all.filter((x) => x.bad), bill = App.can("billing.view");
    if (ln.length && ln.every((x) => x.proc.id === ln[0].proc.id)) proc = ln[0].proc;
    const total = ln.reduce((a, x) => a + Number(x.proc.price), 0);
    const plans = S.plans.filter((x) => OPEN_PLAN.includes(x.status));
    const mats = (proc.materials || []).map((m) => ({ ...m, it: App.item(m.item_id) })).filter((m) => m.it);
    const proto = proc.protocol || [];
    return `<div class="pv">
      <div class="pv-head"><button class="icon-btn" data-pv-close title="${L("رجوع", "Back")}">${icon(UI.lang === "en" ? "chevL" : "chevR")}</button>
        <div><h3>${esc(D().procName(proc))}</h3><span class="muted sm">${esc(Lo(CAT.CATEGORIES[proc.category]) || "")} · ${proc.sessions} ${L("جلسة", "session(s)")} · ${proc.duration_min || 30} ${L("دقيقة/جلسة", "min/session")}</span></div></div>
      ${proc.per_tooth && !ln.length ? `<div class="note warn">${icon("alert", "tiny")}${L("هذا الإجراء لكل سن — حدد الأسنان من المخطط.", "This is a per-tooth procedure — select teeth on the chart.")}</div>` : ""}
      ${bad.length ? `<div class="note warn">${icon("alert", "tiny")}${L(`السن ${bad.map((x) => x.tooth).join("، ")} مفقود — ما ينضاف عليه هذا الإجراء (استخدم زرعة أو جسر).`, `Tooth ${bad.map((x) => x.tooth).join(", ")} is missing — skipped (use an implant or bridge).`)}</div>` : ""}
      ${ln.length ? `<div class="pv-lines">${ln.map((x) => `<div class="pv-line"><span class="pv-t">${x.tooth ? `<b class="num">${x.tooth}</b>${x.surfaces.length ? `<em>${x.surfaces.join("")}</em>` : ""}` : `<b>${L(...REGION[x.region])}</b>`}</span>
        <span class="grow">${esc(D().procName(x.proc))}${x.proc.code !== App.proc(st.proc)?.code ? ` <span class="pill info">${L("حسب السن", "by tooth")}</span>` : ""}${x.role ? ` <span class="pill ${x.role === "pontic" ? "warn" : ""}">${x.role === "pontic" ? L("دمية", "pontic") : L("دعامة", "abutment")}</span>` : ""}</span>
        ${bill ? `<b class="num">${money(x.proc.price)}</b>` : ""}</div>`).join("")}
        ${bill && ln.length > 1 ? `<div class="pv-line total"><span class="grow">${L("المجموع", "Total")} (${ln.length})</span><b class="num">${money(total)}</b></div>` : ""}</div>` : ""}
      ${proto.length ? `<div class="sub-head">${L("البروتوكول", "Protocol")}</div><ol class="pv-proto">${proto.map((s) => `<li><b>${L("جلسة", "Session")} ${s.session} — ${esc(Lo(s.title))}</b><span>${s.steps.map((x) => esc(Lo(x))).join(" ← ")}</span></li>`).join("")}</ol>` : ""}
      ${mats.length ? `<div class="sub-head">${L("المواد اللي تنصرف من درج الطبيب", "Materials drawn from the doctor's stock")}</div><div class="mats">${mats.map((m) => `<span>${esc(m.it.name)} × ${num(m.qty, 2)} ${esc(m.it.unit || "")}</span>`).join("")}</div>` : ""}
      <form id="pv-f" class="form-grid pv-form">
        ${UI.field(L("الخطة", "Plan"), `<select class="input" name="plan">${plans.map((p) => `<option value="${p.id}" ${p.id === st.planId ? "selected" : ""}>${esc(planLabel(p))}</option>`).join("")}<option value="new" ${plans.length ? "" : "selected"}>+ ${L("خطة جديدة", "New plan")}</option></select>`)}
        ${UI.field(L("المرحلة", "Phase"), `<select class="input" name="phase">${Object.entries(D().PHASES).map(([k, v]) => `<option value="${k}" ${Number(k) === D().phaseOf(proc) ? "selected" : ""}>${k} — ${esc(L(...v))}</option>`).join("")}</select>`)}
        ${UI.field(L("الطبيب المعالج", "Treating doctor"), `<select class="input" name="doctor_id">${UI.options(App.doctors().map((d) => [d.id, d.full_name]), App.isDoctor ? App.uid : App.doctors()[0]?.id)}</select>`)}
        ${bill && ln.length === 1 ? UI.field(L("السعر", "Price"), `<input class="input ltr" name="price" inputmode="numeric" value="${ln[0].proc.price}">`) : ""}
        ${UI.field(L("ملاحظة", "Note"), `<input class="input" name="notes">`, "full")}
      </form>
      <div class="pv-acts"><button class="btn ghost" data-pv-close>${L("رجوع", "Back")}</button><button class="btn primary" data-pv-add ${proc.per_tooth && !ln.length ? "disabled" : ""}>${icon("plus")}${L("إضافة للخطة", "Add to plan")}${ln.length > 1 ? ` (${ln.length})` : ""}</button></div></div>`;
  }

  /* ---------- plan panel ---------- */
  const planLabel = (p) => `${p.title ? UI.translate(p.title) : L("خطة علاج", "Treatment plan")}${p.option_label ? ` — ${L("خيار", "Option")} ${p.option_label}` : ""}`;
  function planPanel(S, st) {
    const plans = S.plans.filter((x) => x.status !== "cancelled");
    const doc = App.isDoctor && App.writable();
    if (!plans.length) return `<header class="card-head"><h2>${L("خطة العلاج", "Treatment plan")}</h2></header>${UI.empty(L("ماكو خطة بعد", "No plan yet"), L("حدد الأسنان واختر الإجراءات — الخطة تنبني هنا تلقائياً بالأسعار والجلسات.", "Select teeth and pick procedures — the plan builds itself here with prices and sessions."), doc ? `<button class="btn primary" data-plan-new>${icon("plus")}${L("خطة فارغة", "Blank plan")}</button>` : "")}`;
    const pl = plans.find((x) => x.id === st.planId) || plans[0];
    const its = S.items.filter((i) => i.plan_id === pl.id && i.status !== "cancelled").sort((a, b) => (a.phase || 2) - (b.phase || 2) || (a.tooth || 0) - (b.tooth || 0));
    const t = D().planTotals(pl, S.items), bill = App.can("billing.view"), canEdit = doc && pl.status !== "completed";
    const phases = [...new Set(its.map((i) => i.phase || 2))];
    const siblings = pl.option_group ? plans.filter((x) => x.option_group === pl.option_group) : [];
    return `<header class="card-head plan-tabs-head"><h2>${L("خطة العلاج", "Treatment plan")}</h2>${doc ? `<button class="btn sm ghost" data-plan-new>${icon("plus")}${L("خطة", "Plan")}</button>` : ""}</header>
      ${plans.length > 1 ? `<div class="plan-tabs">${plans.map((p) => `<button class="${p.id === pl.id ? "on" : ""}" data-plan-tab="${p.id}">${esc(planLabel(p))} ${D().statusPill(D().PLAN, p.status)}</button>`).join("")}</div>` : ""}
      <div class="plan-top">
        <div><b>${esc(planLabel(pl))}</b> ${D().statusPill(D().PLAN, pl.status)}
          <span class="muted sm">${UI.dateShort(pl.created_at)} · ${esc(App.profile(pl.doctor_id)?.full_name || "")}${pl.accepted_at ? ` · ${L("وقّع", "signed")} ${esc(pl.accepted_name || "")} ${UI.dateShort(pl.accepted_at)}` : ""}</span>
          ${siblings.length > 1 ? `<span class="muted sm">${L("خيارات بديلة لنفس الحالة — عند موافقة المريض على خيار، الباقي يتلغى.", "Alternative options — accepting one cancels the others.")}</span>` : ""}</div>
        <div class="bar lg"><i style="width:${Math.round(t.progress * 100)}%"></i></div>
      </div>
      ${its.length ? phases.map((ph) => `<div class="phase"><div class="phase-h"><span class="ph-n">${ph}</span>${esc(L(...(D().PHASES[ph] || ["", ""])))}</div>
        ${its.filter((i) => (i.phase || 2) === ph).map((i) => itemRow(S, pl, i, canEdit, bill)).join("")}</div>`).join("")
        : `<p class="muted">${L("الخطة فارغة — اختر إجراء من القائمة.", "Empty — pick a procedure.")}</p>`}
      ${its.length ? `<div class="plan-sum">
        <div><span>${L("الإجراءات", "Procedures")}</span><b class="num">${t.count}</b></div><div><span>${L("الجلسات", "Sessions")}</span><b class="num">${t.done}/${t.sessions}</b></div>
        ${bill ? `<div><span>${L("المجموع", "Subtotal")}</span><b class="num">${money(t.gross)}</b></div>${Number(pl.discount) ? `<div><span>${L("خصم", "Discount")}</span><b class="num ok-t">− ${money(pl.discount)}</b></div>` : ""}<div class="net"><span>${L("الصافي", "Net")}</span><b class="num">${money(t.net)}</b></div>` : ""}
      </div>` : ""}
      <div class="plan-acts">
        ${canEdit && pl.status === "proposed" && its.length ? `<button class="btn primary" data-plan-sign="${pl.id}">${icon("check")}${L("موافقة المريض وتوقيعه", "Patient accepts & signs")}</button>` : ""}
        ${canEdit && pl.status === "proposed" ? `<button class="btn" data-plan-alt="${pl.id}" title="${L("انسخ الخطة كخيار بديل (مثلاً زرعة بدل جسر)", "Copy as an alternative option (e.g. implant instead of bridge)")}">${icon("swap")}${L("خيار بديل", "Alternative")}</button>` : ""}
        <button class="btn" data-plan-print="${pl.id}">${icon("print")}${L("عرض سعر", "Quotation")}</button>
        ${canEdit ? `<button class="icon-btn" data-plan-edit="${pl.id}" title="${L("تعديل الخطة والخصم", "Edit plan & discount")}">${icon("edit")}</button>` : ""}
      </div>`;
  }
  function itemRow(S, pl, i, canEdit, bill) {
    const mine = i.doctor_id === App.uid || !i.doctor_id || App.can("clinical.others");
    const canRun = App.writable() && App.isDoctor && App.can("clinical.session") && App.can("clinical.session") && ["planned", "in_progress"].includes(i.status) && pl.status !== "proposed" && mine;
    return `<div class="pi ${i.status}" data-focus-item="${i.id}">
      <span class="pi-t">${i.tooth ? `<b class="num">${i.tooth}</b>${i.surfaces?.length ? `<em>${i.surfaces.join("")}</em>` : ""}` : `<b class="sm">${esc(L(...(REGION[i.region] || REGION.full)))}</b>`}</span>
      <div class="pi-main"><b>${esc(D().itemName(i))}</b>${i.role ? ` <span class="pill ${i.role === "pontic" ? "warn" : ""}">${i.role === "pontic" ? L("دمية", "pontic") : L("دعامة", "abutment")}</span>` : ""}
        <div class="sess">${Array.from({ length: Math.min(i.sessions_total, 12) }, (_, k) => `<i class="${k < i.sessions_done ? "on" : ""}"></i>`).join("")}<span class="num">${i.sessions_done}/${i.sessions_total}</span> ${D().statusPill(D().ITEM, i.status)} <span class="muted sm">${esc(App.profile(i.doctor_id)?.full_name || "")}</span></div></div>
      ${bill ? `<b class="num pi-p">${money(i.price)}</b>` : ""}
      <span class="pi-acts">${canRun ? `<button class="btn sm primary" data-item-session="${i.id}">${icon("play")}${L("جلسة", "Session")}</button>` : ""}
        ${canEdit && i.status === "planned" ? `<button class="icon-btn sm" data-item-edit="${i.id}" title="${L("تعديل", "Edit")}">${icon("edit")}</button><button class="icon-btn sm" data-item-del="${i.id}" title="${L("حذف", "Remove")}">${icon("trash")}</button>` : ""}</span></div>`;
  }

  /* ---------- actions ---------- */
  async function ensurePlan(S, st, choice) {
    if (choice && choice !== "new") return S.plans.find((p) => p.id === choice);
    const pl = await DB.insert("treatment_plans", { patient_id: S.p.id, doctor_id: App.isDoctor ? App.uid : App.doctors()[0]?.id, title: L("خطة علاج", "Treatment plan"), status: "proposed" });
    st.planId = pl.id; return pl;
  }
  async function addLines(S, st, proc, form, reload) {
    const v = UI.formData(form);
    const ln = lines(S, st, proc).filter((x) => !x.bad);
    if (proc.per_tooth && !ln.length) return UI.toast(L("حدد سن موجود أولاً", "Select a present tooth first"), "err");
    try {
      const pl = await ensurePlan(S, st, v.plan);
      const price = v.price !== undefined && ln.length === 1 ? Number(String(v.price).replace(/[,\s]/g, "")) || 0 : null;
      await DB.insert("treatment_items", ln.map((x) => ({
        plan_id: pl.id, patient_id: S.p.id, procedure_id: x.proc.id, name: x.proc.name_ar, tooth: x.tooth, surfaces: x.surfaces, region: x.region || "",
        price: price ?? Number(x.proc.price), lab_cost: Number(x.proc.lab_cost || 0), sessions_total: x.proc.sessions || 1, doctor_id: v.doctor_id || null,
        phase: Number(v.phase) || 2, group_key: x.group || "", role: x.role || "", notes: v.notes || "",
      })));
      st.planId = pl.id; st.proc = null; st.sel.clear(); st.surf = {};
      UI.toast(ln.length > 1 ? L(`تمت إضافة ${ln.length} إجراءات للخطة`, `${ln.length} procedures added`) : L("تمت الإضافة للخطة", "Added to plan"));
      reload();
    } catch (x) { UI.fail(x); }
  }

  function wire(m, getS, reload) {
    const S = () => getS();
    const st = () => stOf(S().p.id);
    const redraw = () => { const el = $("#clin", m); if (!el) return; const y = window.scrollY, open = [...$$("details.pop", el)].map((d) => d.open); el.innerHTML = html(S()); $$("details.pop", el).forEach((d, i) => (d.open = !!open[i])); window.scrollTo(0, y); };
    const toggle = (t) => { const s = st(); if (s.sel.has(t)) { s.sel.delete(t); delete s.surf[t]; } else s.sel.add(t); s.focus = null; };
    on(m, "click", "#clin .tooth", (e, g) => {
      const t = Number(g.dataset.tooth), s = st(), sf = e.target.closest?.(".t-surf")?.dataset.s;
      if (sf && canClin()) { s.sel.add(t); const cur = new Set(s.surf[t] || []); cur.has(sf) ? cur.delete(sf) : cur.add(sf); s.surf[t] = ["M", "O", "D", "B", "L"].filter((x) => cur.has(x)); }
      else toggle(t);
      redraw();
    });
    on(m, "keydown", "#clin .tooth", (e, g) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(Number(g.dataset.tooth)); redraw(); } });
    on(m, "click", "#clin [data-unsel]", (e, b) => { const s = st(); s.sel.delete(Number(b.dataset.unsel)); delete s.surf[b.dataset.unsel]; redraw(); });
    on(m, "click", "#clin [data-mode]", (e, b) => { st().mode = b.dataset.mode; st().proc = null; redraw(); });
    on(m, "click", "#clin [data-dent]", (e, b) => { const s = st(); s.dent = b.dataset.dent; s.sel.clear(); s.surf = {}; redraw(); });
    on(m, "change", "#clin [data-layer]", (e, b) => { st().layers[b.dataset.layer] = b.checked; redraw(); });
    on(m, "click", "#clin [data-qsel]", (e, b) => {
      const s = st(), Q = s.dent === "primary" ? Pages.PRIMARY : Pages.ADULT, k = b.dataset.qsel;
      const dd = b.closest("details"); if (dd) dd.open = false;
      const pick = { all: [...Q.ur, ...Q.ul, ...Q.lr, ...Q.ll], upper: [...Q.ur, ...Q.ul], lower: [...Q.lr, ...Q.ll], q1: Q.ur, q2: Q.ul, q3: Q.ll, q4: Q.lr, none: [] }[k];
      const present = (t) => { const ts = Pages.toothState(S().conds.filter((c) => c.tooth === t)); return !ts.missing || ts.pontic; };
      s.sel = new Set(k === "none" ? [] : pick.filter(present)); s.surf = {}; redraw();
    });
    on(m, "click", "#clin [data-surf]", (e, b) => {
      const s = st(), sf = b.dataset.surf, teeth = [...s.sel]; if (!teeth.length) return UI.toast(L("حدد السن أولاً", "Select a tooth first"), "err");
      const all = teeth.every((t) => (s.surf[t] || []).includes(sf));
      for (const t of teeth) { const cur = new Set(s.surf[t] || []); all ? cur.delete(sf) : cur.add(sf); s.surf[t] = ["M", "O", "D", "B", "L"].filter((x) => cur.has(x)); }
      redraw();
    });
    on(m, "click", "#clin [data-cond]", async (e, b) => {
      const s = st(), c = b.dataset.cond, def = CAT.CONDITIONS[c], note = $("#cond-note", m)?.value || "";
      const teeth = [...s.sel]; if (!teeth.length) return;
      try {
        await DB.insert("tooth_conditions", teeth.map((t) => ({ patient_id: S().p.id, tooth: t, condition: c, note, surfaces: def?.surface ? (s.surf[t]?.length ? s.surf[t] : ["O"]) : [] })));
        UI.toast(L(`تم التسجيل على ${teeth.length > 1 ? teeth.length + " أسنان" : "السن " + teeth[0]}`, `Recorded on ${teeth.length > 1 ? teeth.length + " teeth" : "tooth " + teeth[0]}`));
        s.surf = {}; reload();
      } catch (x) { UI.fail(x); }
    });
    on(m, "click", "#clin [data-cond-del]", async (e, b) => { try { await DB.remove("tooth_conditions", b.dataset.condDel); reload(); } catch (x) { UI.fail(x); } });
    on(m, "input", "#clin #proc-q", (e) => {
      st().q = e.target.value; const pos = e.target.selectionStart; redraw();
      const inp = $("#proc-q", m); if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    });
    on(m, "click", "#clin [data-cat]", (e, b) => { st().cat = b.dataset.cat; redraw(); });
    on(m, "click", "#clin [data-proc]", (e, b) => { st().proc = b.dataset.proc; redraw(); $("#clin .clin-act", m)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
    on(m, "click", "#clin [data-pv-close]", () => { st().proc = null; redraw(); });
    on(m, "click", "#clin [data-pick-proc]", () => procPicker(st(), (id) => { st().proc = id; redraw(); }));
    if (!window.__ptdPop) { window.__ptdPop = true; document.addEventListener("click", (e) => { for (const d of document.querySelectorAll("details.pop[open]")) if (!d.contains(e.target)) d.open = false; }); }
    on(m, "click", "#clin [data-pv-add]", () => addLines(S(), st(), App.proc(st().proc), $("#pv-f", m), reload));
    on(m, "click", "#clin [data-sugg]", (e, b) => {
      const s = st(), t = Number(b.dataset.tooth); s.sel = new Set([t]); s.surf = b.dataset.surfs ? { [t]: b.dataset.surfs.split("") } : {}; s.proc = b.dataset.sugg; redraw();
    });
    on(m, "click", "#clin [data-plan-tab]", (e, b) => { st().planId = b.dataset.planTab; redraw(); });
    on(m, "click", "#clin [data-plan-new]", () => Pages.planForm({ patient_id: S().p.id }, reload, { noItem: true, onSaved: (pl) => (st().planId = pl.id) }));
    on(m, "click", "#clin [data-plan-edit]", (e, b) => Pages.planForm(S().plans.find((x) => x.id === b.dataset.planEdit), reload));
    on(m, "click", "#clin [data-plan-print]", (e, b) => Pages.printPlan(S(), b.dataset.planPrint));
    on(m, "click", "#clin [data-item-edit]", (e, b) => Pages.itemForm(S().items.find((x) => x.id === b.dataset.itemEdit), reload));
    on(m, "click", "#clin [data-item-del]", async (e, b) => {
      if (!(await UI.confirm(L("حذف هذا الإجراء من الخطة؟", "Remove this procedure from the plan?"), { danger: true }))) return;
      try { await DB.remove("treatment_items", b.dataset.itemDel); reload(); } catch (x) { UI.fail(x); }
    });
    on(m, "click", "#clin [data-focus-item]", (e, row) => {
      if (e.target.closest("button")) return;
      const it = S().items.find((x) => x.id === row.dataset.focusItem); if (!it?.tooth) return;
      const s = st(); s.focus = s.focus === it.tooth ? null : it.tooth; redraw();
    });
    on(m, "click", "#clin [data-plan-alt]", async (e, b) => {
      const src = S().plans.find((x) => x.id === b.dataset.planAlt);
      const group = src.option_group || src.id;
      const used = S().plans.filter((x) => (x.option_group || x.id) === group).map((x) => x.option_label).filter(Boolean);
      const next = ["A", "B", "C", "D", "E"].find((x) => !used.includes(x) && x !== "A") || "B";
      try {
        if (!src.option_group) await DB.update("treatment_plans", src.id, { option_group: group, option_label: src.option_label || "A" });
        const pl = await DB.insert("treatment_plans", { patient_id: S().p.id, doctor_id: src.doctor_id, title: src.title, notes: src.notes, status: "proposed", option_group: group, option_label: next });
        const its = S().items.filter((i) => i.plan_id === src.id && i.status !== "cancelled");
        if (its.length) await DB.insert("treatment_items", its.map(({ id, plan_id, created_at, clinic_id, sessions_done, completed_at, status, ...r }) => ({ ...r, plan_id: pl.id, status: "planned", sessions_done: 0 })));
        st().planId = pl.id; UI.toast(L(`تم إنشاء الخيار ${next} — عدّل عليه (مثلاً احذف الجسر وأضف زرعة)`, `Option ${next} created — edit it (e.g. replace the bridge with an implant)`)); reload();
      } catch (x) { UI.fail(x); }
    });
    on(m, "click", "#clin [data-plan-sign]", async (e, b) => {
      const pl = S().plans.find((x) => x.id === b.dataset.planSign), t = D().planTotals(pl, S().items);
      const sig = await Pages.signature({
        title: L("موافقة المريض على خطة العلاج", "Patient consent to treatment plan"), name: S().p.full_name,
        text: L(`أوافق على خطة العلاج "${planLabel(pl)}" بعدد ${t.count} إجراء و ${t.sessions} جلسة${App.can("billing.view") ? ` وبمبلغ صافي ${money(t.net)}` : ""}. تم شرح الإجراءات والبدائل والمخاطر لي، وأعلم أن الخطة قد تتغير حسب ما يظهر أثناء العلاج.`,
          `I accept the treatment plan "${planLabel(pl)}" — ${t.count} procedures, ${t.sessions} sessions${App.can("billing.view") ? `, net ${money(t.net)}` : ""}. The procedures, alternatives and risks were explained to me, and I understand the plan may change based on clinical findings.`),
      });
      if (!sig) return;
      try {
        await DB.update("treatment_plans", pl.id, { status: "accepted", accepted_at: new Date().toISOString(), accepted_name: sig.name, signature: sig.dataUrl });
        const others = pl.option_group ? S().plans.filter((x) => x.option_group === pl.option_group && x.id !== pl.id && x.status === "proposed") : [];
        for (const o of others) await DB.update("treatment_plans", o.id, { status: "cancelled" });
        UI.toast(L("تمت الموافقة والتوقيع — الخطة صارت ضمن حساب المريض", "Accepted & signed — now on the patient's account")); reload();
      } catch (x) { UI.fail(x); }
    });
    on(m, "click", "#clin [data-item-session]", (e, b) => Pages.sessionFlow({ item: S().items.find((x) => x.id === b.dataset.itemSession), onDone: reload }));
  }

  /* ---------- signature pad ---------- */
  Pages.signature = ({ title, text, name = "" }) => new Promise((res) => {
    let done = false;
    const md = UI.modal({
      title, size: "md",
      body: `<div class="sig-text">${esc(text)}</div>
        ${UI.field(L("الاسم", "Name"), `<input class="input" id="sig-name" value="${esc(name)}">`)}
        <div class="sig-wrap"><canvas id="sig-c" width="900" height="300" aria-label="${L("مكان التوقيع", "Signature area")}"></canvas><span class="sig-hint">${L("وقّع هنا بالإصبع أو القلم", "Sign here with finger or stylus")}</span><button type="button" class="btn sm ghost sig-clear" data-sig-clear>${L("مسح", "Clear")}</button></div>`,
      foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-sig-ok>${icon("check")}${L("تأكيد التوقيع", "Confirm signature")}</button>`,
    });
    const cv = md.$("#sig-c"), ctx = cv.getContext("2d"); let drawing = false, inked = false, last = null;
    const clear = () => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); inked = false; md.$(".sig-hint").hidden = false; };
    clear(); ctx.strokeStyle = "#0E1630"; ctx.lineWidth = 3.2; ctx.lineCap = "round"; ctx.lineJoin = "round";
    const pt = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
    cv.addEventListener("pointerdown", (e) => { drawing = true; last = pt(e); cv.setPointerCapture(e.pointerId); md.$(".sig-hint").hidden = true; });
    cv.addEventListener("pointermove", (e) => { if (!drawing) return; const p = pt(e); ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); last = p; inked = true; });
    const end = () => (drawing = false); cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
    md.$("[data-sig-clear]").addEventListener("click", clear);
    md.$("[data-sig-ok]").addEventListener("click", () => {
      const nm = md.$("#sig-name").value.trim();
      if (!inked) return UI.toast(L("التوقيع مطلوب", "Signature required"), "err");
      if (!nm) return UI.toast(L("اكتب الاسم", "Enter the name"), "err");
      // downscale to keep the stored image small
      const out = document.createElement("canvas"); out.width = 450; out.height = 150; out.getContext("2d").drawImage(cv, 0, 0, 450, 150);
      done = true; md.close(); res({ dataUrl: out.toDataURL("image/png"), name: nm });
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(md.el)) { obs.disconnect(); if (!done) res(null); } });
    obs.observe(document.body, { childList: true });
  });

  Pages.clinical = { html, wire, state: stOf };
})();
