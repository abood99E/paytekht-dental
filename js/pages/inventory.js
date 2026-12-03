/* Inventory — clinic store + per-doctor stock, receive / transfer / count, movements, consumption */
(function () {
  const { L, Lo, esc, icon, money, num, $, $$, on, route } = UI;
  const D = () => window.Domain;
  const CAT = window.PTD_CATALOG;
  const KIND = { in: ["استلام", "Received"], out: ["إخراج", "Out"], transfer: ["تحويل", "Transfer"], consume: ["استهلاك بجلسة", "Used in session"], adjust: ["جرد / تصحيح", "Count / adjust"] };

  route("/inventory", async (_, q) => {
    if (!App.guard("inventory.view")) return;
    const st = { tab: q.tab || "stock", q: "", filter: q.f || "all", loc: "all" };
    if (App.role === "doctor") st.loc = App.myLocation()?.id || "all";
    const m = App.mount(App.header(L("المخازن", "Inventory")) + UI.skeleton(8));
    let S;
    const load = async () => {
      await App.refreshRefs();
      const moves = await DB.list("stock_moves", { order: "-at" });
      S = { moves, lv: D().stockLevels(moves) };
      if (Pages.stockForecast) S.F = await Pages.stockForecast(moves, S.lv).catch(() => null);
      render();
    };
    function render() {
      const { lv, moves } = S, locs = App.ref.locations, items = App.ref.items;
      const w = App.can("inventory.write") && App.writable();
      const value = items.reduce((a, i) => a + lv.total(i.id) * Number(i.unit_cost), 0);
      const low = items.filter((i) => i.is_active && lv.total(i.id) <= Number(i.min_qty));
      const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
      const usedMonth = moves.filter((x) => x.kind === "consume" && new Date(x.at) >= m0).reduce((a, x) => a + -x.qty * x.unit_cost, 0);
      m.innerHTML = App.header(L("المخازن", "Inventory"), `${items.length} ${L("مادة", "items")} · ${locs.length} ${L("مواقع", "locations")}`,
        w ? `<button class="btn" data-act="catalog">${icon("download")}${L("من كتالوج بايتخت", "From Paytekht catalog")}</button>
            <button class="btn" data-act="transfer">${icon("swap")}${L("تحويل لطبيب", "Transfer")}</button>
            <button class="btn primary" data-act="receive">${icon("arrowDown")}${L("استلام مواد", "Receive stock")}</button>` : "") + `
        <div class="kpis sm">
          ${App.can("reports.all") ? `<div class="kpi"><div class="kpi-ic">${icon("wallet")}</div><div><span>${L("قيمة المخزون", "Stock value")}</span><b class="num">${money(value)}</b></div></div>
          <div class="kpi"><div class="kpi-ic">${icon("tooth")}</div><div><span>${L("استهلاك هذا الشهر", "Used this month")}</span><b class="num">${money(usedMonth)}</b></div></div>` : ""}
          <a href="#/inventory?f=low" class="kpi ${low.length ? "warn" : ""}"><div class="kpi-ic">${icon("alert")}</div><div><span>${L("قاربت تنفد", "Low stock")}</span><b class="num">${low.length}</b></div></a>
        </div>
        <nav class="tabs inline">${[["stock", L("الأرصدة", "Stock levels")], ["forecast", L("التوقع والطلب", "Forecast & order")], ["moves", L("الحركات", "Movements")], ["usage", L("الاستهلاك حسب الطبيب", "Usage by doctor")]].map(([k, l]) => `<a href="#" data-tab="${k}" class="${st.tab === k ? "on" : ""}">${l}</a>`).join("")}</nav>
        <div id="inv-body">${st.tab === "forecast" ? (S.F ? Pages.forecastTab(S.F) : UI.skeleton(6)) : st.tab === "moves" ? movesTab() : st.tab === "usage" ? usageTab() : stockTab()}</div>`;
    }
    function stockTab() {
      const { lv } = S, w = App.can("inventory.write") && App.writable();
      const locs = st.loc === "all" ? App.ref.locations : App.ref.locations.filter((l) => l.id === st.loc);
      let items = App.ref.items.filter((i) => UI.matches(st.q, i.name, i.sku, i.category));
      if (st.filter === "low") items = items.filter((i) => i.is_active && lv.total(i.id) <= Number(i.min_qty));
      if (st.filter === "inactive") items = items.filter((i) => !i.is_active); else items = items.filter((i) => i.is_active || st.filter === "all");
      const cats = [...new Set(App.ref.items.map((i) => i.category).filter(Boolean))];
      return `<div class="toolbar">
          <div class="search-in">${icon("search")}<input class="input" id="iq" type="search" value="${esc(st.q)}" placeholder="${L("بحث عن مادة…", "Search items…")}"></div>
          <div class="seg">${[["all", L("الكل", "All")], ["low", L("قاربت تنفد", "Low")]].map(([k, l]) => `<button data-f="${k}" class="${st.filter === k ? "on" : ""}">${l}</button>`).join("")}</div>
          <select class="input sm" id="iloc"><option value="all">${L("كل المواقع", "All locations")}</option>${UI.options(App.ref.locations.map((l) => [l.id, l.name]), st.loc)}</select>
          ${w ? `<button class="btn sm" data-act="new-item">${icon("plus")}${L("مادة جديدة", "New item")}</button>` : ""}
        </div>
        <div class="card flush"><div class="table-wrap"><table class="table">
          <thead><tr><th>${L("المادة", "Item")}</th>${locs.map((l) => `<th class="end">${l.kind === "store" ? icon("box", "tiny") : icon("user", "tiny")} ${esc(l.name)}</th>`).join("")}${locs.length > 1 ? `<th class="end">${L("المجموع", "Total")}</th>` : ""}<th class="end">${L("الحد الأدنى", "Min")}</th>${App.can("reports.all") ? `<th class="end">${L("سعر الوحدة", "Unit cost")}</th>` : ""}<th></th></tr></thead>
          <tbody>${items.map((i) => { const tot = lv.total(i.id), lowI = tot <= Number(i.min_qty);
            return `<tr class="${lowI ? "row-warn" : ""} ${i.is_active ? "" : "struck"}"><td><b>${esc(i.name)}</b><div class="muted sm">${esc(i.category)}${i.sku ? " · " + esc(i.sku) : ""} · ${esc(i.unit)}</div></td>
              ${locs.map((l) => { const v = lv.at(i.id, l.id); return `<td class="end num ${v <= 0 ? "muted" : ""}">${num(v, 2)}</td>`; }).join("")}
              ${locs.length > 1 ? `<td class="end num"><b>${num(tot, 2)}</b></td>` : ""}
              <td class="end num muted">${num(i.min_qty)}</td>
              ${App.can("reports.all") ? `<td class="end num">${money(i.unit_cost)}</td>` : ""}
              <td class="end nowrap">${w ? `<button class="icon-btn sm" data-recv="${i.id}" title="${L("استلام", "Receive")}">${icon("arrowDown")}</button><button class="icon-btn sm" data-count="${i.id}" title="${L("جرد", "Count")}">${icon("clipboard")}</button><button class="icon-btn sm" data-edit-item="${i.id}">${icon("edit")}</button>` : ""}</td></tr>`; }).join("") || `<tr><td colspan="9">${UI.empty(L("ماكو مواد", "No items"))}</td></tr>`}</tbody>
        </table></div></div>`;
    }
    function movesTab() {
      const loc = (id) => App.ref.locations.find((l) => l.id === id)?.name || "";
      const list = S.moves.filter((x) => st.loc === "all" || x.location_id === st.loc).filter((x) => !st.q || UI.matches(st.q, App.item(x.item_id)?.name, x.note)).slice(0, 400);
      return `<div class="toolbar"><div class="search-in">${icon("search")}<input class="input" id="iq" type="search" value="${esc(st.q)}" placeholder="${L("بحث…", "Search…")}"></div>
          <select class="input sm" id="iloc"><option value="all">${L("كل المواقع", "All locations")}</option>${UI.options(App.ref.locations.map((l) => [l.id, l.name]), st.loc)}</select></div>
        <div class="card flush"><div class="table-wrap"><table class="table compact">
          <thead><tr><th>${L("الوقت", "When")}</th><th>${L("المادة", "Item")}</th><th>${L("الموقع", "Location")}</th><th>${L("النوع", "Type")}</th><th class="end">${L("الكمية", "Qty")}</th><th>${L("بواسطة", "By")}</th><th>${L("ملاحظة", "Note")}</th></tr></thead>
          <tbody>${list.map((x) => `<tr><td class="nowrap">${UI.dateShort(x.at)} <span class="muted">${UI.time12(x.at)}</span></td><td>${esc(App.item(x.item_id)?.name || "")}</td><td>${esc(loc(x.location_id))}</td>
            <td>${UI.pill(L(...KIND[x.kind]), x.kind === "in" ? "ok" : x.kind === "consume" ? "info" : x.kind === "adjust" ? "warn" : "")}</td>
            <td class="end num ${x.qty < 0 ? "bad-t" : "ok-t"}">${x.qty > 0 ? "+" : ""}${num(x.qty, 2)}</td><td>${esc(App.profile(x.by_user)?.full_name || "")}</td><td class="muted sm">${esc(x.note)}</td></tr>`).join("")}</tbody>
        </table></div></div>`;
    }
    function usageTab() {
      const from = new Date(); from.setDate(1); from.setHours(0, 0, 0, 0);
      const cons = S.moves.filter((x) => x.kind === "consume" && new Date(x.at) >= from);
      const byDoc = {};
      for (const x of cons) { const l = App.ref.locations.find((y) => y.id === x.location_id); const k = l?.doctor_id || "store"; (byDoc[k] ||= { cost: 0, items: {} }); byDoc[k].cost += -x.qty * x.unit_cost; byDoc[k].items[x.item_id] = (byDoc[k].items[x.item_id] || 0) + -x.qty; }
      const entries = Object.entries(byDoc).filter(([k]) => App.role !== "doctor" || k === App.uid);
      if (!entries.length) return UI.empty(L("ماكو استهلاك هذا الشهر", "No usage this month"));
      return `<p class="muted">${L("من بداية الشهر الحالي", "Since the start of this month")}</p><div class="grid-2">${entries.map(([k, v]) => `<section class="card">
        <header class="card-head"><h2>${esc(App.profile(k)?.full_name || L("المخزن", "Store"))}</h2>${App.can("reports.all") ? `<b class="num">${money(v.cost)}</b>` : ""}</header>
        <div class="mini-list">${Object.entries(v.items).sort((a, b) => b[1] * (App.item(b[0])?.unit_cost || 0) - a[1] * (App.item(a[0])?.unit_cost || 0)).slice(0, 12).map(([iid, qty]) => `<div class="mini-row"><div><b>${esc(App.item(iid)?.name || "")}</b><span>${num(qty, 2)} ${esc(App.item(iid)?.unit || "")}</span></div>${App.can("reports.all") ? `<span class="num muted">${money(qty * (App.item(iid)?.unit_cost || 0))}</span>` : ""}</div>`).join("")}</div></section>`).join("")}</div>`;
    }

    /* --- actions --- */
    Pages.wireForecast && Pages.wireForecast(m, () => S && S.F);
    on(m, "click", "[data-tab]", (e, a) => { e.preventDefault(); st.tab = a.dataset.tab; render(); });
    on(m, "input", "#iq", (e, i) => { st.q = i.value; clearTimeout(st.t); st.t = setTimeout(() => { $("#inv-body", m).innerHTML = st.tab === "moves" ? movesTab() : stockTab(); const n = $("#iq", m); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 150); });
    on(m, "click", "[data-f]", (e, b) => { st.filter = b.dataset.f; render(); });
    on(m, "change", "#iloc", (e, s) => { st.loc = s.value; render(); });
    on(m, "click", "[data-act=receive]", () => receiveForm(null, load));
    on(m, "click", "[data-recv]", (e, b) => receiveForm(b.dataset.recv, load));
    on(m, "click", "[data-act=transfer]", () => transferForm(S, load));
    on(m, "click", "[data-count]", (e, b) => countForm(b.dataset.count, S, load));
    on(m, "click", "[data-act=new-item]", () => itemForm(null, load));
    on(m, "click", "[data-edit-item]", (e, b) => itemForm(App.item(b.dataset.editItem), load));
    on(m, "click", "[data-act=catalog]", () => catalogImport(load));
    App.pageRefresh = (t) => { if (!t || t === "*" || t === "stock_moves") load(); };
    await load().catch(UI.fail);
  });

  function itemForm(it, after) {
    const editing = !!it; it = it || { unit: "pcs", min_qty: 0, unit_cost: 0, is_active: true };
    const md = UI.modal({ title: editing ? L("تعديل مادة", "Edit item") : L("مادة جديدة", "New item"), size: "md",
      body: `<form id="if" class="form-grid">
        ${UI.field(L("الاسم", "Name"), `<input class="input" name="name" value="${esc(it.name || "")}" required autofocus>`, "full")}
        ${UI.field(L("الفئة", "Category"), `<input class="input" name="category" value="${esc(it.category || "")}" list="icats"><datalist id="icats">${[...new Set(App.ref.items.map((i) => i.category))].map((c) => `<option>${esc(c)}</option>`).join("")}</datalist>`)}
        ${UI.field(L("الرمز", "SKU"), `<input class="input ltr" name="sku" value="${esc(it.sku || "")}">`)}
        ${UI.field(L("الوحدة", "Unit"), `<input class="input" name="unit" value="${esc(it.unit)}" list="units"><datalist id="units"><option>pcs</option><option>box</option><option>syringe</option><option>kit</option><option>bottle</option><option>pair</option><option>cartridge</option></datalist>`)}
        ${UI.field(L("سعر الوحدة", "Unit cost"), `<input class="input ltr" name="unit_cost" inputmode="decimal" value="${it.unit_cost}">`)}
        ${UI.field(L("الحد الأدنى للتنبيه", "Low-stock alert at"), `<input class="input ltr" name="min_qty" inputmode="decimal" value="${it.min_qty}">`)}
        <label class="chk"><input type="checkbox" name="is_active" ${it.is_active ? "checked" : ""}> ${L("فعّالة", "Active")}</label>
      </form>`,
      foot: `${editing && App.can("settings.clinic") ? `<button class="btn danger" data-del>${icon("trash")}</button>` : ""}<span class="grow"></span><button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${L("حفظ", "Save")}</button>` });
    md.$("[data-save]").addEventListener("click", async () => {
      const v = UI.formData(md.$("#if")); if (!v.name) return UI.toast(L("الاسم مطلوب", "Name required"), "err");
      const row = { name: v.name, category: v.category, sku: v.sku, unit: v.unit || "pcs", unit_cost: Number(v.unit_cost) || 0, min_qty: Number(v.min_qty) || 0, is_active: v.is_active };
      try { editing ? await DB.update("inventory_items", it.id, row) : await DB.insert("inventory_items", row); md.close(); UI.toast(L("تم الحفظ", "Saved")); after(); } catch (x) { UI.fail(x); }
    });
    md.$("[data-del]")?.addEventListener("click", async () => { if (!(await UI.confirm(L("حذف المادة وكل حركاتها؟ (الأفضل إلغاء تفعيلها)", "Delete item and all its movements? (Deactivating is safer)"), { danger: true }))) return; try { await DB.remove("inventory_items", it.id); md.close(); after(); } catch (x) { UI.fail(x); } });
  }

  function receiveForm(itemId, after) {
    const store = App.ref.locations.find((l) => l.kind === "store");
    const rows = [{ item_id: itemId || "", qty: "", cost: itemId ? App.item(itemId)?.unit_cost : "" }];
    const md = UI.modal({ title: L("استلام مواد", "Receive stock"), size: "lg",
      body: `<div class="form-grid">
          ${UI.field(L("إلى", "Into"), `<select class="input" id="rloc">${UI.options(App.ref.locations.map((l) => [l.id, l.name]), store?.id)}</select>`)}
          ${UI.field(L("المورّد / رقم الفاتورة", "Supplier / invoice"), `<input class="input" id="rnote" value="بايتخت">`)}
        </div>
        <table class="table compact"><thead><tr><th>${L("المادة", "Item")}</th><th>${L("الكمية", "Qty")}</th><th>${L("سعر الوحدة", "Unit cost")}</th><th></th></tr></thead><tbody id="rrows"></tbody></table>
        <button type="button" class="btn sm" data-radd>${icon("plus")}${L("سطر", "Line")}</button>
        <label class="chk"><input type="checkbox" id="rexp" ${App.can("expenses.all") ? "checked" : "disabled"}> ${L("سجّلها كمصروف (شراء مواد)", "Record as an expense (materials)")}</label>
        <p class="muted sm">${L("المجموع", "Total")}: <b class="num" id="rtot">0</b></p>`,
      foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${icon("check")}${L("استلام", "Receive")}</button>` });
    const draw = () => {
      md.$("#rrows").innerHTML = rows.map((r, k) => `<tr><td><select class="input sm" data-ri="${k}"><option value="">—</option>${UI.options(App.ref.items.filter((i) => i.is_active).map((i) => [i.id, i.name]), r.item_id)}</select></td>
        <td><input class="input sm ltr" data-rq="${k}" type="number" min="0" step="0.01" value="${r.qty}"></td><td><input class="input sm ltr" data-rc="${k}" type="number" min="0" value="${r.cost ?? ""}"></td>
        <td><button type="button" class="icon-btn sm" data-rrm="${k}">${icon("x")}</button></td></tr>`).join("");
      md.$("#rtot").textContent = money(rows.reduce((a, r) => a + Number(r.qty || 0) * Number(r.cost || 0), 0));
    };
    draw();
    on(md.el, "change", "[data-ri]", (e, s) => { const r = rows[s.dataset.ri]; r.item_id = s.value; r.cost = App.item(s.value)?.unit_cost ?? ""; draw(); });
    on(md.el, "input", "[data-rq]", (e, i) => { rows[i.dataset.rq].qty = i.value; md.$("#rtot").textContent = money(rows.reduce((a, r) => a + Number(r.qty || 0) * Number(r.cost || 0), 0)); });
    on(md.el, "input", "[data-rc]", (e, i) => { rows[i.dataset.rc].cost = i.value; md.$("#rtot").textContent = money(rows.reduce((a, r) => a + Number(r.qty || 0) * Number(r.cost || 0), 0)); });
    on(md.el, "click", "[data-radd]", () => { rows.push({ item_id: "", qty: "", cost: "" }); draw(); });
    on(md.el, "click", "[data-rrm]", (e, b) => { rows.splice(b.dataset.rrm, 1); if (!rows.length) rows.push({ item_id: "", qty: "", cost: "" }); draw(); });
    md.$("[data-save]").addEventListener("click", async () => {
      const good = rows.filter((r) => r.item_id && Number(r.qty) > 0);
      if (!good.length) return UI.toast(L("أضف مادة وكمية", "Add an item and quantity"), "err");
      const loc = md.$("#rloc").value, note = md.$("#rnote").value;
      try {
        await DB.insert("stock_moves", good.map((r) => ({ item_id: r.item_id, location_id: loc, qty: Number(r.qty), kind: "in", unit_cost: Number(r.cost) || 0, note })));
        for (const r of good) if (Number(r.cost) && Number(r.cost) !== Number(App.item(r.item_id)?.unit_cost)) await DB.update("inventory_items", r.item_id, { unit_cost: Number(r.cost) });
        const tot = good.reduce((a, r) => a + Number(r.qty) * Number(r.cost || 0), 0);
        if (md.$("#rexp").checked && tot > 0) await DB.insert("expenses", { category: "materials", amount: Math.round(tot), note: note || L("شراء مواد", "Materials purchase") });
        md.close(); UI.toast(L(`تم استلام ${good.length} مادة`, `Received ${good.length} items`)); after();
      } catch (x) { UI.fail(x); }
    });
  }

  function transferForm(S, after) {
    const store = App.ref.locations.find((l) => l.kind === "store");
    const md = UI.modal({ title: L("تحويل مواد", "Transfer stock"), size: "md",
      body: `<form id="tf" class="form-grid">
        ${UI.field(L("من", "From"), `<select class="input" name="from">${UI.options(App.ref.locations.map((l) => [l.id, l.name]), store?.id)}</select>`)}
        ${UI.field(L("إلى", "To"), `<select class="input" name="to">${UI.options(App.ref.locations.map((l) => [l.id, l.name]), App.ref.locations.find((l) => l.kind === "doctor")?.id)}</select>`)}
        ${UI.field(L("المادة", "Item"), `<select class="input" name="item">${App.ref.items.filter((i) => i.is_active).map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join("")}</select>`, "full")}
        ${UI.field(L("الكمية", "Qty"), `<input class="input ltr" name="qty" type="number" min="0" step="0.01">`)}
        <p class="muted sm" id="tavail"></p>
      </form>`,
      foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${icon("swap")}${L("تحويل", "Transfer")}</button>` });
    const f = md.$("#tf");
    const avail = () => (md.$("#tavail").textContent = `${L("المتوفر بالمصدر", "Available at source")}: ${num(S.lv.at(f.item.value, f.from.value), 2)} ${App.item(f.item.value)?.unit || ""}`);
    ["from", "item"].forEach((n) => f[n].addEventListener("change", avail)); avail();
    md.$("[data-save]").addEventListener("click", async () => {
      const v = UI.formData(f), q = Number(v.qty);
      if (!q || q <= 0) return UI.toast(L("أدخل الكمية", "Enter quantity"), "err");
      if (v.from === v.to) return UI.toast(L("المصدر والوجهة نفس الشي", "Source and destination are the same"), "err");
      if (q > S.lv.at(v.item, v.from) && !(await UI.confirm(L("الكمية أكثر من المتوفر بالمصدر. تحوّل رغم ذلك؟", "Quantity exceeds what's available. Transfer anyway?")))) return;
      const it = App.item(v.item), ref = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
      const name = (id) => App.ref.locations.find((l) => l.id === id)?.name;
      try {
        await DB.insert("stock_moves", [
          { item_id: v.item, location_id: v.from, qty: -q, kind: "transfer", unit_cost: it.unit_cost, ref, note: L("تحويل إلى ", "To ") + name(v.to) },
          { item_id: v.item, location_id: v.to, qty: q, kind: "transfer", unit_cost: it.unit_cost, ref, note: L("من ", "From ") + name(v.from) },
        ]);
        md.close(); UI.toast(L("تم التحويل", "Transferred")); after();
      } catch (x) { UI.fail(x); }
    });
  }

  function countForm(itemId, S, after) {
    const it = App.item(itemId);
    const md = UI.modal({ title: L("جرد: ", "Count: ") + esc(it.name), size: "sm",
      body: `<p class="muted">${L("اكتب العدد الفعلي الموجود بكل موقع. الفرق يتسجل كحركة تصحيح.", "Enter the actual counted quantity per location. Differences are recorded as adjustments.")}</p>
        <div class="form-grid one">${App.ref.locations.map((l) => UI.field(`${esc(l.name)} <span class="muted">(${L("النظام", "system")}: ${num(S.lv.at(itemId, l.id), 2)})</span>`, `<input class="input ltr" data-loc="${l.id}" type="number" step="0.01" value="${S.lv.at(itemId, l.id)}">`)).join("")}</div>`,
      foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${L("حفظ الجرد", "Save count")}</button>` });
    md.$("[data-save]").addEventListener("click", async () => {
      const rows = md.$$("[data-loc]").map((i) => ({ loc: i.dataset.loc, diff: Math.round((Number(i.value) - S.lv.at(itemId, i.dataset.loc)) * 100) / 100 })).filter((r) => r.diff);
      try { if (rows.length) await DB.insert("stock_moves", rows.map((r) => ({ item_id: itemId, location_id: r.loc, qty: r.diff, kind: "adjust", unit_cost: it.unit_cost, note: L("جرد", "Stock count") }))); md.close(); UI.toast(rows.length ? L("تم تسجيل الفروقات", "Adjustments saved") : L("مطابق", "No difference")); after(); } catch (x) { UI.fail(x); }
    });
  }

  async function catalogImport(after) {
    let list = [];
    try { list = DB.demo ? CAT.SUPPLIES : await DB.list("supply_catalog", { order: "name" }); } catch { list = CAT.SUPPLIES; }
    const have = new Set(App.ref.items.map((i) => i.sku));
    const md = UI.modal({ title: L("كتالوج مواد بايتخت", "Paytekht supply catalog"), size: "lg",
      body: `<p class="muted">${L("اختر المواد اللي تشتغل بيها وتنضاف لمخزنك بأسعارها. للطلب: ", "Pick the items you use; they're added to your stock with prices. To order: ")}<b class="ltr">0750 745 6252 · 0771 669 9136</b></p>
        <div class="search-in">${icon("search")}<input class="input" id="cq" type="search" placeholder="${L("بحث…", "Search…")}"></div>
        <div class="cat-grid" id="cgrid">${list.map((s) => `<label class="cat-item ${have.has(s.sku) ? "have" : ""}" data-s="${esc(UI.norm(s.name + " " + s.name_ar + " " + s.category))}"><input type="checkbox" value="${esc(s.sku)}" ${have.has(s.sku) ? "disabled checked" : ""}>
          <div><b>${esc(UI.lang === "en" ? s.name : s.name_ar || s.name)}</b><span>${esc(s.category)} · ${money(s.unit_cost)} / ${esc(s.unit)}</span></div></label>`).join("")}</div>`,
      foot: `<button class="btn ghost" data-close>${L("إلغاء", "Cancel")}</button><button class="btn primary" data-save>${L("إضافة المحدد", "Add selected")}</button>` });
    md.$("#cq").addEventListener("input", (e) => { const q = UI.norm(e.target.value); md.$$(".cat-item").forEach((c) => (c.hidden = q && !c.dataset.s.includes(q))); });
    md.$("[data-save]").addEventListener("click", async () => {
      const picked = md.$$("#cgrid input:checked:not(:disabled)").map((i) => list.find((s) => s.sku === i.value));
      if (!picked.length) return md.close();
      try {
        await DB.insert("inventory_items", picked.map((s) => ({ name: s.name_ar || s.name, sku: s.sku, category: s.category, unit: s.unit, unit_cost: s.unit_cost, min_qty: s.unit_cost < 1000 ? 100 : 2 })));
        md.close(); UI.toast(L(`تمت إضافة ${picked.length} مادة`, `${picked.length} items added`)); after();
      } catch (x) { UI.fail(x); }
    });
  }
})();
