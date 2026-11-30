# P108 — Developer Workbench من سجل العقود الحقيقي

> التاريخ: 2026-11-30 · HEAD: `9a36a20d` · النطاق: محلي فقط؛ لا نشر، لا كتابة بعيدة، لا استدعاء مزوّد.

## 1. ما تغيّر

| الملف | التغيير |
|---|---|
| `src/server/api/contract-catalog.mjs` | كتالوج مشتق من `routes.mjs` + مخططات الطلب/الاستجابة؛ 90 عملية، 71 مسارًا، 12 عائلة، تفويض/نطاق/حدود/أخطاء/إصدار/أمثلة. |
| `src/server/api/request-schemas.mjs` | تصدير `requestSchemaFor(path, method)` وإعادة استخدامه في `bodySchemaFor` بلا تغيير سلوكي. |
| `src/pages/demo/developer-workbench.astro` | Explorer كامل: 90 بطاقة، فلاتر، تبويبات curl/Node/Python، نسخ، محاكاة محلية، deep links `#op-*`. |
| `src/scripts/developer-workbench.ts` | طبقة تحسين فقط: نسخ من DOM، تبديل التبويبات، الفلاتر، إظهار المحاكاة؛ **بلا `fetch`**. |
| `src/pages/docs/api-contract.astro` | عقد قابل للتحقق: جدول 90 صفًا وروابط عمق إلى Workbench. |
| `src/pages/docs.astro` | رابط إلى عقد API. |
| `src/server/seo/indexability.mjs` | استبعاد `/docs/api-contract/` من sitemap لأنه noindex (مثل design-system). |
| `docs/API-CONTRACT-WORKBENCH.md` | spec التوليد والتحقق وقواعد البيانات الوصفية. |
| `tests/api-contract-catalog.test.mjs` | 7 اختبارات: تطابق السجل، metadata، تحقق أمثلة الطلب، عدم وجود endpoint مخترع أو token. |
| `tests/governance-demo-browser.e2e.mjs` | فحص Workbench: نسخ/تبويبات/فلاتر/محاكاة، 90 بطاقة، axe/overflow، ومنع أي طلب mutating. |

## 2. قرارات

- **لا endpoint وهمي:** لا يوجد مسار حوكمة مخترع في الكتالوج أو الأمثلة؛ كل صف من `routes.mjs`.
- **فصل النسخ عن التنفيذ:** الأمثلة تُنسخ نصيًا. «محاكاة محلية» تعرض استجابة اصطناعية من مخطط الاستجابة فقط، ولا تُرسل طلبًا.
- **بلا أسرار:** التفويض يظهر كـ`Bearer <workspace-session>` أو `Cookie: <session-cookie>`؛ لا JWT أو token حقيقي.
- **العدد 108:** كان صفوف طريقة/مسار تاريخية (يشمل HEAD). الفهرس الحالي يقرأ العدد من المصدر (90 عملية بلا HEAD) ولا يعيد استخدام 108 كمقام ثابت.

## 3. التحقق

| الأمر | النتيجة |
|---|---|
| `npm run build` | PASS — 67 صفحة عامة + `/demo/developer-workbench/` و`/docs/api-contract/` في `dist` |
| `node --test tests/api-contract-catalog.test.mjs` | PASS 7/7 |
| `node --test tests/api-contract.test.mjs` | PASS 200/200 |
| `node tests/governance-demo-browser.e2e.mjs` | PASS — نسخ/تبويبات/فلاتر/محاكاة، 320/390/768/1440، axe 0، لا طلبات mutating |
| `node --test tests/governance-demo.test.mjs tests/governance-evidence.test.mjs tests/agent-contract-matrix.test.mjs tests/seo-build.test.mjs` | PASS 17/17 |
| `node --test tests/sitemap-regression.test.mjs tests/seo-redirects.test.mjs` | PASS 6/6 |
| GET `/demo/developer-workbench/` | 200 (653,063 بايت) |
| GET `/docs/api-contract/` | 200 (117,658 بايت) |
| GET بلا slash | 301 إلى النسخة المائلة، وليس 404 |

## 4. الموانع المرتبطة

| المانع | الحالة بعد هذا العمل | الحد |
|---|---|---|
| **F15** — Workbench غير متاح حيًا / مثال مسار غير مسجّل | **PARTIAL محليًا:** `/demo/developer-workbench/` 200، 90 عملية من السجل، لا endpoint مخترع. | الحي ما زال 404 في تقرير R51 حتى نشر مصرّح؛ لا ادعاء إغلاق حي. |
| **F16** — اكتمال الزحف/البصري/الوظيفي | **PARTIAL:** Workbench E2E (نسخ/فلاتر/محاكاة/axe/overflow) وروابط العقد 90/90. | الزحف الكامل والتحقق المصادق لكل دور/منتج NOT VERIFIED. |

## 5. حدود

- التنفيذ الحقيقي المصادق لكل عملية لم يُختبر هنا؛ يحتاج جلسة وبيانات وبيئة معتمدة.
- المحاكاة تعرض أول فرع لمخطط Union، وليست تنبؤًا لكل حالة منتج.
- `HEAD` مدرج في السجل التشغيلي لكنه ليس عملية مستقلة في الفهرس.
- staging/production وMagicPath/Publish غير متحققين.
