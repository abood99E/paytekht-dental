/* Paytekht Dental — permissions: one source for the app, the demo backend and the database (scripts/gen-seed.mjs
   writes supabase/03_permissions.sql from this file).
   Every account has a role (a preset) plus optional per-person overrides chosen by the clinic owner:
   profile.permissions = { "payment.delete": true, "expenses.add": false, … }.  The owner always has everything. */
(function (root) {
  const G = (key, ar, en, ku, perms) => ({ key, label: { ar, en, ku }, perms: perms.map(([k, a, e, c]) => ({ key: k, label: { ar: a, en: e, ku: c } })) });
  const GROUPS = [
    G("appointments", "المواعيد", "Appointments", "چاوپێکەوتنەکان", [
      ["appt.view", "عرض المواعيد", "View appointments", "بینینی چاوپێکەوتنەکان"],
      ["appt.write", "حجز وتعديل المواعيد", "Book & edit appointments", "تۆمارکردن و گۆڕینی چاوپێکەوتن"],
      ["appt.all", "إدارة مواعيد كل الأطباء", "Manage every doctor's appointments", "بەڕێوەبردنی چاوپێکەوتنی هەموو پزیشکەکان"],
      ["appt.delete", "حذف المواعيد", "Delete appointments", "سڕینەوەی چاوپێکەوتن"],
    ]),
    G("patients", "المرضى", "Patients", "نەخۆشەکان", [
      ["patient.view", "عرض ملفات المرضى", "View patient files", "بینینی فایلی نەخۆشەکان"],
      ["patient.write", "إضافة وتعديل المرضى", "Add & edit patients", "زیادکردن و گۆڕینی نەخۆش"],
      ["patient.delete", "حذف المرضى", "Delete patients", "سڕینەوەی نەخۆش"],
    ]),
    G("clinical", "العمل السريري", "Clinical work", "کاری کلینیکی", [
      ["clinical.view", "عرض المخطط وخطط العلاج", "View chart & treatment plans", "بینینی نەخشەی ددان و پلانی چارەسەر"],
      ["clinical.write", "التشخيص وخطط العلاج", "Diagnose & plan treatment", "دەستنیشانکردن و پلانی چارەسەر"],
      ["clinical.session", "تنفيذ الجلسات", "Perform treatment sessions", "ئەنجامدانی دانیشتنی چارەسەر"],
      ["clinical.others", "العمل على حالات أطباء آخرين", "Work on other doctors' cases", "کارکردن لەسەر حاڵەتی پزیشکانی تر"],
      ["records.view", "الملاحظات السريرية والصور والأشعة", "Clinical notes, photos & X-rays", "تێبینی کلینیکی، وێنە و تیشک"],
      ["rx.write", "كتابة الوصفات الطبية", "Write prescriptions", "نووسینی ڕەچەتە"],
      ["consent.write", "الإقرارات وتوقيع المريض", "Consent forms & signatures", "فۆرمی ڕەزامەندی و واژۆ"],
    ]),
    G("finance", "المالية", "Finance", "دارایی", [
      ["billing.view", "عرض الحسابات والأسعار", "View accounts & prices", "بینینی حساب و نرخەکان"],
      ["payment.write", "استلام الدفعات والأقساط", "Collect payments & instalments", "وەرگرتنی پارە و قیست"],
      ["payment.delete", "حذف الدفعات", "Delete payments", "سڕینەوەی پارەدان"],
      ["discount.give", "منح الخصومات", "Give discounts", "پێدانی داشکاندن"],
      ["expenses.add", "إضافة مصاريف", "Add expenses", "زیادکردنی خەرجی"],
      ["expenses.all", "إدارة كل المصاريف", "Manage all expenses", "بەڕێوەبردنی هەموو خەرجییەکان"],
      ["cash.close", "إغلاق الصندوق اليومي", "Close the daily cash drawer", "داخستنی سندوقی ڕۆژانە"],
    ]),
    G("inventory", "المخزن", "Inventory", "کۆگا", [
      ["inventory.view", "عرض المخزن", "View inventory", "بینینی کۆگا"],
      ["inventory.write", "استلام وتحويل وجرد المواد", "Receive, transfer & count stock", "وەرگرتن، گواستنەوە و ژماردنی کەرەستە"],
      ["inventory.consume", "الصرف من درجه بالجلسات", "Use stock from own drawer", "بەکارهێنانی کەرەستە لە کۆگای خۆی"],
      ["inventory.request", "طلب مواد من المخزن", "Request materials", "داواکردنی کەرەستە"],
      ["inventory.approve", "الموافقة على طلبات الصرف", "Approve stock requests", "پەسەندکردنی داواکاری کەرەستە"],
      ["purchasing", "الموردين وطلبات الشراء", "Suppliers & purchase orders", "دابینکەران و داواکاری کڕین"],
    ]),
    G("lab", "المختبر", "Lab", "تاقیگە", [
      ["labs.view", "عرض طلبات المختبر", "View lab orders", "بینینی داواکارییەکانی تاقیگە"],
      ["labs.write", "إدارة طلبات المختبر", "Manage lab orders", "بەڕێوەبردنی داواکارییەکانی تاقیگە"],
    ]),
    G("comms", "التواصل", "Communication", "پەیوەندی", [
      ["messages.send", "إرسال الرسائل والتذكير", "Send messages & reminders", "ناردنی نامە و بیرخستنەوە"],
    ]),
    G("reports", "التقارير", "Reports", "ڕاپۆرتەکان", [
      ["reports.own", "تقاريره الشخصية (إنتاجه ونسبته)", "Own reports (production & commission)", "ڕاپۆرتی خۆی (بەرهەم و ڕێژە)"],
      ["reports.all", "كل التقارير والأرباح", "All reports & profit", "هەموو ڕاپۆرت و قازانجەکان"],
    ]),
    G("admin", "الإدارة", "Administration", "بەڕێوەبردن", [
      ["settings.clinic", "إعدادات العيادة والأسعار والبروتوكولات", "Clinic settings, prices & protocols", "ڕێکخستنی کلینیک، نرخ و پرۆتۆکۆڵ"],
      ["staff.manage", "إدارة الموظفين وصلاحياتهم", "Manage staff & permissions", "بەڕێوەبردنی کارمەندان و دەسەڵاتەکانیان"],
      ["audit.view", "سجل الحركات", "Activity log", "تۆماری چالاکییەکان"],
    ]),
  ];
  const ALL = GROUPS.flatMap((g) => g.perms.map((p) => p.key));

  // role presets — what each role gets until the owner changes it for a person
  const PRESETS = {
    owner: ALL,
    doctor: ["appt.view", "appt.write", "patient.view", "patient.write", "clinical.view", "clinical.write", "clinical.session", "records.view", "rx.write", "consent.write",
      "billing.view", "inventory.view", "inventory.consume", "inventory.request", "labs.view", "labs.write", "reports.own"],
    secretary: ["appt.view", "appt.write", "appt.all", "appt.delete", "patient.view", "patient.write", "clinical.view", "consent.write", "billing.view", "payment.write",
      "discount.give", "expenses.add", "cash.close", "labs.view", "labs.write", "messages.send"],
    assistant: ["appt.view", "patient.view", "clinical.view", "records.view", "inventory.view", "inventory.write", "inventory.request", "inventory.approve", "purchasing", "labs.view"],
    accountant: ["appt.view", "patient.view", "clinical.view", "billing.view", "payment.write", "discount.give", "expenses.add", "expenses.all", "cash.close", "inventory.view",
      "reports.all", "messages.send"],
    storekeeper: ["inventory.view", "inventory.write", "inventory.approve", "purchasing"],
  };
  const ROLES = Object.keys(PRESETS);

  // what each table needs: [read, write, delete] — each a list of permissions (any one is enough); "*" = every active staff member
  const TABLES = {
    chairs: [["*"], ["settings.clinic"], ["settings.clinic"]],
    procedures: [["*"], ["settings.clinic"], ["settings.clinic"]],
    patients: [["patient.view"], ["patient.write"], ["patient.delete"]],
    appointments: [["appt.view"], ["appt.write"], ["appt.delete"]],
    implant_records: [["clinical.view", "billing.view"], ["clinical.write", "clinical.session"], ["clinical.write"]],
    queue_tickets: [["appt.view", "clinical.session"], ["appt.write", "clinical.session"], ["appt.delete"]],
    tooth_conditions: [["clinical.view"], ["clinical.write"], ["clinical.write"]],
    treatment_plans: [["clinical.view", "billing.view"], ["clinical.write"], ["clinical.write"]],
    treatment_items: [["clinical.view", "billing.view"], ["clinical.write", "clinical.session"], ["clinical.write"]],
    visits: [["clinical.view", "billing.view"], ["clinical.session"], ["staff.manage"]],
    payments: [["billing.view"], ["payment.write"], ["payment.delete"]],
    inventory_items: [["inventory.view", "inventory.consume", "inventory.request"], ["inventory.write"], ["settings.clinic"]],
    stock_locations: [["inventory.view", "inventory.consume", "inventory.request"], ["inventory.write"], ["settings.clinic"]],
    stock_moves: [["inventory.view", "inventory.consume"], ["inventory.write", "inventory.consume"], ["settings.clinic"]],
    expenses: [["expenses.all"], ["expenses.add", "expenses.all"], ["expenses.all"]],
    lab_orders: [["labs.view"], ["labs.write"], ["labs.write"]],
    perio_exams: [["clinical.view", "records.view"], ["clinical.write", "records.view"], ["clinical.write"]],
    clinical_notes: [["records.view"], ["clinical.write"], ["clinical.write"]],
    prescriptions: [["rx.write", "patient.view"], ["rx.write"], ["rx.write"]],
    attachments: [["records.view", "patient.view"], ["records.view", "patient.write"], ["clinical.write"]],
    consents: [["patient.view"], ["consent.write"], ["staff.manage"]],
    message_templates: [["messages.send", "settings.clinic"], ["settings.clinic"], ["settings.clinic"]],
    messages: [["messages.send"], ["messages.send"], ["settings.clinic"]],
    recurring_expenses: [["expenses.all"], ["expenses.all"], ["expenses.all"]],
    cash_closes: [["cash.close", "expenses.all"], ["cash.close"], ["staff.manage"]],
    installments: [["billing.view"], ["payment.write"], ["payment.write"]],
    doctor_payouts: [["expenses.all"], ["expenses.all"], ["staff.manage"]],
    suppliers: [["purchasing", "expenses.all"], ["purchasing"], ["settings.clinic"]],
    purchase_orders: [["purchasing", "expenses.all"], ["purchasing"], ["settings.clinic"]],
    stock_requests: [["inventory.request", "inventory.approve"], ["inventory.request", "inventory.approve"], ["settings.clinic"]],
    audit_log: [["audit.view"], [], []],
    profiles: [["*"], ["staff.manage"], []],
  };

  // the permissions a person actually has
  function effective(profile) {
    if (!profile || profile.is_active === false) return new Set();
    if (profile.role === "owner") return new Set(ALL);
    const s = new Set(PRESETS[profile.role] || []);
    for (const [k, v] of Object.entries(profile.permissions || {})) if (ALL.includes(k)) v ? s.add(k) : s.delete(k);
    return s;
  }
  // only real keys, only values that differ from the role preset → what gets stored
  function overrides(role, chosen) {
    const base = new Set(PRESETS[role] || []), out = {};
    for (const k of ALL) { const on = chosen.has(k); if (on !== base.has(k)) out[k] = on; }
    return out;
  }
  const label = (key, lang) => { for (const g of GROUPS) for (const p of g.perms) if (p.key === key) return p.label[lang] || p.label.ar; return key; };

  root.PTD_PERMS = { GROUPS, ALL, PRESETS, ROLES, TABLES, effective, overrides, label };
})(typeof window !== "undefined" ? window : globalThis);
