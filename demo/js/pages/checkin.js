/* The patient's phone — opened by scanning the clinic's QR at reception. No account, no app to install.
   Check in (by appointment phone number, or as a walk-in) → live ticket: people ahead, estimated wait →
   when staff press "call": full-screen alert, chime, vibration and a system notification (Web Push when the page is closed). */
(function () {
  const { L, esc, icon, $, on } = UI;
  const Q = () => window.PTD_QUEUE;

  Pages.checkin = async (code) => {
    const root = $("#pub");
    $("#auth").classList.add("hidden"); $("#shell").classList.add("hidden"); root.classList.remove("hidden");
    document.documentElement.dataset.theme = "light";          // patient page: always light, high contrast
    document.title = "Paytekht Dental";
    const KEY = "ptd-ticket-" + code;
    const st = { clinic: null, step: "phone", phone: "", found: [], ticket: null, prev: null, alerts: false, ackedCall: null, rated: false, busy: false, err: "" };
    let poll = null;

    const langBar = () => `<div class="cp-langs">${Object.entries(UI.LANGS).map(([k, v]) => `<button class="${UI.lang === k ? "on" : ""}" data-lang="${k}">${v.name}</button>`).join("")}</div>`;
    const shell = (body) => `<div class="cp" dir="${UI.isRTL() ? "rtl" : "ltr"}">
      <header class="cp-head"><div class="cp-clinic"><span class="cp-emblem">${icon("tooth")}</span><div><b>${esc(st.clinic?.name || "")}</b><span>${L("تسجيل الوصول", "Check-in")}</span></div></div>${langBar()}</header>
      <main class="cp-main">${body}</main>
      <footer class="cp-foot">Paytekht Dental</footer></div>`;

    function render() {
      if (!st.clinic) { root.innerHTML = shell(`<div class="cp-card cp-center">${icon("alert")}<h2>${L("الرمز غير صحيح", "Invalid code")}</h2><p>${L("امسح الكود الموجود بالاستقبال مرة ثانية.", "Please scan the code at reception again.")}</p></div>`); return; }
      if (st.ticket) return renderTicket();
      if (st.step === "phone") root.innerHTML = shell(`<div class="cp-card">
          <div class="cp-hello">👋</div>
          <h1>${L("أهلاً بك، سجّل وصولك", "Welcome — let us know you're here")}</h1>
          <p class="cp-muted">${L("اكتب رقم هاتفك. إذا عندك موعد اليوم راح نلگاه، وإذا ما عندك ناخذلك دور.", "Enter your phone number. If you have an appointment today we'll find it; if not, we'll give you a number.")}</p>
          <form id="f1"><label class="cp-field"><span>${L("رقم الهاتف", "Phone number")}</span>
            <input class="cp-input ltr" name="phone" inputmode="tel" autocomplete="tel" placeholder="07xx xxx xxxx" value="${esc(st.phone)}" required></label>
            ${st.err ? `<p class="cp-err">${esc(st.err)}</p>` : ""}
            <button class="cp-btn" ${st.busy ? "disabled" : ""}>${L("متابعة", "Continue")}</button></form></div>`);
      if (st.step === "found") root.innerHTML = shell(`<div class="cp-card">
          <h1>${L(`أهلاً ${esc(st.found[0].first_name)}`, `Hello ${esc(st.found[0].first_name)}`)}</h1>
          <p class="cp-muted">${L("لگينا موعدك لليوم:", "We found your appointment today:")}</p>
          ${st.found.map((a, i) => `<label class="cp-appt"><input type="radio" name="ap" value="${a.appointment_id}" ${i ? "" : "checked"}><div><b>${UI.time12(a.starts_at)}</b><span>${esc(a.doctor)}</span></div></label>`).join("")}
          <button class="cp-btn" data-arrive ${st.busy ? "disabled" : ""}>${icon("check")}${L("وصلت — سجّل وصولي", "I'm here — check me in")}</button>
          <button class="cp-link" data-back>${L("مو أنا؟ رجوع", "Not me? Go back")}</button></div>`);
      if (st.step === "walkin") root.innerHTML = shell(`<div class="cp-card">
          <h1>${L("ما عندك موعد اليوم", "No appointment today")}</h1>
          <p class="cp-muted">${L("ولا يهمك، اكتب اسمك وناخذلك دور، والاستقبال يحولك للطبيب المتاح.", "No problem — tell us your name and we'll put you in the queue for the next available doctor.")}</p>
          <form id="f2"><label class="cp-field"><span>${L("الاسم الكامل", "Full name")}</span><input class="cp-input" name="name" autocomplete="name" required minlength="2"></label>
            ${st.err ? `<p class="cp-err">${esc(st.err)}</p>` : ""}
            <button class="cp-btn" ${st.busy ? "disabled" : ""}>${L("خذلي دور", "Get a number")}</button></form>
          <button class="cp-link" data-back>${L("رجوع", "Back")}</button></div>`);
    }

    function renderTicket() {
      const t = st.ticket;
      const status = { waiting: t.ahead === 0 ? "next" : "waiting", called: "called", in_chair: "chair", done: "done", left: "left" }[t.status] || "waiting";
      const notifOn = st.alerts || (("Notification" in window) && Notification.permission === "granted");
      const steps = Math.max(1, Math.min(6, t.ahead + 1));
      let body = "";
      if (status === "waiting" || status === "next") body = `
        <div class="cp-ticket ${status}">
          <span class="cp-live"><i></i>${L("مباشر", "Live")}</span>
          <span class="cp-k">${L("رقم دورك", "Your number")}</span>
          <div class="cp-no num">${t.ticket_no}</div>
          ${status === "next" ? `<div class="cp-next">${L("انت التالي — استعد 🙂", "You're next — get ready 🙂")}</div>`
            : `<div class="cp-ahead"><b class="num">${t.ahead}</b><span>${t.ahead === 1 ? L("مراجع قبلك", "person ahead of you") : L("مراجعين قبلك", "people ahead of you")}</span></div>
               <div class="cp-dots">${Array.from({ length: steps }, (_, i) => `<i class="${i === steps - 1 ? "me" : ""}"></i>`).join("")}</div>`}
          <div class="cp-eta">${icon("clock")}${t.eta_min ? `${L("الانتظار المتوقع تقريباً", "Estimated wait")} <b class="num">${t.eta_min}</b> ${L("دقيقة", "min")}` : L("قريباً جداً", "Very soon")}</div>
          ${t.doctor ? `<div class="cp-doc">${icon("user")}${esc(t.doctor)}</div>` : ""}
        </div>
        ${notifOn ? `<div class="cp-note ok">${icon("bell")}<div><b>${L("التنبيه مفعّل", "Alerts are on")}</b><span>${L("تكدر تسكّر الشاشة أو تطلع شوية — من يجي دورك نبلغك بصوت واهتزاز.", "You can lock your screen or step out — we'll alert you with sound and vibration.")}</span></div></div>`
          : `<button class="cp-btn alt" data-alerts>${icon("bell")}${L("فعّل تنبيه الدور على تلفوني", "Turn on turn alerts")}</button>
             <p class="cp-muted sm">${L("حتى يوصلك إشعار حتى لو التلفون بجيبك.", "So you get notified even with your phone in your pocket.")}</p>`}
        <button class="cp-link danger" data-leave>${L("ما أكدر أنتظر — ألغِ دوري", "I can't wait — cancel my turn")}</button>`;
      if (status === "called") body = `
        <div class="cp-called">
          <div class="cp-ring">${icon("bell")}</div>
          <h1>${L("جا دورك!", "It's your turn!")}</h1>
          <div class="cp-no num">${t.ticket_no}</div>
          <p>${t.chair ? L(`تفضل إلى ${esc(t.chair)}`, `Please go to ${esc(t.chair)}`) : L("تفضل للدخول", "Please come in")}${t.doctor ? `<br><b>${esc(t.doctor)}</b>` : ""}</p>
          <button class="cp-btn white" data-ack>${icon("check")}${L("جاي ✓", "On my way ✓")}</button>
        </div>`;
      if (status === "chair") body = `<div class="cp-card cp-center"><div class="cp-big">🦷</div><h1>${L("انت الآن عند الطبيب", "You're with the doctor now")}</h1><p class="cp-muted">${L("نتمنى لك علاج مريح.", "We wish you a comfortable visit.")}</p></div>`;
      if (status === "done") body = st.rated || t.rating ? `<div class="cp-card cp-center"><div class="cp-big">💙</div><h1>${L("شكراً لك!", "Thank you!")}</h1><p class="cp-muted">${L("رأيك يساعدنا نصير أحسن. نتمنالك دوام الصحة.", "Your feedback helps us improve. Stay well!")}</p></div>`
        : `<div class="cp-card cp-center"><div class="cp-big">✨</div><h1>${L("شلون كانت زيارتك؟", "How was your visit?")}</h1>
           <div class="cp-stars" role="radiogroup">${[1, 2, 3, 4, 5].map((n) => `<button data-star="${n}" aria-label="${n}">★</button>`).join("")}</div>
           <textarea class="cp-input" id="fb" rows="3" placeholder="${L("ملاحظة (اختياري)", "A note (optional)")}"></textarea>
           <button class="cp-btn" data-rate disabled>${L("إرسال", "Send")}</button></div>`;
      if (status === "left") body = `<div class="cp-card cp-center">${icon("x")}<h1>${L("انلغى دورك", "Your turn was cancelled")}</h1><button class="cp-btn" data-again>${L("سجّل من جديد", "Check in again")}</button></div>`;
      root.innerHTML = shell(body);
      document.title = status === "called" ? "🔔 " + L("جا دورك!", "Your turn!") : `#${t.ticket_no} · ${t.ahead} ${L("قبلك", "ahead")}`;
    }

    /* ---- alerts: sound + vibration always; system notification when allowed; Web Push when configured ---- */
    async function enableAlerts() {
      Q().unlock(); Q().vibrate([60]);
      st.alerts = true;
      try {
        if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
        const key = DB.pub.vapid();
        if (key && "serviceWorker" in navigator && Notification.permission === "granted") {
          const reg = await navigator.serviceWorker.ready;
          const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }));
          await DB.pub.push(localStorage.getItem(KEY), { ...sub.toJSON(), lang: UI.lang, url: location.href });
        }
      } catch (e) { console.warn("alerts", e); }
      render();
    }
    const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4), r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
    async function notify(title, body) {
      try {
        if (!("Notification" in window) || Notification.permission !== "granted") return;
        const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
        const opts = { body, tag: "ptd-turn", renotify: true, requireInteraction: true, vibrate: [400, 150, 400, 150, 700], icon: "assets/icon-192.png", badge: "assets/favicon.png", data: { url: location.href } };
        if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
      } catch {}
    }

    async function refresh() {
      const tok = localStorage.getItem(KEY); if (!tok) return;
      let t; try { t = await DB.pub.ticket(tok); } catch { return; }       // offline for a moment: keep showing the last state
      if (!t || (t.created_at && new Date(t.created_at).toDateString() !== new Date().toDateString())) { localStorage.removeItem(KEY); st.ticket = null; render(); return; }
      const p = st.prev;
      // transitions that deserve the patient's attention
      if (p && t.status === "called" && (p.status !== "called" || t.call_count > p.call_count)) {
        Q().chime(3); Q().vibrate();
        notify(L("جا دورك! 🔔", "It's your turn! 🔔"), (t.chair ? L(`تفضل إلى ${t.chair}`, `Please go to ${t.chair}`) : L("تفضل للدخول", "Please come in")) + (t.doctor ? " — " + t.doctor : ""));
      } else if (p && t.status === "waiting" && t.ahead === 0 && p.ahead > 0) {
        Q().chime(1); Q().vibrate([200, 100, 200]);
        notify(L("انت التالي", "You're next"), L("استعد، دورك بعد شوية.", "Get ready, you're up shortly."));
      }
      const changed = !p || ["status", "ahead", "eta_min", "call_count", "rating", "chair", "doctor"].some((k) => p[k] !== t[k]);
      st.prev = t; st.ticket = t;
      if (changed) render();
    }

    on(root, "click", "[data-lang]", (e, b) => { UI.setLang(b.dataset.lang); render(); });
    on(root, "submit", "#f1", async (e) => {
      e.preventDefault(); st.phone = e.target.phone.value.trim(); st.err = "";
      if (st.phone.replace(/\D/g, "").length < 9) { st.err = L("اكتب الرقم كامل.", "Please enter the full number."); return render(); }
      st.busy = true; render();
      try { st.found = await DB.pub.lookup(code, st.phone); st.step = st.found.length ? "found" : "walkin"; } catch (x) { st.err = L("صار خطأ، جرّب مرة ثانية.", "Something went wrong, try again."); }
      st.busy = false; render();
    });
    const checkin = async (v) => {
      st.busy = true; st.err = ""; render();
      try { const r = await DB.pub.checkin(code, v); localStorage.setItem(KEY, r.token); await refresh(); Q().unlock(); }
      catch (x) { st.err = L("ما گدرنا نسجل وصولك. راجع الاستقبال.", "We couldn't check you in. Please ask reception."); }
      st.busy = false; render();
    };
    on(root, "click", "[data-arrive]", () => checkin({ phone: st.phone, appointment_id: root.querySelector("[name=ap]:checked")?.value }));
    on(root, "submit", "#f2", (e) => { e.preventDefault(); checkin({ phone: st.phone, name: e.target.name.value.trim() }); });
    on(root, "click", "[data-back]", () => { st.step = "phone"; st.err = ""; render(); });
    on(root, "click", "[data-alerts]", enableAlerts);
    on(root, "click", "[data-ack]", () => { st.ackedCall = st.ticket.call_count; Q().vibrate([40]); root.querySelector(".cp-called")?.classList.add("acked"); });
    on(root, "click", "[data-leave]", async () => { if (!confirm(L("متأكد تلغي دورك؟", "Cancel your turn?"))) return; await DB.pub.leave(localStorage.getItem(KEY)); await refresh(); });
    on(root, "click", "[data-again]", () => { localStorage.removeItem(KEY); st.ticket = null; st.prev = null; st.step = "phone"; render(); });
    let stars = 0;
    on(root, "click", "[data-star]", (e, b) => { stars = +b.dataset.star; root.querySelectorAll("[data-star]").forEach((x) => x.classList.toggle("on", +x.dataset.star <= stars)); root.querySelector("[data-rate]").disabled = false; Q().vibrate([20]); });
    on(root, "click", "[data-rate]", async () => { await DB.pub.rate(localStorage.getItem(KEY), stars, root.querySelector("#fb")?.value || ""); st.rated = true; render(); });

    try { st.clinic = await DB.pub.clinic(code); } catch { st.clinic = null; }
    render();
    if (!st.clinic) return;
    await refresh();
    clearInterval(poll); poll = setInterval(refresh, 5000);
    if (DB.demo) DB.subscribe(() => refresh());                       // demo: instant across tabs
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  };
})();
