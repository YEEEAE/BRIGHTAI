# T05 — إغلاق عقود HTTP/API لكل عملية

- **التاريخ:** 2026-11-30
- **الفرع:** `main` (دون إنشاء فرع أو worktree)
- **SHA الأساس:** `c14199e4d0d4fd27281daa199d6092b0aa97516a`
- **حالة الشجرة:** تعديلات T05 غير مُلتزمة (working tree)؛ لم يُنفَّذ commit/push/deploy.
- **نطاق التنفيذ:** `src/server/api/` و`tests/` فقط. لم تُلمس قواعد بيانات أو بيئات إنتاج.

## الحصيلة

| البند | القيمة | الدليل |
|---|---|---|
| مسارات السجل | 71 | T05-E1 |
| سلوكيات methods (بما فيها HEAD) | 118 | T05-E1 |
| عمليات منشورة في العقد | 90 | T05-E1 |
| HEAD ‏(projection من GET) | 28 | T05-E1 |
| ملفات TS wrappers | 61 (58 داخل السجل + 3 خارج المقام) | T05-E2 |
| داخل المقام | 118/118 مُتحقَّق | T05-E3 |
| خارج المقام موثّق | 3 (SSO start/callback، docs/openapi.json) | T05-E2 |

## التغييرات

1. `src/server/api/coverage.mjs` (جديد)
   - يشتق register ‏118 سلوكًا من `routes.mjs` (مصدر الحقيقة) ويربط كل سلوك بملف handler وبفئة authorization من الكتالوج المنشور.
   - يسجل الأسطح الثلاثة خارج المقام بسبب وطريقة تحقق ودليل لكل منها؛ SSO و`/docs/openapi.json` تبقى خارج حارس `/api` عمدًا.
2. `src/server/api/openapi.mjs`
   - يضيف `x-aigas-coverage` (71/118/90/28 + outsideScope) إلى المستند المولّد. إضافة وصفية فقط؛ لم يتغير أي مسار أو schema أو status أو envelope، لذا بقي إصدار العقد `2026-11-30.1` دون bump.
3. `tests/api-contract-coverage.test.mjs` (جديد، 10 اختبارات)
   - تطابق السجل/الكتالوج/المستند، وجود handler واحد يصدر method، schema الطلب للكتابة فقط، schema الاستجابة لكل non-HEAD، رفض حقول الهوية (`tenantId/tenant_id/workspaceId/workspace_id/principalId/actorId/actor_id`) في كل مخططات الكتابة + حظر قراءتها من `body` في `src/pages`.
   - إثبات سلسلة `method → handler → authorization → service → DB` ستاتيكيًا (BFS حتى عمق 3) لكل مسارات `/app/api` (49/49).
   - مطابقة 61 wrapper بلا تكرار أو فقد، وتوثيق 409/422 كمسارات مصدر حقيقية.
4. `tests/api-contract-status.test.mjs` (جديد، 10 اختبارات)
   - 401/403/405/429/503 من handlers حقيقية على target محلي اصطناعي (بلا DB أو مزوّد أو بيانات عملاء).
   - 409/422 على حدود الـadapter التي تحوّل كل خطأ منتج إلى `aigas-error-v2`؛ مع التحقق من حفظ `Retry-After` و`dependencyStatus` وعدم الثقة بجسم غير تابع للتطبيق.
   - HEAD بلا جسم مع نفس status و`X-Request-ID` لكل طلب، وتكافؤ المسار مع/بدون slash، ورفض idempotency غير المعلن.

## الأوامر ونتائج exit code

| # | الأمر | exit | النتيجة |
|---|---|---|---|
| 1 | `node --test tests/api-contract.test.mjs` | 0 | 200/200 PASS — تنفيذ 118 method + OPTIONS/405 + 400/401/403/503 |
| 2 | `node --test tests/api-contract-catalog.test.mjs` | 0 | 8/8 PASS — 90/90 عملية مطابقة |
| 3 | `node --test tests/api-contract-coverage.test.mjs` | 0 | 10/10 PASS |
| 4 | `node --test tests/api-contract-status.test.mjs` | 0 | 10/10 PASS |
| 5 | الأربعة معًا | 0 | 228/228 PASS، 0 fail، 0 skip |
| 6 | `npm run build` | 0 | 67 صفحة + sitemap + `x-aigas-coverage` داخل المستند المولّد |
| 7 | `git diff --check` | 0 | لا أخطاء مسافات |

## تغطية الحالات المطلوبة

| الحالة | المسار الحقيقي | النتيجة |
|---|---|---|
| 401 | `GET /app/api/kernel/members/` | PASS (T05-E4) |
| 403 | `POST /api/enterprise-inquiry/` بـOrigin غير موثوق | PASS (T05-E4) |
| 405 | `PATCH /app/api/agents/runs/` + `Allow: POST` | PASS (T05-E4) |
| 429 | `POST /api/security/csp-report/` بعد 120 طلبًا/دقيقة | PASS (T05-E4) |
| 503 | `GET /readyz/` + `dependencyStatus` | PASS (T05-E4) |
| 409 | mapping من جسم خطأ منتج (DB state غير متاح محليًا) | PASS على الحدود؛ المسار المصدر مُثبت ستاتيكيًا (T05-E3) |
| 422 | mapping من جسم خطأ منتج؛ مصدره في risk-engine/secure-chat/kernel | PASS على الحدود (T05-E3/E4) |

## هوية الطلب

- لا يوجد أي مخطط كتابة يقبل `tenantId/tenant_id/workspaceId/workspace_id/principalId/actorId/actor_id`: اختبار حقن على **كل** أمثلة الطلبات المنشورة يفشل كما يجب (T05-E3).
- لا يقرأ أي handler في `src/pages` هذه الحقول من الجسم؛ الهوية تأتي من الجلسة/التوكن عبر طبقة `authenticate/kernelHandler/proxyAuth`.

## خارج المقام (موثّق صراحةً)

| السطح | السبب | التحقق |
|---|---|---|
| `GET /auth/sso/start` | إعادة توجيه إلى IdP خارجي، ليست API JSON | static contract |
| `GET /auth/sso/callback` | يستهلك معاملات IdP ويعيد التوجيه | static contract |
| `GET /docs/openapi.json` | أثر build مُ prerender من نفس السجل | generated artifact |

## ما لم يُتحقق (حدود صادقة)

- 409/422 **بسلوك مخزَّن حقيقي** يحتاج قاعدة بيانات بحالة أعمال؛ لم يُستخدم target قاعدة بيانات في هذه الجولة. المُثبت: مسار المصدر + mapping المغلف.
- البيئات المستهدفة (staging/production) وIdP حي وNeon/Cloudflare: NOT VERIFIED ولم تُلمس.
- لم يُغيَّر أي إصدار API؛ لا حاجة إلى migration لمسار.

## خطة التراجع

1. حذف الملفات الجديدة `src/server/api/coverage.mjs` و`tests/api-contract-coverage.test.mjs` و`tests/api-contract-status.test.mjs`.
2. إرجاع `src/server/api/openapi.mjs` إلى `HEAD` (حذف استيراد coverage وكتلة `x-aigas-coverage`).
3. إعادة تشغيل `node --test tests/api-contract.test.mjs tests/api-contract-catalog.test.mjs` — يجب أن يعود 208/208 PASS كما في خط الأساس، و`npm run build` لإعادة توليد المستند دون الكتلة.
4. لا توجد تغييرات بيانات أو عقود تحتاج rollback إضافي.

## evidence IDs

- **T05-E1:** counts المطبوعة من السجل/الكتالوج (`71/118/90`) داخل T05-E3.
- **T05-E2:** اختبار «all 61 TS wrappers…» + «SSO and the prerendered OpenAPI…».
- **T05-E3:** `tests/api-contract-coverage.test.mjs` 10/10 PASS.
- **T05-E4:** `tests/api-contract-status.test.mjs` 10/10 PASS.
- **T05-E5:** `tests/api-contract.test.mjs` 200/200 PASS.
- **T05-E6:** `tests/api-contract-catalog.test.mjs` 8/8 PASS.
- **T05-E7:** `npm run build` exit 0 (67 صفحة).
- **T05-E8:** `git diff --check` exit 0.
