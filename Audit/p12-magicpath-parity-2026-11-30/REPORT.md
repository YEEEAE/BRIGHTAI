# P12 — تثبيت أساس مطابقة مختبر الحوكمة مع المرجع المثبت

> التاريخ: 2026-11-30 · HEAD: `a7fc8a8f` · النطاق: أساس فقط؛ الاستكمال في P23–P25.
> لا تعديل على MagicPath، ولا نشر، ولا كتابة بعيدة. كل الأدلة من بناء محلي على نفس working tree.

## 1. ما تغيّر ولماذا

| الملف | التغيير |
|---|---|
| `src/demo/governance.mjs` | خمس فيكستات Firewall بنفس المرجع مع تقييم حتمي على النص (ALLOW/WARN/REDACT/ESCALATE/BLOCK)؛ تصدير `riskMethod` الذي يعلن 3×3 و`DRAFT_NOT_APPROVED` والمرجع 5×5 |
| `src/scripts/governance-demo.ts` | `close()` يصفّر المؤشرات الأربعة و`correlation` والأصل المحدد والنتائج ويخفي سجل/فراغ Ledger؛ حالات `BLOCKED` صريحة عند غياب WebCrypto؛ عرض القرار الخام `APPROVED`/`REJECTED` ونسخة المنهج |
| `src/demo/governance-evidence.mjs` | `hasWebCrypto()` ورفض صريح بلا بديل؛ لا بصمة placeholder |
| `src/pages/demo/governance.astro` | Sidebar إلى اليمين بعرض 236px (كان إلى اليسار بـ203px)؛ خلفية `#101019`؛ `h1` 800؛ خط يشمل Noto/Tahoma؛ حارس `[hidden]` لفراغ Ledger؛ خمس عينات؛ نص مقياس المخاطر؛ تسميات أقسام مطابقة |
| `src/pages/demo/developer-workbench.astro` | Route فعلي 200؛ 12 مسارًا من `src/server/api/routes.mjs`؛ مثال موسوم غير قابل للتشغيل؛ التحقق يفشل البناء لو أُضيف مسار غير مسجل |
| `tests/governance-demo-browser.e2e.mjs` | فحص الخمس فيكستات، route المطور، المودال/Escape/التركيز، تصفير المؤشرات، إخفاء الفراغ مع الأحداث، axe/overflow للـworkbench |
| `tests/governance-demo.test.mjs`, `tests/governance-evidence.test.mjs` | اختبارات حتمية للفيكستات والمقياس وفشل WebCrypto المغلق |

لم تُلمس الصفحة الرئيسية ولا `Hero/Header/Constellation`، ولم تُغيَّر أي تعليمة أو سياسة Git.

## 2. معايير الإغلاق

| المعيار | الحالة | الدليل | الحد |
|---|---|---|---|
| UX-01 قراءة كود revision | **PASS_VERIFIED** | `REFERENCE-SOURCE-NOTES.md` + `evidence/reference.bundle.{js,css}` بتجزئات SHA-256 و`meta` revision في `reference-source.html` | MagicPath MCP رفض بـ`EXTERNAL_AGENT_API_QUOTA_EXCEEDED` 50/50؛ القراءة من أثر النشر المثبّت لا من MCP |
| UX-02 تطابق 12 بندًا | **PARTIAL — لا PASS** | `UX-12-SCREEN-LOG.md` (12 صفًا) + 45 لقطة + `DIFF-SUMMARY.json` | 4 صفوف PARTIAL و4 DIFFERENT_INTENTIONAL وصف NOT_VERIFIED في جدول الـ16؛ الخط/الحركة/البيانات لم تُطابق بالكامل. المتطلب يقول لا PASS إلا بعد تحقق كامل |
| UX-03 حماية Hero/Header/Constellation | **PASS_VERIFIED** | `evidence/homepage/{before,after}-{1440,390}.png` متطابقة بايتًا (SHA متساوٍ) وRMSE 0.0% مع reduced-motion؛ `MEASUREMENTS-BEFORE/AFTER.json` | الالتقاط بحركة مخفّضة؛ الحركة العادية تُنتج فروقًا زمنية طبيعية |
| UX-04 حالات tool/approval/timeout/error/a11y | **PARTIAL** | approval/rejection صريح، `BLOCKED` عند غياب crypto، مودال/Escape/تركيز، axe صفر على 320/768/1440 | tool/timeout في تشغيل الوكلاء يخص P03/P21 ولا سطح UI له في المختبر العام |
| UX-05 جرد 12 قسمًا من المصدر | **PASS_VERIFIED** | 11 زرًا + مودال في `reference.bundle.js`؛ التقط 11+مودال على 1440 و10 على 390 (Secure Chat صفحة منفصلة) | — |
| UX-06 viewport/focus/keyboard/error | **PASS_VERIFIED (LOCAL)** | `GOVERNANCE-BROWSER-E2E.log`: 320/390/768/1440، صفر overflow، axe صفر، keyboard nav، Escape، خمسة أخطاء/حالات، انتهاء الجلسة، تصدير | لم يُختبر staging/VoiceOver/NVDA |
| UX-07 مثال Developer | **PASS_VERIFIED** | `/demo/developer-workbench/` 200؛ 12 مسارًا من السجل؛ مثال `POST /app/api/firewall/evaluate` موسوم **غير قابل للتشغيل**؛ فشل بناء عند مسار غير مسجل | لا endpoint حقيقي يُنفَّذ من العام |

## 3. قياسات المطابقة

من `evidence/PARITY-MEASUREMENTS.json` (Playwright/Chrome، state = جلسة جديدة):

| | المرجع | المرشح |
|---|---|---|
| 1440×952 sidebar | x1204 / 236 / 952 | x1204 / 236 / 952 |
| 1440×952 h1 | 30px / 800 | 30px / 800 |
| 390×796 h1 | 24px / 800 | 24px / 800 |
| خلفية | `#101019` (غلاف) | `#101019` (body) |
| Font | IBM Plex Sans Arabic أولًا | Plex Arabic ثم IBM/Noto/Tahoma/Arial |
| Overflow | 0 | 0 |

فرق البكسل side-by-side (RMSE 11–21%) يعكس اختلاف المحتوى والتنقل، ويُستخدم للمراجعة البشرية لا كدليل تطابق. لقطات المرجع التُقطت من نفس revision عبر Playwright بعد نجاح fallback؛ Browser Use لم يُستخدم.

## 4. التحقق المنفّذ

| الأمر | النتيجة |
|---|---|
| `npm run build` | PASS — 67 صفحة + `/demo/developer-workbench/` داخل `dist` |
| unit مركزة (11 ملفًا) | PASS 51/51 — `evidence/UNIT-TESTS.log` |
| `node tests/governance-demo-browser.e2e.mjs` | PASS — `evidence/GOVERNANCE-BROWSER-E2E.log` |
| `node --test tests/api-contract.test.mjs` | PASS 200/200 |
| `tests/secure-chat-browser.e2e.mjs` | BLOCKED — `/app/secure-chat/` 503 محليًا لغياب إعداد الحسابات؛ ليس فشلًا لهذا التغيير |
| `tests/design-system-browser.e2e.mjs` | NOT RUN — يتطلب `astro dev` على 4321 |
| MagicPath MCP | BLOCKED — الحصة 50/50 |
| staging/production | NOT VERIFIED — لا نشر |

## 5. حدود متبقية

1. **UX-02 لا يُغلق** حتى مطابقة البيانات/الخط/الحركة أو اعتماد الفروق رسميًا في P23–P25.
2. Sidebar mobile يبقى drawer بدل شريط المرجع؛ قرار قابلية استخدام موثق لا خطأ.
3. مقياس المخاطر 3×3 لم يُعتمد من مالك صراحةً؛ الحالة `DRAFT_NOT_APPROVED` معروضة ولا تحويل صامت.
4. لا تحميل لخط Google؛ `font-src 'self'` يمنعه، والفرق البصري محسوب.
5. Agent tool/timeout ليس له سطح في مختبر الحوكمة؛ يخص P03/P21/P24.
