# برومبتات تنفيذ مقترحة بعد R7

> هذه نصوص تسليم فقط. لا تنفذ داخل تدقيق R7. كل تغيير يتطلب تفويضًا مستقلًا؛ لا commit/push/deploy أو تعديل Production/DB دون موافقة صريحة.

## P0-01 — مطابقة نشر backend
**الهدف:** حسم سبب اختلاف SHA بين مصدر R7 (`cc75f568…`) وخدمة Node (`5387cdf…`).  
**الأدلة:** E-001/E-002؛ الموقع static منفصل والـNode readiness ناجح على origin القديم والبوابة DISABLED.  
**النطاق:** راجع `render.yaml`, `package.json`, scripts/server, health/readiness handlers وإعدادات الخدمة read-only أولًا.  
**التنفيذ:** وثّق الخدمة المقصودة، artifact SHA، مسارات API والدومين، plan rollback، ثم اطلب موافقة نشر مستقلة إن لزم.  
**الأمن:** لا تغيّر DNS، Render settings أو env/secrets ضمن المهمة دون تفويض.  
**القبول:** SHA موحد ومتوافق مع release manifest؛ health/readiness عبر النطاق المقصود؛ smoke API غير مغير؛ rollback مثبت.  
**التراجع:** استعادة artifact السابق بعد موافقة مالك التشغيل. لا تحذف deploys.

## P0-02 — تعيين Neon/RLS
**الهدف:** إثبات أي مشروع/فرع هو Staging/Production لـAIGAS دون قراءة صفوف العملاء.  
**الأدلة:** E-008؛ qc-staging مؤرشف والمشروع الجاهز ذو QC schema غير مربوط.  
**النطاق:** migration inventory، roles/grants/policies، `src/server/kernel/db.mjs`, deployment mapping.  
**التنفيذ:** اطلب mapping معتمد؛ نفذ catalog-only verification ثم two-tenant synthetic negative tests على بيئة تجريبية مفوضة.  
**القبول:** migration head واضح، RLS/role proven، اختبار cross-tenant يفشل fail-closed؛ لا ترحيل إنتاج في المهمة.  
**التراجع:** لا DB write؛ إن ظهرت حاجة تغيير schema تُفصل كمهمة بموافقة مستقلة.

## P0-03 — اعتماد AI provider/model
**الهدف:** إنشاء سجل اعتماد حقيقي قبل أي inference حي.  
**الأدلة:** E-007/E-014؛ registry فارغ وR7 لم يجر inference.  
**النطاق:** `src/server/secure-chat/models.mjs`, provider adapters, `src/server/kernel/env.mjs`, `.env.example` (مراجعة فقط قبل أي تعديل).  
**التنفيذ:** اعتماد مالك، region/residency/retention/no-training، credentials آمنة، budget cap، وtests لكل agent؛ ابدأ بـmocks ثم بيئة تجريبية مصرح بها.  
**القبول:** رفض قبل الاستدعاء عند policy deny، call receipt/cost/latency، timeout/cancel، لا secrets في logs، وعدم وجود fallback غير معتمد.  
**التراجع:** إيقاف enrollment وحذف credential من vault وفق سياسة الجهة، لا من سجل Git.

## P0-04 — إغلاق دورة تجربة المؤسسة
**الهدف:** جعل حالة trial وإتاحتها متوافقتين مع lifecycle فعلي.  
**الأدلة:** E-010 `available=false` ورسائل الصفحة.  
**النطاق:** auth/session, trial availability, quota, activation/cancel/expire routes, audit ledger.  
**التنفيذ:** isolated HTTP E2E ثم staging بعد اعتماد البيئة، دون auto-charge ودون بيانات حقيقة.  
**القبول:** eligibility/auth/quota atomicity/idempotency/expiry/revoke/cancel/status/receipt/no charge.  
**التراجع:** feature flag مغلق وإعادة الحالة غير المتاحة؛ لا تفعيل live في المهمة.

## P0-05 — شروط تجارية ودعم
**الهدف:** إزالة تضارب الوعود قبل البيع.  
**الأدلة:** E-010 السعر/الترخيص/SLA غير معتمدة.  
**النطاق:** pricing, request-access, contact, product terms, privacy/support.  
**التنفيذ:** مالك المنتج/الشؤون القانونية يعتمد السعر والرخصة والدعم والإقامة والـSLA؛ اختبار الإيصال في test inbox.  
**القبول:** إصدارات وشروط منشورة بعد موافقة؛ قنوات استقبال ومتابعة مثبتة؛ لا promises غير مسندة.  
**التراجع:** إخفاء CTA التجاري أو إعادة بيان الحالة غير المعتمدة.

## P1-06 — مطابقة OpenAPI إلى handlers
**الهدف:** إثبات ربط 90 عملية/71 مسارًا إلى التنفيذ والعقود والصلاحيات.  
**الأدلة:** E-005.  
**النطاق:** route registry, handler bindings, request/response schemas, OpenAPI generation.  
**القبول:** mapping آلي لكل operation؛ حالات auth/validation/error/HEAD؛ read-only HTTP smoke؛ الكتابات على fixtures معزولة فقط.  
**التراجع:** لا تغيير للعقد دون versioning واختبارات مستهلك.

## P1-07 — الاختبار المعلن والبيئة المدعومة
**الهدف:** إعادة الاختبارات على Node 22.23.5 المعلن وإغلاق الاختبارات المؤجلة بأمان.  
**الأدلة:** E-004/E-006.  
**النطاق:** نسخة معزولة، CI tests, browser/integration tests.  
**القبول:** سجل منفصل لكل suite، صفر تخطي غير مبرر، توضيح EPERM إن استمر، full test denominator موثق. لا تعطيل للاختبارات ولا تشغيل load على production.  
**التراجع:** لا تعديل للإنتاج؛ rollback محلي للملفات فقط وفق مهمة إصلاح مستقلة.

## P1-08 — قياس وتحليلات معزولة
**الهدف:** إثبات GA4 receipt/consent/PII من دون تلويث بيانات الإنتاج.  
**الأدلة:** E-003/E-012.  
**النطاق:** Worker route, loader, consent, event schema, test property.  
**القبول:** event مستلم في property تجريبية، عدم تكرار، عدم إرسال PII، attribution للـSHA والبيئة. لا test event إلى Production.  
**التراجع:** تعطيل event في test property؛ لا تغيير Worker حي دون إذن.

## P1-09 — اختبار MagicPath والإتاحة
**الهدف:** قياس سلوك 12 قسمًا وليس استنتاجه من وصف سابق.  
**الأدلة:** E-011.  
**النطاق:** نسخة المرجع الحالية، التطبيق، RTL/mobile/keyboard/AT، screenshot registry.  
**القبول:** لكل شاشة input/action/expected/actual، screenshots، viewport، WCAG tests المنطبقة، fidelity metrics ذات denominator معلن. لا نسخ أخطاء مرجع.  
**التراجع:** لا تغيير مرجعي؛ أي إصلاح التطبيق بمهمة منفصلة.

## P1-10 — خريطة الأمان والامتثال
**الهدف:** فصل الضوابط التقنية عن التزامات المؤسسة والاعتماد.  
**الأدلة:** E-013.  
**النطاق:** PDPL applicability، NCA scopes، SDAIA، ISO/IEC 42001، NIST AI RMF، retention/deletion/residency.  
**القبول:** legal applicability owner-approved، evidence & gaps, no certification claim without certificate. لا ترسل بيانات سرية لأدوات عامة.  
**التراجع:** تحديث الادعاءات العامة لإزالة أي عبارة لا يدعمها دليل.

## P1-11 — خريطة رحلة API إلى Ledger
**الهدف:** تتبع request→auth→tenant→policy→agent/tool→provider→DB→evidence.  
**الأدلة:** E-005/E-007/E-008.  
**القبول:** correlation ID موحد، منع provider call في deny/pending/reject، تغيّر الطلب يبطل approval، fail-closed عند فشل ledger؛ اختبارات اصطناعية مرفقة.  
**التراجع:** تعطيل التكامل feature flag والعودة إلى synthetic-only.

## P2-12 — SEO/URL completeness
**الهدف:** تحديد مقام مؤهل قابل للتدقيق بين sitemap وcrawl والروابط الداخلية والredirects.  
**الأدلة:** E-009/E-012.  
**النطاق:** sitemap, canonical, redirects, crawl, GSC إذا توفر.  
**القبول:** سجل كل URL مكتشف وسبب inclusion/exclusion، HTTP/canonical/robots/internal links؛ فهرسة Google منفصلة عن التقنية. لا ضمان ترتيب.
