/* Paytekht Dental — data layer
   One API for the whole UI, two backends:
     • Supabase (production, multi-clinic, RLS-enforced)
     • Demo (in-browser, localStorage, same role rules) — used when config.js has no project
   API: DB.auth.*, DB.me(), DB.list/get/insert/update/updateWhere/remove, DB.users.*, DB.rpc, DB.subscribe */
(function () {
  const C = window.PTD_CONFIG || {};
  const hasProject = !!(C.SUPABASE_URL && !/YOUR-PROJECT/.test(C.SUPABASE_URL) && C.SUPABASE_ANON_KEY && !/YOUR-/.test(C.SUPABASE_ANON_KEY));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "x" + Math.random().toString(16).slice(2) + Date.now().toString(16));
  const nowIso = () => new Date().toISOString();
  const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

  // same matrix as supabase/01_schema.sql  [readers, writers, deleters]
  // who may read / write / delete each table comes from js/perms.js (the same rules the database enforces)
  const POLICY = window.PTD_PERMS.TABLES;

  function err(message) { const e = new Error(message); e.code = message; return e; }

  /* =====================================================================
     SUPABASE BACKEND
     ===================================================================== */
  function supabaseBackend() {
    const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "ptd-auth" },
    });
    const ok = ({ data, error }) => { if (error) throw err(error.message); return data; };
    function apply(q, o = {}) {
      for (const [k, v] of Object.entries(o.eq || {})) q = v === null ? q.is(k, null) : q.eq(k, v);
      for (const [k, v] of Object.entries(o.neq || {})) q = q.neq(k, v);
      for (const [k, v] of Object.entries(o.in || {})) q = q.in(k, v);
      for (const [k, v] of Object.entries(o.gte || {})) q = q.gte(k, v);
      for (const [k, v] of Object.entries(o.lt || {})) q = q.lt(k, v);
      for (const [k, v] of Object.entries(o.lte || {})) q = q.lte(k, v);
      if (o.search) q = q.or(o.search.cols.map((c) => `${c}.ilike.%${o.search.q.replace(/[%,()]/g, " ")}%`).join(","));
      for (const ord of [].concat(o.order || [])) { const desc = ord.startsWith("-"); q = q.order(desc ? ord.slice(1) : ord, { ascending: !desc }); }
      if (o.limit) q = q.limit(o.limit);
      return q;
    }
    return {
      demo: false, raw: sb,
      auth: {
        async session() { return (await sb.auth.getSession()).data.session; },
        async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); },
        async signUp({ clinic, name, phone, email, password }) {
          const r = ok(await sb.auth.signUp({ email, password, options: { data: { full_name: name } } }));
          if (!r.session) throw err("check_email");   // email confirmation is on: finish after confirming
          ok(await sb.rpc("create_clinic", { p_clinic: clinic, p_full_name: name, p_phone: phone || "" }));
        },
        async finishSignup({ clinic, name, phone }) { ok(await sb.rpc("create_clinic", { p_clinic: clinic, p_full_name: name, p_phone: phone || "" })); },
        async signOut() { await sb.auth.signOut(); },
        onChange(cb) { sb.auth.onAuthStateChange((e) => cb(e)); },
      },
      async me() {
        const s = (await sb.auth.getSession()).data.session; if (!s) return null;
        const profile = ok(await sb.from("profiles").select("*").eq("id", s.user.id).maybeSingle());
        const platform = !!ok(await sb.from("platform_admins").select("user_id").eq("user_id", s.user.id).maybeSingle());
        const clinic = profile?.clinic_id ? ok(await sb.from("clinics").select("*").eq("id", profile.clinic_id).single()) : null;
        return { user: { id: s.user.id, email: s.user.email }, profile, clinic, platform };
      },
      async list(t, o) { return ok(await apply(sb.from(t).select(o?.select || "*"), o)); },
      async get(t, id) { return ok(await sb.from(t).select("*").eq("id", id).maybeSingle()); },
      async insert(t, rows) { const d = ok(await sb.from(t).insert(rows).select()); return Array.isArray(rows) ? d : d[0]; },
      async update(t, id, patch) { return ok(await sb.from(t).update(patch).eq("id", id).select().maybeSingle()); },
      async updateWhere(t, eq, patch) { return ok(await apply(sb.from(t).update(patch), { eq }).select()); },
      async remove(t, id) { ok(await sb.from(t).delete().eq("id", id)); },
      async updateClinic(id, patch) { return ok(await sb.from("clinics").update(patch).eq("id", id).select().single()); },
      async rpc(fn, args) { return ok(await sb.rpc(fn, args)); },
      users: {
        async call(body) {
          const { data, error } = await sb.functions.invoke("clinic-users", { body });
          if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch {} throw err(m); }
          return data;
        },
        list() { return this.call({ action: "list" }).then((d) => d.users); },
        create(u) { return this.call({ action: "create", ...u }); },
        update(id, patch) { return this.call({ action: "update", id, ...patch }); },
        resetPassword(id, password) { return this.call({ action: "reset_password", id, password }); },
        remove(id) { return this.call({ action: "delete", id }); },
      },
      platform: {
        // Paytekht console: clinics with their owner login (supabase/05_platform.sql) and account issuing (functions/platform-admin)
        async clinics() { return ok(await sb.rpc("platform_clinics")); },
        async call(body) {
          const { data, error } = await sb.functions.invoke("platform-admin", { body });
          if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch {} throw err(m); }
          return data;
        },
        createClinic(v) { return this.call({ action: "create_clinic", ...v }); },
        resetOwner(clinic_id, password) { return this.call({ action: "reset_owner", clinic_id, password }); },
        setOwnerEmail(clinic_id, email) { return this.call({ action: "set_owner_email", clinic_id, email }); },
        async counts() {
          const p = ok(await sb.from("profiles").select("clinic_id,is_active"));
          return p.reduce((m, r) => ((m[r.clinic_id] = (m[r.clinic_id] || 0) + (r.is_active ? 1 : 0)), m), {});
        },
        async update(id, patch) { return ok(await sb.from("clinics").update(patch).eq("id", id).select().single()); },
      },
      files: {
        async put(patientId, blob, name = "") {
          const ses = (await sb.auth.getSession()).data.session;
          const prof = ok(await sb.from("profiles").select("clinic_id").eq("id", ses.user.id).single());
          const ext = (name.split(".").pop() || blob.type.split("/").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
          const path = `${prof.clinic_id}/${patientId}/${crypto.randomUUID()}.${ext}`;
          ok(await sb.storage.from("patient-files").upload(path, blob, { contentType: blob.type || "application/octet-stream", upsert: false }));
          return { path, data: "" };
        },
        async url(a) { if (!a.path) return a.data || ""; return ok(await sb.storage.from("patient-files").createSignedUrl(a.path, 3600)).signedUrl; },
        async remove(path) { if (path) ok(await sb.storage.from("patient-files").remove([path])); },
      },
      subscribe(cb) {
        const ch = sb.channel("ptd-live");
        ["appointments", "queue_tickets", "patients", "treatment_items", "payments", "stock_moves", "lab_orders", "messages", "stock_requests"].forEach((t) =>
          ch.on("postgres_changes", { event: "*", schema: "public", table: t }, () => cb(t)));
        ch.subscribe();
        return () => sb.removeChannel(ch);
      },
      reset() {},
      // waiting-room queue: staff "call" also sends a Web Push to the patient's phone
      queue: { async notify(ticketId) { try { await sb.functions.invoke("queue-push", { body: { ticket_id: ticketId } }); } catch (e) { console.warn("push", e); } } },
      // public (no sign-in) — the patient's phone after scanning the clinic QR. Security-definer RPCs, see supabase/04_queue.sql
      pub: {
        clinic: (code) => sb.rpc("pub_clinic", { p_code: code }).then(ok),
        lookup: (code, phone) => sb.rpc("pub_lookup", { p_code: code, p_phone: phone }).then(ok),
        checkin: (code, v) => sb.rpc("pub_checkin", { p_code: code, p_phone: v.phone || "", p_name: v.name || "", p_appointment: v.appointment_id || null }).then(ok),
        ticket: (token) => sb.rpc("pub_ticket", { p_token: token }).then(ok),
        push: (token, sub) => sb.rpc("pub_ticket_push", { p_token: token, p_sub: sub }).then(ok),
        rate: (token, stars, note) => sb.rpc("pub_ticket_rate", { p_token: token, p_stars: stars, p_note: note || "" }).then(ok),
        leave: (token) => sb.rpc("pub_ticket_leave", { p_token: token }).then(ok),
        vapid: () => C.VAPID_PUBLIC_KEY || "",
        implant: (token) => sb.rpc("pub_implant", { p_token: token }).then(ok),
      },
    };
  }

  /* =====================================================================
     DEMO BACKEND (localStorage)
     ===================================================================== */
  function demoBackend() {
    const KEY = "ptd-demo-db-v5";
    const SKEY = "ptd-demo-session";
    let db;
    /* Shared demo: when served by server.mjs on the clinic's Wi-Fi, every device (reception, doctors, TV, patients' phones)
       works on ONE demo clinic kept by the server. Opened as a single file / static page, it stays on this device. */
    const shared = (() => {
      if (window.PTD_STANDALONE || !/^https?:$/.test(location.protocol)) return null;
      try { const x = new XMLHttpRequest(); x.open("GET", "api/demo", false); x.send(); return x.status === 200 ? JSON.parse(x.responseText) : null; } catch { return null; }
    })();
    let ver = shared ? shared.version : 0, pushT = null, pushing = false, dirty = false;
    const CLIENT = Math.random().toString(36).slice(2, 10);
    if (shared?.db) try { localStorage.setItem(KEY, JSON.stringify(shared.db)); } catch {}
    function push() {
      if (!shared) return;
      dirty = true; clearTimeout(pushT);
      pushT = setTimeout(async () => {
        if (pushing) return push();
        pushing = true; dirty = false;
        try { const r = await fetch("api/demo", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ db, client: CLIENT }) }); if (r.ok) ver = (await r.json()).version; } catch {}
        pushing = false;
      }, 120);
    }
    const load = () => { try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; } if (!db || !db.patients) { db = window.PTD_DEMO_SEED(); save(false); } };
    const listeners = new Set();
    const bc = "BroadcastChannel" in window ? new BroadcastChannel("ptd-demo") : null;
    let tmr; const fire = (t) => { clearTimeout(tmr); tmr = setTimeout(() => listeners.forEach((cb) => cb(t)), 40); };
    function save(notify = true, table) {
      try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn("demo storage full", e); }
      push();
      if (notify) { bc && bc.postMessage(table || "*"); fire(table); }
    }
    // pull other devices' changes
    if (shared) setInterval(async () => {
      if (pushing || dirty || document.hidden && !location.hash.startsWith("#/q/") && !location.hash.startsWith("#/tv")) return;
      try {
        const v = (await (await fetch("api/demo/v", { cache: "no-store" })).json()).version;
        if (v <= ver) return;
        const r = await (await fetch("api/demo", { cache: "no-store" })).json();
        if (pushing || dirty || !r.db) return;
        ver = r.version; db = r.db;
        try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {}
        fire("*");
      } catch {}
    }, 1200);
    if (bc) bc.onmessage = (e) => { load(); fire(e.data); };
    load();

    const session = () => { try { return JSON.parse(localStorage.getItem(SKEY)); } catch { return null; } };
    const meUser = () => { const s = session(); return s && db.users.find((u) => u.id === s.id && u.is_active); };
    const role = () => meUser()?.role;
    const perms = () => window.PTD_PERMS.effective(meUser());
    const has = (k) => perms().has(k);
    const can = (t, i) => { const p = POLICY[t]; if (!p || !meUser()) return false; return p[i].includes("*") || p[i].some(has); };
    const writable = () => new Date(db.clinic.paid_until) > new Date() && db.clinic.status === "active";
    const profileRow = (u) => { const { password, email, last, ...p } = u; return p; };
    const table = (t) => (t === "profiles" ? db.users.map(profileRow) : db[t] || (db[t] = []));

    function match(r, o = {}) {
      for (const [k, v] of Object.entries(o.eq || {})) if ((r[k] ?? null) !== v) return false;
      for (const [k, v] of Object.entries(o.neq || {})) if (r[k] === v) return false;
      for (const [k, v] of Object.entries(o.in || {})) if (!v.includes(r[k])) return false;
      for (const [k, v] of Object.entries(o.gte || {})) if (!(r[k] >= v)) return false;
      for (const [k, v] of Object.entries(o.lt || {})) if (!(r[k] < v)) return false;
      for (const [k, v] of Object.entries(o.lte || {})) if (!(r[k] <= v)) return false;
      if (o.search) { const q = o.search.q.toLowerCase(); if (!o.search.cols.some((c) => String(r[c] ?? "").toLowerCase().includes(q))) return false; }
      return true;
    }
    function audit(t, action, oldRow, newRow) {
      if (t === "stock_moves") return;
      db.audit_log.unshift({ id: db.audit_log.length + 1, at: nowIso(), actor: meUser()?.id, tbl: t, action, row_id: (newRow || oldRow).id, old_row: oldRow, new_row: newRow });
      if (db.audit_log.length > 400) db.audit_log.length = 400;
    }
    const DEFAULTS = {
      patients: { phone: "", gender: null, birth_date: null, address: "", allergies: "", conditions: [], medications: "", notes: "", referred_by: "" },
      appointments: { status: "scheduled", duration_min: 30, reason: "", notes: "", item_id: null, chair_id: null },
      treatment_plans: { status: "proposed", discount: 0, notes: "", title: "" },
      treatment_items: { surfaces: [], sessions_done: 0, status: "planned", lab_cost: 0, notes: "", tooth: null, completed_at: null },
      visits: { steps_done: [], notes: "", materials: [], materials_cost: 0 },
      payments: { method: "cash", note: "", plan_id: null },
      inventory_items: { sku: "", category: "", unit: "pcs", unit_cost: 0, min_qty: 0, is_active: true },
      stock_moves: { unit_cost: 0, note: "", ref: null },
      expenses: { note: "", doctor_id: null },
      lab_orders: { status: "sent", shade: "", notes: "", due_at: null, item_id: null },
      tooth_conditions: { surfaces: [], note: "" },
      procedures: { protocol: [], materials: [], is_active: true, lab_cost: 0, per_tooth: true, sessions: 1, duration_min: 30 },
      perio_exams: { data: {}, notes: "" }, clinical_notes: { teeth: [], subjective: "", objective: "", assessment: "", plan: "", title: "" },
      prescriptions: { items: [], notes: "" }, attachments: { kind: "photo", title: "", tooth: null, path: "", data: "", mime: "", size: 0 },
      consents: { title: "", body: "", signature: "", signed_name: "", item_id: null }, messages: { status: "queued", channel: "whatsapp", error: "", appointment_id: null, sent_at: null },
      recurring_expenses: { active: true, note: "", day_of_month: 1, last_period: "" }, installments: { note: "", plan_id: null },
      suppliers: { phone: "", contact: "", notes: "" }, purchase_orders: { status: "draft", items: [], total: 0, notes: "", supplier_id: null, ordered_at: null, received_at: null },
      stock_requests: { status: "pending", items: [], note: "", decided_by: null, decided_at: null },
      implant_records: { item_id: null, tooth: null, brand: "", system: "", diameter: null, length: null, lot: "", ref: "", torque: null, notes: "", doctor_id: null },
      queue_tickets: { status: "waiting", doctor_id: null, appointment_id: null, patient_id: null, chair_id: null, called_at: null, call_count: 0, seated_at: null, done_at: null, rating: null, feedback: "", push: null, source: "desk", phone: "", name: "" },
    };
    const AUTO = { patients: "created_at", appointments: "created_at", treatment_plans: "created_at", treatment_items: "created_at", visits: "created_at", payments: "paid_at", stock_moves: "at", expenses: "created_at", lab_orders: "created_at", tooth_conditions: "created_at", perio_exams: "created_at", clinical_notes: "created_at", prescriptions: "created_at", attachments: "created_at", consents: "created_at", messages: "created_at", recurring_expenses: "created_at", cash_closes: "created_at", installments: "created_at", doctor_payouts: "created_at", suppliers: "created_at", purchase_orders: "created_at", stock_requests: "created_at", message_templates: "created_at", queue_tickets: "created_at", implant_records: "created_at" };
    const delay = () => new Promise((r) => setTimeout(r, 0));
    const cleanPerms = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => window.PTD_PERMS.ALL.includes(k) && typeof v === "boolean"));

    function checkWrite(t, row, op) {
      if (!meUser()) throw err("not_authenticated");
      if (!can(t, op === "delete" ? 2 : 1)) throw err("permission denied (role: " + role() + ")");
      if (!writable()) throw err("subscription_expired");
      const me = meUser();
      // without full stock rights, only consume from your own drawer
      if (t === "stock_moves" && !has("inventory.write")) {
        const loc = db.stock_locations.find((l) => l.id === row.location_id);
        if (!(row.kind === "consume" && row.qty < 0 && loc && loc.doctor_id === me.id)) throw err("permission denied: you can only use stock from your own drawer");
      }
      if (t === "stock_requests" && !has("inventory.approve")) {
        const loc = db.stock_locations.find((l) => l.id === row.location_id);
        if (op !== "insert" ? row.requested_by !== me.id || row.status !== "pending" : !(loc && loc.doctor_id === me.id)) throw err("permission denied: you can request stock for your own drawer only");
      }
      if (op === "update" && t === "appointments" && !has("appt.all") && row.doctor_id && row.doctor_id !== me.id) throw err("permission denied: this belongs to another doctor");
      if (op === "update" && t === "treatment_items" && !has("clinical.others") && row.doctor_id && row.doctor_id !== me.id) throw err("permission denied: this belongs to another doctor");
    }

    function doInsert(t, v) {
      const now = nowIso();
      const r = { id: uid(), clinic_id: db.clinic.id, ...(DEFAULTS[t] || {}), ...v };
      if (AUTO[t] && !r[AUTO[t]]) r[AUTO[t]] = now;
      if (t === "patients" && !r.file_no) r.file_no = db.patients.reduce((m, p) => Math.max(m, p.file_no || 0), 0) + 1;
      if (t === "appointments" || t === "payments" || t === "expenses" || t === "stock_moves") r[t === "appointments" ? "created_by" : t === "payments" ? "received_by" : "by_user"] ??= meUser().id;
      const BY = { perio_exams: "doctor_id", clinical_notes: "doctor_id", prescriptions: "doctor_id", attachments: "created_by", consents: "created_by", messages: "sent_by", cash_closes: "closed_by", doctor_payouts: "created_by", purchase_orders: "created_by", stock_requests: "requested_by", tooth_conditions: "recorded_by" };
      if (BY[t]) r[BY[t]] ??= meUser().id;
      if (t === "implant_records") { r.token ||= token(); r.doctor_id ??= meUser().id; r.placed_at ||= nowIso().slice(0, 10); }
      if (t === "purchase_orders" && !r.number) r.number = (db.purchase_orders || []).reduce((m, x) => Math.max(m, x.number || 0), 0) + 1;
      checkWrite(t, r, "insert");
      (db[t] ||= []).push(r); audit(t, "INSERT", null, t === "attachments" ? { ...clone(r), data: "" } : clone(r));
      return r;
    }

    /* ---- waiting-room queue (mirrors the triggers + RPCs in supabase/04_queue.sql) ---- */
    const todayKey = () => new Date().toDateString();
    const isToday = (iso) => new Date(iso).toDateString() === todayKey();
    const todays = () => (db.queue_tickets ||= []).filter((q) => isToday(q.created_at));
    const digits = (s) => String(s || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "").slice(-10);
    const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    function newTicket(v) {
      const no = todays().reduce((m, q) => Math.max(m, q.ticket_no || 0), 0) + 1, now = nowIso();
      const t = { id: uid(), clinic_id: db.clinic.id, ...DEFAULTS.queue_tickets, ticket_no: no, token: token(), created_at: now, arrived_at: now, sort_at: now, ...v };
      db.queue_tickets.push(t); return t;
    }
    // appointment status drives the ticket: arrived → in the queue, in_chair → seated, done → finished, no-show/cancel → removed
    function syncTicket(a, source) {
      if (!isToday(a.starts_at)) return null;
      let t = (db.queue_tickets ||= []).find((q) => q.appointment_id === a.id && isToday(q.created_at));
      const p = db.patients.find((x) => x.id === a.patient_id);
      if (!t && ["arrived", "in_chair", "done"].includes(a.status))
        t = newTicket({ appointment_id: a.id, patient_id: a.patient_id, doctor_id: a.doctor_id, chair_id: a.chair_id, sort_at: a.starts_at, source, phone: p?.phone || "", name: p?.full_name || "" });
      if (!t) return null;
      const now = nowIso();
      if (a.status === "in_chair" && !["in_chair", "done"].includes(t.status)) Object.assign(t, { status: "in_chair", seated_at: now });
      if (a.status === "done" && t.status !== "done") Object.assign(t, { status: "done", done_at: now });
      if (["no_show", "cancelled"].includes(a.status)) t.status = "left";
      return t;
    }
    function ensureTickets() {   // demo data: today's patients already in the clinic get tickets in arrival order
      const appts = db.appointments.filter((a) => isToday(a.starts_at) && ["arrived", "in_chair", "done"].includes(a.status)).sort((a, b) => (a.starts_at > b.starts_at ? 1 : -1));
      let changed = false;
      for (const a of appts) if (!(db.queue_tickets ||= []).some((q) => q.appointment_id === a.id)) {
        const t = syncTicket(a, "desk"); if (!t) continue; changed = true;
        const at = new Date(new Date(a.starts_at).getTime() - 6 * 60000).toISOString();
        Object.assign(t, { created_at: at, arrived_at: at, source: t.ticket_no % 2 ? "qr" : "desk" });
        if (t.status === "done") Object.assign(t, { seated_at: a.starts_at, done_at: new Date(new Date(a.starts_at).getTime() + a.duration_min * 60000).toISOString(), rating: [5, 5, 4, 5][t.ticket_no % 4] });
        if (t.status === "in_chair") t.seated_at = a.starts_at;
      }
      if (!db.clinic.checkin_code) { db.clinic.checkin_code = "demo"; changed = true; }
      // demo: a few patients cancelled their next visit mid-treatment, so the revenue radar has something to find
      if (!db._radarDemo) {
        db._radarDemo = true; changed = true;
        const later = db.appointments.filter((a) => a.item_id && new Date(a.starts_at) > UI.addDays(new Date(), 2) && ["scheduled", "confirmed"].includes(a.status));
        later.filter((_, n) => n % 3 === 0).slice(0, 7).forEach((a) => (a.status = "cancelled"));
      }
      // demo: every implant treatment already started has its passport entry
      const impProc = new Set(db.procedures.filter((p) => p.code === "IMPLANT").map((p) => p.id));
      db.implant_records ||= [];
      db.treatment_items.filter((i) => impProc.has(i.procedure_id) && i.sessions_done > 0 && !db.implant_records.some((r) => r.item_id === i.id)).forEach((i, n) => {
        const b = [["Mono Implant", "Mono"], ["Osstem", "TS III"], ["MegaGen", "AnyRidge"]][n % 3];
        db.implant_records.push({ id: uid(), clinic_id: db.clinic.id, patient_id: i.patient_id, item_id: i.id, tooth: i.tooth, brand: b[0], system: b[1], diameter: [4.0, 4.5, 3.7][n % 3], length: [10, 11.5, 8.5][n % 3],
          lot: "L" + (240000 + n * 137).toString(), ref: "", torque: 35, notes: "", doctor_id: i.doctor_id, placed_at: (i.created_at || nowIso()).slice(0, 10), token: token(), created_at: i.created_at || nowIso() });
        changed = true;
      });
      if (changed) save(false);
    }
    ensureTickets();
    const ticketFor = (tok) => (db.queue_tickets || []).find((q) => q.token === tok && typeof tok === "string" && tok.length >= 16);
    const firstName = (n) => String(n || "").trim().split(/\s+/)[0] || "";
    const pub = {
      async clinic(code) { load(); return code === db.clinic.checkin_code ? { name: db.clinic.name, open: true } : null; },
      async lookup(code, phone) {
        load(); if (code !== db.clinic.checkin_code || digits(phone).length < 9) return [];
        const ps = db.patients.filter((p) => digits(p.phone) === digits(phone)).map((p) => p.id);
        return db.appointments.filter((a) => ps.includes(a.patient_id) && isToday(a.starts_at) && ["scheduled", "confirmed", "arrived"].includes(a.status))
          .map((a) => ({ appointment_id: a.id, first_name: firstName(db.patients.find((p) => p.id === a.patient_id)?.full_name), starts_at: a.starts_at, doctor: db.users.find((u) => u.id === a.doctor_id)?.full_name || "" }));
      },
      async checkin(code, v) {
        load(); if (code !== db.clinic.checkin_code) throw err("clinic_not_found");
        let t;
        if (v.appointment_id) {
          const a = db.appointments.find((x) => x.id === v.appointment_id && isToday(x.starts_at));
          const p = a && db.patients.find((x) => x.id === a.patient_id);
          if (!a || digits(p?.phone) !== digits(v.phone)) throw err("not_found");
          t = db.queue_tickets.find((q) => q.appointment_id === a.id && isToday(q.created_at));
          if (!t) { if (["scheduled", "confirmed"].includes(a.status)) a.status = "arrived"; t = syncTicket(a, "qr"); }
        } else {
          if (String(v.name || "").trim().length < 2 || digits(v.phone).length < 9) throw err("name_phone_required");
          t = todays().find((q) => !q.appointment_id && digits(q.phone) === digits(v.phone) && ["waiting", "called"].includes(q.status))
            || newTicket({ source: "qr", phone: v.phone, name: String(v.name).trim().slice(0, 60), patient_id: db.patients.find((p) => digits(p.phone) === digits(v.phone))?.id || null });
        }
        save(true, "queue_tickets"); return { token: t.token };
      },
      async ticket(tok) {
        load(); const t = ticketFor(tok); if (!t) return null;
        const v = window.PTD_QUEUE.view(t, todays(), db.appointments, db.users);
        return { ...v, clinic: db.clinic.name, doctor: db.users.find((u) => u.id === t.doctor_id)?.full_name || "", chair: db.chairs.find((c) => c.id === t.chair_id)?.name || "", first_name: firstName(t.name) };
      },
      async push(tok, sub) { load(); const t = ticketFor(tok); if (t) { t.push = sub; save(false); } return !!t; },
      async rate(tok, stars, note) { load(); const t = ticketFor(tok); if (!t || t.status !== "done") return false; t.rating = Math.max(1, Math.min(5, stars | 0)); t.feedback = String(note || "").slice(0, 500); save(true, "queue_tickets"); return true; },
      async leave(tok) { load(); const t = ticketFor(tok); if (t && ["waiting", "called"].includes(t.status)) { t.status = "left"; save(true, "queue_tickets"); } return true; },
      vapid: () => "",
      async implant(tok) {
        load(); const r = (db.implant_records || []).find((x) => x.token === tok && typeof tok === "string" && tok.length >= 16); if (!r) return null;
        const p = db.patients.find((x) => x.id === r.patient_id);
        return { brand: r.brand, system: r.system, diameter: r.diameter, length: r.length, lot: r.lot, tooth: r.tooth, placed_at: r.placed_at, clinic: db.clinic.name,
          doctor: db.users.find((u) => u.id === r.doctor_id)?.full_name || "", patient: String(p?.full_name || "").split(/\s+/)[0] };
      },
    };

    const api = {
      demo: true, pub, queue: { async notify() {} },
      auth: {
        async session() { return meUser() ? { user: { id: meUser().id, email: meUser().email } } : null; },
        async signIn(email, password) {
          await new Promise((r) => setTimeout(r, 200));
          const u = db.users.find((x) => x.email.toLowerCase() === String(email).trim().toLowerCase() && x.password === password);
          if (!u) throw err("Invalid login credentials");
          if (!u.is_active) throw err("User is banned");
          u.last = nowIso(); save(false);
          localStorage.setItem(SKEY, JSON.stringify({ id: u.id }));
        },
        async signUp() { throw err("demo_signup"); },
        async signOut() { localStorage.removeItem(SKEY); },
        onChange() {},
      },
      async me() {
        const u = meUser(); if (!u) return null;
        return { user: { id: u.id, email: u.email }, profile: profileRow(u), clinic: clone(db.clinic), platform: u.role === "owner" };
      },
      async list(t, o = {}) {
        await delay();
        if (!meUser()) throw err("not_authenticated");
        if (!can(t, 0)) return [];
        let rows = table(t).filter((r) => match(r, o));
        for (const ord of [].concat(o.order || []).reverse()) {
          const desc = ord.startsWith("-"), k = desc ? ord.slice(1) : ord;
          rows = rows.slice().sort((a, b) => ((a[k] ?? "") > (b[k] ?? "") ? 1 : (a[k] ?? "") < (b[k] ?? "") ? -1 : 0) * (desc ? -1 : 1));
        }
        if (o.limit) rows = rows.slice(0, o.limit);
        return clone(rows);
      },
      async get(t, id) { const r = (await api.list(t, { eq: { id } }))[0]; return r || null; },
      async insert(t, rows) {
        await delay();
        const out = [].concat(rows).map((v) => doInsert(t, v));
        save(true, t);
        return clone(Array.isArray(rows) ? out : out[0]);
      },
      async update(t, id, patch) {
        await delay();
        if (t === "profiles") {
          const u = db.users.find((x) => x.id === id);
          if (!u || !has("staff.manage")) throw err("permission denied");
          Object.assign(u, patch); save(true, t); return profileRow(u);
        }
        const r = (db[t] ||= []).find((x) => x.id === id); if (!r) throw err("not_found");
        checkWrite(t, r, "update");
        const old = clone(r); Object.assign(r, patch);
        audit(t, "UPDATE", old, clone(r));
        if (t === "appointments" && patch.status && patch.status !== old.status) syncTicket(r, "desk");
        save(true, t);
        return clone(r);
      },
      async updateWhere(t, eq, patch) {
        const ids = db[t].filter((r) => match(r, { eq })).map((r) => r.id);
        const out = []; for (const id of ids) out.push(await api.update(t, id, patch)); return out;
      },
      async remove(t, id) {
        await delay();
        const r = (db[t] || []).find((x) => x.id === id); if (!r) return;
        checkWrite(t, r, "delete");
        db[t] = db[t].filter((x) => x.id !== id); audit(t, "DELETE", clone(r), t === "attachments" ? { ...clone(r), data: "" } : null);
        // cascades
        if (t === "patients") for (const k of ["appointments", "treatment_plans", "treatment_items", "visits", "payments", "lab_orders", "tooth_conditions", "perio_exams", "clinical_notes", "prescriptions", "attachments", "consents", "messages", "installments"].filter((k) => db[k])) db[k] = db[k].filter((x) => x.patient_id !== id);
        if (t === "treatment_plans") db.treatment_items = db.treatment_items.filter((x) => x.plan_id !== id);
        if (t === "inventory_items") db.stock_moves = db.stock_moves.filter((x) => x.item_id !== id);
        save(true, t);
      },
      async updateClinic(id, patch) {
        if (!has("settings.clinic")) throw err("permission denied");
        const { plan, status, paid_until, ...safe } = patch;
        Object.assign(db.clinic, safe); save(true, "clinics"); return clone(db.clinic);
      },
      async rpc() { throw err("not available in demo"); },
      users: {
        async list() {
          if (!has("staff.manage")) throw err("forbidden");
          return clone(db.users.map((u) => ({ ...profileRow(u), email: u.email, last: u.last })));
        },
        async create(u) {
          if (!has("staff.manage")) throw err("forbidden");
          if (u.role === "owner" && role() !== "owner") throw err("only_owner_can_add_owner");
          if (!u.email || String(u.password || "").length < 8) throw err("email_and_8char_password_required");
          if (db.users.some((x) => x.email.toLowerCase() === u.email.toLowerCase())) throw err("email_exists");
          const nu = { id: uid(), clinic_id: db.clinic.id, email: u.email.trim(), password: u.password, full_name: u.full_name || "", role: u.role || "secretary",
            phone: u.phone || "", color: u.color || "#2E4BD8", commission_pct: Number(u.commission_pct) || 0, is_doctor: !!u.is_doctor, is_active: true, created_at: nowIso(),
            permissions: cleanPerms(u.permissions) };
          db.users.push(nu);
          if ((nu.role === "doctor" || nu.is_doctor) && !db.stock_locations.some((l) => l.doctor_id === nu.id))
            db.stock_locations.push({ id: uid(), clinic_id: db.clinic.id, name: nu.full_name, kind: "doctor", doctor_id: nu.id });
          save(true, "profiles"); return { ok: true, id: nu.id };
        },
        async update(id, patch) {
          if (!has("staff.manage")) throw err("forbidden");
          const u = db.users.find((x) => x.id === id); if (!u) throw err("not_found");
          if (id === meUser().id && (patch.is_active === false || (patch.role && patch.role !== u.role) || patch.permissions !== undefined)) throw err("cannot_change_own_access");
          if ((u.role === "owner" || patch.role === "owner") && role() !== "owner") throw err("only_owner_can_change_owner");
          for (const k of ["full_name", "role", "phone", "color", "commission_pct", "is_doctor", "is_active"]) if (patch[k] !== undefined) u[k] = patch[k];
          if (patch.permissions !== undefined) u.permissions = cleanPerms(patch.permissions);
          if ((u.role === "doctor" || u.is_doctor) && !db.stock_locations.some((l) => l.doctor_id === u.id))
            db.stock_locations.push({ id: uid(), clinic_id: db.clinic.id, name: u.full_name, kind: "doctor", doctor_id: u.id });
          save(true, "profiles"); return { ok: true };
        },
        async resetPassword(id, password) {
          if (!has("staff.manage")) throw err("forbidden");
          if (db.users.find((x) => x.id === id)?.role === "owner" && role() !== "owner") throw err("only_owner_can_change_owner");
          if (String(password).length < 8) throw err("8char_password_required");
          db.users.find((x) => x.id === id).password = password; save(false); return { ok: true };
        },
        async remove(id) {
          if (!has("staff.manage") || id === meUser().id || (db.users.find((x) => x.id === id)?.role === "owner" && role() !== "owner")) throw err("forbidden");
          db.users = db.users.filter((x) => x.id !== id); save(true, "profiles"); return { ok: true };
        },
      },
      platform: {
        async clinics() { return [clone(db.clinic)]; },
        async counts() { return { [db.clinic.id]: db.users.filter((u) => u.is_active).length }; },
        async update(id, patch) { Object.assign(db.clinic, patch); save(true, "clinics"); return clone(db.clinic); },
      },
      subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
      files: {
        async put(patientId, blob) { if (blob.size > 2.5e6) throw err("file_too_large_demo"); return { path: "", data: await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); }) }; },
        async url(a) { return a.data || ""; },
        async remove() {},
      },
      reset() { db = window.PTD_DEMO_SEED(); ensureTickets(); localStorage.removeItem(SKEY); save(true); },
      shared: !!shared,
      accounts: () => db.users.filter((u) => u.is_active).map((u) => ({ email: u.email, role: u.role, name: u.full_name })),
    };
    return api;
  }

  window.DB = hasProject ? supabaseBackend() : demoBackend();
  window.DB.POLICY = POLICY;
})();
