/* Waiting room — live queue per doctor, "call next" (rings the patient's phone + the waiting-room TV), walk-ins,
   QR check-in poster, the TV display, and the doctor's "next patient" card on the dashboard. */
(function () {
  const { L, esc, icon, $, $$, on, route, go, toast, fail } = UI;
  const Q = () => window.PTD_QUEUE;
  const D = () => window.Domain;
  const mins = (from) => Math.max(0, Math.round((Date.now() - new Date(from).getTime()) / 60000));
  const today0 = () => UI.startOfDay(new Date()).toISOString();

  async function loadToday() {
    const t0 = today0(), t1 = UI.addDays(UI.startOfDay(new Date()), 1).toISOString();
    const [tickets, appts] = await Promise.all([
      DB.list("queue_tickets", { gte: { created_at: t0 }, lt: { created_at: t1 } }),
      DB.list("appointments", { gte: { starts_at: t0 }, lt: { starts_at: t1 } }),
    ]);
    const pids = [...new Set(tickets.map((t) => t.patient_id).filter(Boolean))];
    const patients = pids.length ? await DB.list("patients", { in: { id: pids } }) : [];
    return { tickets: Q().order(tickets), appts, P: Object.fromEntries(patients.map((p) => [p.id, p])) };
  }
  const chairName = (id) => App.ref.chairs.find((c) => c.id === id)?.name || "";
  const tName = (t, P) => P[t.patient_id]?.full_name || t.name || L("مراجع", "Visitor");
  const mayCall = (t) => App.writable() && (App.can("appt.write") || (App.can("clinical.session") && (t.doctor_id === App.uid || !t.doctor_id || App.can("clinical.others"))));

  /* ---------- actions (used by the queue page, the dashboard card and the calendar) ---------- */
  const Act = (Pages.queueAct = {
    async call(t, chairId) {
      const patch = { status: "called", called_at: new Date().toISOString(), call_count: (t.call_count || 0) + 1, chair_id: chairId || t.chair_id || App.ref.chairs[0]?.id || null };
      if (!t.doctor_id && App.isDoctor) patch.doctor_id = App.uid;
      const r = await DB.update("queue_tickets", t.id, patch);
      DB.queue.notify(t.id);
      toast(L(`تم نداء رقم ${t.ticket_no}`, `Called number ${t.ticket_no}`));
      return r;
    },
    async callNext(doctorId) {
      const { tickets } = await loadToday();
      const next = tickets.find((t) => t.status === "waiting" && (t.doctor_id === doctorId || !t.doctor_id));
      if (!next) return toast(L("ماكو أحد بالانتظار", "Nobody is waiting"), "err");
      return Act.call(next);
    },
    async seat(t) {
      if (t.appointment_id) return DB.update("appointments", t.appointment_id, { status: "in_chair" });   // the ticket follows the appointment
      return DB.update("queue_tickets", t.id, { status: "in_chair", seated_at: new Date().toISOString(), doctor_id: t.doctor_id || (App.isDoctor ? App.uid : null) });
    },
    async finish(t) {
      if (t.appointment_id) return DB.update("appointments", t.appointment_id, { status: "done" });
      return DB.update("queue_tickets", t.id, { status: "done", done_at: new Date().toISOString() });
    },
    async remove(t) {
      if (t.appointment_id) return DB.update("appointments", t.appointment_id, { status: "no_show" });
      return DB.update("queue_tickets", t.id, { status: "left" });
    },
  });

  /* ---------- the queue page ---------- */
  route("/queue", async () => {
    if (!App.can("appt.view") && !App.can("clinical.session")) return App.guard("appt.view");
    const m = App.mount(App.header(L("الطابور وقاعة الانتظار", "Waiting room"), "", "") + UI.skeleton(5));
    let timer;
    const load = async () => {
      const { tickets, appts, P } = await loadToday();
      const docs = App.doctors().filter((d) => tickets.some((t) => t.doctor_id === d.id) || appts.some((a) => a.doctor_id === d.id));
      const waiting = tickets.filter((t) => t.status === "waiting" || t.status === "called");
      const done = tickets.filter((t) => t.status === "done");
      const seatedWaits = tickets.filter((t) => t.seated_at).map((t) => (new Date(t.seated_at) - new Date(t.arrived_at || t.created_at)) / 60000);
      const avgWait = seatedWaits.length ? Math.round(seatedWaits.reduce((a, b) => a + b, 0) / seatedWaits.length) : 0;
      const rated = tickets.filter((t) => t.rating);
      const avgRate = rated.length ? (rated.reduce((s, t) => s + t.rating, 0) / rated.length).toFixed(1) : "—";
      const viaQR = tickets.filter((t) => t.source === "qr").length;

      const card = (t) => {
        const a = appts.find((x) => x.id === t.appointment_id), p = P[t.patient_id], alerts = p ? D().medicalAlerts(p) : [];
        const w = mins(t.arrived_at || t.created_at), called = t.status === "called";
        return `<div class="qt ${t.status} ${w >= 30 && t.status === "waiting" ? "late" : ""}" data-t="${t.id}">
          <div class="qt-no num">${t.ticket_no}</div>
          <div class="qt-main">
            <b>${p ? `<a href="#/patients/${p.id}">${esc(tName(t, P))}</a>` : esc(tName(t, P))}${alerts.length ? `<span class="med-dot" title="${esc(alerts.join(" · "))}">${icon("alert")}</span>` : ""}</b>
            <span>${a ? `${icon("calendar", "tiny")}${UI.time12(a.starts_at)} · ${esc(a.reason ? UI.translate(a.reason) : L("موعد", "Visit"))}` : `<em class="walkin">${L("بدون موعد", "Walk-in")}</em>`}</span>
            <span class="qt-meta">${t.status === "in_chair" ? `${icon("tooth", "tiny")}${L("على الكرسي منذ", "In chair for")} ${mins(t.seated_at)} ${L("د", "min")}${chairName(t.chair_id) ? " · " + esc(chairName(t.chair_id)) : ""}`
              : called ? `${icon("bell", "tiny")}${L("تم النداء", "Called")} ${UI.ago(t.called_at)}${t.call_count > 1 ? ` · ×${t.call_count}` : ""}${chairName(t.chair_id) ? " · " + esc(chairName(t.chair_id)) : ""}`
              : w < 1 ? `${icon("clock", "tiny")}${L("وصل الآن", "Just arrived")}` : `${icon("clock", "tiny")}${L("ينتظر", "Waiting")} ${w} ${L("د", "min")}`}
              ${t.source === "qr" ? `<i class="qr-tag" title="${L("سجّل بالـQR — يوصله تنبيه على تلفونه", "Checked in by QR — gets a phone alert")}">${icon("phone", "tiny")}QR</i>` : ""}</span>
          </div>
          <div class="qt-acts">${mayCall(t) ? `
            ${t.status === "waiting" ? `<button class="btn sm primary" data-call="${t.id}">${icon("bell")}${L("نادِ", "Call")}</button>` : ""}
            ${called ? `<button class="btn sm" data-call="${t.id}" title="${L("إعادة النداء", "Call again")}">${icon("repeat")}</button><button class="btn sm primary" data-seat="${t.id}">${icon("tooth")}${L("دخل", "Seated")}</button>` : ""}
            ${t.status === "in_chair" ? (App.isDoctor && t.appointment_id && (t.doctor_id === App.uid || App.can("clinical.others")) ? `<button class="btn sm primary" data-session="${t.appointment_id}">${icon("play")}${L("الجلسة", "Session")}</button>` : `<button class="btn sm" data-finish="${t.id}">${icon("check")}${L("انتهى", "Done")}</button>`) : ""}
            ${["waiting", "called"].includes(t.status) ? `<details class="pop qt-more"><summary class="icon-btn">${icon("chevD")}</summary><div class="pop-body">
              ${!t.doctor_id ? App.doctors().map((d) => `<button class="pop-item" data-assign="${t.id}" data-doc="${d.id}">${icon("user")}${L("حوّل إلى", "Assign to")} ${esc(d.full_name)}</button>`).join("") : ""}
              ${!t.patient_id && App.can("patient.write") ? `<button class="pop-item" data-newp="${t.id}">${icon("plus")}${L("فتح ملف مريض", "Create patient file")}</button>` : ""}
              <button class="pop-item danger" data-remove="${t.id}">${icon("x")}${L("غادر / لم يحضر", "Left / no-show")}</button></div></details>` : ""}` : ""}
          </div></div>`;
      };
      const col = (title, sub, list, doc) => {
        const seated = list.filter((t) => t.status === "in_chair"), wait = list.filter((t) => ["waiting", "called"].includes(t.status));
        const canNext = doc && wait.some((t) => t.status === "waiting") && mayCall({ doctor_id: doc.id });
        return `<section class="qcol card">
          <header class="qcol-head">${doc ? UI.avatar(doc.full_name, doc.color) : `<span class="avatar" style="--c:#8B93A7">${icon("users", "tiny")}</span>`}
            <div><b>${esc(title)}</b><span>${sub}</span></div>
            ${canNext ? `<button class="btn sm primary" data-next="${doc.id}">${icon("bell")}${L("نادِ التالي", "Call next")}</button>` : ""}</header>
          ${seated.map(card).join("")}
          ${wait.length ? wait.map(card).join("") : `<p class="muted sm qcol-empty">${L("ماكو أحد بالانتظار", "Nobody waiting")}</p>`}
        </section>`;
      };
      const live = tickets.filter((t) => ["waiting", "called", "in_chair"].includes(t.status));
      const cols = docs.map((d) => { const list = live.filter((t) => t.doctor_id === d.id); return col(d.full_name, `${list.filter((t) => t.status !== "in_chair").length} ${L("بالانتظار", "waiting")}`, list, d); });
      const unassigned = live.filter((t) => !t.doctor_id);
      if (unassigned.length) cols.unshift(col(L("بدون طبيب محدد", "No doctor yet"), L("حوّلهم لطبيب أو ناديهم", "Assign or call"), unassigned, null));

      m.innerHTML = App.header(L("الطابور وقاعة الانتظار", "Waiting room"),
        L("المراجع يمسح الـQR ويسجل وصوله، ومن تناديه يوصله تنبيه على تلفونه وينعرض على شاشة الانتظار.", "Patients scan the QR to check in; when you call them their phone rings and the waiting-room screen shows it."),
        `<button class="btn ghost" data-poster>${icon("print")}${L("ملصق QR للاستقبال", "QR poster")}</button>
         <a class="btn ghost" href="#/tv" target="_blank" rel="noopener">${icon("image")}${L("شاشة الانتظار", "Waiting-room screen")}</a>
         ${App.can("appt.write") && App.writable() ? `<button class="btn primary" data-walkin>${icon("plus")}${L("دور بدون موعد", "Walk-in")}</button>` : ""}`) + `
        <div class="kpis q-kpis">
          <div class="kpi"><div class="kpi-ic">${icon("clock")}</div><div><span>${L("بالانتظار الآن", "Waiting now")}</span><b class="num">${waiting.length}</b><em>${L("متوسط الانتظار اليوم", "Avg wait today")} ${avgWait} ${L("د", "min")}</em></div></div>
          <div class="kpi"><div class="kpi-ic">${icon("check")}</div><div><span>${L("خلصوا اليوم", "Seen today")}</span><b class="num">${done.length}</b><em>${viaQR} ${L("سجلوا وصولهم بالـQR", "checked in by QR")}</em></div></div>
          <div class="kpi good"><div class="kpi-ic">${icon("heart")}</div><div><span>${L("رضا المراجعين اليوم", "Patient rating today")}</span><b class="num">${avgRate}${rated.length ? " ★" : ""}</b><em>${rated.length} ${L("تقييم", "ratings")}</em></div></div>
          <div class="kpi qr-kpi" data-poster><div class="qr-mini">${Q().qrSVG(Q().checkinURL(App.clinic.checkin_code || "demo"), { size: 120, margin: 1 })}</div><div><span>${L("رمز تسجيل الوصول", "Check-in code")}</span><b>${L("اطبعه وعلّقه بالاستقبال", "Print it for reception")}</b><em class="ltr">${esc(App.clinic.checkin_code || "demo")}</em></div></div>
        </div>
        <div class="qboard">${cols.join("") || `<section class="card">${UI.empty(L("القاعة فارغة", "Waiting room is empty"), L("أول ما يوصل مراجع ويمسح الكود، أو تأشر عليه «وصل» بالمواعيد، يظهر هنا.", "As soon as someone scans the code or is marked as arrived, they show up here."))}</section>`}</div>
        ${tickets.filter((t) => t.feedback).length ? `<section class="card"><header class="card-head"><h2>${L("آراء المراجعين اليوم", "Today's feedback")}</h2></header>
          <div class="mini-list">${tickets.filter((t) => t.feedback).map((t) => `<div class="mini-row"><div><b>${"★".repeat(t.rating || 0)}<span class="muted">${"★".repeat(5 - (t.rating || 0))}</span> · ${esc(tName(t, P))}</b><span>${esc(t.feedback)}</span></div></div>`).join("")}</div></section>` : ""}`;
    };
    const find = async (id) => (await loadToday()).tickets.find((t) => t.id === id);
    const run = (fn) => async (e, b) => { b.disabled = true; try { await fn(b); await load(); } catch (x) { fail(x); } finally { b.disabled = false; } };
    on(m, "click", "[data-call]", run(async (b) => Act.call(await find(b.dataset.call))));
    on(m, "click", "[data-next]", run(async (b) => Act.callNext(b.dataset.next)));
    on(m, "click", "[data-seat]", run(async (b) => Act.seat(await find(b.dataset.seat))));
    on(m, "click", "[data-finish]", run(async (b) => Act.finish(await find(b.dataset.finish))));
    on(m, "click", "[data-remove]", run(async (b) => { if (await UI.confirm(L("تشيله من الطابور؟", "Remove from the queue?"))) await Act.remove(await find(b.dataset.remove)); }));
    on(m, "click", "[data-assign]", run(async (b) => DB.update("queue_tickets", b.dataset.assign, { doctor_id: b.dataset.doc })));
    on(m, "click", "[data-session]", async (e, b) => { const a = await DB.get("appointments", b.dataset.session); Pages.sessionFlow({ appointment: a, onDone: load }); });
    on(m, "click", "[data-newp]", async (e, b) => {
      const t = await find(b.dataset.newp);
      Pages.patientForm({ full_name: t.name, phone: t.phone }, async (p) => { await DB.update("queue_tickets", t.id, { patient_id: p.id }); load(); });
    });
    on(m, "click", "[data-walkin]", () => walkinForm(load));
    on(m, "click", "[data-poster]", poster);
    App.pageRefresh = load;
    timer = setInterval(() => { if (!document.body.contains(m)) return clearInterval(timer); load().catch(() => {}); }, 30000);
    await load().catch(fail);
  });

  function walkinForm(done) {
    const md = UI.modal({
      title: L("دور بدون موعد", "Walk-in"), size: "sm",
      body: `<form class="form-grid" id="wf">
        ${UI.field(L("الاسم", "Name"), `<input class="input" name="name" required autofocus>`, "full")}
        ${UI.field(L("الهاتف", "Phone"), `<input class="input ltr" name="phone" inputmode="tel" placeholder="07xx xxx xxxx">`, "full")}
        ${UI.field(L("الطبيب", "Doctor"), `<select class="input" name="doctor_id"><option value="">${L("أول طبيب يفرغ", "First available")}</option>${UI.options(App.doctors().map((d) => [d.id, d.full_name]))}</select>`, "full")}
      </form>`,
      foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-ok>${L("إعطاء رقم", "Give a number")}</button>`,
    });
    md.$("[data-ok]").addEventListener("click", async () => {
      const v = UI.formData(md.$("#wf")); if (v.name.length < 2) return md.$("[name=name]").focus();
      try {
        const t0 = today0(), mine = await DB.list("queue_tickets", { gte: { created_at: t0 } });
        const no = mine.reduce((mx, t) => Math.max(mx, t.ticket_no || 0), 0) + 1, now = new Date().toISOString();
        const tokenBytes = crypto.getRandomValues(new Uint8Array(16)), token = Array.from(tokenBytes, (x) => x.toString(16).padStart(2, "0")).join("");
        const digits = v.phone.replace(/\D/g, "").slice(-10);
        const p = digits.length >= 9 ? (await DB.list("patients", { search: { q: digits.slice(-9), cols: ["phone"] } }))[0] : null;
        const row = await DB.insert("queue_tickets", { ticket_no: DB.demo ? no : null, token, name: v.name, phone: v.phone, doctor_id: v.doctor_id || null, patient_id: p?.id || null, source: "desk", arrived_at: now, sort_at: now });
        md.close(); toast(L(`رقم الدور ${row.ticket_no}`, `Ticket number ${row.ticket_no}`)); done();
      } catch (x) { fail(x); }
    });
  }

  /* ---------- printable QR poster in three languages ---------- */
  function poster() {
    const url = Q().checkinURL(App.clinic.checkin_code || "demo");
    UI.printHTML(L("ملصق تسجيل الوصول", "Check-in poster"), `<div class="qr-poster">
      <img class="qp-logo" src="${new URL("assets/logo.png", location.href)}" alt="">
      <h1>${esc(App.clinic.name)}</h1>
      <div class="qp-langs">
        <div dir="rtl"><b>وصلت؟ سجّل وصولك</b><span>امسح الكود بكاميرا تلفونك، واجلس براحتك. من يجي دورك يوصلك تنبيه على التلفون.</span></div>
        <div dir="rtl" lang="ckb"><b>گەیشتیت؟ گەیشتنت تۆمار بکە</b><span>کۆدەکە بە کامێرای مۆبایلەکەت سکان بکە و بە ئاسوودەیی دابنیشە. کاتێک نۆرەت هات ئاگادارکردنەوەت بۆ دێت.</span></div>
        <div dir="ltr"><b>Arrived? Check in here</b><span>Scan with your phone camera and take a seat. We'll notify your phone when it's your turn.</span></div>
      </div>
      <div class="qp-code">${Q().qrSVG(url, { size: 420, margin: 2 })}</div>
      <p class="qp-url">${esc(url)}</p>
      <p class="qp-foot">Paytekht Dental</p></div>`);
  }
  Pages.queuePoster = poster;

  /* ---------- waiting-room TV ---------- */
  route("/tv", async () => {
    document.body.classList.add("tv-mode");
    const m = App.mount(`<div class="tv"><div class="tv-start" data-start><div>${icon("bell")}<b>${L("شاشة قاعة الانتظار", "Waiting-room screen")}</b><span>${L("اضغط لتشغيل الصوت والنداء", "Tap to enable sound and announcements")}</span></div></div></div>`);
    let last = null, sound = false;
    const clock = () => { const c = $(".tv-clock", m); if (c) c.textContent = UI.time12(new Date()); };
    const load = async () => {
      const { tickets, appts } = await loadToday();
      const called = tickets.filter((t) => t.status === "called").sort((a, b) => (a.called_at < b.called_at ? 1 : -1));
      const now = called[0];
      const waiting = tickets.filter((t) => t.status === "waiting");
      const recent = tickets.filter((t) => t.status === "in_chair").sort((a, b) => (a.seated_at < b.seated_at ? 1 : -1)).slice(0, 4);
      const key = now ? now.id + ":" + now.call_count : null;
      const isNew = key && key !== last;
      last = key || last;
      $(".tv", m).innerHTML = `
        <header class="tv-top"><div class="tv-brand"><img src="assets/logo.png" alt=""><b>${esc(App.clinic.name)}</b></div><div class="tv-clock num"></div></header>
        <div class="tv-body">
          <section class="tv-now ${isNew ? "flash" : ""}">
            <span class="tv-label">${L("النداء الحالي", "Now calling")}</span>
            ${now ? `<div class="tv-no num">${now.ticket_no}</div>
              <div class="tv-where">${chairName(now.chair_id) ? `${L("تفضل إلى", "Please go to")} <b>${esc(chairName(now.chair_id))}</b>` : L("تفضل", "Please come in")}${now.doctor_id ? ` · ${esc(App.profile(now.doctor_id)?.full_name || "")}` : ""}</div>
              ${called.slice(1, 3).map((t) => `<div class="tv-also">${L("ونداء أيضاً", "Also called")} <b class="num">${t.ticket_no}</b></div>`).join("")}`
              : `<div class="tv-idle">${L("أهلاً بكم", "Welcome")}</div>`}
          </section>
          <section class="tv-side">
            <span class="tv-label">${L("التالي", "Next")}</span>
            <div class="tv-list">${waiting.slice(0, 8).map((t) => `<div class="tv-row"><b class="num">${t.ticket_no}</b><span>${esc(App.profile(t.doctor_id)?.full_name || "")}</span></div>`).join("") || `<p class="tv-empty">—</p>`}</div>
            ${recent.length ? `<span class="tv-label sm">${L("عند الطبيب", "With the doctor")}</span><div class="tv-chips">${recent.map((t) => `<i class="num">${t.ticket_no}</i>`).join("")}</div>` : ""}
          </section>
        </div>
        <footer class="tv-foot"><div class="tv-qr">${Q().qrSVG(Q().checkinURL(App.clinic.checkin_code || "demo"), { size: 150, margin: 1 })}</div>
          <div><b>${L("وصلت؟ امسح الكود وسجّل وصولك", "Just arrived? Scan to check in")}</b><span>گەیشتیت؟ کۆدەکە سکان بکە · Scan to check in · ${L("ويوصلك تنبيه على تلفونك من يجي دورك", "and your phone will tell you when it's your turn")}</span></div></footer>`;
      clock();
      if (isNew && sound) {
        Q().chime(2);
        const where = chairName(now.chair_id);
        setTimeout(() => Q().speak(UI.lang === "en" ? `Number ${now.ticket_no}${where ? ", please go to " + where : ", please come in"}` : `الرقم ${now.ticket_no}${where ? "، تفضل إلى " + where : "، تفضل"}`, UI.lang), 1600);
      }
    };
    on(m, "click", "[data-start]", async () => {
      sound = true; Q().unlock(); try { await document.documentElement.requestFullscreen?.(); } catch {}
      await load();
    });
    const t1 = setInterval(() => { if (!document.body.contains(m)) { clearInterval(t1); clearInterval(t2); document.body.classList.remove("tv-mode"); return; } clock(); }, 15000);
    const t2 = setInterval(() => document.body.contains(m) && load().catch(() => {}), 8000);
    App.pageRefresh = (t) => { if (!t || t === "*" || t === "queue_tickets" || t === "appointments") load().catch(() => {}); };
    await load().catch(fail);
    $(".tv", m).insertAdjacentHTML("beforeend", `<div class="tv-start" data-start><div>${icon("bell")}<b>${L("شاشة قاعة الانتظار", "Waiting-room screen")}</b><span>${L("اضغط لتشغيل الصوت والنداء", "Tap to enable sound and announcements")}</span></div></div>`);
    on(m, "click", "[data-start]", (e, b) => b.remove());
  });
  window.addEventListener("hashchange", () => { if (!location.hash.startsWith("#/tv")) document.body.classList.remove("tv-mode"); });

  /* ---------- the doctor's "next patient" card (dashboard) ---------- */
  Pages.nextPatientCard = async () => {
    if (!App.isDoctor) return "";
    const { tickets, appts, P } = await loadToday();
    const mine = tickets.filter((t) => t.doctor_id === App.uid);
    const seated = mine.find((t) => t.status === "in_chair");
    const next = mine.find((t) => t.status === "called") || mine.find((t) => t.status === "waiting") || tickets.find((t) => t.status === "waiting" && !t.doctor_id);
    const waitingN = mine.filter((t) => t.status === "waiting").length;
    if (!seated && !next) return "";
    const block = (t, kind) => {
      const p = P[t.patient_id], a = appts.find((x) => x.id === t.appointment_id), alerts = p ? D().medicalAlerts(p) : [];
      return `<div class="np-block ${kind}">
        <div class="np-no num">${t.ticket_no}</div>
        <div class="np-main"><span class="np-k">${kind === "seat" ? L("على كرسيك الآن", "In your chair") : t.status === "called" ? L("تم نداؤه — بالطريق إلك", "Called — on the way") : L("مريضك التالي", "Your next patient")}</span>
          <b>${esc(tName(t, P))}</b>
          <span>${a ? esc(a.reason ? UI.translate(a.reason) : L("موعد", "Visit")) : L("بدون موعد", "Walk-in")} · ${kind === "seat" ? `${mins(t.seated_at)} ${L("د", "min")}` : `${L("ينتظر", "waiting")} ${mins(t.arrived_at || t.created_at)} ${L("د", "min")}`}</span>
          ${alerts.length ? `<span class="np-alert">${icon("alert", "tiny")}${esc(alerts.join(" · "))}</span>` : ""}</div>
        <div class="np-acts">
          ${kind === "next" && t.status === "waiting" ? `<button class="btn primary" data-np-call="${t.id}">${icon("bell")}${L("نادِه", "Call")}</button>` : ""}
          ${kind === "next" && t.status === "called" ? `<button class="btn" data-np-call="${t.id}" title="${L("إعادة النداء", "Call again")}">${icon("repeat")}</button>` : ""}
          ${a && App.can("clinical.session") ? `<button class="btn ${kind === "seat" ? "primary" : ""}" data-session="${a.id}">${icon("play")}${L("الجلسة", "Session")}</button>` : ""}
          ${p ? `<a class="btn ghost" href="#/patients/${p.id}/chart">${icon("tooth")}${L("المخطط", "Chart")}</a>` : ""}
        </div></div>`;
    };
    return `<section class="card np-card"><header class="card-head"><h2>${icon("bell")}${L("كرسيك", "Your chair")}</h2><a class="link" href="#/queue">${waitingN} ${L("بالانتظار", "waiting")} ${icon(UI.isRTL() ? "chevL" : "chevR")}</a></header>
      ${seated ? block(seated, "seat") : ""}${next ? block(next, "next") : ""}</section>`;
  };
  Pages.wireNextPatient = (root, reload) => {
    on(root, "click", "[data-np-call]", async (e, b) => {
      b.disabled = true;
      try { const t = (await loadToday()).tickets.find((x) => x.id === b.dataset.npCall); await Act.call(t); reload(); } catch (x) { fail(x); } finally { b.disabled = false; }
    });
  };
})();
