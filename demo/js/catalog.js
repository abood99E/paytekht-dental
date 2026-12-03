/* Paytekht Dental — clinical reference data
   - PROCEDURES: default price list (IQD) with per-session protocols and consumed materials
   - SUPPLIES:   Paytekht supply catalog (Prevest DenPro + clinic consumables)
   This single file seeds both the Supabase database (scripts/gen-seed.mjs) and demo mode. */
(function (root) {
  const s = (ar, en) => ({ ar, en });
  // protocol helper: P([title, [steps...]], ...) → [{session, title, steps}]
  const P = (...sessions) => sessions.map(([title, steps], i) => ({ session: i + 1, title, steps }));

  const PROCEDURES = [
    // ---------------------------------------------------------------- diagnosis
    { code: "EXAM", category: "diagnosis", name_ar: "كشفية وفحص", name_en: "Examination & consultation", price: 10000, sessions: 1, duration_min: 15, per_tooth: false,
      protocol: P([s("الفحص", "Examination"), [s("أخذ التاريخ الطبي والأدوية", "Medical history & medications"), s("فحص سريري خارج وداخل الفم", "Extra/intra-oral exam"), s("تسجيل حالة الأسنان بالمخطط", "Chart existing conditions"), s("شرح خطة العلاج والسعر للمريض", "Explain treatment plan & fees")]]),
      materials: [["CONS-GLOVE", 1], ["CONS-MASK", 1], ["CONS-BIB", 1]] },
    { code: "XRAY-PA", category: "diagnosis", name_ar: "أشعة صغيرة (PA)", name_en: "Periapical X-ray", price: 5000, sessions: 1, duration_min: 10, per_tooth: true,
      protocol: P([s("التصوير", "Imaging"), [s("واقي الرصاص", "Lead apron"), s("وضع الحساس وتصوير", "Position sensor & expose"), s("حفظ الصورة بملف المريض", "Save image to patient file")]]), materials: [] },
    { code: "OPG", category: "diagnosis", name_ar: "أشعة بانوراما (OPG)", name_en: "Panoramic X-ray (OPG)", price: 20000, sessions: 1, duration_min: 10, per_tooth: false,
      protocol: P([s("التصوير", "Imaging"), [s("إزالة المعادن والإكسسوارات", "Remove metal objects"), s("تثبيت الرأس وتصوير", "Position head & expose"), s("قراءة الصورة وتسجيل الملاحظات", "Read & record findings")]]), materials: [] },

    // ---------------------------------------------------------------- preventive
    { code: "SCALE", category: "preventive", name_ar: "تنظيف وتلميع (Scaling)", name_en: "Scaling & polishing", price: 35000, sessions: 1, duration_min: 45, per_tooth: false,
      protocol: P([s("التنظيف", "Cleaning"), [s("مضمضة كلورهكسيدين", "Chlorhexidine rinse"), s("إزالة الجير بالألتراسونك", "Ultrasonic scaling"), s("تلميع بالمعجون والفرشاة", "Polish with prophy paste"), s("تعليمات العناية المنزلية", "Home-care instructions")]]),
      materials: [["PV-SPECTRA", 0.05], ["CONS-GLOVE", 1], ["CONS-MASK", 1], ["CONS-SUCTION", 2], ["CONS-BIB", 1]] },
    { code: "FLUOR", category: "preventive", name_ar: "فلورايد موضعي", name_en: "Topical fluoride", price: 20000, sessions: 1, duration_min: 15, per_tooth: false,
      protocol: P([s("التطبيق", "Application"), [s("تنظيف وتجفيف الأسنان", "Clean & dry teeth"), s("وضع جل الفلورايد بالقالب 4 دقائق", "Apply APF gel in tray, 4 min"), s("منع الأكل والشرب 30 دقيقة", "No food/drink for 30 min")]]),
      materials: [["PV-FLUOROTOP", 0.05], ["CONS-GLOVE", 1]] },
    { code: "SEAL", category: "preventive", name_ar: "سيلنت شقوق", name_en: "Fissure sealant", price: 15000, sessions: 1, duration_min: 20, per_tooth: true, result_condition: "sealant",
      protocol: P([s("التطبيق", "Application"), [s("عزل السن", "Isolate tooth"), s("حامض 15 ثانية وغسل وتجفيف", "Etch 15 s, rinse, dry"), s("وضع السيلنت وتصليب ضوئي 20 ثانية", "Apply sealant, light-cure 20 s"), s("فحص الإطباق", "Check occlusion")]]),
      materials: [["PV-PFSEAL", 0.1], ["PV-MICROGEL", 0.05], ["CONS-GLOVE", 1]] },

    // ---------------------------------------------------------------- restorative
    { code: "COMP-1", category: "restorative", name_ar: "حشوة تجميلية (كومبوزت) سطح واحد", name_en: "Composite filling – 1 surface", price: 35000, sessions: 1, duration_min: 30, per_tooth: true, result_condition: "filled",
      protocol: P([s("الحشوة", "Restoration"), [s("تخدير موضعي حسب الحاجة", "Local anaesthesia if needed"), s("إزالة التسوس (Reveal للتأكد)", "Caries removal (verify with Reveal)"), s("عزل بالقطن أو الرابر دام", "Isolation (cotton / rubber dam)"), s("حامض + بوند وتصليب", "Etch + bond, cure"), s("وضع الكومبوزت طبقات وتصليب", "Incremental composite, cure"), s("تشطيب وتلميع وفحص الإطباق", "Finish, polish, check bite")]]),
      materials: [["PV-MAGMA", 0.15], ["PV-FBOND7", 0.03], ["PV-MICROGEL", 0.03], ["CONS-LIDO", 1], ["CONS-NEEDLE", 1], ["CONS-GLOVE", 1], ["CONS-COTTON", 3]] },
    { code: "COMP-2", category: "restorative", name_ar: "حشوة كومبوزت سطحين أو أكثر", name_en: "Composite filling – 2+ surfaces", price: 45000, sessions: 1, duration_min: 45, per_tooth: true, result_condition: "filled",
      protocol: P([s("الحشوة", "Restoration"), [s("تخدير موضعي", "Local anaesthesia"), s("إزالة التسوس", "Caries removal"), s("ماتريكس وويدج", "Matrix band & wedge"), s("حامض + بوند وتصليب", "Etch + bond, cure"), s("بناء الجدار الجانبي ثم الكومبوزت", "Build proximal wall, then composite"), s("تشطيب وتلميع وفحص الإطباق والخيط", "Finish, polish, check contact & bite")]]),
      materials: [["PV-MAGMA", 0.25], ["PV-FBOND7", 0.04], ["PV-MICROGEL", 0.04], ["CONS-LIDO", 1], ["CONS-NEEDLE", 1], ["CONS-GLOVE", 1], ["CONS-COTTON", 4]] },
    { code: "COMP-ANT", category: "restorative", name_ar: "حشوة تجميلية أمامية", name_en: "Anterior composite (aesthetic)", price: 50000, sessions: 1, duration_min: 45, per_tooth: true, result_condition: "filled",
      protocol: P([s("الحشوة", "Restoration"), [s("اختيار اللون بالضوء الطبيعي", "Shade selection in daylight"), s("تحضير وحافة مشطوفة", "Preparation with bevel"), s("حامض + بوند", "Etch + bond"), s("طبقات مينا وعاج", "Dentine & enamel layering"), s("تشكيل وتلميع عالي", "Contour & high polish")]]),
      materials: [["PV-MAGMA", 0.2], ["PV-FBOND7", 0.03], ["PV-MICROGEL", 0.03], ["CONS-GLOVE", 1]] },
    { code: "GIC", category: "restorative", name_ar: "حشوة كلاس آيونومر", name_en: "Glass ionomer filling", price: 25000, sessions: 1, duration_min: 25, per_tooth: true, result_condition: "filled",
      protocol: P([s("الحشوة", "Restoration"), [s("إزالة التسوس", "Caries removal"), s("كونديشنر وغسل", "Condition & rinse"), s("خلط ووضع المادة", "Mix & place GIC"), s("حماية بالفارنيش", "Protect with varnish")]]),
      materials: [["PV-MICRON-S", 0.08], ["PV-COPAL", 0.02], ["CONS-GLOVE", 1]] },
    { code: "TEMP", category: "restorative", name_ar: "حشوة مؤقتة", name_en: "Temporary filling", price: 10000, sessions: 1, duration_min: 15, per_tooth: true, result_condition: "temp",
      protocol: P([s("الحشوة المؤقتة", "Temporary"), [s("تنظيف وتجفيف الحفرة", "Clean & dry cavity"), s("وضع الحشوة المؤقتة", "Place temporary"), s("تعليمات: لا مضغ قوي على السن", "Instruct: avoid hard chewing")]]),
      materials: [["PV-ORAFIL", 0.03], ["CONS-GLOVE", 1]] },

    // ---------------------------------------------------------------- endodontics
    { code: "RCT-ANT", category: "endo", name_ar: "علاج عصب أمامي", name_en: "Root canal – anterior", price: 100000, sessions: 2, duration_min: 45, per_tooth: true, result_condition: "rct",
      protocol: P(
        [s("الفتح والتنظيف", "Access & cleaning"), [s("أشعة تشخيصية", "Diagnostic X-ray"), s("تخدير وعزل بالرابر دام", "Anaesthesia & rubber dam"), s("فتح الحجرة وتحديد القناة", "Access & locate canal"), s("تحديد الطول العامل (أبكس لوكيتر + أشعة)", "Working length (apex locator + X-ray)"), s("تحضير ميكانيكي مع غسل هايبوكلورايت و EDTA", "Shaping with NaOCl & EDTA irrigation"), s("حشو كالسيوم وحشوة مؤقتة", "Ca(OH)₂ dressing & temporary")]],
        [s("الحشو النهائي", "Obturation"), [s("إزالة المؤقتة والكالسيوم", "Remove temporary & dressing"), s("غسل نهائي كلورهكسيدين وتجفيف بالبيبر بوينت", "Final CHX rinse, dry with paper points"), s("تجربة الكون الرئيسي بالأشعة", "Master cone X-ray"), s("حشو القناة بالسيلر والكوتا", "Obturate with sealer & gutta-percha"), s("حشوة نهائية وأشعة ختامية", "Coronal seal & final X-ray")]]),
      materials: [["CONS-LIDO", 1], ["CONS-NEEDLE", 1], ["CONS-KFILE", 0.33], ["CONS-GP", 0.1], ["CONS-PP", 0.1], ["PV-EDTA", 0.1], ["PV-CHLORX", 0.03], ["PV-CERAFILL", 0.1], ["PV-CALPLUS", 0.1], ["PV-ORAFIL", 0.02], ["CONS-GLOVE", 1]] },
    { code: "RCT-PRE", category: "endo", name_ar: "علاج عصب ضاحك", name_en: "Root canal – premolar", price: 125000, sessions: 2, duration_min: 60, per_tooth: true, result_condition: "rct",
      protocol: P(
        [s("الفتح والتنظيف", "Access & cleaning"), [s("أشعة تشخيصية", "Diagnostic X-ray"), s("تخدير وعزل", "Anaesthesia & isolation"), s("فتح وتحديد القنوات (1-2)", "Access & locate 1–2 canals"), s("الطول العامل لكل قناة", "Working length per canal"), s("تحضير روتاري + غسل", "Rotary shaping + irrigation"), s("كالسيوم وحشوة مؤقتة", "Dressing & temporary")]],
        [s("الحشو النهائي", "Obturation"), [s("إزالة المؤقتة", "Remove temporary"), s("غسل نهائي وتجفيف", "Final rinse & dry"), s("أشعة الكون الرئيسي", "Master cone X-ray"), s("حشو القنوات", "Obturation"), s("حشوة نهائية وأشعة ختامية", "Coronal seal & final X-ray"), s("توصية بالتلبيس", "Recommend crown")]]),
      materials: [["CONS-LIDO", 1], ["CONS-NEEDLE", 1], ["CONS-ROTARY", 0.25], ["CONS-GP", 0.15], ["CONS-PP", 0.15], ["PV-EDTA", 0.15], ["PV-CHLORX", 0.04], ["PV-CERAFILL", 0.15], ["PV-CALPLUS", 0.12], ["PV-ORAFIL", 0.02], ["CONS-GLOVE", 2]] },
    { code: "RCT-MOL", category: "endo", name_ar: "علاج عصب ضرس", name_en: "Root canal – molar", price: 175000, sessions: 3, duration_min: 60, per_tooth: true, result_condition: "rct",
      protocol: P(
        [s("الفتح وتخفيف الألم", "Access & pain relief"), [s("أشعة تشخيصية", "Diagnostic X-ray"), s("تخدير وعزل بالرابر دام", "Anaesthesia & rubber dam"), s("فتح الحجرة وإزالة اللب", "Access & pulp extirpation"), s("تحديد القنوات (3-4) وفحص MB2", "Locate 3–4 canals, check MB2"), s("غسل وحشوة كالسيوم ومؤقتة", "Irrigate, dressing & temporary")]],
        [s("التحضير الكامل", "Shaping"), [s("الطول العامل لكل قناة", "Working length per canal"), s("تحضير روتاري كامل", "Full rotary shaping"), s("غسل هايبوكلورايت + EDTA بالتناوب", "Alternate NaOCl + EDTA"), s("كالسيوم ومؤقتة", "Dressing & temporary")]],
        [s("الحشو النهائي", "Obturation"), [s("غسل نهائي كلورهكسيدين", "Final CHX rinse"), s("أشعة الكونات", "Cone-fit X-ray"), s("حشو القنوات", "Obturation"), s("حشوة نهائية وأشعة", "Coronal seal & final X-ray"), s("توصية بالتلبيس", "Recommend crown")]]),
      materials: [["CONS-LIDO", 1], ["CONS-NEEDLE", 1], ["CONS-ROTARY", 0.2], ["CONS-GP", 0.15], ["CONS-PP", 0.15], ["PV-EDTA", 0.15], ["PV-DOLO", 0.1], ["PV-CHLORX", 0.04], ["PV-CERAFILL", 0.1], ["PV-CALPLUS", 0.1], ["PV-ORAFIL", 0.02], ["CONS-GLOVE", 2]] },
    { code: "RE-RCT", category: "endo", name_ar: "إعادة علاج عصب", name_en: "Root canal re-treatment", price: 225000, sessions: 3, duration_min: 75, per_tooth: true, result_condition: "rct",
      protocol: P(
        [s("إزالة الحشو القديم", "Remove old filling"), [s("أشعة وتقييم", "X-ray & assessment"), s("إزالة التاج/الحشوة", "Remove crown/filling"), s("إذابة الكوتا بالمذيب (Carvene)", "Dissolve gutta-percha (Carvene)"), s("كالسيوم ومؤقتة", "Dressing & temporary")]],
        [s("التحضير والتعقيم", "Shaping & disinfection"), [s("الطول العامل", "Working length"), s("تحضير وغسل مكثف", "Shaping & intensive irrigation"), s("كالسيوم مع يودوفورم", "Iodoform Ca(OH)₂ dressing")]],
        [s("الحشو النهائي", "Obturation"), [s("غسل نهائي وتجفيف", "Final rinse & dry"), s("حشو بايوسيراميك", "Bioceramic obturation"), s("حشوة نهائية وأشعة", "Coronal seal & X-ray")]]),
      materials: [["PV-CARVENE", 0.1], ["CONS-ROTARY", 0.25], ["CONS-GP", 0.15], ["PV-CERAFILL", 0.15], ["PV-CALPLUS", 0.15], ["CONS-LIDO", 1], ["CONS-GLOVE", 2]] },
    { code: "PULPOT", category: "pedo", name_ar: "بتر اللب (أطفال)", name_en: "Pulpotomy (primary tooth)", price: 40000, sessions: 1, duration_min: 30, per_tooth: true, result_condition: "pulpotomy",
      protocol: P([s("بتر اللب", "Pulpotomy"), [s("تخدير وعزل", "Anaesthesia & isolation"), s("إزالة سقف الحجرة واللب التاجي", "Remove roof & coronal pulp"), s("فورموكريزول 5 دقائق أو MTA", "Formocresol 5 min or MTA"), s("زنك أوكسايد أوجينول", "ZOE base"), s("حشوة نهائية أو تاج ستيل", "Final restoration / SS crown")]]),
      materials: [["PV-FORMACRESOL", 0.03], ["PV-ZNO", 0.03], ["PV-EUGENOL", 0.03], ["CONS-LIDO", 1], ["CONS-GLOVE", 1]] },

    // ---------------------------------------------------------------- surgery
    { code: "EXT", category: "surgery", name_ar: "قلع بسيط", name_en: "Simple extraction", price: 25000, sessions: 1, duration_min: 20, per_tooth: true, result_condition: "missing",
      protocol: P([s("القلع", "Extraction"), [s("مراجعة التاريخ الطبي (مميعات، سكر، ضغط)", "Check history (anticoagulants, diabetes, BP)"), s("تخدير", "Anaesthesia"), s("فصل اللثة والتخلخل بالإيليفيتر", "Luxate with elevator"), s("القلع بالكلابة", "Extract with forceps"), s("تنظيف السنخ وضغط بالشاش", "Curette socket, gauze pressure"), s("تعليمات ما بعد القلع", "Post-op instructions")]]),
      materials: [["CONS-LIDO", 2], ["CONS-NEEDLE", 1], ["CONS-GAUZE", 4], ["CONS-GLOVE", 1]] },
    { code: "EXT-SURG", category: "surgery", name_ar: "قلع جراحي", name_en: "Surgical extraction", price: 75000, sessions: 1, duration_min: 45, per_tooth: true, result_condition: "missing",
      protocol: P([s("القلع الجراحي", "Surgical extraction"), [s("مراجعة الأشعة والتاريخ الطبي", "Review X-ray & history"), s("تخدير", "Anaesthesia"), s("شق ورفع شريحة", "Incision & flap"), s("إزالة عظم/تقسيم السن", "Bone removal / sectioning"), s("القلع والغسل بالسلاين", "Extract & saline irrigation"), s("خياطة", "Suturing"), s("وصفة وتعليمات وموعد فك الخياطة", "Prescription, instructions, suture removal date")]]),
      materials: [["CONS-LIDO", 3], ["CONS-NEEDLE", 1], ["CONS-SUTURE", 1], ["CONS-GAUZE", 6], ["CONS-GLOVE", 2], ["PV-ALVOCURE", 0.05]] },
    { code: "EXT-WIS", category: "surgery", name_ar: "قلع ضرس عقل مطمور", name_en: "Impacted wisdom tooth", price: 150000, sessions: 2, duration_min: 60, per_tooth: true, result_condition: "missing",
      protocol: P(
        [s("الجراحة", "Surgery"), [s("أشعة بانوراما وتقييم العصب", "OPG & nerve assessment"), s("تخدير عصبي", "Nerve block"), s("شريحة وإزالة عظم", "Flap & bone removal"), s("تقسيم وقلع", "Section & extract"), s("غسل وخياطة", "Irrigate & suture"), s("وصفة مضاد وتسكين", "Antibiotic & analgesic Rx")]],
        [s("المراجعة وفك الخياطة", "Review & suture removal"), [s("فحص الجرح", "Inspect wound"), s("فك الخياطة", "Remove sutures"), s("تعليمات", "Instructions")]]),
      materials: [["CONS-LIDO", 4], ["CONS-NEEDLE", 2], ["CONS-SUTURE", 1], ["CONS-GAUZE", 8], ["CONS-GLOVE", 2]] },
    { code: "EXT-PRIM", category: "pedo", name_ar: "قلع سن لبني", name_en: "Primary tooth extraction", price: 15000, sessions: 1, duration_min: 15, per_tooth: true, result_condition: "missing",
      protocol: P([s("القلع", "Extraction"), [s("تهيئة الطفل نفسياً", "Behaviour management"), s("تخدير موضعي", "Topical + local anaesthesia"), s("القلع", "Extract"), s("شاش وتعليمات للأهل", "Gauze & instructions to parent")]]),
      materials: [["CONS-LIDO", 1], ["CONS-NEEDLE", 1], ["CONS-GAUZE", 2], ["CONS-GLOVE", 1]] },

    // ---------------------------------------------------------------- prosthodontics
    { code: "POST", category: "prostho", name_ar: "وتد وبناء (Post & Core)", name_en: "Post & core", price: 50000, sessions: 1, duration_min: 40, per_tooth: true, result_condition: "post",
      protocol: P([s("الوتد والبناء", "Post & core"), [s("إزالة الكوتا لطول الوتد", "Remove GP to post length"), s("تجربة الوتد بالأشعة", "Post try-in X-ray"), s("تثبيت بالسمنت الراتنجي", "Cement with resin cement"), s("بناء الكور", "Core build-up")]]),
      materials: [["PV-FUSIONULTRA", 0.1], ["PV-COREFLO", 0.15], ["CONS-GLOVE", 1]] },
    { code: "CROWN-ZR", category: "prostho", name_ar: "تاج زيركون", name_en: "Zirconia crown", price: 150000, sessions: 2, duration_min: 60, per_tooth: true, result_condition: "crown", lab_cost: 50000,
      protocol: P(
        [s("التحضير والطبعة", "Preparation & impression"), [s("اختيار اللون", "Shade selection"), s("تخدير وتحضير السن", "Anaesthesia & preparation"), s("خيط لثة (Hemostal)", "Retraction cord (Hemostal)"), s("طبعة نهائية", "Final impression"), s("تاج مؤقت (OraTemp)", "Temporary crown (OraTemp)"), s("إرسال للمختبر", "Send to lab")]],
        [s("التجربة والتثبيت", "Try-in & cementation"), [s("إزالة المؤقت والتنظيف", "Remove temporary & clean"), s("تجربة الحواف والإطباق", "Check margins & occlusion"), s("موافقة المريض على الشكل واللون", "Patient approves look & shade"), s("تثبيت بالسمنت", "Cementation"), s("إزالة الزوائد وفحص نهائي", "Remove excess & final check")]]),
      materials: [["CONS-LIDO", 1], ["CONS-NEEDLE", 1], ["PV-HEMOSTAL", 0.03], ["PV-ORATEMP", 0.05], ["CONS-ALGINATE", 0.1], ["PV-FUSIONULTRA", 0.08], ["CONS-GLOVE", 2]] },
    { code: "CROWN-PFM", category: "prostho", name_ar: "تاج بورسلين على معدن", name_en: "PFM crown", price: 90000, sessions: 2, duration_min: 60, per_tooth: true, result_condition: "crown", lab_cost: 30000,
      protocol: P(
        [s("التحضير والطبعة", "Preparation & impression"), [s("اختيار اللون", "Shade selection"), s("تحضير السن", "Preparation"), s("طبعة", "Impression"), s("تاج مؤقت", "Temporary crown")]],
        [s("التثبيت", "Cementation"), [s("تجربة وفحص", "Try-in"), s("تثبيت بالسمنت", "Cement"), s("فحص الإطباق", "Check occlusion")]]),
      materials: [["CONS-LIDO", 1], ["PV-ORATEMP", 0.05], ["CONS-ALGINATE", 0.1], ["PV-ZINCF", 0.05], ["CONS-GLOVE", 2]] },
    { code: "VENEER", category: "cosmetic", name_ar: "فينير إي ماكس", name_en: "E-max veneer", price: 200000, sessions: 2, duration_min: 60, per_tooth: true, result_condition: "veneer", lab_cost: 70000,
      protocol: P(
        [s("التصميم والتحضير", "Design & preparation"), [s("صور وتصميم الابتسامة", "Photos & smile design"), s("موك أب وموافقة المريض", "Mock-up & patient approval"), s("تحضير بسيط للمينا", "Minimal enamel prep"), s("طبعة واختيار اللون", "Impression & shade"), s("فينير مؤقت", "Temporary veneers")]],
        [s("الإلصاق", "Bonding"), [s("تجربة باللاصق التجريبي", "Try-in paste"), s("حامض للفينير والسن + سيلان", "Etch veneer & tooth + silane"), s("إلصاق بالسمنت الراتنجي", "Bond with resin cement"), s("تنظيف وتلميع وفحص", "Clean, polish & check")]]),
      materials: [["PV-FUSIONULTRA", 0.1], ["PV-MICROGEL", 0.05], ["PV-FBOND7", 0.03], ["CONS-GLOVE", 2]] },
    { code: "BRIDGE", category: "prostho", name_ar: "جسر زيركون (للوحدة)", name_en: "Zirconia bridge (per unit)", price: 150000, sessions: 2, duration_min: 60, per_tooth: true, result_condition: "bridge", lab_cost: 50000,
      protocol: P(
        [s("التحضير والطبعة", "Preparation & impression"), [s("تحضير الدعامات", "Prepare abutments"), s("طبعة وتسجيل عضة", "Impression & bite record"), s("جسر مؤقت", "Temporary bridge")]],
        [s("التثبيت", "Cementation"), [s("تجربة الجسر", "Try-in"), s("تثبيت", "Cement"), s("تعليم تنظيف تحت الجسر", "Teach under-bridge cleaning")]]),
      materials: [["PV-ORATEMP", 0.08], ["PV-FUSIONULTRA", 0.1], ["CONS-GLOVE", 2]] },
    { code: "IMPLANT", category: "implant", name_ar: "زراعة سن (كاملة مع التاج)", name_en: "Dental implant (incl. crown)", price: 750000, sessions: 4, duration_min: 60, per_tooth: true, result_condition: "implant", lab_cost: 75000,
      protocol: P(
        [s("الجراحة ووضع الزرعة", "Surgery & fixture placement"), [s("أشعة CBCT وتخطيط", "CBCT & planning"), s("تعقيم كامل وتخدير", "Full asepsis & anaesthesia"), s("شق وتحضير العظم بالتسلسل", "Incision & sequential drilling"), s("وضع الزرعة بعزم مناسب", "Place fixture at proper torque"), s("خياطة ووصفة", "Suture & prescription"), s("تسجيل رقم وحجم الزرعة", "Record implant lot & size")]],
        [s("المراجعة بعد أسبوع", "1-week review"), [s("فحص الجرح وفك الخياطة", "Wound check & suture removal")]],
        [s("الكشف والطبعة (بعد 3 أشهر)", "Uncovering & impression (3 months)"), [s("أشعة تأكيد الالتحام", "Osseointegration X-ray"), s("هيلنك أبتمنت", "Healing abutment"), s("طبعة الزرعة", "Implant impression"), s("إرسال للمختبر", "Send to lab")]],
        [s("تركيب التاج", "Crown delivery"), [s("تركيب الأبتمنت بالعزم", "Torque abutment"), s("تثبيت التاج", "Cement/screw crown"), s("فحص الإطباق وأشعة", "Occlusion & X-ray"), s("تعليمات العناية", "Maintenance instructions")]]),
      materials: [["CONS-LIDO", 3], ["CONS-SUTURE", 1], ["CONS-GAUZE", 6], ["PV-CHLORX", 0.05], ["CONS-GLOVE", 4]] },
    { code: "DENT-CD", category: "prostho", name_ar: "طقم كامل (فك واحد)", name_en: "Complete denture (per arch)", price: 300000, sessions: 5, duration_min: 45, per_tooth: false, lab_cost: 100000,
      protocol: P(
        [s("الطبعة الأولية", "Primary impression"), [s("طبعة كومباوند/ألجينيت", "Compound/alginate impression"), s("طلب صينية خاصة", "Order special tray")]],
        [s("الطبعة النهائية", "Final impression"), [s("تشكيل الحواف", "Border moulding"), s("طبعة نهائية (Hiflex paste)", "Final impression (Hiflex paste)")]],
        [s("تسجيل العضة", "Jaw relation"), [s("بيس بليت وشمع", "Base plate & wax rims"), s("تحديد البعد العمودي والعضة", "Vertical dimension & bite"), s("اختيار شكل ولون الأسنان", "Select tooth mould & shade")]],
        [s("التجربة", "Try-in"), [s("تجربة الشمع بالفم", "Wax try-in"), s("موافقة المريض", "Patient approval")]],
        [s("التسليم", "Delivery"), [s("تسليم الطقم وتعديل", "Deliver & adjust"), s("تعليمات العناية والمراجعة", "Care instructions & review")]]),
      materials: [["PV-HIFLEX-COMP", 0.2], ["PV-HIFLEX-PASTE", 0.2], ["PV-BASEPLATE", 0.2], ["CONS-GLOVE", 1]] },
    { code: "DENT-PD", category: "prostho", name_ar: "طقم جزئي أكريلك", name_en: "Partial denture (acrylic)", price: 200000, sessions: 3, duration_min: 40, per_tooth: false, lab_cost: 60000,
      protocol: P(
        [s("الطبعة", "Impression"), [s("طبعة ألجينيت للفكين", "Alginate impressions"), s("اختيار اللون", "Shade")]],
        [s("التجربة", "Try-in"), [s("تجربة الشمع والعضة", "Wax try-in & bite")]],
        [s("التسليم", "Delivery"), [s("تسليم وتعديل", "Deliver & adjust"), s("تعليمات", "Instructions")]]),
      materials: [["CONS-ALGINATE", 0.2], ["CONS-GLOVE", 1]] },

    // ---------------------------------------------------------------- cosmetic & perio & ortho
    { code: "WHITEN", category: "cosmetic", name_ar: "تبييض بالعيادة", name_en: "In-office whitening", price: 150000, sessions: 1, duration_min: 75, per_tooth: false,
      protocol: P([s("التبييض", "Whitening"), [s("تسجيل اللون قبل", "Record shade before"), s("تنظيف سطحي", "Surface cleaning"), s("حاجز اللثة الضوئي", "Light-cured gingival barrier"), s("3 دورات جل التبييض", "3 bleaching gel cycles"), s("تسجيل اللون بعد وتعليمات (لا ملونات 48 ساعة)", "Record shade after; no staining food 48 h")]]),
      materials: [["PV-GINGIVA", 0.25], ["CONS-GLOVE", 2]] },
    { code: "GINGIV", category: "perio", name_ar: "قص لثة (لكل ربع)", name_en: "Gingivectomy (per quadrant)", price: 75000, sessions: 1, duration_min: 45, per_tooth: false,
      protocol: P([s("قص اللثة", "Gingivectomy"), [s("تخدير", "Anaesthesia"), s("تحديد نقاط النزيف", "Mark bleeding points"), s("قص بالمشرط أو الليزر", "Excise with blade/laser"), s("إيقاف النزيف (Hemostal)", "Haemostasis (Hemostal)"), s("ضماد لثة وتعليمات", "Periodontal pack & instructions")]]),
      materials: [["CONS-LIDO", 2], ["PV-HEMOSTAL", 0.05], ["CONS-GAUZE", 4], ["CONS-GLOVE", 1]] },
    { code: "SPACE-M", category: "pedo", name_ar: "حافظ مسافة", name_en: "Space maintainer", price: 60000, sessions: 2, duration_min: 30, per_tooth: true, lab_cost: 20000,
      protocol: P(
        [s("الطبعة", "Impression"), [s("اختيار الحلقة", "Band selection"), s("طبعة", "Impression")]],
        [s("التثبيت", "Cementation"), [s("تجربة", "Try-in"), s("تثبيت بالكلاس آيونومر", "Cement with GIC")]]),
      materials: [["PV-MICRON-L", 0.05], ["CONS-GLOVE", 1]] },
    { code: "ORTHO-REC", category: "ortho", name_ar: "استشارة وسجلات تقويم", name_en: "Ortho consultation & records", price: 25000, sessions: 1, duration_min: 30, per_tooth: false,
      protocol: P([s("السجلات", "Records"), [s("صور داخل وخارج الفم", "Intra/extra-oral photos"), s("طبعات دراسية", "Study models"), s("أشعة بانوراما وسيفالومتري", "OPG & ceph"), s("تحليل وشرح الخطة والمدة", "Analysis, plan & duration")]]),
      materials: [["CONS-ALGINATE", 0.2], ["CONS-GLOVE", 1]] },
    { code: "ORTHO-FIX", category: "ortho", name_ar: "تقويم ثابت معدني (كامل)", name_en: "Fixed braces – metal (full)", price: 1500000, sessions: 20, duration_min: 30, per_tooth: false,
      protocol: [
        { session: 1, title: s("تركيب التقويم", "Bonding"), steps: [s("تنظيف وعزل", "Clean & isolate"), s("حامض وبرايمر", "Etch & primer"), s("لصق البراكتات", "Bond brackets"), s("أول سلك نايتنول", "Initial NiTi wire"), s("تعليمات التنظيف والأكل", "Hygiene & diet instructions")] },
        ...Array.from({ length: 18 }, (_, i) => ({ session: i + 2, title: s(`مراجعة وتغيير سلك ${i + 1}`, `Adjustment visit ${i + 1}`), steps: [s("فحص البراكتات", "Check brackets"), s("تغيير/تفعيل السلك", "Change/activate wire"), s("مطاطات حسب الخطة", "Elastics per plan")] })),
        { session: 20, title: s("فك التقويم والمثبت", "Debond & retainer"), steps: [s("فك البراكتات وتنظيف اللاصق", "Remove brackets & adhesive"), s("تلميع", "Polish"), s("طبعة وتسليم المثبت", "Retainer impression & delivery")] },
      ],
      materials: [["CONS-GLOVE", 1]] },
  ];

  // Paytekht supply catalog — costs in IQD (Prevest DenPro wholesale × ~1,500)
  const SUPPLIES = [
    ["PV-FBOND7", "Fusion Bond 7", "فيوجن بوند 7", "Bonding", "kit", 40500],
    ["PV-MAGMA", "Magma NT composite syringe", "ماغما NT سرنجة كومبوزت", "Restorative", "syringe", 15000],
    ["PV-MICROGEL", "Microgel SF etchant", "مايكروجل SF حامض", "Bonding", "kit", 19500],
    ["PV-PFSEAL", "PF Seal fissure sealant", "بي إف سيل", "Preventive", "kit", 16500],
    ["PV-FLO", "Fusion Flo combo", "فيوجن فلو", "Restorative", "kit", 27000],
    ["PV-COREFLO", "Fusion Core DC Flo", "فيوجن كور DC فلو", "Restorative", "syringe", 40500],
    ["PV-CALLC", "Cal LC", "كال LC", "Liners", "kit", 34500],
    ["PV-FUSIONULTRA", "Fusion Ultra D/C resin cement", "فيوجن الترا سمنت", "Cements", "syringe", 37500],
    ["PV-MICRON-S", "Micron Superior GIC", "مايكرون سوبيريور", "Cements", "kit", 22500],
    ["PV-MICRON-L", "Micron Luting GIC", "مايكرون لوتنك", "Cements", "kit", 22500],
    ["PV-ZINCF", "Zinc F+ phosphate cement", "زنك F+", "Cements", "kit", 11250],
    ["PV-ZITEMP", "Zitemp ZOE", "زيتمب", "Cements", "kit", 10500],
    ["PV-DOLO", "Dolo EDTA gel", "دولو جل EDTA", "Endo", "kit", 18000],
    ["PV-EDTA", "EDTA solution 17%", "محلول EDTA 17%", "Endo", "bottle", 3750],
    ["PV-CALPLUS", "Calplus Ca(OH)₂ + iodoform", "كالبلس", "Endo", "syringe", 27000],
    ["PV-CERAFILL", "Cerafill RCS bioceramic sealer", "سيرافيل RCS", "Endo", "syringe", 25500],
    ["PV-ZICAL", "Zical root canal sealer", "زيكال", "Endo", "kit", 24000],
    ["PV-ENDOSEAL", "Endoseal", "إندوسيل", "Endo", "kit", 15000],
    ["PV-PULPX", "Pulp-X devitalizer", "بلب إكس", "Endo", "jar", 12000],
    ["PV-ALVOCURE", "Alvocure iodoform paste", "ألفوكيور", "Surgery", "jar", 21750],
    ["PV-CARVENE", "Carvene GP solvent", "كارفين", "Endo", "bottle", 7500],
    ["PV-FORMACRESOL", "Formacresol", "فورموكريزول", "Endo", "bottle", 5250],
    ["PV-CAMPHENOL", "Camphenol", "كامفينول", "Endo", "bottle", 5250],
    ["PV-ZNO", "Zinc oxide powder 110g", "زنك أوكسايد", "Endo", "jar", 4500],
    ["PV-EUGENOL", "Eugenol 30ml", "أوجينول", "Endo", "bottle", 7500],
    ["PV-SPECTRA", "Spectra prophy paste 200g", "سبكترا معجون تلميع", "Preventive", "jar", 15000],
    ["PV-REVEAL", "Reveal caries indicator", "ريفيل كاشف تسوس", "Restorative", "bottle", 10500],
    ["PV-COPAL", "Copal-F varnish", "كوبال F", "Liners", "bottle", 15000],
    ["PV-FLUOROTOP", "Fluorotop APF gel", "فلوروتوب", "Preventive", "bottle", 11250],
    ["PV-GINGIVA", "Gingiva Shield VLC", "جينجيفا شيلد", "Cosmetic", "kit", 21000],
    ["PV-HEMOSTAL", "Hemostal retraction solution", "هيموستال", "Prostho", "bottle", 10500],
    ["PV-ORAFIL", "Orafil-G temporary filling", "أورافيل", "Restorative", "jar", 4500],
    ["PV-ORATEMP", "OraTemp C&B", "أوراتمب", "Prostho", "cartridge", 48000],
    ["PV-HIFLEX-COMP", "Hiflex impression compound", "هايفلكس كومباوند", "Prostho", "box", 9750],
    ["PV-HIFLEX-PASTE", "Hiflex impression paste", "هايفلكس معجون طبعة", "Prostho", "kit", 27000],
    ["PV-BASEPLATE", "Hiflex base plates", "هايفلكس بيس بليت", "Prostho", "box", 15000],
    ["PV-CHLORX", "Chlor X 2% chlorhexidine 500ml", "كلور إكس 500 مل", "Endo", "bottle", 18000],
    ["CONS-LIDO", "Lidocaine 2% cartridge", "بنج ليدوكائين (أمبولة)", "Anaesthesia", "cartridge", 750],
    ["CONS-NEEDLE", "Dental needle 27G", "إبرة بنج", "Anaesthesia", "pcs", 250],
    ["CONS-GLOVE", "Examination gloves (pair)", "كفوف فحص (زوج)", "Disposables", "pair", 150],
    ["CONS-MASK", "Face mask", "كمامة", "Disposables", "pcs", 75],
    ["CONS-BIB", "Patient bib", "مريلة مريض", "Disposables", "pcs", 100],
    ["CONS-SUCTION", "Saliva ejector", "شفاط لعاب", "Disposables", "pcs", 75],
    ["CONS-COTTON", "Cotton roll", "قطن رول", "Disposables", "pcs", 25],
    ["CONS-GAUZE", "Sterile gauze", "شاش معقم", "Disposables", "pcs", 50],
    ["CONS-SUTURE", "Silk suture 3-0", "خيط جراحي 3-0", "Surgery", "pcs", 3000],
    ["CONS-KFILE", "K-files set", "مبارد K (طقم)", "Endo", "set", 6000],
    ["CONS-ROTARY", "Rotary files set", "مبارد روتاري (طقم)", "Endo", "set", 22000],
    ["CONS-GP", "Gutta-percha points (box)", "كوتا بيركا (علبة)", "Endo", "box", 6000],
    ["CONS-PP", "Paper points (box)", "بيبر بوينت (علبة)", "Endo", "box", 4000],
    ["CONS-ALGINATE", "Alginate 500g", "ألجينيت 500 غم", "Prostho", "bag", 9000],
  ].map(([sku, name, name_ar, category, unit, unit_cost]) => ({ sku, name, name_ar, category, unit, unit_cost, currency: "IQD" }));

  const CATEGORIES = {
    diagnosis: s("تشخيص وأشعة", "Diagnosis & imaging"), preventive: s("وقائي", "Preventive"), restorative: s("حشوات", "Restorative"),
    endo: s("علاج الجذور", "Endodontics"), surgery: s("جراحة وقلع", "Surgery"), prostho: s("تعويضات", "Prosthodontics"),
    implant: s("زراعة", "Implants"), cosmetic: s("تجميل", "Cosmetic"), perio: s("لثة", "Periodontics"), pedo: s("أطفال", "Paediatric"),
    ortho: s("تقويم", "Orthodontics"), general: s("عام", "General"),
  };

  // tooth conditions shown on the odontogram
  const CONDITIONS = {
    caries:    { ...s("تسوس", "Caries"),            color: "#E5484D", surface: true },
    filled:    { ...s("حشوة", "Filling"),           color: "#3E63DD", surface: true },
    temp:      { ...s("حشوة مؤقتة", "Temporary"),   color: "#8E8C99", surface: true },
    sealant:   { ...s("سيلنت", "Sealant"),          color: "#12A594", surface: true },
    rct:       { ...s("علاج عصب", "Root canal"),     color: "#F76B15", surface: false },
    pulpotomy: { ...s("بتر لب", "Pulpotomy"),       color: "#F76B15", surface: false },
    crown:     { ...s("تاج", "Crown"),              color: "#E2A336", surface: false },
    veneer:    { ...s("فينير", "Veneer"),           color: "#D6409F", surface: false },
    bridge:    { ...s("جسر", "Bridge"),             color: "#E2A336", surface: false },
    post:      { ...s("وتد", "Post & core"),        color: "#AB6400", surface: false },
    implant:   { ...s("زرعة", "Implant"),           color: "#8E4EC6", surface: false },
    missing:   { ...s("مفقود / مقلوع", "Missing"),  color: "#5B5B66", surface: false },
    fracture:  { ...s("كسر", "Fracture"),           color: "#E5484D", surface: false },
    mobility:  { ...s("حركة / تخلخل", "Mobility"),  color: "#E5484D", surface: false },
    abscess:   { ...s("خراج", "Abscess"),           color: "#CE2C31", surface: false },
    impacted:  { ...s("مطمور", "Impacted"),         color: "#8E8C99", surface: false },
  };

  const MEDICAL = {
    diabetes: s("سكري", "Diabetes"), hypertension: s("ضغط دم", "Hypertension"), cardiac: s("أمراض قلب", "Cardiac disease"),
    anticoagulant: s("يأخذ مميعات دم", "On anticoagulants"), asthma: s("ربو", "Asthma"), pregnancy: s("حامل", "Pregnant"),
    hepatitis: s("التهاب كبد", "Hepatitis"), epilepsy: s("صرع", "Epilepsy"), kidney: s("أمراض كلى", "Kidney disease"),
    bisphosphonate: s("بايفوسفونيت", "Bisphosphonates"), smoker: s("مدخن", "Smoker"),
  };

  const EXPENSE_CATEGORIES = {
    rent: s("إيجار", "Rent"), salaries: s("رواتب", "Salaries"), utilities: s("كهرباء ومولدة وماء", "Utilities & generator"),
    materials: s("شراء مواد", "Materials purchase"), lab: s("مختبر", "Lab"), maintenance: s("صيانة أجهزة", "Equipment maintenance"),
    marketing: s("تسويق وإعلان", "Marketing"), internet: s("إنترنت واتصالات", "Internet & phone"), sterilization: s("تعقيم", "Sterilization"),
    other: s("أخرى", "Other"),
  };


  // prescription library — common dental drugs (doses are editable per prescription)
  const RX = [
    { key: "amox500", name: "Amoxicillin 500 mg", ar: "أموكسيسيلين 500 ملغ", form: s("كبسول", "capsule"), dose: "1", freq: s("كل 8 ساعات", "every 8 h"), days: 5, group: "penicillin" },
    { key: "augm625", name: "Amoxicillin + Clavulanate 625 mg", ar: "أوجمنتين 625 ملغ", form: s("حبة", "tablet"), dose: "1", freq: s("كل 12 ساعة", "every 12 h"), days: 5, group: "penicillin" },
    { key: "augm1g", name: "Amoxicillin + Clavulanate 1 g", ar: "أوجمنتين 1 غم", form: s("حبة", "tablet"), dose: "1", freq: s("كل 12 ساعة", "every 12 h"), days: 5, group: "penicillin" },
    { key: "metro500", name: "Metronidazole 500 mg", ar: "ميترونيدازول (فلاجيل) 500 ملغ", form: s("حبة", "tablet"), dose: "1", freq: s("كل 8 ساعات", "every 8 h"), days: 5, group: "" },
    { key: "clinda300", name: "Clindamycin 300 mg", ar: "كلينداميسين 300 ملغ (بديل البنسلين)", form: s("كبسول", "capsule"), dose: "1", freq: s("كل 8 ساعات", "every 8 h"), days: 5, group: "" },
    { key: "azith500", name: "Azithromycin 500 mg", ar: "أزيثرومايسين 500 ملغ", form: s("حبة", "tablet"), dose: "1", freq: s("مرة يومياً", "once daily"), days: 3, group: "" },
    { key: "ibu400", name: "Ibuprofen 400 mg", ar: "إيبوبروفين 400 ملغ", form: s("حبة", "tablet"), dose: "1", freq: s("كل 8 ساعات بعد الأكل", "every 8 h after food"), days: 3, group: "nsaid" },
    { key: "ibu600", name: "Ibuprofen 600 mg", ar: "إيبوبروفين 600 ملغ", form: s("حبة", "tablet"), dose: "1", freq: s("كل 8 ساعات بعد الأكل", "every 8 h after food"), days: 3, group: "nsaid" },
    { key: "diclo50", name: "Diclofenac potassium 50 mg", ar: "ديكلوفيناك بوتاسيوم 50 ملغ", form: s("حبة", "tablet"), dose: "1", freq: s("كل 8 ساعات بعد الأكل", "every 8 h after food"), days: 3, group: "nsaid" },
    { key: "napro550", name: "Naproxen sodium 550 mg", ar: "نابروكسين 550 ملغ", form: s("حبة", "tablet"), dose: "1", freq: s("كل 12 ساعة بعد الأكل", "every 12 h after food"), days: 3, group: "nsaid" },
    { key: "para500", name: "Paracetamol 500 mg", ar: "باراسيتامول 500 ملغ", form: s("حبة", "tablet"), dose: "2", freq: s("كل 6 ساعات عند الحاجة", "every 6 h as needed"), days: 3, group: "" },
    { key: "para1g", name: "Paracetamol 1 g", ar: "باراسيتامول 1 غم", form: s("حبة", "tablet"), dose: "1", freq: s("كل 8 ساعات عند الحاجة", "every 8 h as needed"), days: 3, group: "" },
    { key: "chx", name: "Chlorhexidine 0.12% mouthwash", ar: "غسول كلورهكسيدين 0.12%", form: s("غسول", "rinse"), dose: s("15 مل", "15 ml"), freq: s("مرتين يومياً لمدة 30 ثانية", "twice daily for 30 s"), days: 7, group: "" },
    { key: "benzo", name: "Benzocaine 20% oral gel", ar: "جل بنزوكايين 20%", form: s("جل", "gel"), dose: s("كمية صغيرة", "small amount"), freq: s("3 مرات يومياً على المكان", "3× daily on the area"), days: 5, group: "" },
    { key: "mefen500", name: "Mefenamic acid 500 mg", ar: "حامض الميفيناميك (بونستان) 500 ملغ", form: s("كبسول", "capsule"), dose: "1", freq: s("كل 8 ساعات بعد الأكل", "every 8 h after food"), days: 3, group: "nsaid" },
  ];

  const NOTE_TEMPLATES = [
    { key: "exam", title: s("فحص أولي", "New-patient exam"), S: s("سبب المراجعة: ", "Chief complaint: "), O: s("فحص خارج الفم: طبيعي. داخل الفم: ", "Extra-oral: NAD. Intra-oral: "), A: s("", ""), P: s("خطة العلاج حسب المخطط. ", "Treatment as charted. ") },
    { key: "pain", title: s("ألم حاد", "Acute pain"), S: s("ألم منذ … أيام، يزداد مع البارد/الحار/الأكل، يوقظه من النوم: نعم/لا", "Pain for … days; worse with cold/heat/biting; wakes at night: yes/no"), O: s("السن: … قرع: +/−، حيوية: …، أشعة: …", "Tooth: … percussion: +/−, vitality: …, X-ray: …"), A: s("التهاب لب غير عكوس / خراج ذروي", "Irreversible pulpitis / periapical abscess"), P: s("تخدير وفتح وتنظيف، مسكن، موعد إكمال العصب", "LA, access & debridement, analgesic, complete RCT next visit") },
    { key: "postext", title: s("بعد القلع", "Post-extraction"), S: s("", ""), O: s("قلع السن … بدون مضاعفات، نزف تحت السيطرة", "Extraction of … uneventful, haemostasis achieved"), A: s("", ""), P: s("تعليمات ما بعد القلع، شاش 30 دقيقة، مسكن، مراجعة عند الحاجة", "Post-op instructions, gauze 30 min, analgesic, review if needed") },
    { key: "rctf", title: s("متابعة علاج عصب", "RCT follow-up"), S: s("الألم: خف / مستمر", "Pain: resolved / ongoing"), O: s("", ""), A: s("", ""), P: s("إكمال الحشو النهائي ثم التاج", "Complete obturation, then crown") },
    { key: "recall", title: s("زيارة دورية", "Recall visit"), S: s("لا شكوى", "No complaints"), O: s("صحة فموية: جيدة/متوسطة/ضعيفة، جير: …", "OH: good/fair/poor, calculus: …"), A: s("", ""), P: s("تنظيف وتلميع، موعد الزيارة الدورية القادمة بعد 6 أشهر", "Scale & polish, next recall in 6 months") },
  ];

  const CONSENTS = [
    { key: "general", title: s("إقرار موافقة عام على العلاج", "General treatment consent"),
      body: s("أنا الموقع أدناه {patient} أوافق على إجراء الفحص والعلاج المقترح في {clinic}. تم شرح طبيعة العلاج والبدائل المتاحة والمخاطر المحتملة بشكل واضح، وأتيحت لي فرصة طرح الأسئلة. أقر بأن المعلومات الطبية التي قدمتها صحيحة وكاملة، وأتعهد بإبلاغ الطبيب بأي تغيير في حالتي الصحية أو أدويتي.",
        "I, {patient}, consent to examination and the proposed treatment at {clinic}. The nature of the treatment, the alternatives and the possible risks were clearly explained and I was able to ask questions. The medical information I provided is true and complete, and I will tell the dentist about any change in my health or medications.") },
    { key: "extraction", title: s("إقرار موافقة على القلع / الجراحة", "Extraction / oral surgery consent"),
      body: s("أوافق على إجراء {procedure}. أعلم أن من المضاعفات المحتملة: الألم والتورم والنزف، التهاب السنخ الجاف، كسر جذر أو سن مجاور، وفي حالات نادرة خدر مؤقت أو دائم بالشفة أو اللسان، أو اتصال بالجيب الأنفي في الفك العلوي. ألتزم بتعليمات ما بعد العملية.",
        "I consent to {procedure}. Possible complications include pain, swelling and bleeding, dry socket, fracture of a root or neighbouring tooth, and rarely temporary or permanent numbness of the lip or tongue, or a sinus communication in the upper jaw. I will follow the post-operative instructions.") },
    { key: "rct", title: s("إقرار موافقة على علاج العصب", "Root canal treatment consent"),
      body: s("أوافق على علاج عصب السن {procedure}. أعلم أن نسبة نجاح العلاج عالية لكنها غير مضمونة، وقد يحتاج السن لإعادة علاج أو جراحة ذروية أو قلع. قد تنكسر أداة داخل القناة في حالات نادرة. السن المعالج يصبح أضعف ويُنصح بتغطيته بتاج لحمايته.",
        "I consent to root canal treatment {procedure}. Success rates are high but not guaranteed; the tooth may need re-treatment, apical surgery or extraction. Rarely an instrument may separate in the canal. A treated tooth is weaker and a crown is recommended to protect it.") },
    { key: "implant", title: s("إقرار موافقة على زراعة الأسنان", "Dental implant consent"),
      body: s("أوافق على زراعة {procedure}. أعلم أن نجاح الزرعة يعتمد على صحة العظم واللثة والعناية الفموية والتوقف عن التدخين. من المخاطر: فشل الاندماج العظمي، التهاب حول الزرعة، إصابة عصب أو جيب أنفي. قد أحتاج لتطعيم عظمي. ألتزم بالمراجعات الدورية.",
        "I consent to implant placement {procedure}. Success depends on bone and gum health, oral hygiene and not smoking. Risks include failure to integrate, peri-implantitis, and nerve or sinus injury. Bone grafting may be needed. I will attend regular reviews.") },
    { key: "whitening", title: s("إقرار موافقة على التبييض", "Whitening consent"),
      body: s("أوافق على تبييض الأسنان. أعلم أن النتيجة تختلف من شخص لآخر، وقد تحدث حساسية مؤقتة، وأن الحشوات والتيجان لا يتغير لونها. يجب تجنب الأطعمة والمشروبات الملونة 48 ساعة.",
        "I consent to tooth whitening. Results vary, temporary sensitivity may occur, and fillings and crowns do not change colour. Coloured food and drinks should be avoided for 48 hours.") },
    { key: "minor", title: s("موافقة ولي الأمر (مريض قاصر)", "Guardian consent (minor)"),
      body: s("أنا ولي أمر المريض {patient} أوافق على إجراء العلاج المقترح {procedure} بعد شرح طبيعته ومخاطره وبدائله.",
        "As guardian of {patient}, I consent to the proposed treatment {procedure} after its nature, risks and alternatives were explained.") },
  ];


  // after-care sent to the patient on WhatsApp when a session ends (by procedure code)
  const POSTOP = {
    extraction: { codes: ["EXT", "EXT-SURG", "EXT-WIS", "EXT-PRIM"], lines: [
      s("اضغط على الشاش 30 دقيقة ولا تبدله كثير.", "Bite on the gauze for 30 minutes."),
      s("لا تمضمض ولا تبصق ولا تستعمل الشفاط (المصاصة) 24 ساعة.", "No rinsing, spitting or straws for 24 hours."),
      s("لا تدخن 48 ساعة على الأقل.", "No smoking for at least 48 hours."),
      s("أكل بارد وطري اليوم، وتجنب الحار والساخن.", "Soft, cool food today; avoid hot and spicy food."),
      s("كمادات ثلج على الخد 10 دقائق كل ساعة أول يوم إذا اكو ورم.", "Ice pack on the cheek 10 minutes per hour on day one if swollen."),
      s("من باچر مضمضة بماء وملح دافي بعد الأكل.", "From tomorrow, rinse gently with warm salt water after meals."),
      s("إذا استمر النزف أو زاد الألم بعد 3 أيام راجع العيادة.", "Call us if bleeding continues or pain increases after 3 days."),
    ] },
    implant: { codes: ["IMPLANT"], lines: [
      s("كمادات ثلج 10 دقائق كل ساعة أول يوم.", "Ice pack 10 minutes every hour on day one."),
      s("التزم بالمضاد والمسكن حسب الوصفة.", "Take the antibiotic and painkiller exactly as prescribed."),
      s("لا تمضغ على جهة الزرعة ولا تلمسها باللسان.", "Don't chew on the implant side or touch it with your tongue."),
      s("لا تدخن — التدخين يضعف التحام الزرعة.", "No smoking — it weakens implant healing."),
      s("مضمضة كلورهكسيدين مرتين يومياً من اليوم الثاني.", "Chlorhexidine rinse twice daily from day two."),
      s("موعد فك الخياطة بعد 7–10 أيام.", "Stitches removal in 7–10 days."),
    ] },
    endo: { codes: ["RCT-ANT", "RCT-PRE", "RCT-MOL", "RE-RCT", "PULPOT"], lines: [
      s("لا تاكل حتى يروح مفعول البنج (ساعتين تقريباً).", "Don't eat until the numbness wears off (about 2 hours)."),
      s("تجنب المضغ القوي على السن لحد ما يكمل العلاج ويتلبس.", "Avoid hard chewing on the tooth until treatment and the crown are finished."),
      s("ألم خفيف يومين طبيعي — خذ المسكن عند الحاجة.", "Mild soreness for 2 days is normal — take a painkiller if needed."),
      s("إذا طاحت الحشوة المؤقتة أو صار ورم راجع العيادة.", "If the temporary filling falls out or you notice swelling, call us."),
    ] },
    crown: { codes: ["CROWN-ZR", "CROWN-PFM", "BRIDGE", "VENEER", "POST"], lines: [
      s("التاج/الفينير المؤقت مثبت بلاصق خفيف — تجنب العلك والأكل اللزج.", "The temporary is held lightly — avoid gum and sticky food."),
      s("استعمل الخيط بسحبه من الجانب وليس للأعلى.", "Floss by pulling the thread out sideways, not up."),
      s("إذا طاح المؤقت احتفظ بيه وراجعنا بنفس اليوم.", "If the temporary comes off, keep it and come in the same day."),
      s("حساسية خفيفة للبارد طبيعية أول أيام.", "Mild cold sensitivity for a few days is normal."),
    ] },
    filling: { codes: ["COMP-1", "COMP-2", "COMP-ANT", "GIC", "TEMP", "SEAL"], lines: [
      s("لا تاكل حتى يروح مفعول البنج حتى لا تعض خدك.", "Don't eat until the numbness wears off so you don't bite your cheek."),
      s("حساسية خفيفة أيام قليلة طبيعية.", "Mild sensitivity for a few days is normal."),
      s("إذا حسيت الحشوة عالية عند العض راجعنا نعدلها.", "If the bite feels high, come in for a quick adjustment."),
    ] },
    whitening: { codes: ["WHITEN"], lines: [
      s("48 ساعة بدون شاي، قهوة، كولا، صلصات ملونة أو تدخين.", "48 hours with no tea, coffee, cola, coloured sauces or smoking."),
      s("استعمل معجون للأسنان الحساسة إذا حسيت حساسية.", "Use a sensitive toothpaste if you feel sensitivity."),
    ] },
    scaling: { codes: ["SCALE", "GINGIV"], lines: [
      s("نزف خفيف من اللثة يوم أو يومين طبيعي.", "Slight gum bleeding for a day or two is normal."),
      s("نظف بفرشاة ناعمة مرتين يومياً واستعمل الخيط.", "Brush twice daily with a soft brush and floss."),
      s("مضمضة بماء وملح دافي.", "Rinse with warm salt water."),
    ] },
    braces: { codes: ["ORTHO-FIX"], lines: [
      s("ألم وضغط أول 3–5 أيام طبيعي.", "Pressure and soreness for the first 3–5 days is normal."),
      s("تجنب الأكل القاسي واللزج (مكسرات، علك، كراميل).", "Avoid hard and sticky food (nuts, gum, caramel)."),
      s("استعمل شمع التقويم إذا جرح السلك الخد.", "Use orthodontic wax if a wire irritates your cheek."),
      s("نظف حول البراكتات بعد كل أكلة.", "Clean around the brackets after every meal."),
    ] },
    denture: { codes: ["DENT-CD", "DENT-PD"], lines: [
      s("أول أيام راح تحس الطقم غريب — تعوّد عليه بالأكل الطري.", "The denture will feel strange at first — start with soft food."),
      s("شيله بالليل ونظفه وخليه بماي.", "Take it out at night, clean it and keep it in water."),
      s("إذا صار جرح أو ألم راجعنا للتعديل.", "Come in for an adjustment if it rubs or hurts."),
    ] },
  };
  // implant brands for the Implant Passport. paytekht: true = supplied by Paytekht (shown as "genuine, traceable")
  const IMPLANT_BRANDS = [
    { key: "dentis", name: "Dentis", paytekht: true, systems: ["SQ", "OneQ-SL", "Dentis s-Clean"] },
    { key: "mono", name: "Mono Implant", paytekht: true, systems: ["Mono", "Mono Narrow"] },
    { key: "osstem", name: "Osstem", paytekht: false, systems: ["TS III", "SS III"] },
    { key: "megagen", name: "MegaGen", paytekht: false, systems: ["AnyRidge", "AnyOne"] },
    { key: "straumann", name: "Straumann", paytekht: false, systems: ["BLT", "TL"] },
    { key: "other", name: "Other", paytekht: false, systems: [] },
  ];
  const IMPLANT_D = [3.0, 3.3, 3.5, 3.7, 4.0, 4.3, 4.5, 5.0, 5.5, 6.0];
  const IMPLANT_L = [6, 7, 8, 8.5, 10, 11.5, 12, 13, 14, 16];
  root.PTD_CATALOG = { PROCEDURES, SUPPLIES, CATEGORIES, CONDITIONS, MEDICAL, EXPENSE_CATEGORIES, RX, NOTE_TEMPLATES, CONSENTS, POSTOP, IMPLANT_BRANDS, IMPLANT_D, IMPLANT_L };
  if (typeof module !== "undefined") module.exports = root.PTD_CATALOG;
})(typeof window !== "undefined" ? window : globalThis);
