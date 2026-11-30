# P21 — Outbox وحلقات الوكلاء والتعافي والتكامل بين المنتجات

**التاريخ:** 2026-11-30
**الحالة:** PARTIAL (محلي PASS، البيئة المستهدفة NOT VERIFIED)
**المعايير:** BE-04 KE-02 KE-03 KE-04 LD-04 QA-04

## ما نُفّذ

- **Outbox نسخة عقد:** `OUTBOX_EVENTS` + `OUTBOX_CONTRACT_VERSION` و`validateAgentEvent`؛ كل حدث يحمل `schema_version` من السجل. `event_id` صار UUID حتميًا من (tenant, idempotency key) ليعمل مع مفتاح uuid في Postgres ولن يتكرر.
- **Dispatch بlease:** `src/server/agents/outbox.mjs`؛ الالتقاط `FOR UPDATE SKIP LOCKED` في PG وclaim ذري في الذاكرة، الإرسال خارج المعاملة، ثم التسوية بشرط ملكية الlease. انتهاء الlease يعيده `recover`.
- **إعادة التشغيل:** `runtime.dispatchOutbox` و`runtime.recover`؛ يفكّان الleases المنتهية، ينهيان التشغيلات المنتهية، ويحوّلان محاولات المزوّد المعلقة إلى `UNCERTAIN` بلا أي نداء مزوّد.
- **Retry آمن فقط:** `eventRetrySafe`؛ أحداث المزوّد (مدفوعة) لا تُعاد بعد محاولة سابقة وتُسوّى `DEAD` مع عدّ `uncertain`. يدوي retry يستخدم `dueNow` ويحافظ على شكل الاستجابة.
- **مزوّد بلا مضاعفة:** `beginProviderAttempt` يعيد `should_call:false` لأي محاولة سابقة `STARTED/COMPLETED`؛ `reconcileProvider` لا يرسل طلبًا. الاستخدام يُجمع في `aigas_agent_runs.usage_*`.
- **Checkpoint/resume:** يدقق بصمة `approval_fingerprint`، ويعيد فحص العضوية/الإتاحة (load)، والسياسة، والحصة (`quotaCheck` fail-closed) قبل العودة إلى RUNNING.
- **Cancel/revoke:** `isActive` يُقرأ من الحالة الدائمة قبل الأداة وبعدها؛ نتيجة تُسقط و`CANCELLED` عند تغيّر الحالة/سحب الإتاحة. إعادة نفس مفتاح الخطوة/الأداة تُعيد النتيجة المسجلة ولا تنفّذ المعالج.
- **Bounded:** مهلة متبقية تُفحص قبل الأداة، وحد الخطوات/المهلة القائم محفوظ؛ `get` يعرض `steps/tools/elapsed_ms/usage`.
- **تدفق الخمسة:** `orchestrator` يدعم `chain` (افتراضي) و`independent`، مع handoff مربوط بالمؤسسة/النسخة/correlation، ويستمر في independent بعد فشل وكيل.
- **Migration:** `0055` تضيف lease columns + indexes + جدول `aigas_provider_attempts` + RLS/grants + أعمدة الاستخدام. لم تُطبّق على أي بيئة.

## التحقق

- `node --test tests/agent-runtime.test.mjs tests/agent-durable-outbox.test.mjs tests/agent-integration-flow.test.mjs` → **39/39 PASS**.
- حزمة agent الكاملة (7 ملفات): **56/56 PASS**.
- `node --test tests/*.test.mjs` → **574 PASS / 3 FAIL / 16 SKIP**؛ الفشل الثلاثة قديمة (GA4 ×2، secure-chat-db) وليست ناتجة عن هذا التغيير.
- `npm run build` → PASS (67 صفحة).
- `git diff --check` → PASS.

## السيناريوهات المغطاة

1. crash بعد COMMIT وقبل dispatch: runtime جديد يكتشف الحدث PENDING ويرسله مرة واحدة.
2. crash بعد الإرسال وقبل التسوية: انتهاء lease → إعادة تسليم نفس `event_id` مع sink idempotent (أثر واحد).
3. فشل DB عند claim: توقف آمن، بلا إرسال، الحدث يبقى PENDING ويُرسل لاحقًا.
4. Ledger غير متاح: رسالة `MANDATORY_EVIDENCE_UNAVAILABLE` القديمة ما زالت تمنع البدء/الأداة (اختبار قائم).
5. توقف المزوّد/عدم اليقين: لا نداء ثانٍ؛ `UNCERTAIN` مع عدّ usage ثابت.
6. إلغاء/سحب أثناء الأداة: النتيجة تُسقط وCANCELLED.
7. تدفق كامل للخمسة + replay بنفس الخطة بلا أحداث مكررة.
8. تشغيل مستقل لكل وكيل + integration اختياري (PARTIAL عند سحب منتج).

## المفتوح / غير المتحقق

- تطبيق `0055` على staging/production عبر بوابة P15/P16؛ لا كتابة إنتاج هنا.
- جدولة عامل dispatch حقيقي (cron/worker) خارج الاختبارات؛ الدوال الداخلية جاهزة لكن لا route/loop مجدول.
- sink الإرسال الحقيقي غير مهيأ؛ العقد يتطلب idempotency على `event_id` ولم يُختبر ضد وجهة خارجية.
- أرقام زمن/تكلفة إنتاجية حقيقية (P22/P32) NOT VERIFIED؛ القياس هنا محلي/اصطناعي.
