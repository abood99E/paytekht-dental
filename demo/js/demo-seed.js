/* Paytekht Dental — demo clinic generator (used only in demo mode)
   Builds a consistent, realistic dataset relative to "today": history where every completed
   session consumed stock from the doctor's drawer, payments, lab orders, expenses, and a live day. */
(function () {
  window.PTD_DEMO_SEED = function () {
    const { PROCEDURES, SUPPLIES } = window.PTD_CATALOG;
    // deterministic PRNG so the demo looks the same every reset
    let seed = 20261129;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    const id = () => "d" + Math.floor(rnd() * 1e15).toString(36) + Math.floor(rnd() * 1e15).toString(36);
    const iso = (d) => d.toISOString();
    const dateOnly = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const now = new Date();
    const dayAt = (offset, h, m = 0) => { const d = new Date(now); d.setDate(d.getDate() + offset); d.setHours(h, m, 0, 0); return d; };

    const clinicId = "demo-clinic";
    const clinic = {
      id: clinicId, name: "مجمع النخبة التخصصي لطب الأسنان", phone: "0770 000 0000", address: "الموصل — الدواسة", currency: "IQD",
      settings: { open: "10:00", close: "22:00", slot: 15, receipt_footer: "شكراً لثقتكم — نتمنى لكم ابتسامة صحية" },
      plan: "pro", status: "active", paid_until: iso(dayAt(320, 0)), created_at: iso(dayAt(-400, 9)),
    };
    const U = (key, full_name, role, extra = {}) => ({
      id: "u-" + key, clinic_id: clinicId, email: `${key}@demo.paytekht`, password: "demo1234", full_name, role, phone: "",
      color: "#2E4BD8", commission_pct: 0, is_doctor: false, is_active: true, created_at: iso(dayAt(-400, 9)), ...extra,
    });
    const users = [
      U("owner", "د. أحمد الحمداني", "owner", { is_doctor: true, color: "#E5484D" }),
      U("sara", "د. سارة العبيدي", "doctor", { color: "#3E63DD", commission_pct: 40 }),
      U("yousef", "د. يوسف الطائي", "doctor", { color: "#8E4EC6", commission_pct: 35 }),
      U("zainab", "زينب علي", "secretary"),
      U("hussein", "حسين محمد", "assistant"),
      U("maryam", "مريم خالد", "accountant"),
    ];
    const doctors = users.filter((u) => u.role === "doctor" || u.is_doctor);

    const chairs = [1, 2, 3].map((n) => ({ id: "c-" + n, clinic_id: clinicId, name: `كرسي ${n}`, sort: n }));

    // ---------------------------------------------------------------- inventory
    const inventory_items = SUPPLIES.map((s) => ({
      id: "i-" + s.sku, clinic_id: clinicId, name: s.name_ar || s.name, sku: s.sku, category: s.category, unit: s.unit,
      unit_cost: s.unit_cost, min_qty: s.unit_cost < 1000 ? 100 : s.unit_cost < 10000 ? 4 : 2, is_active: true,
    }));
    const itemBySku = Object.fromEntries(inventory_items.map((i) => [i.sku, i]));
    const store = { id: "l-store", clinic_id: clinicId, name: "المخزن الرئيسي", kind: "store", doctor_id: null };
    const stock_locations = [store, ...doctors.map((d) => ({ id: "l-" + d.id, clinic_id: clinicId, name: d.full_name, kind: "doctor", doctor_id: d.id }))];
    const locOf = (docId) => stock_locations.find((l) => l.doctor_id === docId);
    const stock_moves = [];
    const expenses = [];
    const bal = {};
    const move = (item, loc, qty, kind, at, extra = {}) => (bal[item.id + "|" + loc.id] = (bal[item.id + "|" + loc.id] || 0) + qty, stock_moves.push({ id: id(), clinic_id: clinicId, item_id: item.id, location_id: loc.id, qty: Math.round(qty * 100) / 100, kind, unit_cost: item.unit_cost, ref: null, note: "", by_user: "u-hussein", at: iso(at), ...extra }));

    // two purchase rounds from Paytekht, each split into doctors' drawers
    [-80, -35].forEach((off, round) => {
      let total = 0;
      for (const it of inventory_items) {
        const q = it.unit_cost < 1000 ? int(70, 140) : it.unit_cost < 10000 ? int(2, 5) : int(1, 3);
        move(it, store, q, "in", dayAt(off, 11), { note: round ? "طلبية بايتخت #2" : "طلبية بايتخت #1" });
        total += q * it.unit_cost;
        for (const d of doctors) {
          const t = Math.floor(q / (doctors.length + 1.3));
          if (t < 1) continue;
          const ref = id();
          move(it, store, -t, "transfer", dayAt(off, 12), { ref, note: "تحويل إلى " + d.full_name });
          move(it, locOf(d.id), t, "transfer", dayAt(off, 12), { ref, note: "من المخزن الرئيسي" });
        }
      }
      expenses.push({ id: id(), clinic_id: clinicId, category: "materials", amount: Math.round(total / 1000) * 1000, spent_on: dateOnly(dayAt(off, 11)), note: `فاتورة بايتخت #${round + 1}`, doctor_id: null, by_user: "u-maryam", created_at: iso(dayAt(off, 11)) });
    });

    // ---------------------------------------------------------------- procedures
    const procedures = PROCEDURES.map((p, i) => ({
      id: "p-" + p.code, clinic_id: clinicId, code: p.code, category: p.category, name_ar: p.name_ar, name_en: p.name_en,
      price: p.price, sessions: p.sessions, duration_min: p.duration_min, per_tooth: p.per_tooth, result_condition: p.result_condition || null,
      lab_cost: p.lab_cost || 0, protocol: p.protocol, sort: (i + 1) * 10, is_active: true,
      materials: (p.materials || []).filter(([sku]) => itemBySku[sku]).map(([sku, qty]) => ({ item_id: itemBySku[sku].id, qty })),
    }));
    const proc = Object.fromEntries(procedures.map((p) => [p.code, p]));

    // ---------------------------------------------------------------- patients
    const male = ["محمد", "علي", "حسن", "عمر", "أحمد", "يوسف", "مصطفى", "خالد", "زياد", "عبدالله", "سيف", "إبراهيم", "حيدر", "مهند", "بلال", "ياسر", "فراس", "عثمان", "رامي", "نزار"];
    const female = ["فاطمة", "زينب", "مريم", "نور", "سارة", "رنا", "هبة", "آية", "دعاء", "رغد", "شهد", "ريم", "ميس", "إسراء", "غدير", "تبارك", "رقية", "لبنى", "سجى", "هديل"];
    const fathers = ["محمد", "علي", "حسين", "جاسم", "صالح", "عبدالكريم", "ناظم", "فاضل", "سالم", "طارق", "وليد", "نبيل", "قاسم", "رعد", "هاشم"];
    const families = ["الجبوري", "العبيدي", "الطائي", "الحمداني", "الدليمي", "النعيمي", "السبعاوي", "الحيالي", "اللهيبي", "الشمري", "البياتي", "الزبيدي", "العزاوي", "الراوي", "الموصلي"];
    const patients = [];
    for (let i = 1; i <= 140; i++) {
      const g = rnd() < 0.52 ? "f" : "m";
      const age = rnd() < 0.15 ? int(6, 13) : int(16, 70);
      const conds = [];
      if (age > 45 && rnd() < 0.35) conds.push("diabetes");
      if (age > 40 && rnd() < 0.3) conds.push("hypertension");
      if (age > 55 && rnd() < 0.15) conds.push("anticoagulant");
      if (age > 50 && rnd() < 0.1) conds.push("cardiac");
      if (g === "f" && age > 20 && age < 38 && rnd() < 0.08) conds.push("pregnancy");
      if (g === "m" && age > 18 && rnd() < 0.3) conds.push("smoker");
      if (rnd() < 0.06) conds.push("asthma");
      const bd = new Date(now.getFullYear() - age, int(0, 11), int(1, 28));
      patients.push({
        id: "pt-" + i, clinic_id: clinicId, file_no: i,
        full_name: `${pick(g === "f" ? female : male)} ${pick(fathers)} ${pick(families)}`,
        phone: "07" + pick(["70", "71", "72", "73", "50", "51", "80", "81"]) + String(int(1000000, 9999999)),
        gender: g, birth_date: dateOnly(bd), address: pick(["الدواسة", "الزهور", "المجموعة الثقافية", "حي الجامعة", "النبي يونس", "الحدباء", "الكرامة", "السكر", "المثنى", "النور"]),
        allergies: rnd() < 0.08 ? pick(["بنسلين", "لاتكس", "أسبرين"]) : "", conditions: conds,
        medications: conds.includes("anticoagulant") ? "Warfarin 5mg" : conds.includes("diabetes") ? "Metformin 500mg" : "",
        notes: "", referred_by: rnd() < 0.3 ? pick(["إنستغرام", "صديق", "فيسبوك", "مريض سابق", "إعلان"]) : "",
        created_at: iso(dayAt(-int(20, 380), 12)),
      });
    }

    // ---------------------------------------------------------------- clinical history
    const appointments = [], visits = [], payments = [], treatment_plans = [], treatment_items = [], lab_orders = [], tooth_conditions = [];
    const usedSlots = new Set();
    const slot = (off, doc, prefH) => {
      for (let tries = 0; tries < 40; tries++) {
        const h = Math.min(21, Math.max(10, prefH ?? int(10, 21))) , m = pick([0, 15, 30, 45]);
        const k = `${off}|${doc}|${h}|${m}`;
        if (!usedSlots.has(k)) { usedSlots.add(k); usedSlots.add(`${off}|${doc}|${h}|${(m + 15) % 60}`); return dayAt(off, h, m); }
        prefH = undefined;
      }
      return dayAt(off, int(10, 21), 0);
    };
    const anyTooth = () => pick([11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 31, 32, 33, 34, 35, 36, 37, 41, 42, 43, 44, 45, 46, 47]);
    const molar = () => pick([16, 17, 26, 27, 36, 37, 46, 47]);
    const premolar = () => pick([14, 15, 24, 25, 34, 35, 44, 45]);
    const anterior = () => pick([11, 12, 13, 21, 22, 23]);
    const toothFor = (code) => code === "RCT-MOL" ? molar() : code === "RCT-PRE" ? premolar() : ["RCT-ANT", "VENEER", "COMP-ANT"].includes(code) ? anterior() : code === "EXT-WIS" ? pick([18, 28, 38, 48]) : anyTooth();
    const SURF = { "COMP-1": [["O"]], "COMP-2": [["M", "O"], ["O", "D"], ["M", "O", "D"]], "COMP-ANT": [["M", "B"], ["D", "B"]], GIC: [["B"]], SEAL: [["O"]], TEMP: [["O"]] };

    // typical case mixes
    const CASES = [
      ["EXAM", "SCALE"], ["EXAM", "COMP-1", "COMP-2"], ["EXAM", "RCT-MOL", "CROWN-ZR"], ["EXAM", "RCT-PRE", "POST", "CROWN-PFM"],
      ["EXAM", "EXT"], ["EXAM", "EXT-WIS"], ["EXAM", "COMP-2", "SCALE"], ["EXAM", "VENEER", "VENEER"], ["EXAM", "WHITEN", "SCALE"],
      ["EXAM", "IMPLANT"], ["EXAM", "RCT-ANT", "COMP-ANT"], ["EXAM", "PULPOT", "SEAL"], ["EXAM", "EXT-PRIM", "SPACE-M"], ["EXAM", "OPG", "EXT-SURG"],
      ["EXAM", "DENT-PD"], ["EXAM", "GIC", "FLUOR"], ["EXAM", "COMP-1", "RCT-MOL"],
    ];
    const DOC_FOR = (code) => ["RCT-MOL", "RCT-PRE", "RCT-ANT", "RE-RCT", "PULPOT"].includes(code) ? "u-sara"
      : ["IMPLANT", "EXT-WIS", "EXT-SURG"].includes(code) ? "u-yousef" : pick(["u-owner", "u-sara", "u-yousef", "u-owner"]);

    function consume(proc, docId, at, visitId) {
      const loc = locOf(docId); let cost = 0; const used = [];
      for (const m of proc.materials) {
        const it = inventory_items.find((i) => i.id === m.item_id);
        // the assistant refills the doctor's drawer from the store when it runs low
        if ((bal[it.id + "|" + loc.id] || 0) < m.qty) {
          const t = Math.max(Math.ceil(m.qty * 4), it.unit_cost < 1000 ? 40 : 1);
          if ((bal[it.id + "|" + store.id] || 0) < t) {
            const q = Math.max(t, it.unit_cost < 1000 ? 200 : it.unit_cost < 10000 ? 6 : 3);
            move(it, store, q, "in", new Date(at.getTime() - 86400000), { note: "طلبية بايتخت إضافية" });
            expenses.push({ id: id(), clinic_id: clinicId, category: "materials", amount: q * it.unit_cost, spent_on: dateOnly(new Date(at.getTime() - 86400000)), note: "بايتخت — " + it.name, doctor_id: null, by_user: "u-maryam", created_at: iso(at) });
          }
          const ref = id(), tAt = new Date(at.getTime() - 3600000);
          move(it, store, -t, "transfer", tAt, { ref, note: "تحويل إلى " + users.find((u) => u.id === docId).full_name });
          move(it, loc, t, "transfer", tAt, { ref, note: "من المخزن الرئيسي" });
        }
        move(it, loc, -m.qty, "consume", at, { ref: visitId, by_user: docId, note: proc.name_ar });
        cost += m.qty * it.unit_cost; used.push({ item_id: it.id, name: it.name, qty: m.qty, unit_cost: it.unit_cost });
      }
      return { cost: Math.round(cost), used };
    }

    let pIdx = 0;
    const histPatients = patients.slice(0, 130).flatMap((p) => (rnd() < 0.55 ? [p, p] : [p]));
    for (const pt of histPatients) {
      const startOff = -int(5, 95);
      const mix = pick(CASES).filter((c) => !(c === "SEAL" || c === "PULPOT" || c === "EXT-PRIM" || c === "SPACE-M") || (new Date(pt.birth_date) > dayAt(-365 * 14, 0)));
      if (!mix.length) continue;
      const leadDoc = DOC_FOR(mix[1] || mix[0]);
      const plan = { id: id(), clinic_id: clinicId, patient_id: pt.id, doctor_id: leadDoc, title: "خطة علاج", status: "accepted", discount: rnd() < 0.25 ? pick([5000, 10000, 25000]) : 0, notes: "", created_at: iso(dayAt(startOff, 12)) };
      // ~12% stay as proposals the patient hasn't accepted yet
      const proposedOnly = rnd() < 0.12;
      if (proposedOnly) plan.status = "proposed";
      treatment_plans.push(plan);
      let off = startOff, allDone = true, planTotal = 0, chainTooth = null;
      for (const code of mix) {
        const p = proc[code]; if (!p) continue;
        const doc = code === "EXAM" ? leadDoc : DOC_FOR(code);
        // RCT → post → crown, extraction → space maintainer: the same tooth
        const chained = ["POST", "CROWN-ZR", "CROWN-PFM", "SPACE-M"].includes(code) || (code === "COMP-ANT" && chainTooth);
        const tooth = p.per_tooth ? (chained && chainTooth ? chainTooth : toothFor(code)) : null;
        if (code.startsWith("RCT") || code.startsWith("EXT")) chainTooth = tooth;
        const item = { id: id(), clinic_id: clinicId, plan_id: plan.id, patient_id: pt.id, procedure_id: p.id, name: p.name_ar, tooth,
          surfaces: SURF[code] ? pick(SURF[code]) : [], price: p.price, sessions_total: p.sessions, sessions_done: 0, status: "planned",
          doctor_id: doc, lab_cost: p.lab_cost, notes: "", completed_at: null, created_at: plan.created_at,
          phase: ({ diagnosis: 1, surgery: 1, endo: 1, perio: 2, restorative: 2, pedo: 2, prostho: 3, implant: 3, cosmetic: 3, ortho: 3, preventive: 4 })[p.category] || 2, region: "", group_key: "", role: "" };
        treatment_items.push(item); planTotal += item.price;
        if (tooth && ["COMP-1", "COMP-2", "COMP-ANT", "GIC", "RCT-MOL", "RCT-PRE", "RCT-ANT"].includes(code))
          tooth_conditions.push({ id: id(), clinic_id: clinicId, patient_id: pt.id, tooth, surfaces: item.surfaces, condition: code.startsWith("RCT") ? "abscess" : "caries", note: "", recorded_by: leadDoc, created_at: plan.created_at });
        if (proposedOnly) { allDone = false; continue; }
        // perform sessions while they fall in the past
        const sessionsToDo = p.sessions > 6 ? int(2, 6) : p.sessions;
        for (let s = 1; s <= sessionsToDo; s++) {
          if (off >= 0) break;
          const at = slot(off, doc);
          const ap = { id: id(), clinic_id: clinicId, patient_id: pt.id, doctor_id: doc, chair_id: pick(chairs).id, starts_at: iso(at), duration_min: p.duration_min,
            status: rnd() < 0.04 ? "no_show" : "done", reason: p.name_ar + (p.sessions > 1 ? ` (جلسة ${s}/${p.sessions})` : ""), item_id: item.id, notes: "", created_by: "u-zainab", created_at: iso(dayAt(off - 3, 12)) };
          appointments.push(ap);
          if (ap.status === "no_show") { off += int(2, 5); s--; continue; }
          const v = { id: id(), clinic_id: clinicId, patient_id: pt.id, doctor_id: doc, appointment_id: ap.id, item_id: item.id, session_no: s,
            steps_done: (p.protocol[s - 1] || p.protocol[p.protocol.length - 1]).steps.map((_, i) => i), notes: pick(["", "", "المريض تحمّل الإجراء بشكل جيد", "تم إعطاء تعليمات ما بعد العلاج", "ألم بسيط، وصفة مسكن"]),
            materials: [], materials_cost: 0, created_at: iso(new Date(at.getTime() + p.duration_min * 60000)) };
          const c = consume(p, doc, at, v.id); v.materials = c.used; v.materials_cost = c.cost;
          visits.push(v);
          item.sessions_done = s; item.status = s >= p.sessions ? "done" : "in_progress";
          if (item.status === "done") {
            item.completed_at = v.created_at;
            if (p.result_condition && tooth) tooth_conditions.push({ id: id(), clinic_id: clinicId, patient_id: pt.id, tooth, surfaces: item.surfaces, condition: p.result_condition, note: "", recorded_by: doc, created_at: v.created_at, item_id: item.id });
          }
          if (p.lab_cost && s === 1) lab_orders.push({ id: id(), clinic_id: clinicId, patient_id: pt.id, item_id: item.id, doctor_id: doc, lab_name: pick(["مختبر الرافدين", "مختبر النور الرقمي", "Digital Smile Lab"]),
            work: p.name_ar + (tooth ? ` — سن ${tooth}` : ""), shade: pick(["A1", "A2", "A3", "B1", "BL2"]), cost: p.lab_cost, status: "sent", sent_at: dateOnly(at), due_at: dateOnly(dayAt(off + 7, 0)), notes: "", created_at: iso(at) });
          off += p.sessions > 1 ? int(5, 10) : int(0, 3);
        }
        if (item.status !== "done") allDone = false;
        off += int(1, 6);
      }
      if (!proposedOnly) plan.status = allDone ? "completed" : treatment_items.some((i) => i.plan_id === plan.id && i.sessions_done > 0) ? "in_progress" : "accepted";
      // payments follow the work: a deposit at acceptance, then roughly what each finished procedure cost
      if (!proposedOnly) {
        const pay = (amt, when) => { amt = Math.round(amt / 5000) * 5000; if (amt <= 0 || when > now) return 0;
          payments.push({ id: id(), clinic_id: clinicId, patient_id: pt.id, plan_id: plan.id, amount: amt, method: rnd() < 0.85 ? "cash" : pick(["card", "transfer"]), note: "", received_by: "u-zainab", paid_at: iso(when) }); return amt; };
        const net = planTotal - plan.discount;
        const target = allDone ? (rnd() < 0.82 ? net : net * pick([0.6, 0.8])) : net * pick([0.5, 0.7, 0.9]);
        let paid = net > 150000 ? pay(net * 0.3, dayAt(startOff, int(11, 19), pick([0, 30]))) : 0;
        const done = treatment_items.filter((i) => i.plan_id === plan.id && i.status === "done").sort((a, b) => a.completed_at.localeCompare(b.completed_at));
        for (const it of done) { if (paid >= target) break; paid += pay(Math.min(it.price, target - paid), new Date(new Date(it.completed_at).getTime() + 20 * 60000)); }
        const started = treatment_items.filter((i) => i.plan_id === plan.id && i.status === "in_progress");
        for (const it of started) { if (paid >= target) break; const v = visits.filter((x) => x.item_id === it.id).pop(); if (v) paid += pay(Math.min(it.price * 0.5, target - paid), new Date(new Date(v.created_at).getTime() + 20 * 60000)); }
      }
      pIdx++;
    }
    // lab orders progress with time
    for (const l of lab_orders) {
      const it = treatment_items.find((i) => i.id === l.item_id);
      l.status = it && it.status === "done" ? "delivered" : new Date(l.due_at) < now ? "received" : "sent";
    }
    // a few untreated findings for the chart
    for (const pt of patients.slice(10, 90)) if (rnd() < 0.5) tooth_conditions.push({ id: id(), clinic_id: clinicId, patient_id: pt.id, tooth: anyTooth(), surfaces: pick([["O"], ["M", "O"], ["B"]]), condition: "caries", note: "", recorded_by: "u-owner", created_at: iso(dayAt(-int(5, 60), 13)) });
    // work done before the patient came to us (drawn blue on the chart)
    for (const pt of patients.slice(0, 120)) {
      if (rnd() > 0.5) continue;
      const at = iso(dayAt(-int(120, 400), 12)), push = (tooth, condition, surfaces = []) => tooth_conditions.push({ id: id(), clinic_id: clinicId, patient_id: pt.id, tooth, surfaces, condition, note: "", recorded_by: "u-owner", created_at: at });
      for (let k = int(1, 3); k > 0; k--) push(pick([16, 17, 26, 27, 36, 37, 46, 47, 14, 15, 24, 25, 34, 35, 44, 45]), "filled", pick([["O"], ["M", "O"], ["O", "D"], ["M", "O", "D"]]));
      if (rnd() < 0.35) { const t = pick([16, 26, 36, 46, 15, 25]); push(t, "rct"); push(t, "crown"); }
      if (rnd() < 0.12) { push(11, "crown"); push(21, "crown"); }
    }
    for (const pt of patients.slice(0, 90)) if (rnd() < 0.3) tooth_conditions.push({ id: id(), clinic_id: clinicId, patient_id: pt.id, tooth: pick([18, 28, 38, 48, 36, 46]), surfaces: [], condition: "missing", note: "", recorded_by: "u-owner", created_at: iso(dayAt(-int(60, 300), 13)) });

    // ---------------------------------------------------------------- today & upcoming
    const nowH = now.getHours() + now.getMinutes() / 60;
    const openItems = treatment_items.filter((i) => i.status === "in_progress" || (i.status === "planned" && treatment_plans.find((p) => p.id === i.plan_id)?.status !== "proposed"));
    const todayPlan = [];
    const hours = [10, 10.5, 11, 12, 13, 14, 15.5, 16, 17, 17.5, 18.5, 19, 20, 20.5];
    hours.forEach((h, n) => {
      const doc = doctors[n % doctors.length].id;
      const past = h + 0.75 < nowH;
      const it = past ? null : openItems.find((i) => i.doctor_id === doc && !todayPlan.includes(i.id));
      const at = dayAt(0, Math.floor(h), (h % 1) * 60);
      let st = "scheduled";
      if (h + 0.75 < nowH) st = rnd() < 0.9 ? "done" : "no_show";
      else if (h <= nowH) st = n % 2 ? "in_chair" : "arrived";
      else if (rnd() < 0.5) st = "confirmed";
      if (it) {
        todayPlan.push(it.id);
        const p = procedures.find((x) => x.id === it.procedure_id);
        appointments.push({ id: id(), clinic_id: clinicId, patient_id: it.patient_id, doctor_id: doc, chair_id: chairs[n % 3].id, starts_at: iso(at), duration_min: p.duration_min,
          status: st, reason: `${it.name}${it.sessions_total > 1 ? ` (جلسة ${it.sessions_done + 1}/${it.sessions_total})` : ""}`, item_id: it.id, notes: "", created_by: "u-zainab", created_at: iso(dayAt(-4, 12)) });
      } else {
        const pt = patients[130 + (n % 10)];
        appointments.push({ id: id(), clinic_id: clinicId, patient_id: pt.id, doctor_id: doc, chair_id: chairs[n % 3].id, starts_at: iso(at), duration_min: 15,
          status: st, reason: "كشفية — مريض جديد", item_id: null, notes: "", created_by: "u-zainab", created_at: iso(dayAt(-2, 12)) });
      }
    });
    for (let d = 1; d <= 14; d++) {
      if (dayAt(d, 12).getDay() === 5) continue;   // Friday off
      for (let k = 0; k < int(4, 8); k++) {
        const doc = pick(doctors).id;
        const it = openItems.find((i) => i.doctor_id === doc && !todayPlan.includes(i.id));
        const at = slot(d, doc);
        if (it) {
          todayPlan.push(it.id);
          const p = procedures.find((x) => x.id === it.procedure_id);
          appointments.push({ id: id(), clinic_id: clinicId, patient_id: it.patient_id, doctor_id: doc, chair_id: pick(chairs).id, starts_at: iso(at), duration_min: p.duration_min,
            status: rnd() < 0.4 ? "confirmed" : "scheduled", reason: `${it.name}${it.sessions_total > 1 ? ` (جلسة ${it.sessions_done + 1}/${it.sessions_total})` : ""}`, item_id: it.id, notes: "", created_by: "u-zainab", created_at: iso(dayAt(-1, 12)) });
        } else {
          appointments.push({ id: id(), clinic_id: clinicId, patient_id: pick(patients).id, doctor_id: doc, chair_id: pick(chairs).id, starts_at: iso(at), duration_min: 30,
            status: "scheduled", reason: pick(["مراجعة", "كشفية", "تنظيف", "متابعة بعد العلاج"]), item_id: null, notes: "", created_by: "u-zainab", created_at: iso(dayAt(-1, 12)) });
        }
      }
    }
    // today's money so the dashboard is alive
    for (const a of appointments.filter((a) => a.status === "done" && new Date(a.starts_at).toDateString() === now.toDateString()))
      payments.push({ id: id(), clinic_id: clinicId, patient_id: a.patient_id, plan_id: null, amount: pick([25000, 35000, 50000, 75000]), method: "cash", note: "", received_by: "u-zainab", paid_at: iso(new Date(new Date(a.starts_at).getTime() + 40 * 60000)) });

    // ---------------------------------------------------------------- monthly expenses (3 months)
    for (let mo = 3; mo >= 0; mo--) {
      const first = new Date(now.getFullYear(), now.getMonth() - mo, 1, 10);
      const ex = (category, amount, day, note, doctor_id = null) => {
        const d = new Date(first); d.setDate(day);
        if (d > now) return;
        expenses.push({ id: id(), clinic_id: clinicId, category, amount, spent_on: dateOnly(d), note, doctor_id, by_user: "u-maryam", created_at: iso(d) });
      };
      ex("rent", 1500000, 1, "إيجار العيادة");
      ex("salaries", 750000, 28, "راتب السكرتيرة"); ex("salaries", 600000, 28, "راتب المساعد"); ex("salaries", 500000, 28, "راتب المحاسبة");
      ex("utilities", 350000, 5, "اشتراك المولدة"); ex("utilities", 120000, 12, "كهرباء وطنية + ماء");
      ex("internet", 50000, 3, "إنترنت فايبر"); ex("sterilization", int(60, 120) * 1000, 15, "أكياس وتعقيم");
      ex("marketing", 200000, 10, "حملة إنستغرام");
      if (mo === 1) ex("maintenance", 175000, 18, "صيانة الكمبريسر");
    }
    for (const l of lab_orders) expenses.push({ id: id(), clinic_id: clinicId, category: "lab", amount: l.cost, spent_on: l.sent_at, note: `${l.lab_name} — ${l.work}`, doctor_id: l.doctor_id, by_user: "u-maryam", created_at: iso(new Date(l.sent_at)) });

    return {
      version: 3, clinic, users, chairs, procedures, patients, appointments, tooth_conditions, treatment_plans, treatment_items, visits, payments,
      inventory_items, stock_locations, stock_moves, expenses, lab_orders, audit_log: [],
    };
  };
})();
