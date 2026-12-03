/* If the browser blocks storage (private mode, sandboxed preview), fall back to memory so the app still runs. */
(function () {
  for (const name of ["localStorage", "sessionStorage"]) {
    let ok = false;
    try { const s = window[name]; s.setItem("__ptd", "1"); s.removeItem("__ptd"); ok = true; } catch {}
    if (ok) continue;
    const m = new Map();
    const mem = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
    try { Object.defineProperty(window, name, { value: mem, configurable: true }); } catch {}
  }
})();
