#

---


---



## P32 — التحليلات والمراقبة والـconversion بأدلة فعلية

**التبعيات:** P19 P27 P28 P30. **معايير الإغلاق:** SEO-01 SEO-04 IN-05 QA-04. **الموانع المرتبطة:** F07 F12.

**الملفات المستهدفة:**
- `src/scripts/measurement.ts`
- `src/scripts/monitoring.ts`
- `src/pages/api/measurement-status.ts`
- `src/pages/api/observability.ts`
- `src/layouts/BaseLayout.astro`
- `src/server/kernel/events.mjs`
- `src/server/agents/runtime.mjs (من P03)`
- `render.yaml`

**أوامر العمل:**

نفّذ قياس GA4/GSC على الخاصية المعتمدة، tag مرة واحدة، consent وduplicate page_view وhostname isolation؛ استبعد localhost والمرشح من إنتاج القياس. اربط Sentry/PostHog release/environment/correlation وأحداث trial/activation/export/request-access مع payload allowlist خال من PII والنصوص والأسرار. لا تفعّل autocapture/session replay تلقائيًا. أضف metrics لوكلاء AI: duration/steps/tokens/budget/errors/cancel دون محتوى. أرسل synthetic events إلى test environment بعد إذنها، تحقق من الاستلام فعليًا وalert routing. قارن فترات GA4/GSC متساوية منفصلة المقامات.

**معيار التسليم:**

أحداث مستلمة ومربوطة بـSHA/بيئة، لا PII، no duplicate events، trace/alert مثبت، dashboard conversion وusage بأرقام فعلية لا دخل أو ترتيب متوقع.

---

## P33 — حزم النشر المؤسسي والتشغيل المستقل والتسليم للعميل

**التبعيات:** P19 P22 P27 P28. **معايير الإغلاق:** KE-04 PJ-04 IN-05 SE-04. **الموانع المرتبطة:** F05 F08 F12.

**الملفات المستهدفة:**
- `render.yaml`
- `package.json`
- `scripts/server.mjs`
- `.env.example`
- `src/server/kernel/env.mjs`
- `src/server/kernel/access.mjs`
- `docs/ (دليل تشغيل وترخيص جديد عند الحاجة)`

**أوامر العمل:**

نفّذ حزمة تشغيل مستقلة للمنتجات وKernel ضمن النمط المعتمد SaaS/On-Prem أو isolated customer environment إن كان ضمن وعد الإطلاق. أضف config validation وinstaller/release manifest ودليل upgrade/rollback/export/exit. افصل provider adapter عن Groq-specific assumptions؛ تشغيل معزول لا يعني air-gap عند وجود اتصال خارجي. لا تضف مزودًا أو منصة مدفوعة بلا إذن؛ اترك النمط غير المعتمد خارج العرض التجاري صراحة. اختبر تثبيت/تشغيل/ترقية حزمة محلية اصطناعية باستخدام نفس source وlockfile، no shared customer data.

**معيار التسليم:**

install/start/ready/upgrade/rollback مثبتة للنمط الموعود، دليل متطلبات الاستضافة والمفاتيح والإقامة والترخيص والدعم؛ لا ادعاء air-gap أو SLA بلا إثبات.

---

## P13 — جودة المصدر والمسارات وSEO وObservability

**التبعيات:** P01 P10 P11 P12 P29 P30 P31 P32. **معايير الإغلاق:** QA-01 QA-02 QA-03 QA-04 QA-05 QA-06 SEO-01 SEO-02 SEO-03 SEO-04 SEO-05 SEO-06 SEO-07.

**الملفات المستهدفة من شجرة المصدر:**
- `.github/workflows/accessibility-performance.yml`
- `package.json`
- `package-lock.json`
- `scripts/seo-build.mjs`
- `scripts/audit-sitemap-contract.mjs`
- `redirects.json`
- `sitemap.xml`
- `src/layouts/BaseLayout.astro`
- `src/middleware.ts`
- `src/scripts/measurement.ts`
- `src/scripts/monitoring.ts`
- `src/data/structured-data.ts`
- `src/pages/api/measurement-status.ts`
- `src/pages/api/observability.ts`
- `tests/accessibility-performance-smoke.mjs`
- `tests/seo*.mjs`

**حدود التنفيذ:** نفّذ أساس هذه المهمة؛ أكمل التحقق والتعديلات المتخصصة في P29, P30, P31, P32. لا تعِد تنفيذ إصلاح أو اختبار ثبت على نفس النسخة والبيئة.

**أوامر العمل:**

استرجع سجل CI الفاشل الفعلي وحدد السبب ولا تخمّنه؛ أصلح source/workflow/lockfile على أساس السبب، شغّل build/typecheck/scripts الموجودة في package.json وsuite الأمن/المتصفح/الأداء على SHA النهائي. تحقق من advisories مع remediation لا تحديثات عمياء. 159 redirect rules مثبتة على Node؛ 327 discovered GET: 75 200 و252 404 على القديم؛ صنّف كل 404 عبر قيمة GSC/backlinks/intended retire (لا تحويل جماعي للرئيسية). أصلح التحويلات والـcanonical/sitemap/indexability/soft404/link graph وبنية المقالات، وأزل duplicate routes/styles فقط بعد إثبات أنها غير مستخدمة. راجع GSC sitemap error وإشارات GA4 من بيئة الإنتاج فقط، Sentry/PostHog/PII/consent وأحداث تحويل لا محتوى محادثة. لا تزور نتائج Lighthouse أو بيانات ترتيب. نفّذ حملًا محدودًا مع bounded cost/failure/cancellation وقارن same-SHA CI evidence؛ route inventory 107 ملفات/108 عمليات سابقًا وليس مقامًا ثابتًا بعد التعديل.

**معيار التسليم:**
- `QA-01` — آخر CI accessibility/performance اجتاز → دليل PASS_VERIFIED في البيئة المطلوبة.
- `QA-02` — cause مثبت من سجل CI → دليل PASS_VERIFIED في البيئة المطلوبة.
- `QA-03` — dependency advisory/lockfile وbuild/check على مرشح → دليل PASS_VERIFIED في البيئة المطلوبة.
- `QA-04` — load/cost/fault/recovery للحلقات agentic وإلغاء الطلبات → دليل PASS_VERIFIED في البيئة المطلوبة.
- `QA-05` — CI accessibility/performance لنفس SHA ناجح → دليل PASS_VERIFIED في البيئة المطلوبة.
- `QA-06` — نتائج suite محلية/متصفح على نفس SHA مثبتة → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SEO-01` — GA4/GSC استرجاع فترة مكتملة → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SEO-02` — sitemap بلا أخطاء مسجلة → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SEO-03` — canonical/redirect/link/visual crawl كامل → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SEO-04` — Sentry/PostHog trace وPII minimization وconversion → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SEO-05` — جميع 67 صفحات sitemap الحالية HTTP200 بمحتوى → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SEO-06` — التحويلات المعلنة /sitemap.xml و/solutions/ai-firewall/ تعمل → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SEO-07` — كل 159 redirect aliases و327 URL discovered مفحوصة مع graph كامل → دليل PASS_VERIFIED في البيئة المطلوبة.

---

## P14 — الأمان المؤسسي والجاهزية والاستعادة

**التبعيات:** P01 P02 P03 P04 P10 P11 P13 P26 P27 P28 P29 P33. **معايير الإغلاق:** SE-01 SE-03 SE-04 SE-05 SE-06 IN-04 IN-05.

**الملفات المستهدفة من شجرة المصدر:**
- `src/middleware.ts`
- `src/server/kernel/auth.mjs`
- `src/server/kernel/db.mjs`
- `src/server/kernel/access.mjs`
- `src/server/api/boundary.mjs`
- `src/server/ai/groq-gateway.mjs`
- `src/pages/api/security/csp-report.ts`
- `render.yaml`
- `.github/workflows/accessibility-performance.yml`
- `SECURITY-SECURE-CHAT.md`
- `tests/secure-chat-security.e2e.mjs`

**حدود التنفيذ:** نفّذ أساس هذه المهمة؛ أكمل التحقق والتعديلات المتخصصة في P26, P27, P28, P29. لا تعِد تنفيذ إصلاح أو اختبار ثبت على نفس النسخة والبيئة.

**أوامر العمل:**

أغلق security gates: Origin/CSRF/session fixation/SSRF/tool injection/XSS/cross-tenant/deny-on-evidence-failure؛ مراجعة grants/role/policy، no client secret/PII في logs، no-store للمسارات الخاصة وCSP. حدّث الوثائق وتكوين secret manager بأسماء فقط؛ دوّر الاعتماد السابق عند مالكه إذا تعرّض دون عرضه. فعّل قواعد main المطلوبة وrequired checks بعد إذن مالك GitHub (لا تعطّل حماية لتجاوز CI). اختبر backup/restore في بيئة جديدة، RTO/RPO موثقة وخطة incident/kill switch وrollback وversioned signed artifact. احسم إقامة البيانات السعودية أو استثناء مصرح؛ Ohio اصطناعي فقط لا دليل قبول production. راجع اتفاقيات مزود Groq/عدم التدريب/احتفاظ/حذف قبل أي بيانات حقيقية. وثّق negative tests وrestore receipt؛ كل critical gate 100%، بلا استثناءات صامتة.

**معيار التسليم:**
- `SE-01` — منع مفتاح provider العام في resolver المصدر → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SE-03` — tool allowlist + injection وSSRF وdata egress checks فعليًا → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SE-04` — موافقة الإقامة وعدم التدريب والاحتفاظ والحذف → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SE-05` — حجب التنفيذ عند فشل السياسة/الدليل ومنع تسريب الذاكرة → دليل PASS_VERIFIED في البيئة المطلوبة.
- `SE-06` — حماية main فعالة وتمنع bypass لبوابات الإطلاق → دليل PASS_VERIFIED في البيئة المطلوبة.
- `IN-04` — حماية الفروع وفق الإعداد المرصود → دليل PASS_VERIFIED في البيئة المطلوبة.
- `IN-05` — restore/rollback وsecrets presence وprivate caching verified → دليل PASS_VERIFIED في البيئة المطلوبة.

---

## P34 — بوابات القبول المستقلة وحساب النسب قبل النشر

**التبعيات:** P16 P17 P18 P19 P20 P21 P22 P23 P24 P25 P26 P27 P28 P29 P30 P31 P32 P33 P14. **معايير الإغلاق:** ALL83. **الموانع المرتبطة:** F01–F16.

**الملفات المستهدفة:**
- `scripts/audit-runtime-posture.mjs`
- `scripts/audit-sitemap-contract.mjs`
- `scripts/smoke-healthz.mjs`
- `tests/ (التحقق المتأثر وrelease gate)`
- `REQUIREMENTS-CLOSURE-OVERLAY.csv (دليل خارجي)`
- `EXECUTION-REQUIREMENT-MAP.csv (دليل خارجي)`

**أوامر العمل:**

اجمع أدلة كل مهمة من نفس SHA؛ ثبّت المقام الجديد المكتشف قبل الحساب مع حفظ 83 معيارًا الأصلية ودرجاتها، ومعايير جديدة منفصلة لا double-count. أعد الاختبار للـ64 غير المجتازة ولكل شرط تأثر بالتعديل، وحقق الموانع F01–F16 والفجوات التشغيلية المكتشفة. احسب independently المصدر/local/isolated/staging/live وكل منتج وAPI/Integration/UX وcritical controls. راجع دورتي Idea Destroyer وتبعيات التنفيذ، اكشف أي pass بلا proof وأعد فتحه، وافصل production-only checks المعلقة على cutover عن الإخفاقات الحقيقية: لا تشترط دليل post-cutover قبل السماح بـcutover. جهّز قائمة preflight gates وpost-cutover smoke وrollback triggers للمهمة P15.

**معيار التسليم:**

100% للمتطلبات المنطبقة القابلة للقياس في المرشح، 100% security critical وzero P0؛ كل production-only شرط موسوم pending-post-deploy لا PASS؛ scorecard قابل لإعادة الحساب، decision لكل نطاق، authorization مطلوب مستقلًا. لا تنشر في هذه المهمة.

---

## P15 — إغلاق النسب وإطلاق المشروع والنشر المحكوم

**التبعيات:** P01–P14 وP16–P34؛ P34 بوابة preflight إلزامية. **معايير الإغلاق:** جميع الـ83 وأي معيار جديد معتمد.

**الملفات المستهدفة من شجرة المصدر:**
- `render.yaml`
- `redirects.json`
- `scripts/build-version.mjs`
- `scripts/smoke-healthz.mjs`
- `scripts/audit-runtime-posture.mjs`
- `scripts/audit-sitemap-contract.mjs`
- `.github/workflows/accessibility-performance.yml`

**أوامر العمل:**

استلم نتائج تدقيق P34 المستقل على HEAD النهائي وأعد تحقق أي تغيير لاحق: استورد REQUIREMENTS-TRACKER.csv وEXECUTION-REQUIREMENT-MAP.csv، أعد جرد المتطلبات الجديدة قبل القياس، لا تحذف FAIL/BLOCKED ولا تغير المقام لتجميل الدرجة؛ تحقق من كل شرط في البيئة المطلوبة. اكتب خارج ملفات التطبيق تقرير scorecard بصفوف PASS_VERIFIED/FAIL_VERIFIED/NOT_VERIFIED/BLOCKED وSHA/UTC/evidence وenvironment، احسب الأوزان حسب 15 محورًا، raw numerator/denominator/evidence coverage، كل منتج/Backend/API/Integration/Design/Trial/Production منفصل. ارفع كل محور/منتج إلى 100% من المتطلبات المستهدفة، 100% critical وzero P0؛ 80% بوابة حد أدنى سابقة وليست بديلًا عن استكمال الوعود؛ أي residual يظل معلنًا ولا نشر مؤثر عليه. نفّذ Idea Destroyer دورتين وإعادة التحقق، لا تقبل self-reported نجاحات.
عند اجتياز preflight وموافقة المالك، نفّذ sequence النشر؛ أجّل فقط شروط القياس الحي التي يستحيل قياسها قبل cutover إلى smoke gate بعده، ولا تفتح Live AI أو commercial قبل إغلاقها. بتفويض مالك الإنتاج المحدد: backup+restore rehearsal وموافقة residency/model/budget، تطبيق delta ledger على Staging ثم production وفق خطة P02، تجهيز Node service بالإعدادات والأسرار المعتمدة، نشر SHA النهائي، فحص readiness وAuth وnegative tenant tests، verified 159 redirects والـSitemap والرحلة العامة، cutover Cloudflare إلى Node مع static origin محفوظ وTTL/rollback؛ تحقق من HTTPS وcanonical وreadyz وall live promises وسجل CI وobservability. افتح flags تدريجيًا وفق gates (public synthetic ثم live AI/trial/commercial). إن فشل أي critical check أعد origin/feature flags للنسخة السابقة، ولا تنفذ rollback DB مدمرًا؛ احتفظ بالدليل. لا تنقل DNS ولا تعدل بيانات الإنتاج دون إذن نشر صريح منفصل؛ الهدف نشر فعلي عند تحقق الشروط وليس توصية نشر فقط.

**معيار التسليم:**
- كل معيار مرتبط بدليل مباشر؛ سجل النشر الفعلي أو سبب حجبه، وقرار GO/NO-GO لكل نطاق.

---

