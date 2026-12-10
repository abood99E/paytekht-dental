/* Doctor's view ("يومي") — what a dentist needs between two patients, and nothing else:
   who is next, what we're doing on them today, warnings, one button to start. No money, stock or reports here. */
(function () {
  const { L, esc, icon, $, on, go, toast, fail } = UI;
  const D = () => window.Domain;
  const mins = (from) => Math.max(0, Math.round((Date.now() - new Date(from).getTime()) / 60000));

  // what is planned for this visit, in plain words
  const plannedFor = (a, it) => {
    if (it) return `${D().itemName(it)}${it.tooth ? ` · ${L("سن", "tooth")} ${it.tooth}` : ""} · ${L("الجلسة", "session")} ${Math.min(it.sessions_done + 1, it.sessions_total)} ${L("من", "of")} ${it.sessions_total}`;
    return a.reason ? UI.translate(a.reason) : L("كشفية", "Check-up");
  };

  Pages.doctorToday = async (m) => {
    const load = async () => {
      const t0 = UI.startOfDay(new Date()), t1 = UI.addDays(t0, 1);
      const all = await DB.list("appointments", { gte: { starts_at: t0.toISOString() }, lt: { starts_at: t1.toISOString() }, order: "starts_at" });
      const mine = all.filter((a) => a.doctor_id === App.uid && a.status !== "cancelled");
      const pids = [...new Set(mine.map((a) => a.patient_id))], iids = mine.map((a) => a.item_id).filter(Boolean);
      const [patients, items, tickets, visits] = await Promise.all([
        pids.length ? DB.list("patients", { in: { id: pids } }) : [],
        iids.length ? DB.list("treatment_items", { in: { id: iids } }) : [],
        DB.list("queue_tickets", { gte: { created_at: t0.toISOString() } }).catch(() => []),
        pids.length ? DB.list("visits", { in: { patient_id: pids }, order: "-created_at" }).catch(() => []) : [],
      ]);
      const P = Object.fromEntries(patients.map((p) => [p.id, p])), I = Object.fromEntries(items.map((i) => [i.id, i]));
      const ticketOf = (a) => tickets.find((t) => t.appointment_id === a.id);
      const left = mine.filter((a) => !["done", "no_show"].includes(a.status));
      const now = left.find((a) => a.status === "in_chair") || left.find((a) => a.status === "arrived") || left[0];
      const doneN = mine.filter((a) => a.status === "done").length;
      const hour = new Date().getHours();
      const hello = hour < 12 ? L("صباح الخير", "Good morning") : L("مساء الخير", "Good evening");

      const hero = (a) => {
        const p = P[a.patient_id] || {}, it = I[a.item_id], alerts = D().medicalAlerts(p), tk = ticketOf(a);
        const lastNote = visits.find((v) => v.patient_id === p.id && v.notes)?.notes;
        const state = a.status === "in_chair" ? L("على كرسيك الآن", "In your chair now")
          : a.status === "arrived" ? `${L("وصل وينتظر", "Arrived, waiting")}${tk ? ` · ${mins(tk.arrived_at || tk.created_at)} ${L("د", "min")}` : ""}`
          : `${L("موعده", "Due at")} ${UI.time12(a.starts_at)}`;
        return `<section class="dt-hero ${a.status}">
          <div class="dt-state">${a.status === "in_chair" ? icon("tooth") : icon("clock")}<span>${state}</span>${tk ? `<b class="num">#${tk.ticket_no}</b>` : ""}</div>
          <div class="dt-who">
            ${UI.avatar(p.full_name || "?", p.gender === "f" ? "#D6409F" : "#3E63DD")}
            <div><h2>${esc(p.full_name || "")}</h2><span>${p.birth_date ? `${UI.age(p.birth_date)} ${L("سنة", "y")} · ` : ""}${L("ملف", "File")} #${p.file_no ?? ""}</span></div>
          </div>
          ${alerts.length ? `<div class="dt-alert">${icon("alert")}<b>${esc(alerts.join(" · "))}</b></div>` : ""}
          <div class="dt-plan"><span>${L("اليوم", "Today")}</span><b>${esc(plannedFor(a, it))}</b></div>
          ${lastNote ? `<div class="dt-note"><span>${L("آخر ملاحظة", "Last note")}</span><p>${esc(lastNote.slice(0, 160))}</p></div>` : ""}
          <div class="dt-acts">
            ${App.can("clinical.session") && App.writable() ? `<button class="btn primary xl" data-go="${a.id}">${icon("play")}${a.status === "in_chair" ? L("كمّل الجلسة", "Continue session") : L("ابدأ الجلسة", "Start session")}</button>` : ""}
            ${tk && tk.status === "waiting" && Pages.queueAct ? `<button class="btn xl" data-call="${tk.id}">${icon("bell")}${L("نادِه", "Call in")}</button>` : ""}
            <a class="btn ghost xl" href="#/patients/${p.id}/chart">${icon("tooth")}${L("المخطط", "Chart")}</a>
          </div>
        </section>`;
      };
      const row = (a) => {
        const p = P[a.patient_id] || {}, it = I[a.item_id], done = a.status === "done", alerts = D().medicalAlerts(p);
        return `<a class="dt-row ${done ? "done" : ""} ${a === now ? "cur" : ""}" href="#/patients/${p.id}/chart">
          <span class="dt-time num">${UI.time12(a.starts_at)}</span>
          <span class="dt-main"><b>${esc(p.full_name || "")}${alerts.length ? ` <i class="dt-dot" title="${esc(alerts.join(" · "))}">${icon("alert", "tiny")}</i>` : ""}</b><em>${esc(plannedFor(a, it))}</em></span>
          <span class="dt-st">${done ? icon("check") : a.status === "in_chair" ? L("بالكرسي", "In chair") : a.status === "arrived" ? L("وصل", "Here") : ""}</span>
        </a>`;
      };

      m.innerHTML = `<div class="dt">
        <header class="dt-head"><h1>${hello} ${esc((App.me.profile.full_name || "").split(" ").slice(0, 2).join(" "))}</h1>
          <p>${UI.dateLong(new Date())} · ${mine.length ? `${L("عندك", "You have")} <b>${mine.length}</b> ${L("مرضى اليوم", "patients today")}${doneN ? ` · ${L("خلصت", "done")} ${doneN}` : ""}` : L("ماكو مرضى اليوم", "No patients today")}</p></header>
        ${now ? hero(now) : `<section class="dt-hero empty">${icon("check")}<h2>${mine.length ? L("خلصت مرضى اليوم 👏", "All done for today 👏") : L("يومك فاضي", "Your day is free")}</h2></section>`}
        ${mine.length ? `<section class="dt-list"><h3>${L("مرضاك اليوم", "Your patients today")}</h3>${mine.map(row).join("")}</section>` : ""}
      </div>`;
    };
    on(m, "click", "[data-go]", async (e, b) => { const a = await DB.get("appointments", b.dataset.go); Pages.sessionFlow({ appointment: a, onDone: load }); });
    on(m, "click", "[data-call]", async (e, b) => {
      b.disabled = true;
      try { const t = (await DB.list("queue_tickets", { eq: { id: b.dataset.call } }))[0]; await Pages.queueAct.call(t); load(); } catch (x) { fail(x); } finally { b.disabled = false; }
    });
    App.pageRefresh = load;
    await load().catch(fail);
  };
})();
