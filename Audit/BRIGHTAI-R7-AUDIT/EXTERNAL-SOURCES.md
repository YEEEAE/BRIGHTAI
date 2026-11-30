# سجل أدلة خارجية — R7

وقت الالتقاط: 2026-11-30 (Asia/Riyadh). هذه ملاحظات مصدرية أولية وليست استنتاج التدقيق النهائي.

## النشر والمصدر
- GitHub العام: https://github.com/YEEEAE/BRIGHTAI — default branch `main`؛ صفحة commits تعرض HEAD `cc75f568d4b27cd8d7c85e76e79fb69301f3fac6` بتاريخ 2026-11-30.
- Render service inventory في workspace `tea-d7m59qbeo5us73ekdu80`: خدمة static `BRIGHTAI` (`srv-d7m5bcjbc2fs73826v20`) على `main`، build `npm ci && npm run build`، publish `dist/client`، نشر حي على SHA `cc75f568d4b27cd8d7c85e76e79fb69301f3fac6`؛ وweb service `brightai-r51-audit` (`srv-dc400fk9v7es73df3cc0`) على `main`، نشر حي على SHA `5387cdf6282cc3775f73ade30c82f199967d9409` بتاريخ 2026-11-26.
- الصفحة الرئيسية الحية: https://brightai.live/ نص الصفحة يصف AIGAS كتصور / Blueprint، ويصرح بأن الإتاحة التشغيلية للمنتجات غير متحققة حاليًا.
- مختبر الحوكمة الحي: https://brightai.live/demo/governance/ يصف جلسة اصطناعية في المتصفح؛ يصرح بأن لا طلبات لمزود خارجي، ولا استدعاء لـ`/app/api/*` من المحاكاة، وأن السياسات synthetic وغير معتمدة، وسجل Ledger محلي غير موقّع.
- Firecrawl GET/read-only: `https://brightai.live/app/api/kernel/health` أعاد 404 HTML؛ `https://brightai.live/healthz/` و`https://brightai.live/readyz/` أعادا 404 HTML (ليس JSON health/readiness).
- Sitemap index: https://brightai.live/sitemap-index.xml يشير إلى `https://brightai.live/sitemap-0.xml`.
- Firecrawl map سجّل قائمة كبيرة من الصفحات العامة بما فيها `/demo/developer-workbench`, `/demo/governance`, `/products/*`, `/docs/*`, `/knowledge/*`, `/blog/*`, `/answer/*` وغيرها؛ التغطية عبر sitemap-0 تُستكمل في URL register.
- MagicPath URL: https://designs.magicpath.ai/v1/smartly-home-5770 أعاد صفحة غلاف فقط؛ MagicPath MCP فشل لأن حد الـAPI الخارجي وصل 50/50، لذا لا يمكن مراجعة component/revision أو مقارنة تفاعلية.

## بيانات الخدمات
- Neon organizations list أظهر مشاريع `qc-staging` (`super-dream-61259417`) و`wispy-hat-00021838`; كلاهما PostgreSQL 18 في `aws-us-east-2`, خطط free_v3, `effective_project_permission: ADMIN`؛ اسم الأول واضح أنه staging، والثاني اسمه آلي وغير محسوم البيئة. إعدادا المشروعين أظهرا allowed_ips فارغًا و`block_public_connections: false` و`hipaa: false`، وهذه ليست وحدها إثبات ضعف/امتثال. لم تتم قراءة بيانات مستخدمين. يلزم تحديد الفروع ومخطط الجداول فقط.

## مرجعيات تنظيمية أولية
- SDAIA regulations: https://sdaia.gov.sa/en/SDAIA/about/Pages/RegulationsAndPolicies.aspx (بوابة رسمية؛ يلزم استخراج النصوص الرسمية التفصيلية قبل تقرير نطاق الإلزام).
- PDPL - هيئة الخبراء بمجلس الوزراء: https://laws.boe.gov.sa/boelaws/laws/lawdetails/b7cfae89-828e-4994-b167-adaa00e37188/1
- SDAIA Implementing Regulation PDF: https://sdaia.gov.sa/en/SDAIA/about/Documents/ImplementingRegulation.pdf
- NCA ECC-2:2024 الرسمية: https://nca.gov.sa/en/regulatory-documents/controls-list/ecc/ وملف الضوابط: https://cdn.nca.gov.sa/api/files/public/upload/86e09090-44e4-481f-bc28-355673607654_ECC--2024-EN.pdf
- NIST AI RMF: https://www.nist.gov/itl/ai-risk-management-framework — النص يصرح أن AI RMF 1.0 intended for voluntary use، وأنه قيد المراجعة، مع GenAI profile الصادر 2024-07-26 ومفهوم بنية تحتية حرجة 2026-04-07.
- ISO/IEC 42001:2023: https://www.iso.org/standard/81230.html — إصدار دولي منشور 2023-12، متطلبات نظام إدارة للذكاء الاصطناعي؛ لا يثبت مجرد التقييم التقني حصول أي جهة على شهادة.


## نتائج متابعة Phase A (2026-11-30)
- Neon `qc-staging` project `super-dream-61259417`: الفرع الوحيد `staging`، الحالة `archived` (تغيّرت 2026-11-26 23:13 UTC)؛ لم يُشغّل اتصال قواعد بيانات.
- Neon project `wispy-hat-00021838`: الفرع الافتراضي `production` بحالة `ready`، PostgreSQL 18، `protected=false`، `allowed_ips=[]`، `block_public_connections=false`, `hipaa=false`. `describe_branch` كشف قاعدة `neondb` مع schemas `auth`, `neon_auth`, `public`, `qc`؛ عددًا كبيرًا من جداول QC (مثل NCR, CAPA, inspections, equipment, tasks, UAT) وليس دليلًا على أن قاعدة AIGAS المقصودة أو matching migrations. استعلام الكتالوج كان read-only ولم يجلب صفوف أعمال. اسم المشروع مجهول تلقائي ولا يثبت ownership relation أو environment mapping.
- Ahrefs `subscription-info-limits-and-usage`: Free, API key usage 0, workspace units limit/usage 0, API-key monthly quota 200,000, reset 2026-12-18؛ لم تجر أدوات مدفوعة. أداة Domain Rating المجانية أعادت `brightai.live/ = 0.0`، وتوضح سياسة المصدر أن هذا مؤشر backlink score لوغاريتمي، وليس Google position/traffic/indexation.
- Firecrawl sitemap scrape: `https://brightai.live/sitemap-0.xml` أعاد `statusCode 200` مع نحو 60 URL في خريطة الموقع التي شملتها النتيجة؛ تتضمن صفحات about/docs/knowledge/products/resources/solutions/terms/trust، ولا يعني ورودها أنها مفهرسة. Firecrawl Map الخاص بالموقع أعاد أكثر من 200 URL أخرى متنوعة (بما فيها /demo, /blog, /answer, /kernel/*, /lp/*, /tools/*)؛ المخرجات المتاحة غير مثبتة على أنها كل الروابط، ولا تسجل Google indexing.
- Ollama local read-only CLI و`GET http://127.0.0.1:11434/v1/models` تعذرا بسبب قيد بيئة التنفيذ `operation not permitted` / connection refused، لا بسبب خطأ ثابت في التطبيق. لا دليل متاح هنا على وجود qwen3.5:4b أو inference محلي.
- build مُجرّب في نسخة معزولة `/tmp/BRIGHTAI-R7-ISOLATED` (نسخة موضعية من HEAD، استبعاد أسرار `.env*`، ربط `node_modules` الموجود) وأنتج Astro SSR output و67 صفحة عامة و`dist/client/sitemap-index.xml`، وSEO coverage plugin طبع `PASS: 67 public pages in sitemap and llms.txt; HTML aliases covered`. تعذر تصنيف كامل تنفيذ الأمر بسبب حظر بيئة التشغيل لتوليد سجل npm خارج مساحة العمل؛ أعد التشغيل مع cache مؤقت فظهرت مخرجات build مكتملة.
- SEO regression المجموعة المحددة: 13 assertion ناجح، و3 اختبارات Node server أُلغيت بسبب `listen EPERM 127.0.0.1` في البيئة. هذا `BLOCKED` بسبب قيود bind، وليس فشل منتج مثبتًا.
- مراجعات منتجات ساكنة (داخل المصدر على SHA الحالي) بدأت: Firewall/Risk Engine/Human Gate تصنيف الوكلاء للمنتجات الثلاثة `NOT_VERIFIED` بسبب غياب تشغيل مؤكد؛ أكواد تتضمن حواجز واعتمادات من مصدرها، لكن Firewall provider registry فارغ؛ Risk Engine يعلن المنهج مسودة غير معايرة وبلا اعتماد تنظيمي؛ Human Gate يوثق قرارًا/منحة داخل معاملة لكن إجراء Firewall الخارجي موقوف عند عدم تهيئة الموفر. المصدر: نتائج workflow `a18cde0ac290_a0..a2`, مخرجات كاملة غير مادية في جلسة الوكيل؛ لا تعميم للسلوك الحي.
- MagicPath: MCP متصل اسميًا لكن سقف خارجي 50/50؛ رابط المرجع https://designs.magicpath.ai/v1/smartly-home-5770 أعاد غلافًا، لا شاشة تفاعلية؛ visual/function parity `NOT_VERIFIED`.
- Cloudflare: محاولة استعلام OpenAPI عبر MCP أخفقت (تعبير البحث/صياغة الأداة)، و`whoami` كشف حساب مستخدم فقط؛ لم تُقرأ zone/DNS/worker ولا يوجد دليل DNS/Worker من Cloudflare API حتى الآن.
- ملاحظة حساسية: واجهة Neon أظهرت metadata شخصية (owner email/name) خارج نطاق التقرير؛ لا تُدرج البريد أو اسم الشخص أو الروابط الداخلية/IDs الحساسة في مخرجات التسليم.


## أدلة إضافية جُمعت 2026-11-30
- Cloudflare API read-only: `brightai.live` Zone واحدة ظاهرة وحالتها `active`, `paused=false`; يوجد CNAME proxied لكل من apex وwww إلى هدف Render (القيم الهدفية لا تُسرد)، ويوجد سجل TXT. توجد مسارات Worker `brightai.live/*` و`www.brightai.live/*` إلى `brightai-ga4-edge`. لا تُثبت هذه البيانات وحدها استقبال أحداث GA4 أو اكتمال التغطية.
- منشأ Render `https://brightai-r51-audit.onrender.com/healthz/` أعاد JSON `status=ok`, version `2.0.0`, commit `5387cdf6282cc3775f73ade30c82f199967d9409`. `/readyz/` أعاد `status=ready`, dependencies DB/AUTH `READY`, auth probe `ACTIVE`, portal `DISABLED`، وأكد أن artifact/deploy commit هو SHA الأقدم ذاته؛ node `v22.23.5`. صحة الخدمة صحيحة كدليل حالة لحظة الالتقاط، وليست إثبات قبول الوظائف الستة.
- من منشأ Render نفسه، `GET /api/trial-availability/` أعاد `{"available":false}`. محاولة قراءة `/app/api/kernel/` و`/app/api/kernel/health` عبر أداة الاستخراج لم تُرجع Markdown، لذلك استجابة المسارين `NOT_VERIFIED` لا `404`.
- من النطاق العام: `/healthz/` و`/readyz/` أعادا 404 سابقًا على static apex؛ لا دليل أن API أصل Node مربوط على النطاق العام.
- الصفحة الحية `/products/` تميز DEMO الاصطناعي عن تجربة المؤسسة/الإنتاج، وتقول إن الروابط لا تعني خدمات متصلة. `/products/secure-chat/` تصف المحاكي بلا اتصال نموذج. `/pricing/` تصرح بعدم وجود سعر/ترخيص/SLA معتمد، وأن تجربة 48 ساعة غير مفعّلة. هذه رسائل تشغيلية رسمية على الصفحات الحية.
- `robots.txt` يسمح بالزحف (`Allow: /`) ويشير إلى `sitemap-index.xml`؛ لا يثبت ذلك Google indexing.
- `sitemap-0.xml` الذي فُحص نصيًا يحوي 61 رابط URL (يشمل الرئيسية، authors، compliance, contact, docs, kernel, knowledge, pillars, products, resources, services, solutions, terms وtrust). 61 هو count لهذه الخريطة فقط وليس كامل اكتشاف الروابط ولا عدد المفهرس. الصفحة الرئيسية والمنتجات والمختبر وملفا robots/sitemap نجحت قراءتها عبر Firecrawl، لكن لا جرد HTTP كامل لكل 61 عنوان.
- Ahrefs GSC history tool أعاد `Insufficient plan`؛ لا بيانات Search Console. لم تُجرِ أدوات مدفوعة؛ Domain Rating متاح ومذكور أعلاه، لكنه لا يمثل أداء البحث أو الزيارات.
- مجموعة وحدات معزولة بُنيت على نسخة `/tmp/BRIGHTAI-R7-ISOLATED`، وشملت `firewall`, `risk-engine`, `human-gate`, `ledger`, `agent-runtime`, `agent-memory`, `agent-durable-outbox`, `groq-gateway`, `ollama-adapter`: Node test runner سجل `90 tests, 90 pass, 0 fail, 0 cancelled, 0 skipped`. هذه أدلة LOCAL على الملفات كما وُجدت في HEAD، لا على قاعدة بيانات منشورة أو مزود AI أو Staging/LIVE. الاختبارات تعمل ببدائل اصطناعية، ولم يُجر inference خارجي.
- فحص Git جديد: `## main...origin/main` ولا ملفات معدّلة مطبوعة؛ HEAD ظل `cc75f568d4b27cd8d7c85e76e79fb69301f3fac6`. أمر `git ls-files` أبلغ `fsmonitor_ipc__send_query: unspecified error` لكنه طبع 6,082؛ لذلك اعتمد العدد على الناتج المتبوع، مع التنبيه أن الملفات المتعقبة الأساسية لا ينبغي استنتاج اكتمال inventory منها. `git status` بدون تعديلات ظاهرة.
