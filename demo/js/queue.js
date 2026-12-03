/* Paytekht Dental — waiting-room queue logic shared by the staff screens, the waiting-room TV and the patient's phone.
   Order: patients with an appointment by their appointment time, walk-ins by arrival time (sort_at), per doctor. */
(function (root) {
  const WAITING = ["waiting", "called"];
  const ms = (x) => new Date(x).getTime();

  // the people in front of ticket t, and a conservative time estimate
  function view(t, tickets, appts = [], users = []) {
    const dur = (q) => (appts.find((a) => a.id === q.appointment_id)?.duration_min) || 20;
    const sameDoc = (q) => (t.doctor_id ? q.doctor_id === t.doctor_id : true);
    const ahead = tickets.filter((q) => q.id !== t.id && q.status === "waiting" && sameDoc(q) && (ms(q.sort_at) < ms(t.sort_at) || (ms(q.sort_at) === ms(t.sort_at) && q.ticket_no < t.ticket_no)));
    let eta = 0;
    if (t.status === "waiting") {
      eta = ahead.reduce((s, q) => s + dur(q), 0);
      // whoever is in the chair now: what's left of their visit (at least 5 min)
      const seated = tickets.filter((q) => q.status === "in_chair" && sameDoc(q));
      for (const q of seated.slice(0, 1)) eta += Math.max(5, dur(q) - Math.round((Date.now() - ms(q.seated_at || q.created_at)) / 60000));
      if (!t.doctor_id) { const n = Math.max(1, users.filter((u) => u.is_active !== false && (u.role === "doctor" || u.is_doctor)).length); eta = Math.round(eta / n); }
      // round up to 5 minutes so we under-promise
      eta = Math.ceil(eta / 5) * 5;
    }
    return { id: t.id, ticket_no: t.ticket_no, status: t.status, ahead: t.status === "waiting" ? ahead.length : 0, eta_min: eta, called_at: t.called_at, call_count: t.call_count || 0,
      seated_at: t.seated_at, created_at: t.created_at, rating: t.rating, doctor_id: t.doctor_id, chair_id: t.chair_id };
  }

  // staff lists: waiting in serving order
  function order(tickets) {
    const rank = { called: 0, waiting: 1, in_chair: 2, done: 3, left: 4 };
    return tickets.slice().sort((a, b) => (rank[a.status] - rank[b.status]) || (ms(a.sort_at) - ms(b.sort_at)) || (a.ticket_no - b.ticket_no));
  }

  /* ---- sound: a soft three-note chime made with WebAudio (no audio files) ---- */
  let ctx = null;
  function unlock() { try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume(); } catch {} }
  function chime(times = 1) {
    unlock(); if (!ctx) return;
    const notes = [880, 1108.73, 1318.51];
    for (let r = 0; r < times; r++) notes.forEach((f, i) => {
      const t0 = ctx.currentTime + r * 1.4 + i * 0.22, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      o.start(t0); o.stop(t0 + 1);
    });
  }
  // spoken call for the waiting-room screen, in the clinic's language when the device has that voice
  function speak(text, lang) {
    try {
      if (!("speechSynthesis" in window)) return;
      const u = new SpeechSynthesisUtterance(text), want = { ar: "ar", ku: "ar", en: "en" }[lang] || "ar";
      const v = speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith(want));
      if (v) u.voice = v; u.lang = v?.lang || (want === "ar" ? "ar-SA" : "en-US"); u.rate = 0.92;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch {}
  }
  const vibrate = (p = [400, 150, 400, 150, 700]) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

  // QR as SVG (vendor/qrcode.js, MIT)
  function qrSVG(text, { size = 240, margin = 2, color = "#0A0F1E" } = {}) {
    if (!root.qrcode) return "";
    const q = root.qrcode(0, "M"); q.addData(text); q.make();
    const n = q.getModuleCount(), cell = size / (n + margin * 2);
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${((c + margin) * cell).toFixed(2)} ${((r + margin) * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="${color}"/></svg>`;
  }
  // the patient page lives in the same app (no sign-in): …/#/q/<clinic code>
  // on the reception computer the address is often "localhost", which a phone can't open — use this computer's Wi-Fi address instead
  let lanBase = null;
  if (typeof location !== "undefined" && /^https?:$/.test(location.protocol) && /^(localhost|127\.|\[::1\])/.test(location.hostname))
    fetch("api/info").then((r) => r.json()).then((i) => { if (i.urls && i.urls[0]) lanBase = i.urls[0]; }).catch(() => {});
  const checkinURL = (code) => (lanBase || location.href.split("#")[0].replace(/[?].*$/, "")) + "#/q/" + encodeURIComponent(code);
  const isLocalOnly = () => !lanBase && /^(localhost|127\.)/.test(location.hostname);

  root.PTD_QUEUE = { view, order, WAITING, chime, unlock, speak, vibrate, qrSVG, checkinURL, isLocalOnly };
})(typeof window !== "undefined" ? window : globalThis);
