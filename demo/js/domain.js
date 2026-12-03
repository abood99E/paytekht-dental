/* Paytekht Dental — domain rules shared by all pages
   balances, plan totals, appointment statuses, stock levels, and the clinical session transaction */
(function () {
  const { L, Lo } = UI;
  const CAT = window.PTD_CATALOG;

  const APPT = {
    scheduled: { ar: "محجوز", en: "Booked", cls: "s-sched" },
    confirmed: { ar: "مؤكد", en: "Confirmed", cls: "s-conf" },
    arrived:   { ar: "بالانتظار", en: "Waiting", cls: "s-arr" },
    in_chair:  { ar: "على الكرسي", en: "In chair", cls: "s-chair" },
    done:      { ar: "انتهى", en: "Done", cls: "s-done" },
    no_show:   { ar: "لم يحضر", en: "No-show", cls: "s-ns" },
    cancelled: { ar: "ملغي", en: "Cancelled", cls: "s-cxl" },
  };
  const PLAN = {
    proposed: { ar: "مقترحة", en: "Proposed", cls: "" }, accepted: { ar: "موافق عليها", en: "Accepted", cls: "info" },
    in_progress: { ar: "قيد العلاج", en: "In progress", cls: "warn" }, completed: { ar: "مكتملة", en: "Completed", cls: "ok" },
    cancelled: { ar: "ملغاة", en: "Cancelled", cls: "mute" },
  };
  const ITEM = {
    planned: { ar: "مخطط", en: "Planned", cls: "" }, in_progress: { ar: "جاري", en: "In progress", cls: "warn" },
    done: { ar: "منجز", en: "Done", cls: "ok" }, cancelled: { ar: "ملغي", en: "Cancelled", cls: "mute" },
  };
  const LAB = {
    sent: { ar: "مرسل للمختبر", en: "Sent", cls: "info" }, received: { ar: "وصل من المختبر", en: "Received", cls: "warn" },
    delivered: { ar: "سُلّم للمريض", en: "Delivered", cls: "ok" }, remake: { ar: "إعادة", en: "Remake", cls: "bad" },
  };
  const METHOD = { cash: { ar: "نقداً", en: "Cash" }, card: { ar: "بطاقة", en: "Card" }, transfer: { ar: "تحويل", en: "Transfer" }, other: { ar: "أخرى", en: "Other" } };
  const label = (map, k) => Lo(map[k]) || k;
  const statusPill = (map, k) => UI.pill(label(map, k), map[k]?.cls || "");
  const BILLABLE_PLAN = ["accepted", "in_progress", "completed"];

  /* ---------- money ---------- */
  // charges come from accepted plans (agreed treatment price), minus discounts; payments reduce the balance
  function ledger({ plans, items, payments }) {
    const live = new Set(plans.filter((p) => BILLABLE_PLAN.includes(p.status)).map((p) => p.id));
    const charges = items.filter((i) => live.has(i.plan_id) && i.status !== "cancelled").reduce((a, i) => a + Number(i.price), 0)
      - plans.filter((p) => live.has(p.id)).reduce((a, p) => a + Number(p.discount || 0), 0);
    const paid = payments.reduce((a, p) => a + Number(p.amount), 0);
    const doneValue = items.filter((i) => live.has(i.plan_id) && i.status === "done").reduce((a, i) => a + Number(i.price), 0);
    return { charges, paid, balance: charges - paid, doneValue };
  }
  function planTotals(plan, items) {
    const its = items.filter((i) => i.plan_id === plan.id && i.status !== "cancelled");
    const gross = its.reduce((a, i) => a + Number(i.price), 0);
    const sessions = its.reduce((a, i) => a + i.sessions_total, 0), done = its.reduce((a, i) => a + Math.min(i.sessions_done, i.sessions_total), 0);
    return { gross, net: gross - Number(plan.discount || 0), sessions, done, progress: sessions ? done / sessions : 0, count: its.length };
  }

  /* ---------- stock ---------- */
  function stockLevels(moves) {
    const m = {};
    for (const x of moves) { const k = x.item_id + "|" + x.location_id; m[k] = (m[k] || 0) + Number(x.qty); }
    return { at: (item, loc) => Math.round((m[item + "|" + loc] || 0) * 100) / 100, raw: m,
      total: (item) => Math.round(Object.entries(m).filter(([k]) => k.startsWith(item + "|")).reduce((a, [, v]) => a + v, 0) * 100) / 100 };
  }

  /* ---------- the clinical session transaction ----------
     records what was done, deducts materials from the doctor's stock, advances the item/plan,
     updates the tooth chart when the procedure finishes, and closes the appointment */
  async function completeSession({ item, appointment, doctorId, stepsDone, notes, materials }) {
    const proc = App.proc(item.procedure_id);
    const sessionNo = Math.min(item.sessions_done + 1, item.sessions_total);
    const loc = App.ref.locations.find((l) => l.doctor_id === doctorId);
    const mats = (materials || []).filter((m) => Number(m.qty) > 0).map((m) => {
      const it = App.item(m.item_id);
      return { item_id: m.item_id, name: it?.name || "", qty: Number(m.qty), unit_cost: Number(it?.unit_cost || 0) };
    });
    const cost = Math.round(mats.reduce((a, m) => a + m.qty * m.unit_cost, 0));
    const visit = await DB.insert("visits", {
      patient_id: item.patient_id, doctor_id: doctorId, appointment_id: appointment?.id || null, item_id: item.id,
      session_no: sessionNo, steps_done: stepsDone || [], notes: notes || "", materials: mats, materials_cost: cost,
    });
    if (loc && mats.length) {
      await DB.insert("stock_moves", mats.map((m) => ({ item_id: m.item_id, location_id: loc.id, qty: -m.qty, kind: "consume", unit_cost: m.unit_cost, ref: visit.id, note: item.name })));
    }
    const done = item.sessions_done + 1 >= item.sessions_total;
    const patch = { sessions_done: Math.min(item.sessions_done + 1, item.sessions_total), status: done ? "done" : "in_progress" };
    if (!item.doctor_id) patch.doctor_id = doctorId;
    if (done) patch.completed_at = new Date().toISOString();
    await DB.update("treatment_items", item.id, patch);
    if (done && proc?.result_condition && item.tooth)
      await DB.insert("tooth_conditions", { patient_id: item.patient_id, tooth: item.tooth, surfaces: item.surfaces || [], condition: proc.result_condition, note: item.name, item_id: item.id });
    // plan status follows its items
    const siblings = await DB.list("treatment_items", { eq: { plan_id: item.plan_id } });
    const merged = siblings.map((s) => (s.id === item.id ? { ...s, ...patch } : s)).filter((s) => s.status !== "cancelled");
    const plan = await DB.get("treatment_plans", item.plan_id);
    if (plan) {
      const st = merged.every((s) => s.status === "done") ? "completed" : "in_progress";
      if (plan.status !== st) await DB.update("treatment_plans", plan.id, { status: st });
    }
    if (appointment && appointment.status !== "done") await DB.update("appointments", appointment.id, { status: "done" });
    return { visit, done, cost, missingStock: !loc };
  }

  /* ---------- WhatsApp reminder ---------- */
  function waLink(phone, text) {
    let p = String(phone || "").replace(/\D/g, "");
    if (p.startsWith("0")) p = "964" + p.slice(1);
    return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
  }
  function reminderText(a, patient, doctor) {
    const c = App.clinic;
    return L(
      `مرحباً ${patient.full_name}،\nنذكّركم بموعدكم في ${c.name} يوم ${UI.dateLong(a.starts_at)} الساعة ${UI.time12(a.starts_at)}${doctor ? ` مع ${doctor.full_name}` : ""}.\nللتأكيد أو التأجيل يرجى الرد على هذه الرسالة.`,
      `Hello ${patient.full_name},\nReminder of your appointment at ${c.name} on ${UI.dateLong(a.starts_at)} at ${UI.time12(a.starts_at)}${doctor ? ` with ${doctor.full_name}` : ""}.\nPlease reply to confirm or reschedule.`);
  }


  /* ---------- chart-driven treatment ----------
     the clinic's procedure list is keyed by code; variants are picked from the tooth itself */
  const byCode = (code) => App.ref.procedures.find((p) => p.code === code && p.is_active !== false);
  function resolveProc(proc, tooth, surfaces = []) {
    if (!proc || !tooth) return proc;
    const k = Pages.toothKind(tooth), prim = Pages.isPrimary(tooth), c = proc.code || "";
    let want = c;
    if (/^RCT-(ANT|PRE|MOL)$/.test(c)) want = prim ? "PULPOT" : k === "mol" ? "RCT-MOL" : k === "pre" ? "RCT-PRE" : "RCT-ANT";
    else if (/^COMP-(1|2|ANT)$/.test(c)) want = !prim && (k === "inc" || k === "can") ? "COMP-ANT" : surfaces.length >= 2 ? "COMP-2" : "COMP-1";
    else if (c === "EXT" && prim) want = "EXT-PRIM";
    else if (c === "EXT-PRIM" && !prim) want = "EXT";
    return (want !== c && byCode(want)) || proc;
  }
  const PHASES = { 1: ["عاجل وألم", "Urgent & pain relief"], 2: ["علاج المرض", "Disease control"], 3: ["تعويضات وتجميل", "Restoration & aesthetics"], 4: ["وقاية ومتابعة", "Prevention & maintenance"] };
  const phaseOf = (proc) => ({ diagnosis: 1, surgery: 1, endo: 1, perio: 2, restorative: 2, pedo: 2, prostho: 3, implant: 3, cosmetic: 3, ortho: 3, preventive: 4 }[proc?.category] || 2);
  // what the findings on a tooth call for
  function suggest(tooth, st) {
    const out = [], add = (code, reason, surfaces = []) => { const p = resolveProc(byCode(code), tooth, surfaces); if (p && !out.some((x) => x.proc.id === p.id)) out.push({ proc: p, surfaces, reason }); };
    const caries = Object.entries(st.surf).filter(([, v]) => v.c === "caries").map(([s]) => s);
    if (st.flags.abscess) Pages.isPrimary(tooth) ? add("EXT-PRIM", L("خراج بسن لبني", "Abscess on primary tooth")) : add("RCT-MOL", L("خراج", "Abscess"));
    if (caries.length) add(caries.length >= 3 && !Pages.isAnterior(tooth) ? "CROWN-ZR" : "COMP-1", L(`تسوس ${caries.join("")}`, `Caries ${caries.join("")}`), caries);
    if (st.root?.c === "rct" && !st.crown && !Pages.isAnterior(tooth)) add("CROWN-ZR", L("ضرس معالج عصب بدون تاج", "RCT tooth without a crown"));
    if (st.flags.fracture) add("CROWN-ZR", L("كسر", "Fracture"));
    if (st.flags.impacted && tooth % 10 === 8) add("EXT-WIS", L("ضرس عقل مطمور", "Impacted wisdom tooth"));
    if (st.flags.mobility) add("EXT", L("تخلخل", "Mobility"));
    if (st.missing && !st.implant && !st.pontic) { add("IMPLANT", L("سن مفقود", "Missing tooth")); add("BRIDGE", L("سن مفقود", "Missing tooth")); }
    return out;
  }

  const medicalAlerts = (p) => [...(p.allergies ? [L("حساسية: ", "Allergy: ") + p.allergies] : []), ...(p.conditions || []).map((c) => Lo(CAT.MEDICAL[c]) || c)];
  const procName = (p) => (p ? (UI.lang === "en" && p.name_en ? p.name_en : UI.lang === "ar" ? p.name_ar : p[`name_${UI.lang}`] || UI.translate(p.name_ar)) : "");
  const itemName = (i) => { const p = App.proc(i.procedure_id); return p ? procName(p) : i.name; };
  const toothLabel = (i) => (i.tooth ? `${L("سن", "Tooth")} ${i.tooth}${i.surfaces?.length ? " (" + i.surfaces.join("") + ")" : ""}` : "");

  window.Domain = { resolveProc, suggest, phaseOf, PHASES, byCode, APPT, PLAN, ITEM, LAB, METHOD, label, statusPill, ledger, planTotals, stockLevels, completeSession, waLink, reminderText, medicalAlerts, procName, itemName, toothLabel, BILLABLE_PLAN };
})();
