# R12.8.2-G — PRODUCT DESIGN & UX EXCELLENCE
## G-D07 — تنفيذ جزئي محلي (2026-12-20)

- خط الأساس: `365a6c3768a11e1d045b4b997b5fefa0dd99b795`؛ مرجع التصميم `stitch_bright_ai_design_system/secure_chat_4_4/code.html`.
- أضيف عرض حدود السلطة في الردود ذات التوصيات أو الإجراءات أو طلب المراجعة: الاستشارة لا تنشئ طلبًا، والمرجع وحالة المراجعة يُعرضان من الاستجابة فقط، ودليل الرد ليس دليل تنفيذ. الانتقال إلى Human Gate يستخدم `#human-gate` الموجود سابقًا.
- استكشاف التوصيات يفتح فاحص السياق المشترك مرتبطًا بالرسالة والمحادثة، ويعرض غياب المورد ومعاينة أثر السجل؛ مراجع الاستجابة لا تُقدَّم كدليل تنفيذ. هذا العرض مصدرًا ولم تُجرَ له معاينة.
- `CAPABILITY_ACTIONS` فارغة لـ E-SC-01–07؛ لا إجراء تشغيلي مسموح من Secure Chat، و`human-gate.decide` مستبعد. لم تتغير الصلاحيات أو مسارات التنفيذ.
- لوحة القدرات المشتركة في Secure Chat تعرض النماذج من مخطط الخادم. قبل الإرسال تعرض معاينة محلية وتطلب تأكيدًا صريحًا للمدخلات نفسها عبر مسار القدرات القائم. فاحص أثر التنفيذ والتأكيد التشغيلي يظلان خارج العقد الحالي لأن الخريطة لا تسجل إجراءات تنفيذية للمحادثة.
- استُخدم عارض Generative UI وفاحص المحادثة الحاليان دون استبدالهما؛ `secure-chat` هو مسار المحادثة القائم و`capabilities` للقراءة. لم تُضف API أو مخططات.
- الأدوات: أدوات الملفات وGit وقراءة مهارة frontend-design. المعاينة المرئية لم تُجرَ؛ لا دليل قبول لجلسة مصادقة. الاختبارات والبناء: **NOT RUN — OWNER DIRECTIVE**؛ القبول التشغيلي **NOT VERIFIED**؛ جاهزية الإنتاج **NOT CERTIFIED**.
- الاستمرارية: G-D04 للمحادثة والأدلة، G-D05 للتحليل، G-D06 للمقارنة والمخرجات؛ G-D07 جزئي. تسليم G-D08: يمكن إعادة استخدام العارض التحليلي وفاحص السياق والنماذج المركزية، مع استكمال G-D07 أولًا ضمن الصلاحيات المعتمدة.

## تقرير الإغلاق المحلي

**التاريخ:** 2026-12-18
**خط الأساس:** `7b8a5249f06c13ad74f2bce709492c6cb7d0950c` — تعديلات محلية غير مُودَعة (لا commit / push / deploy)
**البيئة:** Node `v26.0.0` مقابل `engines.node 22.23.5` (لم يُعد التثبيت) · PostgreSQL 18 محلي `127.0.0.1:5455` (قاعدة `fx_product_design_excellence_test_database_url`) · Chromium حقيقي عبر Playwright · مزوّد Groq اصطناعي للاختبار المحلي (Groq الحي: **NOT RUN**)
**قرار محلي:** **CONDITIONAL — تنفيذ جزئي؛ لا FULL GO** (التحقق أُوقف بتوجيه المالك قبل إكمال المرحلة)
**قرار الإنتاج:** **NO-GO**

---

## 1. الخلاصة التنفيذية

نُفِّذت حزمة G.00 الهندسية وأُغلقت F1-01 وF1-02 وF1-03 بأدلة اختبارات وحدات سابقة على توقف الاختبارات. كشف التشغيل الحقيقي للتطبيق (متصفح مصادَق + خادم Astro/Node + PG18) أربعة عيوب جذرية كانت تمنع تجربة القدرات: إرسال النموذج أرقامًا كنصوص (400)، `correlation_id` غير UUID للقدرات بلا مورد (500)، ميزانية بوابة Groq بالبايتات مقابل الرموز (رفض E-FW-01/E-FW-02/E-HG-02 دائمًا)، وغياب حقول E-FW-05 من النموذج. أُصلحت هذه العيوب في المصدر مع تحسينات تصميمية في Generative UI ولوحة القدرات والتنقل، لكن **لم يُتحقق منها بعد آخر التعديلات** لأن المالك أوقف التحقق والاختبارات. لا يزال التصميم الشامل للمنتجات الستة والموقع العام والبحث التصميمي الخارجي ومصفوفة قبول 36 قدرة واختبار القبول الشامل **غير مكتملة**، وتقرير التقييم الموزون **غير محسوب** لعدم وجود تحقق بعد التوقف.

## 2. خط الأساس الفعلي

- HEAD `7b8a5249f06c13ad74f2bce709492c6cb7d0950c`، شجرة العمل كانت نظيفة ثم صارت تعديلات محلية فقط (22 ملفًا معدّلًا + 5 ملفات جديدة).
- لا تغيير على النموذج/المزوّد (`GROQ_MODEL` → `openai/gpt-oss-120b`، Groq فقط).
- عقد `aigas-generative-ui-v1` محفوظ: 33 مكوّنًا مسجّلًا، 10 تخطيطات، حدود العقد كما هي.
- أدلة خط الأساس: `Audit/R12.8.2-G/evidence/before/baseline-metrics.json` و`public-metrics.json` + 24 لقطة شاشة (6 صفحات مختبر × 1440/390، لقطة قدرة E-RE-03 × 1440/390، 6 صفحات عامة × 1440/390).

## 3. المشكلات الموروثة وحالة إغلاقها

| المعرف | الحالة | الدليل/الملاحظة |
|---|---|---|
| F1-01 الربط الدلالي | **مغلق (اختبارات سابقة)** | `projections.mjs` + `contract.mjs`؛ تحقق بالدلالة داخل مجموعة مصدر واحدة، sentinel مقبول، ثوابت المنهجية تُربط صراحة (`risk.scale.size`) |
| F1-02 تصريح الإجراءات | **مغلق (اختبارات سابقة)** | `PERMISSION_RANK` + `permissionSatisfies` مشتركة بين العقد والإجراءات والـservice؛ فحص `can(role, capability.permission)` خادميًا في الوضعين الحتمي والاستشاري؛ `human-gate.decide` مستبعد |
| F1-03 تقليل البيانات | **مغلق (اختبارات سابقة)** | إسقاطات صريحة لكل قدرة عبر `projectDataBindings`؛ إلغاء `default:0` من عدّاد الأدلة المرتبط |
| R-01 نموذج الأرقام | **مُصلَح مصدرًا، مُتحقَّق جزئيًا** | تحويل `value_type:number` في المتحكم؛ جولة E-RE-03 نجحت في المتصفح بعد الإصلاح قبل التوقف |
| R-02 `correlation_id` غير UUID | **مُصلَح مصدرًا — NOT VERIFIED** | `trial/service.mjs` يستخدم مورد/سير عمل صالحًا أو `receipt.inferenceId` |
| R-03 ميزانية Groq | **مُصلَح مصدرًا + اختبار gateway سابق** | حساب الرموز بدل البايتات؛ 61/61 اختبارًا لأربعة ملفات بعد الإصلاح قبل التوقف |
| R-04 ARIA مصفوفة المخاطر | **مُصلَح مصدرًا — NOT VERIFIED** | محاور + `role=group` + أزرار `aria-pressed` + وسيلة إيضاح |
| R-05 `color-scheme` وتسمية العلامة | **مُصلَح** | `data-color-scheme="light"` + إزالة `aria-label` المخالفة |
| R-06 حقول E-FW-05 وملاحظة E-HG-07 | **مُصلَح مصدرًا — NOT VERIFIED** | حقول المسودة + `string-list`؛ قدرة سير العمل تعرض ملاحظة مسارها المحكوم بدل نموذج يفشل دائمًا |
| E1-01 حدود المستندات | محفوظ كما في F.1 (HARDENED) | لم يُعد فتحه |
| E1-02 عمق تحليل المستندات | **OPEN** (خارج نطاق G) | لم يُعالج |
| E1-03 مدخلات القدرات | **PARTIAL** | تحسّن: حقولtyped + موارد سياقية + حقول E-FW-05؛ ما زالت workflow/correlation نصًا حرًا |
| E1-04 | محفوظ كما في E/F.1 | لم يُعد فتحه |
| E1-05 رحلة طلب المعلومات | PARTIAL | API والواجهة موجودان؛ رحلة E-HG-07 في المتصفح لم تُختبر في هذه المرحلة |
| `trial-workspace.e2e` | **NOT FIXED — سبب مُثبت** | أُثبت أن `/app/lab/*` للزائر يحوّل 302 إلى `/auth/sign-in/` ثم `/auth/sign-up/?mode=sign-in&returnTo=…` (سلوك خادمي صحيح)؛ الاختبار ما زال يعتمد على محددات شاشة OTP قديمة (`.trial-door`, `[data-otp-open]`) أزالتها واجهة onboarding الحالية. عُدّلت خطوة الزائر فقط؛ بقية الرحلة خارج نطاق G وتُصنَّف انزلاق harness موروث. |
| Node v26 مقابل 22.23.5 | OPEN موروث | لم يُغيَّر |

## 4. نتائج تدقيق تجربة المستخدم (خط الأساس)

- التقطت لقطة خط أساس لكل صفحة من الصفحات الست بجلسة مصادقة حقيقية (`tests/helpers/design-harness.mjs` + `design-browser.mjs`): SSR حقيقي، تمرير كل الطلبات للخادم الحقيقي، لا Mock للواجهات.
- أداة `vision_analyze` فشلت بـ timeouts متكررة خلال الجلسة، فاعتمد التدقيق على DOM/CSS المحسوب وaxe-core وقياسات overflow واللقطات المحفوظة للمراجعة البشرية اللاحقة.
- `baseline-metrics.json` يسجل لكل صفحة: العناوين، الألوان والخطوط المحسوبة، أعداد العناصر التفاعلية، نتائج axe، وoverflow عند 320/390/768/1024/1440، وأخطاء الصفحة.
- أبرز ما رُصد وأُصلح: تسمية العلامة غير المطابقة (axe)، ARIA مصفوفة المخاطر، `color-scheme` داكن على صفحة فاتحة، فشل نموذج E-RE-03 بـ400، فشل القدرات بلا مورد بـ500.
- **لم يُجرَ** تدقيق رحلات كامل لكل منتج بعد التعديلات (G.22/G.23: NOT RUN).

## 5–6. البحث التصميمي والمراجع

نُفِّذ استعلام حي واحد عبر `mcp__mgd_design__search_ui_screens` («security operations risk dashboard with evidence table and approval review»، web/corporate) وأعاد أربع مراجع أصلية من **Made Good Designs** (الإسناد مطلوب عند الاقتباس):

1. [Security vulnerabilities dashboard — Wardline](https://madegooddesigns.com/inspiration/ui/security-dashboard-web-corporate-74c7dfdab2b6): شارة خطورة ملاصقة لكل اكتشاف، جدول بإطار يضم المعرّفات، تجميع الاكتشافات حسب الخطورة، وفصل التنبيهات الحية عن مؤشرات KPI.
2. [Pay run review and approval — Rosterline](https://madegooddesigns.com/inspiration/ui/payroll-pay-run-web-corporate-064a08d7e29f): خطوات تقدّم قبل القرار، تنبيهات صريحة قرب زر الاعتماد، وجدول تفاصيل بأعمدة هوية ثابتة وأرقام متجانسة.
3. [Multi-location operations dashboard — Rosterline](https://madegooddesigns.com/inspiration/ui/ops-dashboard-web-corporate-a4daee23b41f): قائمة «تحتاج انتباهًا» واحدة بدل التنبيهات المبعثرة، وشارات حالة مقترنة بالنص.
4. [Cybersecurity website — Wardline](https://madegooddesigns.com/inspiration/ui/cybersecurity-website-web-corporate-4d357859831a): عرض وحدة تحكم المنتج داخل السرد، وأدلة تدقيق مؤرخة بجوار التنبيهات.

**المبدأ المطبَّق في G:** إبقاء المستوى الدلالي نصًا مرئيًا بجانب اللون (شرائح LOW/MEDIUM/HIGH/CRITICAL ووسيلة إيضاح المصفوفة)، حواف هادئة وجداول بأرقام جدولية للمعرّفات. **لم يُطبَّق:** إضافة Donut/Progress Ring (الجدول والرقم أوضح لهذه البيانات)، أو نسخ تخطيط تسويقي داخل مساحة العمل. `mcp__details__search_inspirations` فشل بخطأ خادم؛ بقية خوادم التصميم لم تُستدعَ. الأدوات المستخدمة فعليًا: MGD Design MCP، Chromium عبر Playwright، axe-core.

## 7. الاتجاه التصميمي النهائي

**Precision Workbench** (مستمر من اتجاه R12.6-D القائم): مساحة عمل تشغيلية فاتحة، هادئة، كثيفة بلا ازدحام، فوق هوية علنية داكنة غامرة. العناصر المشتركة: لهجة الليمون، خط IBM Plex Arabic، RTL بخصائص CSS منطقية، أيقونات SVG موحّدة، حالات دلالية (نجاح/تحذير/خطر/تركيز). لم يُغيَّر الشعار أو الاسم أو الهوية القانونية، ولم يُمسّ Hero الموقع العام. **الاتجاه موثّق ومُطبَّق جزئيًا** عبر لوحة القدرات وGenerative UI وشريط التنقل.

## 8. نظام التصميم

- ربط توكنات `--app-*` المستخدمة في `ai-response.css` بتوكنات workbench الدلالية (`--workbench-text/panel-line/muted/card/focus/error/warning/success`) داخل `.trial-lab-theme`، مع بدائل للمواضع الأخرى.
- إضافة خصائص دلالية جديدة: شرائح مستوى الخطر، شريحة نمط النتيجة، شريحة المنتج، شارات نوع القدرة، ملاحظة سير العمل.
- أيقونات SVG داخلية موحّدة (نظرة عامة/الملف/الإعدادات/الدعم) بدل الرموز النصية (⌂♙⚙?).
- قواعد `focus-visible` للعناصر الجديدة؛ احترام `prefers-reduced-motion` قائم.
- طبقة موحّدة جديدة `src/styles/workbench-excellence.css` (مستوردة في `LabApp.astro` بعد `lab-app.css`): إيقاع عربي للعناوين (1.35) والنصوص (1.8) وعرض قراءة 74ch، معالجة تركيز واحدة لكل العناصر التفاعلية، انتقالات 140ms لخصائص الطلاء فقط (خلفية/حد/لون/إزاحة 1px)، حواف hairline متسقة، `overflow-wrap:anywhere`، أرقام جدولية للمعرّفات التقنية، وتصفير فوري للحركة عند `prefers-reduced-motion`.
- **لم يُنجَز:** Storybook/Figma، توجيه توكنات شامل، مصفوفة حالات لكل مكوّن.

## 9. البنية المعلوماتية والتنقل

- إضافة رابط «القدرات الذكية ↓» في ترويسة كل صفحة منتج ينتقل إلى `#lab-capabilities`.
- ربط أزرار القدرات بالحاوية عبر `aria-controls`، ونقل التركيز تلقائيًا إلى أول حقل/ملاحظة بعد اختيار القدرة.
- التنقل بين المنتجات الستة موجود مسبقًا (`aria-current` للصفحة النشطة)، ولم يُعد تصميمه.

## 10–11. تجربة الذكاء الاصطناعي وGenerative UI

- شارة صريحة في رأس نتيجة القدرة: «نتيجة حتمية — لا يتدخل النموذج فيها» أو «تحليل استشاري بالذكاء الاصطناعي — لا يغيّر القيم الرسمية».
- شريحة منتج عربية في ترويسة Generative UI.
- مصفوفة المخاطر: محاور أثر/احتمالية، خلايا وصفية لقارئ الشاشة، أزرار نقاط بـ `aria-pressed` وتسميات كاملة (مستوى/نوع)، وسيلة إيضاح بألوان + نص.
- مقارنة المخاطر: جدول دلالي (`scope=col/row`) مع شرائح مستوى وحركة كامن→متبقٍ وعمود درجة، ومنطقة تمرير قابلة للتركيز (`role=region`, `tabIndex=0`).
- الجداول: جميع أغلفة التمرير صارت منطقة قابلة للتركيز باسم وصفي.
- تخطيط `grid`: كتل المقارنة/الجداول تمتد بعرض كامل، مع قواعد عمود واحد للشاشات الصغيرة.
- كشف مصادر القيم: كل بند يعرض الحقل والقيمة والمسار والدلالة بدل مسار خام فقط.
- **غير منفذ:** مساعد حواري داخل مساحات المنتجات، رحلات تحقيق موجّهة أبعد من القدرات القائمة.

## 12–17. تحسينات المنتجات الستة

لم تُجرَ إعادة تصميم مستقلة لكل مساحة (Firewall/Risk Engine/Human Gate/Ledger/Secure Chat/Kernel). التحسينات المشتركة (لوحة القدرات، حالات النمط، حقول E-FW-05، ملاحظة E-HG-07، Generative UI) تنعكس على المنتجات الستة. الفجوة المتبقية: مراجعة/إعادة تصميم تجربة كل منتج على حدة.

## 18. الموقع العام

- روجعت الصفحات الست العامة والتقطت لقطاتها وقياساتها (`public-metrics.json`) ولم تُعدّل؛ الهيرو والسرد والـSEO كما هي.
- لم تُنفَّذ تحسينات storytelling أو انتقالات عام→مختبر في هذه المرحلة.

## 19. التصورات التفاعلية

تحسّنت مصفوفة المخاطر وجدول المقارنة فقط. لم تُضف مكتبات رسوم ولا أنواع تصور جديدة.

## 20. الحركة والتفاعلات الدقيقة

تحسينات CSS فقط (حالات تركيز، انتقالات موجودة). لم يُضف نظام حركة جديد ولا GSAP/Rive.

## 21. العربية

- نصوص لوحة القدرات أُعيدت كتابتها من مصطلحات المراحل («R12.8.2-F Generative UI») إلى عربية مستخدم واضحة.
- تسميات المستويات/الأنواع في المصفوفة بالعربية، والعناصر التقنية معزولة `dir=ltr`.
- **غير منفذ:** قاموس مصطلحات موحّد شامل، تدقيق لغوي كامل لكل الرسائل.

## 22. الجوال والاستجابة

- خط الأساس يقيس overflow عند 320/390/768/1024/1440 للصفحات الست.
- أُضيفت قواعد responsive للجداول/التخطيطات الجديدة.
- **لم يُتحقق بعد التعديلات** (G.18/G.23 NOT RUN).

## 23. إمكانية الوصول

- axe-core شُغّل على خط الأساس؛ أُصلحت مخالفة تسمية العلامة ومخالفة ARIA في المصفوفة (الأخيرة مصدرًا فقط).
- لا شهادة WCAG ولا ادعاء امتثال؛ الجولة اليدوية (لوحة المفاتيح/قارئ الشاشة/التكبير) **NOT RUN**.

## 24. الأداء

قياسات محلية أولية فقط (`public-metrics.json`: زمن تحميل/موارد/نقل تقريبي؛ `baseline-metrics.json` لصفحات المختبر). لا Chrome DevTools trace ولا مقارنة قبل/بعد ولا ادعاء Core Web Vitals إنتاجي.

## 25. مصفوفة تغطية القدرات

المسح الأولي قبل توقف التحقق (عبر API مع مزوّد اصطناعي) أظهر:
- نجاح قدرات متعددة منها E-FW-03/04، E-RE-02/03/04/05، E-HG-01/03/04/05/06، E-LG-02/03/04، E-FW-05 (بعد إضافة الحقول في مسح لاحق غير مكتمل).
- فشل E-FW-01/02 وE-HG-02 بـ `REQUEST_LIMIT_REACHED` (أُصلح السبب مصدرًا).
- فشل قدرات بلا مورد بـ `INVALID_EVENT_ENVELOPE` (أُصلح السبب مصدرًا).
- E-SC-03/E-SC-06 فشلا بـ `TOOL_NOT_AUTHORIZED` لأن المزوّد الاصطناعي اختار أداة خارج القائمة المصرح بها (قيد في البديل الاصطناعي لا في المنتج).
- E-HG-07 409 متوقع (سير عمل بمسار مخصص).
**لم يُعد تشغيل المسح بعد الإصلاحات**؛ المصفوفة الكاملة 36×حالات (loading/empty/error/…) غير مكتملة.

## 26. الأدوات والإضافات والمهارات المستخدمة فعليًا

- **مستخدمة:** terminal/read/write/patch/search؛ Playwright (Chromium حقيقي) عبر منصة الفحص؛ axe-core؛ PostgreSQL 18 المحلي؛ خادم Astro/Node المحلي؛ مزوّد Groq اصطناعي للاختبار فقط؛ `mcp__mgd_design__search_ui_screens` (استعلام حي واحد، 4 مراجع).
- **فشل:** `mcp__details__search_inspirations` (خطأ خادم).
- **غير مستخدمة:** Figma/MagicPath/OpenDesign/Lazyweb/Mobbin/Magnific/shadcn/Storybook/AntV/Mermaid/Context7/Firecrawl/Sentry/PostHog/Render/Linear.
- المهارات المحمّلة كمرجع: `bright-ai-aigas`، `arabic-rtl-design`، `accessibility-engineering`، `generative-ui-*`، `responsive-visual-qa`، `performance-engineering`، `e2e-verification`، `appsec-review`.

## 27. القرارات التصميمية المؤثرة

1. الإبقاء على «Precision Workbench» الفاتح لمساحة العمل بدل قلب الثيم داكنًا (تجنب كسر اتجاه R12.6 المعتمد وهوية مفحوصة).
2. فصل ثابت مصفوفة المخاطر كـ LTR (محاور رقمية) مع نصوص عربية داخلها بدل قلبه آليًا.
3. إبقاء المعرّف الفني للقدرة في سطر ثانوي صغير مع شريحة عربية + شارة نمط واضحة، حفاظًا على العقود/الاختبارات وسلامة التمييز بين الحتمي والاستشاري.
4. جعل غلاف الجداول منطقة قابلة للتركيز دائمًا (تكلفة Tab إضافية بسيطة مقابل وصول كامل عند التمرير الأفقي).
5. إصلاح ميزانية البوابة بتحويلها إلى رموز مخمّنة (3 أحرف/رمز) بدل رفع السقف أو تقليص البرومبتات — يعالج فرط الاحتساب للعربية دون فتح أي حد أمني.

## 28. الملفات المعدلة/الجديدة

**جديدة:** `src/server/ai/generative-ui/projections.mjs`، `src/styles/workbench-excellence.css`، `tests/r1282g-generative-ui-semantics.test.mjs`، `tests/helpers/design-harness.mjs`، `tests/helpers/design-fake-groq.mjs`، `tests/helpers/design-browser.mjs`، `Audit/R12.8.2-G/**`.

**معدلة:** `src/server/ai/generative-ui/{contract,engine,actions,capability-forms}.mjs`، `src/server/ai/{proposed-actions,capability-context,groq-gateway,rich-output}.mjs`، `src/server/trial/service.mjs`، `src/scripts/ai-response-renderer.ts`، `src/features/governance-lab/app/LabApp.astro`، `src/features/governance-lab/capabilities/{CapabilityPanel.astro,controller.ts}`، `src/styles/{ai-response.css,lab-app.css,trial-lab.css}`، `tests/{r1282f-generative-ui.test.mjs,r1282f1-generative-ui-runtime.test.mjs,groq-gateway.test.mjs,trial-workspace.e2e.mjs}`.

## 29. نتائج الاختبارات

- **قبل توقف المالك:** 61/61 لأربعة ملفات (gateway + r1282g + r1282f1 + r1282f)، وحزمة 9 ملفات PASS سابقًا، وtypecheck 0 أخطاء، وbuild PASS (قبل آخر تعديلات واجهة/نماذج).
- **بعد آخر التعديلات:** **NOT RUN** (توجيه المالك بإيقاف التحقق/الاختبارات).
- Groq الحي: **NOT RUN**. `trial-workspace.e2e`: **ما زال متعطلًا** (انزلاق محددات onboarding قديمة كما في §3).

## 30. نتائج اختبار القبول

`AIGAS-PRODUCT-DESIGN-EXCELLENCE-E2E-001` (`tests/product-design-excellence.e2e.mjs`): **NOT CREATED / NOT RUN** — أوقف المالك الاختبارات.

## 31. المشكلات المتبقية

| المعرف | الخطورة | الوصف |
|---|---|---|
| G-B01 | P0 | إصلاحات R-02/R-03/R-04/R-06 مصدرية بلا تحقق؛ مسح القدرات الـ35 غير مكتمل بعد الإصلاح |
| G-B02 | P1 | لا اختبار قبول شامل ولا أدلة متصفح/axe/استجابة/أداء بعد التغييرات |
| G-B03 | P1 | مساحات المنتجات الستة لم تُعد تصميمها/تُدقق رحلاتها فرديًا |
| G-B04 | P1 | `trial-workspace.e2e` متعطل على محددات onboarding قديمة |
| G-B05 | P2 | تعذّر `vision_analyze` (timeouts) — المراجعة البصرية البشرية مؤجلة |
| G-B06 | P2 | Node 26 مقابل 22.23.5؛ لا بحث تصميمي خارجي؛ لا Storybook/Figma؛ لا Groq حي |

## 32. جدول التقييم الموزون

**غير محسوب.** وفق §11 و§12 من المواصفة لا تُمنح نقاط دون تحقق؛ ولأن التحقق أُوقف قبل إكمال المرحلة فلا يمكن إسناد نسب إنجاز موثقة. الحالة النوعية لكل محور ثابتة في `PRODUCT-DESIGN-ACCEPTANCE.json`.

## 33. قرار القبول النهائي

- **محليًا:** **CONDITIONAL (تنفيذ جزئي)** — لا FULL GO؛ البوابات التي تتطلب تحققًا بعد التغييرات واختبار القبول الشامل وتغطية المنتجات الستة غير مستوفاة أو غير متحققة.
- **إنتاجيًا:** **NO-GO** — لا يُمنح أي تصريح إطلاق من هذه المرحلة.

## 34. التسليم إلى R12.8.2-H — Commercial & Customer Experience

**يستلم H:**
- عقد `aigas-generative-ui-v1` + Rich Output v2 + `ACTION_REGISTRY` + `PERMISSION_RANK/permissionSatisfies` + شكل `data_bindings` الدلالي (semantic/context/value_type/group/resource_id) + نموذج نماذج القدرات (بما فيه حقول E-FW-05 و`string-list`).
- اتجاه «Precision Workbench» الفاتح لمساحة العمل + الهوية العامة الداكنة؛ توكنات workbench الدلالية وربط `--app-*` بها؛ أيقونات SVG؛ شرائح المستوى/الوضع/المنتج.
- أنماط الإجراءات المحكومة (استبعاد `human-gate.decide`، تأكيد قبل التنفيذ، مسارات القدرات/الطلبات) — قابلة لإعادة الاستخدام في التسجيل التجاري.
- حدود صريحة مؤجلة لـ H: التسعير/الخطط/الفوترة/التسجيل التجاري/الـonboarding التجاري/إعادة تصميم الـHero.

## 35. الحزم التصميمية اللاحقة — G-D01 · G-D02 · G-D03

> **حالة هذه الحزم:** تنفيذ محلي فقط (لا commit / push / deploy). **الاختبارات: NOT RUN — OWNER DIRECTIVE.** **Operational acceptance: NOT VERIFIED.** **Production readiness: NOT CERTIFIED.** لا تغيّر هذه الحزم القرار المحلي (CONDITIONAL) ولا قرار الإنتاج (NO-GO) الموثقين أعلاه.

### 35.1 G-D01 — أساس نظام التصميم AIGAS v1 (موثق من المستودع، لم يُعَد تنفيذه)

- الطبقة المشتركة: `src/styles/aigas/{tokens,foundations,components,shell,index}.css` + مكتبة `src/components/design-system/**` (27 مكوّنًا + `ai/` + `visualization/`) + صفحة المكتبة `src/pages/docs/design-system/` (تنص على عدم إنشاء نظام موازٍ لكل منتج) + جسر App Shell في `src/styles/aigas/shell.css` (`.aigas-ds`).
- الأدلة: `Audit/R12.8.2-G/evidence/gd01/` (18 لقطة: المكتبة 1440/390، أقسام المكونات، والمنتجات الستة 1440 + Kernel 390).

### 35.2 G-D02 — تجربة AIGAS Kernel الموحدة (موثق من المستودع والأدلة، لم يُعَد تنفيذه)

- `workspace/Kernel{Workspace,Ops,Overview,Workflows,Activity,Inspector,Map}.astro` + `kernel/{controller,model,visuals}.ts` + `kernel/kernel-ops.css` داخل App Shell المشترك: نظرة تشغيلية من قراءات الخادم فقط، مستكشف مسارات عمل، طابور بوابة بشرية، سجل نشاط، وفاحص سياقي (Contextual Intelligence Inspector) بأزرار AI صريحة لا تعمل تلقائيًا.
- أدلة: `Audit/R12.8.2-G/evidence/gd02/verification-run.json` (`ok: true`، 2026-12-19) + لقطات 1440/390.

### 35.3 G-D03 — AI Firewall: مساحة تحقيق أمني AI-Native

- **Git baseline:** `HEAD = d37403feadbf7c42c2db7f91731f9f6ce045c1b9` (يطابق SHA المرجعي في التكليف)؛ تعديلات محلية غير مُودَعة في `firewall/*` و`src/scripts/lab-app.ts` فقط. توجد تغييرات شجرة عمل خارجية غير متعلقة (`SEO/`) لم تمسّها الحزمة.
- **Implemented design:** ثلاث مناطق داخل App Shell القائم: (A) التنقل الموحد `LabApp` دون تغيير، (B) مساحة التحقيق: طابور أحداث أمنية + محرر فحص اصطناعي + قرار أمني حتمي مع فحص الطلب والنتائج والمقارنة قبل/بعد + لوحة قدرات AI محكومة (E-FW-01..04 استشارية، E-FW-05 حتمية بلا نموذج، E-FW-02 نموذج مسودة) + فاحص أدلة موثق + سياق عابر للمنتجات (Kernel/Risk/Human Gate/Ledger)، (C) فاحص ذكاء سياقي (dock ≥1240px، Drawer حوار على الشاشات الأصغر) يعرض حقائق/فجوات/موارد/إجراءات. على الجوال يتصدر جوهر التحقيق: المحرر ← القرار ← AI ← الطابور ← اللوحات المساندة.
- **Files changed:** معدلة: `firewall/{Workspace.astro,controller.ts,types.ts}`، `src/scripts/lab-app.ts` (تمرير `call` إلى `mountFirewall`). جديدة: `firewall/{api.ts,model.ts,dom.ts}`، `firewall/sections/{queue,decision,capabilities,evidence,context,inspector}.ts`، `firewall/parts/{ConsolePanel,QueuePanel,DecisionPanel,CapabilitiesPanel,EvidencePanel,ContextPanel,InspectorPanel}.astro`، `firewall/styles/investigation.css`، `Audit/R12.8.2-G/evidence/gd03/*.png`. (`firewall/styles.css` القديم بقي في المستودع دون استيراد.)
- **Reused components:** App Shell `LabApp.astro`؛ أصناف AIGAS المشتركة (`aigas-btn/badge/chip/field/input/select/textarea/timeline/table`)؛ محرك العرض المشترك `renderGenerativeUI` + `renderRichResponse` (`src/scripts/ai-response-renderer.ts`) للإجابات المولّدة؛ `services.openEvidence` و`refresh` و`call/post`؛ أنماط حالات ومحتوى عربية قائمة.
- **New components (Firewall-scoped, لا نظام موازٍ):** أجزاء SSR للوحة (7 `parts/*.astro`) + دوال عرض نقية لكل قسم (`sections/*.ts`) + محوّل API (`api.ts`) + إسقاطات نموذج (`model.ts`) + بانيات DOM آمنة بـ `textContent` فقط (`dom.ts`) + `investigation.css` محصور في `.fwi*` (بما فيه `prefers-reduced-motion` وتخطيط RTL بخصائص منطقية).
- **Actual API mappings (عقود قائمة متحققة من `routes.mjs`):** `GET/POST /app/api/trial/workspace/firewall-checks` (قائمة الفحوص وإنشاء فحص)؛ `POST .../firewall-advisory` (`operation_id` فقط)؛ `GET/POST .../capabilities` (فهرس القدرات وتشغيل E-FW-01..05)؛ `GET .../workflows/[workflowId]` (سياق المسار والتقييمات والموافقات)؛ `GET .../ledger/verify` (حالة السلسلة من الخادم فقط)؛ فتح الدليل عبر `LabApp.openEvidence` → `/app/lab/ledger/?event=<hash>`.
- **Implemented interactions:** اختيار حدث من الطابور مع الحفاظ على التحديد عند التحديث إن بقي متاحًا؛ تصفية محلية حسب القرار الأمني (ALLOW/WARN/REDACT/ESCALATE/BLOCK) وبحث محلي؛ فحص اصطناعي بـ `request_id` ثابت لإعادة المحاولة الآمنة؛ إبراز القرار في `#decisionCard` مع فصل بصري/دلالي عن AI؛ طي/فتح تفاصيل النتائج وربطها بمواضع الموثوقة من الخادم فقط؛ مقارنة أصل/منقّح ووضعا عرض (جنبًا إلى جنب/موحد) ومقارنة تقنية (`#toggleTechMetaBtn`)؛ أزرار AI صريحة فقط (`#requestAdvisory` وE-FW-01/03/04) عبر البوابة المحكومة مع رمز الخطأ الظاهر في `#modelStatusCode`؛ نماذج E-FW-02 وE-FW-05 مع تحقق حقول ورسائل عربية؛ فاحص الأدلة القابل للتوسيع + زر تحقق السلسلة (عرض `VERIFIED` مع عدد الأحداث من الخادم)؛ سياق عابر للمنتجات مشتق من علاقات مسجّلة في السجل (`workflow_id/operation_id`) دون اختلاق؛ فاحص سياقي (dock/حوار) مع نقل التركيز وإعادته.
- **Design limitations (صريحة):** لا يمكن إجراء مراجعة بصرية آلية/بشرية كاملة: `vision_analyze` استمر في timeout خلال الجلسة؛ الاعتماد كان على معاينات Chromium حقيقية + قياسات DOM/التخطيط واللقطات المحفوظة في `evidence/gd03/` (لا تقفز أي عنصر ولا تجاوز أفقي عند 320/375/390/430/768/1024/1280/1440/1920). لا تُعرض درجات ثقة رقمية للـ AI ولا تصنيف تهديد غير مسجّل؛ الطابور يصفّي حسب القرار الأمني (لا يوجد حقل تصنيف تهديد في قراءة `firewall-checks`)؛ ربط محادثة Secure Chat غير متاح في العقود (مذكور كفجوة)؛ النص الأصلي للأحداث القادمة من السجل غير محفوظ في الخادم فلا مقارنة قبل/بعد لها؛ مدخلات السيناريوهات الاصطناعية في المحرر محلية (سلوك سابق محفوظ) وكل فحص يجري عبر الخادم؛ التحقق من السلسلة يُطلب صراحة من المستخدم فقط.
- **Actual tools used:** terminal / read_file / write_file / patch / search_files؛ متصفح Chromium حقيقي عبر منصة المعاينة المحلية (`design-harness` + مزوّد Groq اصطناعي للمعاينة فقط)؛ `npm run build` لترجمة المعاينة فقط (ليس دليل تحقق)؛ معاينة DOM/تخطيط بصرية. Groq الحي: NOT RUN. لم تُستخدم Figma/MagicPath/OpenDesign/Mobbin/Lazyweb/Details/Storybook/AntV/Mermaid.
- **Verification status (بلا اختبارات):** الاختبارات الآلية (unit/integration/e2e/axe/perf/typecheck) **NOT RUN — OWNER DIRECTIVE**؛ المعاينة الحقيقية أظهرت: 0 أخطاء صفحة، فحص ALLOW/REDACT/BLOCK يعمل، حجب E-FW-02 للاستدلال حاليًا بـ `PROCESSING_ENVELOPE_NOT_APPROVED` (سلوك خادمي متوقع)، مسودة E-FW-02 استُلمت عبر المزوّد الاصطناعي، E-FW-05 أنتجت جدول محاكاة من 6 سيناريوهات، و`ledger/verify` أعاد `VERIFIED (8 أحداث)`.
- **Remaining blockers:** كما في G-B01..G-B06؛ يضاف: المراجعة البصرية البشرية للقطات gd03 مؤجلة؛ `tests/trial-workspace.e2e.mjs` يبقى غير مُشغَّل وفق التوجيه (محددات القائمة أُبقيت لكن لم تُتحقق آليًا)؛ Node 26 مقابل 22.23.5؛ لا يقين تشغيلي من Groq الحي.
- **Handoff to G-D04:** أعد استخدام `parts/sections/api/model/dom` كنمط لبقية المنتجات (Risk Engine مثلًا) بدل تضخيم `controller.ts`؛ حافظ على فصل القرار الحتمي عن AI؛ لا تبدأ G-D04 تلقائيًا.

**ملاحظة ختامية:** كل ما ورد أعلاه تعديلات محلية فقط؛ لم يُنفَّذ commit أو push أو deploy، ولم يُغيَّر أي نظام إنتاجي.

## G-D04–G-D06 — Secure Chat

- G-D04 موثقة من المصدر الحالي: مجرى المحادثة المقسّم ووحدات الاقتباس والفاحص المشترك.
- G-D05 موثقة من المصدر الحالي: التخطيط التكيفي والإسقاطات الدلالية وفحص العناصر التحليلية عبر حالة اختيار المحادثة.
- G-D06 — COMPLETED مصدرًا. خط الأساس الأصلي `dad2b9808b0a84d2e6478417669463773e54b785`، وخط أساس الاستكمال `89fa7d686`. المرجع `secure_chat_3_4/code.html`.
- مسارا Rich Output وGenerative UI يستخدمان نفس عارض المقارنة وحالة الاختيار والفاحص. التصفية والترتيب والتوسيع محلية.
- عند تنقيح المخرجات، يصف الخادم توفر الرد المنقح وعدم توفر الرد الأصلي، ويربط البديلين بواقعة فحص Firewall لهذه الرسالة بعد التحقق ضمن نطاق المستأجر. العقد يمرر المراجع المتداخلة عبر تحقق Generative UI. مخرجات المقارنة الاستشارية التي تفتقد ارتباطًا صريحًا تعرض التوفر غير محدد.
- ملفات الاستكمال: `src/server/ai/rich-output.mjs` و`generative-ui/contract.mjs` و`src/scripts/ai-response-renderer.ts`، وداخل Secure Chat: `sections/messages.ts` و`sections/decision-inspector.ts` و`styles/decision.css`.
- معاينة Playwright البصرية عبر Astro dev بعرض 1440 و390، للمقارنة والمخرج والفاحص الفعلية في عرض معزول بقيم توضيحية معلّمة. مسار التطبيق حوّل إلى تسجيل الدخول، لذلك لم تشمل المعاينة جلسة مصادقًا عليها أو درج الجوال في التطبيق. اللقطات في `evidence/gd06/`.
- G-D07: يبقى سجل الإجراءات المحكومة نقطة التكامل المستقبلية؛ اختيار العرض لا يمنح صلاحية تنفيذ.
- Tests: NOT RUN — OWNER DIRECTIVE.
- Operational acceptance: NOT VERIFIED.
- Production readiness: NOT CERTIFIED.
