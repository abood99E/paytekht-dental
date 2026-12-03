/* Odontogram — anatomical FDI chart in the style of the major practice-management systems.
   Each arch is drawn twice: buccal view (crown + real root anatomy per tooth type) and occlusal view (5 surfaces).
   Four layers, each with its own colour, can be toggled:
     existing  — work done before / elsewhere (blue)
     done      — treatment completed in this clinic (green)
     planned   — treatment in an open plan (red, hatched)
     findings  — pathology: caries, fracture, abscess, mobility, impacted (orange)
   Orientation is the standard dental one: the patient's right is on the viewer's left. */
(function () {
  const { L, Lo, esc } = UI;
  const CAT = window.PTD_CATALOG;
  const ADULT = { ur: [18, 17, 16, 15, 14, 13, 12, 11], ul: [21, 22, 23, 24, 25, 26, 27, 28], lr: [48, 47, 46, 45, 44, 43, 42, 41], ll: [31, 32, 33, 34, 35, 36, 37, 38] };
  const PRIMARY = { ur: [55, 54, 53, 52, 51], ul: [61, 62, 63, 64, 65], lr: [85, 84, 83, 82, 81], ll: [71, 72, 73, 74, 75] };
  const SURF_NAMES = { M: ["إنسي", "Mesial"], D: ["وحشي", "Distal"], O: ["إطباقي/قاطع", "Occlusal/Incisal"], B: ["شدقي/شفوي", "Buccal/Labial"], L: ["لساني/حنكي", "Lingual/Palatal"] };
  const FINDINGS = new Set(["caries", "fracture", "abscess", "mobility", "impacted"]);
  const ALL_TEETH = [...Object.values(ADULT).flat(), ...Object.values(PRIMARY).flat()];

  /* ---------------- tooth anatomy ---------------- */
  const quad = (n) => Math.floor(n / 10);
  const isUpper = (n) => [1, 2, 5, 6].includes(quad(n));
  const isPrimary = (n) => n > 50;
  const mesialRight = (n) => [1, 4, 5, 8].includes(quad(n));          // patient-right quadrants sit on the viewer's left
  function kind(n) {
    const u = n % 10;
    if (isPrimary(n)) return u <= 2 ? "inc" : u === 3 ? "can" : "mol";
    return u <= 2 ? "inc" : u === 3 ? "can" : u <= 5 ? "pre" : "mol";
  }
  const isAnterior = (n) => n % 10 <= 3;
  const KIND_NAME = { inc: ["قاطع", "Incisor"], can: ["ناب", "Canine"], pre: ["ضاحك", "Premolar"], mol: ["ضرس", "Molar"] };
  const toothName = (n) => `${L(...KIND_NAME[kind(n)])}${isPrimary(n) ? L(" لبني", " (primary)") : ""} ${n}`;

  /* ---------------- state model ----------------
     fold the chronological condition records into the tooth's current state; every feature keeps where it came from:
     src "ex" = recorded as existing, "dn" = result of a treatment completed here (record has item_id), "fd" = finding */
  function toothState(records) {
    const st = { surf: {}, crown: null, root: null, post: null, missing: false, implant: null, bridge: null, flags: {} };
    for (const r of records.slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
      const c = r.condition, def = CAT.CONDITIONS[c], src = FINDINGS.has(c) ? "fd" : r.item_id ? "dn" : "ex";
      if (c === "healthy") { Object.assign(st, { surf: {}, crown: null, root: null, post: null, missing: false, implant: null, bridge: null, flags: {} }); continue; }
      if (def?.surface) { for (const s of r.surfaces?.length ? r.surfaces : ["O"]) st.surf[s] = { c, src }; continue; }
      if (c === "missing") { Object.assign(st, { missing: true, implant: null, crown: null, root: null, post: null, surf: {} }); delete st.flags.abscess; delete st.flags.caries; continue; }
      if (c === "implant") { Object.assign(st, { missing: false, implant: { src }, crown: { c: "crown", src }, root: null, post: null, surf: {} }); continue; }
      if (c === "bridge") { st.bridge = { src }; st.crown = { c: "crown", src }; continue; }
      if (c === "crown" || c === "veneer") { st.crown = { c, src }; st.missing = false; for (const s of Object.keys(st.surf)) if (st.surf[s].c === "caries") delete st.surf[s]; continue; }
      if (c === "post") { st.post = { src }; continue; }
      if (c === "rct" || c === "pulpotomy") { st.root = { c, src }; delete st.flags.abscess; continue; }
      st.flags[c] = { src };
    }
    if (st.bridge && st.missing) st.pontic = true;
    return st;
  }

  // open treatment on the chart: what each planned/in-progress item will do to the tooth
  function plannedFeatures(items) {
    const by = {};
    for (const i of items) {
      if (!i.tooth || !["planned", "in_progress"].includes(i.status)) continue;
      const p = App.proc(i.procedure_id), rc = p?.result_condition || "";
      (by[i.tooth] ||= []).push({ c: rc || "other", surfaces: i.surfaces || [], role: i.role || "", group: i.group_key || "", item: i, code: p?.code || "" });
    }
    return by;
  }

  /* ================= realistic rendering =================
     Every tooth is drawn to its real mesiodistal width, crown height and root length (mm, average adult/primary values),
     aligned on the occlusal plane like a real arch. Crowns use an enamel gradient with a gloss highlight, incisal
     translucency on anteriors and visible buccal grooves on molars; roots use a cementum gradient with a faint pulp
     canal. The occlusal view shows each tooth's real outline with cusps and fissures; surfaces only colour in when
     something is recorded on them. */
  const S = 6;                                           // px per mm
  // [width, crown height, root length, bucco-lingual] in mm, by unit digit
  const DIM = {
    up: { 1: [8.5, 10.5, 13, 7], 2: [6.5, 9, 13, 6], 3: [7.5, 10, 17, 8], 4: [7, 8.5, 14, 9], 5: [6.5, 8, 14, 9], 6: [10, 7.5, 13, 11], 7: [9, 7, 12, 11], 8: [8.5, 6.5, 11, 10] },
    lo: { 1: [5, 9, 12.5, 6], 2: [5.5, 9.5, 14, 6], 3: [7, 11, 16, 7.5], 4: [7, 8.5, 14, 7.5], 5: [7, 8, 14.5, 8], 6: [11, 7.5, 14, 10.5], 7: [10.5, 7, 13, 10], 8: [10, 7, 11, 9.5] },
    pup: { 1: [6.5, 6, 10, 5], 2: [5.2, 5.6, 11, 4], 3: [7, 6.5, 13, 7], 4: [7.3, 5.1, 10, 8.5], 5: [8.2, 5.7, 11, 10] },
    plo: { 1: [4.2, 5, 9, 4], 2: [4.1, 5.2, 10, 4], 3: [5, 6, 11.5, 5], 4: [7.7, 6, 10, 7], 5: [9.9, 5.5, 11, 9] },
  };
  const dim = (n) => { const t = DIM[(isPrimary(n) ? "p" : "") + (isUpper(n) ? "up" : "lo")][n % 10]; return { w: t[0] * S, ch: t[1] * S, rl: t[2] * S, bl: t[3] * S }; };

  // roots: c = centre, wd = width at the cervix (fractions of crown width), len = fraction of root length, bend = apex drift
  function roots(n) {
    const k = kind(n), u = n % 10, up = isUpper(n);
    if (isPrimary(n)) return k === "mol" ? [{ c: 0.2, wd: 0.2, len: 1, bend: -0.08 }, { c: 0.8, wd: 0.2, len: 1, bend: 0.08 }, ...(up ? [{ c: 0.5, wd: 0.22, len: 0.9, back: 1 }] : [])] : [{ c: 0.5, wd: 0.5, len: 1 }];
    if (k === "inc" || k === "can") return [{ c: 0.5, wd: k === "can" ? 0.56 : 0.54, len: 1, bend: up ? 0.02 : 0 }];
    if (k === "pre") return up && u === 4 ? [{ c: 0.33, wd: 0.28, len: 0.9, bend: -0.03 }, { c: 0.67, wd: 0.28, len: 0.9, bend: 0.03 }] : [{ c: 0.5, wd: 0.5, len: 1, bend: 0.02 }];
    if (u === 8) return [{ c: 0.5, wd: 0.66, len: 0.85, bend: 0.06 }];
    return up ? [{ c: 0.24, wd: 0.28, len: 0.88, bend: -0.04 }, { c: 0.76, wd: 0.26, len: 0.84, bend: 0.05 }, { c: 0.5, wd: 0.32, len: 1, back: 1 }]
      : [{ c: 0.25, wd: 0.32, len: 1, bend: 0.06 }, { c: 0.75, wd: 0.3, len: 0.92, bend: 0.07 }];
  }

  // closed Catmull-Rom spline through points → smooth organic outline
  function smooth(pts) {
    const n = pts.length, f = (v) => v.toFixed(1), P = (i) => pts[(i + n) % n];
    let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
    for (let i = 0; i < n; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
    }
    return d + "Z";
  }
  const scale = (pts, w, h, ox = 0, oy = 0) => pts.map(([x, y]) => [ox + x * w, oy + y * h]);

  // buccal crown outlines (fraction of width × crown height; y 0 = occlusal edge, 1 = cervical line)
  const CROWN = {
    inc: [[0.17, 1], [0.05, 0.58], [0.015, 0.2], [0.07, 0.03], [0.5, 0], [0.93, 0.03], [0.985, 0.2], [0.95, 0.58], [0.83, 1], [0.5, 1.07]],
    can: [[0.2, 1], [0.04, 0.62], [0.02, 0.36], [0.24, 0.13], [0.5, 0], [0.76, 0.13], [0.98, 0.36], [0.96, 0.62], [0.8, 1], [0.5, 1.08]],
    pre: [[0.19, 1], [0.03, 0.62], [0.02, 0.3], [0.22, 0.09], [0.5, 0], [0.78, 0.09], [0.98, 0.3], [0.97, 0.62], [0.81, 1], [0.5, 1.07]],
    mol: [[0.15, 1], [0.02, 0.62], [0.01, 0.3], [0.08, 0.1], [0.26, 0], [0.42, 0.07], [0.5, 0.13], [0.58, 0.07], [0.74, 0], [0.92, 0.1], [0.99, 0.3], [0.98, 0.62], [0.85, 1], [0.5, 1.07]],
    mol3: [[0.15, 1], [0.02, 0.62], [0.01, 0.3], [0.07, 0.1], [0.2, 0], [0.33, 0.05], [0.39, 0.12], [0.5, 0.03], [0.61, 0.06], [0.67, 0.12], [0.8, 0.03], [0.93, 0.12], [0.99, 0.32], [0.98, 0.62], [0.85, 1], [0.5, 1.07]],
    pmol: [[0.2, 1], [0.03, 0.7], [0.01, 0.32], [0.1, 0.08], [0.3, 0], [0.5, 0.1], [0.7, 0], [0.9, 0.08], [0.99, 0.32], [0.97, 0.7], [0.8, 1], [0.5, 1.1]],
  };
  const crownKey = (n) => { const k = kind(n); if (isPrimary(n) && k === "mol") return "pmol"; if (k === "mol" && !isUpper(n) && n % 10 === 6) return "mol3"; return k; };
  // occlusal outlines (fraction of width × bucco-lingual; y 0 = buccal side)
  const OCCL = {
    inc: [[0.03, 0.42], [0.18, 0.15], [0.5, 0.06], [0.82, 0.15], [0.97, 0.42], [0.84, 0.8], [0.5, 0.96], [0.16, 0.8]],
    can: [[0.08, 0.36], [0.3, 0.08], [0.5, 0.02], [0.7, 0.08], [0.92, 0.36], [0.85, 0.72], [0.5, 0.97], [0.15, 0.72]],
    pre: [[0.06, 0.24], [0.5, 0.02], [0.94, 0.24], [0.99, 0.52], [0.9, 0.82], [0.5, 0.98], [0.1, 0.82], [0.01, 0.52]],
    mol: [[0.06, 0.16], [0.32, 0.02], [0.7, 0.03], [0.94, 0.15], [0.99, 0.5], [0.93, 0.86], [0.66, 0.98], [0.32, 0.97], [0.07, 0.85], [0.01, 0.5]],
  };
  // fissures and cusp highlights for the occlusal view
  const FISS = {
    mol: "M.17,.5 C.3,.46 .4,.56 .5,.5 C.6,.45 .7,.55 .83,.5 M.5,.5 L.47,.2 M.5,.5 L.53,.83",
    pre: "M.24,.52 C.4,.44 .6,.6 .76,.5",
    can: "M.5,.22 L.5,.78",
    inc: "M.16,.4 C.4,.33 .6,.33 .84,.4",
  };
  const CUSPS = { mol: [[0.28, 0.27], [0.72, 0.27], [0.29, 0.73], [0.71, 0.73]], pre: [[0.5, 0.27], [0.5, 0.76]], can: [[0.5, 0.36]], inc: [] };
  const fissPath = (k, x, y, w, h) => FISS[k].replace(/(-?\.?\d*\.?\d+),(-?\.?\d*\.?\d+)/g, (_, a, b) => `${(x + a * w).toFixed(1)},${(y + b * h).toFixed(1)}`);

  const LY = { ex: "l-ex", dn: "l-dn", pl: "l-pl", fd: "l-fd" };
  let uid = 0;                                           // never reset: several charts can share a page

  function defs(P) {
    return `<defs>
      <linearGradient id="${P}en" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFEFA"/><stop offset=".55" stop-color="#F7F1E4"/><stop offset="1" stop-color="#E8DBBF"/></linearGradient>
      <linearGradient id="${P}rt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F0E2C4"/><stop offset="1" stop-color="#D9C399"/></linearGradient>
      <radialGradient id="${P}oc" cx=".5" cy=".46" r=".62"><stop offset="0" stop-color="#FFFDF7"/><stop offset=".72" stop-color="#F3EBDB"/><stop offset="1" stop-color="#E2D3B4"/></radialGradient>
      <linearGradient id="${P}ti" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7E8796"/><stop offset=".45" stop-color="#E9EDF3"/><stop offset="1" stop-color="#737C8C"/></linearGradient>
      <linearGradient id="${P}tr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B9C7D8" stop-opacity=".55"/><stop offset="1" stop-color="#B9C7D8" stop-opacity="0"/></linearGradient>
      <filter id="${P}bl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6"/></filter>
      <filter id="${P}sh" x="-20%" y="-10%" width="140%" height="130%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.3" flood-color="#3B2F14" flood-opacity=".22"/></filter>
      <pattern id="${P}hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" class="hatch-bg"/><line x1="0" y1="0" x2="0" y2="5" class="hatch-ln"/></pattern>
    </defs>`;
  }

  function drawTooth(P, n, X, Y, view, st, plan, opt) {
    // X = left edge of the tooth; Y = occlusal plane (buccal view) or band centre (occlusal view)
    const { w, ch, rl, bl } = dim(n), k = kind(n), up = isUpper(n), show = opt.layers, id = `${P}t${n}${view[0]}`;
    const vis = (src) => (src === "ex" && show.existing) || (src === "dn" && show.done) || (src === "fd" && show.findings);
    const PL = plan || [], planHas = (c) => show.planned && PL.some((f) => f.c === c);
    const plExtract = show.planned && PL.some((f) => f.c === "missing");
    const plImplant = planHas("implant"), plPontic = show.planned && PL.some((f) => f.role === "pontic");
    const absent = st.missing && !st.pontic && !plImplant && !plPontic;
    const noRoots = st.implant || st.pontic || plPontic || plImplant;
    const hatch = `url(#${P}hatch)`;
    let g = "";

    if (view === "buccal") {
      const tf = up ? `translate(${X.toFixed(1)},${Y.toFixed(1)}) scale(1,-1)` : `translate(${X.toFixed(1)},${Y.toFixed(1)})`;
      const cp = smooth(scale(CROWN[crownKey(n)], w, ch));
      g += `<g transform="${tf}" class="${absent ? "absent" : ""}">`;
      if (absent) return g + `<path class="t-ghost" d="${cp}"/></g>`;
      g += `<clipPath id="${id}c"><path d="${cp}"/></clipPath><g filter="url(#${P}sh)">`;
      // roots (palatal root behind), with a faint pulp canal
      if (!noRoots) for (const r of roots(n).sort((a, b) => (b.back || 0) - (a.back || 0))) {
        const L0 = rl * r.len, b = (r.bend || 0) * w, cx = r.c * w, hw = (r.wd * w) / 2;
        const rp = smooth([[cx - hw, ch * 0.86], [cx - hw * 0.92 + b * 0.25, ch + L0 * 0.35], [cx - hw * 0.5 + b * 0.75, ch + L0 * 0.8], [cx + b, ch + L0], [cx + hw * 0.5 + b * 0.75, ch + L0 * 0.8], [cx + hw * 0.92 + b * 0.25, ch + L0 * 0.35], [cx + hw, ch * 0.86]]);
        g += `<path class="t-root ${r.back ? "back" : ""}" fill="url(#${P}rt)" d="${rp}"/>`;
        if (!r.back) g += `<path class="t-pulp" d="M${cx.toFixed(1)},${(ch * 0.78).toFixed(1)} Q${(cx + b * 0.4).toFixed(1)},${(ch + L0 * 0.5).toFixed(1)} ${(cx + b * 0.92).toFixed(1)},${(ch + L0 * 0.93).toFixed(1)}"/>`;
      }
      // implant fixture (titanium)
      const implSrc = st.implant ? (vis(st.implant.src) ? st.implant.src : null) : plImplant ? "pl" : null;
      if (st.implant || plImplant) {
        const iw = w * 0.34, ix = (w - iw) / 2, iy = ch * 0.96, ih = Math.min(rl * 0.82, 66);
        g += `<g class="impl ${implSrc ? LY[implSrc] : ""} ${implSrc === "pl" ? "plan" : ""}"><path fill="url(#${P}ti)" d="M${ix},${iy} h${iw} l${-iw * 0.1},${ih * 0.9} q${-iw * 0.4},${ih * 0.14} ${-iw * 0.8},0 Z"/>
          ${Array.from({ length: 7 }, (_, i) => `<path class="thread" d="M${ix - 1.5 + i * 0},${(iy + 5 + i * ih * 0.12).toFixed(1)} l${iw + 3},${(ih * 0.03).toFixed(1)}"/>`).join("")}</g>`;
      }
      // the crown itself
      g += `<path class="t-crown" fill="url(#${P}en)" d="${cp}"/>`;
      g += `<g clip-path="url(#${id}c)">`;
      if (k === "inc" || k === "can") g += `<rect x="0" y="-2" width="${w}" height="${ch * 0.24}" fill="url(#${P}tr)"/>`;
      if (k === "mol") g += crownKey(n) === "mol3" ? `<path class="t-groove" d="M${w * 0.39},${ch * 0.12} q${-w * 0.02},${ch * 0.22} ${w * 0.01},${ch * 0.42} M${w * 0.67},${ch * 0.12} q${w * 0.02},${ch * 0.2} 0,${ch * 0.38}"/>` : `<path class="t-groove" d="M${w * 0.5},${ch * 0.14} q${-w * 0.02},${ch * 0.24} 0,${ch * 0.46}"/>`;
      g += `<ellipse cx="${w * 0.34}" cy="${ch * 0.42}" rx="${w * 0.13}" ry="${ch * 0.24}" fill="#fff" opacity=".6" filter="url(#${P}bl)"/>`;
      // restorations and findings on the visible surfaces
      const mR = mesialRight(n);
      const band = (s) => s === "O" ? `<rect x="-2" y="-4" width="${w + 4}" height="${ch * 0.3}"/>` : s === "B" ? `<ellipse cx="${w / 2}" cy="${ch * 0.56}" rx="${w * 0.25}" ry="${ch * 0.22}"/>`
        : s === "L" ? `<circle cx="${w / 2}" cy="${ch * 0.56}" r="${Math.min(w, ch) * 0.1}"/>` : (s === "M") === mR ? `<rect x="${w * 0.72}" y="-4" width="${w * 0.32}" height="${ch + 4}"/>` : `<rect x="-2" y="-4" width="${w * 0.3}" height="${ch + 4}"/>`;
      const crSrc = st.crown && vis(st.crown.src) ? st.crown.src : null;
      for (const [s, v] of Object.entries(st.surf)) if (vis(v.src) && !crSrc) g += `<g class="sf ${v.c === "caries" ? "l-fd caries" : LY[v.src] + " " + v.c}">${band(s)}</g>`;
      if (show.planned) for (const f of PL) if (CAT.CONDITIONS[f.c]?.surface) for (const s of f.surfaces.length ? f.surfaces : ["O"]) g += `<g class="sf l-pl" style="fill:${hatch}">${band(s)}</g>`;
      if (st.root && vis(st.root.src) && st.root.c === "pulpotomy") g += `<ellipse class="pulpo ${LY[st.root.src]}" cx="${w / 2}" cy="${ch * 0.8}" rx="${w * 0.16}" ry="${ch * 0.12}"/>`;
      g += `</g></g>`;  // end clip, end shadow group
      // root canal fillings and posts (drawn over the roots)
      if (!noRoots) {
        const rootSrc = st.root && vis(st.root.src) && st.root.c === "rct" ? st.root.src : planHas("rct") ? "pl" : null;
        if (rootSrc) for (const r of roots(n).filter((x) => !x.back)) { const L0 = rl * r.len, b = (r.bend || 0) * w, cx = r.c * w; g += `<path class="canal ${LY[rootSrc]}" d="M${cx.toFixed(1)},${(ch * 0.72).toFixed(1)} Q${(cx + b * 0.4).toFixed(1)},${(ch + L0 * 0.5).toFixed(1)} ${(cx + b * 0.92).toFixed(1)},${(ch + L0 * 0.92).toFixed(1)}"/>`; }
        const postSrc = st.post && vis(st.post.src) ? st.post.src : planHas("post") ? "pl" : null;
        if (postSrc) { const r = roots(n).find((x) => !x.back), L0 = rl * r.len, cx = r.c * w; g += `<path class="post ${LY[postSrc]}" d="M${cx.toFixed(1)},${(ch * 0.6).toFixed(1)} L${(cx + (r.bend || 0) * w * 0.3).toFixed(1)},${(ch + L0 * 0.45).toFixed(1)}"/>`; }
        if (st.flags.abscess && vis("fd")) for (const r of roots(n).filter((x) => !x.back)) g += `<circle class="abscess l-fd" cx="${(r.c + (r.bend || 0)) * w}" cy="${ch + rl * r.len + 2}" r="6"/>`;
      }
      // crowns, veneers, bridge retainers
      if (crSrc) g += `<path class="cap ${LY[crSrc]} ${st.crown.c}" d="${cp}"/>`;
      const plCrown = show.planned && PL.find((f) => ["crown", "veneer", "bridge", "implant"].includes(f.c));
      if (plCrown) g += `<path class="cap l-pl plan ${plCrown.c === "veneer" ? "veneer" : ""}" style="fill:${hatch}" d="${cp}"/>`;
      if (st.flags.fracture && vis("fd")) g += `<path class="zig l-fd" d="M${w * 0.3},${ch * 0.05} L${w * 0.55},${ch * 0.4} L${w * 0.42},${ch * 0.48} L${w * 0.7},${ch * 0.92}"/>`;
      if (st.flags.impacted && vis("fd")) g += `<path class="dash l-fd" d="${cp}"/>`;
      g += `</g>`;
      const midY = up ? Y - ch / 2 : Y + ch / 2;
      if (st.flags.mobility && vis("fd")) g += `<g class="mob l-fd"><path d="M${X - 3},${midY} h-6 m3,-3 l-3,3 l3,3"/><path d="M${X + w + 3},${midY} h6 m-3,-3 l3,3 l-3,3"/></g>`;
      if (plExtract) { const a = up ? Y - ch - rl * 0.85 : Y, b2 = up ? Y : Y + ch + rl * 0.85; g += `<g class="xx l-pl"><line x1="${X + 2}" y1="${a}" x2="${X + w - 2}" y2="${b2}"/><line x1="${X + w - 2}" y1="${a}" x2="${X + 2}" y2="${b2}"/></g>`; }
      if (show.planned && PL.some((f) => f.c === "other")) g += `<circle class="dot l-pl" cx="${X + w - 4}" cy="${up ? Y + 7 : Y - 7}" r="3.5"/>`;
      return g;
    }

    // ---------------- occlusal view ----------------
    const ok = isPrimary(n) && k === "mol" ? "mol" : k, x0 = X, y0 = Y - bl / 2;
    // buccal faces the outside of the arch: up for the upper arch, down for the lower
    const flipY = (pts) => (up ? pts : pts.map(([a, b]) => [a, 1 - b]));
    const outline = smooth(scale(flipY(OCCL[ok]), w, bl, x0, y0));
    if (absent) return `<path class="t-ghost" d="${outline}"/>`;
    const cx = x0 + w / 2, cy = Y, iw = ok === "inc" ? w * 0.62 : w * 0.44, ih = ok === "inc" ? bl * 0.22 : bl * 0.42;
    const ix = cx - iw / 2, iy = cy - ih / 2, tB = up ? "B" : "L", bB = up ? "L" : "B", mR = mesialRight(n), lS = mR ? "D" : "M", rS = mR ? "M" : "D";
    const polys = {
      [tB]: `${x0 - 2},${y0 - 2} ${x0 + w + 2},${y0 - 2} ${ix + iw},${iy} ${ix},${iy}`,
      [bB]: `${x0 - 2},${y0 + bl + 2} ${x0 + w + 2},${y0 + bl + 2} ${ix + iw},${iy + ih} ${ix},${iy + ih}`,
      [lS]: `${x0 - 2},${y0 - 2} ${ix},${iy} ${ix},${iy + ih} ${x0 - 2},${y0 + bl + 2}`,
      [rS]: `${x0 + w + 2},${y0 - 2} ${ix + iw},${iy} ${ix + iw},${iy + ih} ${x0 + w + 2},${y0 + bl + 2}`,
    };
    const planned = {}; if (show.planned) for (const f of PL) if (CAT.CONDITIONS[f.c]?.surface) for (const s of f.surfaces.length ? f.surfaces : ["O"]) planned[s] = true;
    const crSrc = st.crown && vis(st.crown.src) ? st.crown.src : null;
    const fillOf = (s) => { if (planned[s]) return ["l-pl", hatch]; const v = st.surf[s]; if (v && vis(v.src) && !crSrc) return [v.c === "caries" ? "l-fd caries" : `${LY[v.src]} ${v.c}`, ""]; return ["", ""]; };
    const selS = opt.selSurfaces || [];
    g += `<clipPath id="${id}o"><path d="${outline}"/></clipPath><g filter="url(#${P}sh)"><path class="t-occ" fill="url(#${P}oc)" d="${outline}"/></g>`;
    g += `<g clip-path="url(#${id}o)">`;
    for (const [cX, cY] of CUSPS[ok]) g += `<circle cx="${x0 + cX * w}" cy="${y0 + (up ? cY : 1 - cY) * bl}" r="${Math.min(w, bl) * 0.17}" fill="#fff" opacity=".7" filter="url(#${P}bl)"/>`;
    g += `<path class="t-fiss" d="${fissPath(ok, x0, y0, w, bl)}"/>`;
    for (const [s, pts] of Object.entries(polys)) { const [c, f] = fillOf(s); g += `<polygon class="t-surf ${c} ${selS.includes(s) ? "s-sel" : ""}" ${f ? `style="fill:${f}"` : ""} data-s="${s}" points="${pts}"/>`; }
    { const [c, f] = fillOf("O"); g += `<rect class="t-surf ${c} ${selS.includes("O") ? "s-sel" : ""}" ${f ? `style="fill:${f}"` : ""} data-s="O" x="${ix}" y="${iy}" width="${iw}" height="${ih}" rx="${Math.min(iw, ih) * 0.4}"/>`; }
    g += `</g><path class="t-occ-line" d="${outline}"/>`;
    if (crSrc) g += `<path class="cap ${LY[crSrc]}" d="${outline}"/>`;
    if (show.planned && PL.some((f) => ["crown", "veneer", "bridge", "implant"].includes(f.c))) g += `<path class="cap l-pl plan" style="fill:${hatch}" d="${outline}"/>`;
    if (plExtract) g += `<g class="xx l-pl"><line x1="${x0 + 3}" y1="${y0 + 3}" x2="${x0 + w - 3}" y2="${y0 + bl - 3}"/><line x1="${x0 + w - 3}" y1="${y0 + 3}" x2="${x0 + 3}" y2="${y0 + bl - 3}"/></g>`;
    return g;
  }

  /* odontogram({ conditions, items, selected:Set, dentition, layers, selSurfaces:{tooth:[..]}, compact, focus }) */
  function odontogram({ conditions = [], items = [], selected = new Set(), dentition = "adult", layers, selSurfaces = {}, compact = false, focus = null } = {}) {
    const P = `o${++uid}`;
    const show = { existing: true, done: true, planned: true, findings: true, ...(layers || {}) };
    const sel = selected instanceof Set ? selected : new Set(selected ? [selected] : []);
    const Q = dentition === "primary" ? PRIMARY : ADULT;
    const GAP = 1.5, MID = 22, M = 16;
    const half = (list) => list.reduce((a, t) => a + dim(t).w + GAP, 0);
    const HW = Math.max(half(Q.ur), half(Q.lr), half(Q.ul), half(Q.ll));
    const W = M * 2 + HW * 2 + MID, midX = M + HW + MID / 2;
    // x positions: each quadrant starts at the midline and runs outward
    const pos = {};
    for (const [list, dir] of [[Q.ur, -1], [Q.lr, -1], [Q.ul, 1], [Q.ll, 1]]) {
      let x = dir < 0 ? midX - MID / 2 : midX + MID / 2;
      for (const t of dir < 0 ? list.slice().reverse() : list) { const w = dim(t).w; if (dir < 0) { x -= w; pos[t] = x; x -= GAP; } else { pos[t] = x; x += w + GAP; } }
    }
    const all = [...Q.ur, ...Q.ul, ...Q.lr, ...Q.ll];
    const maxUp = Math.max(...[...Q.ur, ...Q.ul].map((t) => dim(t).ch + dim(t).rl)), maxLo = Math.max(...[...Q.lr, ...Q.ll].map((t) => dim(t).ch + dim(t).rl));
    const maxBL = Math.max(...all.map((t) => dim(t).bl));
    const yUO = 10 + maxUp, yUN = yUO + 20, yUOcc = yUN + 12 + maxBL / 2, yLOcc = yUOcc + maxBL + 26, yLN = yLOcc + maxBL / 2 + 22, yLO = yLN + 12, H = yLO + maxLo + 12;
    const byTooth = {};
    for (const r of conditions) (byTooth[r.tooth] ||= []).push(r);
    const plan = plannedFeatures(items);
    const stOf = (t) => toothState(byTooth[t] || []);
    let svg = `<svg class="odonto ${compact ? "compact" : ""}" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" dir="ltr" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${L("مخطط الأسنان", "Dental chart")}">${defs(P)}
      <line class="midline" x1="${midX}" x2="${midX}" y1="6" y2="${H - 6}"/>
      <line class="occ-plane" x1="${M}" x2="${W - M}" y1="${(yUOcc + yLOcc) / 2}" y2="${(yUOcc + yLOcc) / 2}"/>`;
    // bridge connectors between neighbouring teeth
    const bridgeSrc = (t) => { const s = stOf(t); return s.bridge ? s.bridge.src : null; };
    for (const [list, up] of [[[...Q.ur, ...Q.ul], true], [[...Q.lr, ...Q.ll], false]]) list.forEach((t, i) => {
      const nx = list[i + 1]; if (!nx) return;
      const [a, b] = pos[t] < pos[nx] ? [t, nx] : [nx, t], y = up ? yUO - Math.min(dim(a).ch, dim(b).ch) * 0.45 : yLO + Math.min(dim(a).ch, dim(b).ch) * 0.45;
      const x1 = pos[a] + dim(a).w - 3, x2 = pos[b] + 3, sa = bridgeSrc(a), sb = bridgeSrc(b);
      if (sa && sa === sb && ((sa === "ex" && show.existing) || (sa === "dn" && show.done))) svg += `<line class="bridge-bar ${LY[sa]}" x1="${x1}" x2="${x2}" y1="${y}" y2="${y}"/>`;
      const pa = (plan[a] || []).find((f) => f.group), pb = (plan[b] || []).find((f) => f.group);
      if (show.planned && pa && pb && pa.group === pb.group) svg += `<line class="bridge-bar l-pl" x1="${x1}" x2="${x2}" y1="${y}" y2="${y}"/>`;
    });
    for (const t of all) {
      const up = isUpper(t), x = pos[t], { w } = dim(t), st = stOf(t), PL = plan[t] || [], on = sel.has(t);
      const top = up ? 4 : yLOcc - maxBL / 2 - 8, bot = up ? yUOcc + maxBL / 2 + 8 : H - 4;
      const tip = [toothName(t), ...summary(st).map((s) => s.text), ...PL.map((f) => L("مخطط: ", "Planned: ") + Domain.itemName(f.item))].join("\n");
      svg += `<g class="tooth ${on ? "sel" : ""} ${focus === t ? "focus" : ""}" data-tooth="${t}" tabindex="0" role="button" aria-pressed="${on}" aria-label="${esc(toothName(t))}">
        <title>${esc(tip)}</title><rect class="t-hit" x="${x - 1}" y="${top}" width="${w + 2}" height="${bot - top}" rx="9"/>`;
      svg += drawTooth(P, t, x, up ? yUO : yLO, "buccal", st, PL, { layers: show });
      svg += drawTooth(P, t, x, up ? yUOcc : yLOcc, "occlusal", st, PL, { layers: show, selSurfaces: selSurfaces[t] });
      const ny = up ? yUN : yLN;
      svg += `<circle class="t-num-bg" cx="${x + w / 2}" cy="${ny - 4}" r="9.5"/><text class="t-num" x="${x + w / 2}" y="${ny}" text-anchor="middle">${t}</text></g>`;
    }
    svg += `</svg>`;
    return compact ? svg : `<div class="odonto-sides"><span>${L("يمين المريض", "Patient right")}</span><span>${L("يسار المريض", "Patient left")}</span></div>${svg}`;
  }

  function summary(st) {
    const out = [], C = (c) => Lo(CAT.CONDITIONS[c]) || c;
    const srcTxt = { ex: L("موجود", "existing"), dn: L("منجز هنا", "done here"), fd: "" };
    if (st.missing && !st.pontic) out.push({ text: L("مفقود", "Missing"), cls: "mute" });
    if (st.pontic) out.push({ text: L("جسر (دمية)", "Bridge pontic"), cls: "info" });
    if (st.implant) out.push({ text: `${L("زرعة", "Implant")} · ${srcTxt[st.implant.src]}`, cls: st.implant.src === "dn" ? "ok" : "info" });
    if (st.crown && !st.implant && !st.pontic) out.push({ text: `${C(st.bridge ? "bridge" : st.crown.c)} · ${srcTxt[st.crown.src]}`, cls: st.crown.src === "dn" ? "ok" : "info" });
    if (st.root) out.push({ text: `${C(st.root.c)} · ${srcTxt[st.root.src]}`, cls: st.root.src === "dn" ? "ok" : "info" });
    if (st.post) out.push({ text: C("post"), cls: "info" });
    const bySurf = {};
    for (const [s, v] of Object.entries(st.surf)) (bySurf[v.c + "|" + v.src] ||= []).push(s);
    for (const [k, ss] of Object.entries(bySurf)) { const [c, src] = k.split("|"); out.push({ text: `${C(c)} ${ss.join("")}${src !== "fd" ? " · " + srcTxt[src] : ""}`, cls: c === "caries" ? "bad" : src === "dn" ? "ok" : "info" }); }
    for (const f of Object.keys(st.flags)) out.push({ text: C(f), cls: "bad" });
    return out;
  }

  const legend = () => `<div class="legend">
    <span><i class="lg l-ex"></i>${L("موجود سابقاً", "Existing")}</span><span><i class="lg l-dn"></i>${L("منجز بالعيادة", "Completed here")}</span>
    <span><i class="lg l-pl hatch"></i>${L("علاج مخطط", "Planned")}</span><span><i class="lg l-fd"></i>${L("تشخيص (تسوس، كسر، خراج…)", "Findings (caries, fracture, abscess…)")}</span>
    <span class="sym"><svg viewBox="0 0 16 16"><path class="canal l-ex" d="M8,2 L8,14"/></svg>${L("حشو عصب", "Root canal")}</span>
    <span class="sym"><svg viewBox="0 0 16 16"><g class="l-pl xx"><line x1="2" y1="2" x2="14" y2="14"/><line x1="14" y1="2" x2="2" y2="14"/></g></svg>${L("قلع", "Extraction")}</span>
    <span class="sym"><svg viewBox="0 0 16 16"><circle class="l-fd abscess" cx="8" cy="8" r="5"/></svg>${L("خراج", "Abscess")}</span></div>`;

  Object.assign(Pages, { odontogram, toothState, summary, chartLegend: legend, SURF_NAMES, ADULT, PRIMARY, ALL_TEETH, toothKind: kind, isAnterior, isPrimary, isUpper, toothName, FINDINGS });
})();
