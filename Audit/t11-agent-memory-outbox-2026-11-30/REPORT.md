# T11 — ذاكرة الوكلاء وhandoff وoutbox والتعافي

- **التاريخ:** 2026-11-30
- **الفرع/HEAD:** `main` @ `4d744ec0dead4c0f96a87cbb6b64ecd26659a423` + working tree المعدّل
- **البيئة:** macOS (darwin), Node `v22.23.5`, PostgreSQL `18.6 (Homebrew)` محلي فقط على `localhost:5433` بقواعد اصطناعية.
- **الأدلة الأصلية:** `E71-05`, `E71-08`.
- **الحالة:** PARTIAL محليًا. لا push/merge/deploy، ولا لمس staging/production/Neon/Cloudflare/DNS.

## ما تغير

1. **Handoff بلا محتوى:** `handoffAllowed` يرفض أي مفتاح لا ينتجه `buildHandoff` (`context`, `messages`, `prompt` …)، فيستحيل تمرير سياق أو تعليمات من وكيل إلى آخر عبر handoff.
2. **فصل تسلسل معاملات المخزن الذاكري:** `createMemoryStore.transact` صار يمر عبر طابور Promise، فلا يستطيع rollback معاملة أن يمحو كتابة معاملة متزامنة أخرى (لا lost update، ولا تشغيل مكرر لمفتاح idempotent).
3. **Backpressure وعدّاد backlog:** `countOutbox(tenant, statuses, runId)` في المحوّلين Postgres والذاكرة، و`dispatch` يعيد `remaining` = backlog الفعلي و`backpressure` عندما يتجاوز `OUTBOX_LIMITS.maxBacklog` (مع تجاوز اختياري للاختبار).
4. **فشل خطوة وسطية لا يُسقط الخطة:** `orchestrator` يلتقط الاستثناء لكل وكيل، يسجل `FAILED` مع `reason`، ويوقف السلسلة فقط؛ الوضع `independent` يكمل بقية الوكلاء. كما يعيد `reason` لفشل الأداة غير المرمي.
5. **تقليل المحتوى:** مخطط كتابة الذاكرة صار `max = MEMORY_LIMITS.maxValueChars` بدل حد أعلى ميت (4000) كان يُرفض لاحقًا بـ413؛ ونُظّفت وسوم `eventType/aggregateId` غير المستخدمة في أدلة الذاكرة.
6. **استمرارية السلالة (0056):** أضاف `0056_aigas_agent_run_handoff_lineage.sql` أعمدة `correlation_id` و`agent_version` و`handoff jsonb` على `aigas_agent_runs` مع فهرس correlation، وأصبح `createRun` يكتبها، فيقرأ العامل بعد إعادة التشغيل نفس الـhandoff بدل إعادة بنائه. لا محتوى في الأعمدة: handoff سجل معرّفات فقط.

## الملفات

- `src/server/agents/contracts.mjs`
- `src/server/agents/orchestrator.mjs`
- `src/server/agents/outbox.mjs`
- `src/server/agents/repository.mjs`
- `src/server/agents/runtime.mjs`
- `migrations/0056_aigas_agent_run_handoff_lineage.sql` (جديد)
- `scripts/migration-order.mjs` (إضافة 0056 إلى DELTA_ORDER)
- `tests/migration-order.test.mjs` (توسيع التوقّع إلى 0056 بلا تغيير المقام)
- `tests/agent-runtime.test.mjs` (توسيع العقد المتوقع بحقل `backpressure`)
- `tests/agent-t11-memory-handoff-outbox.test.mjs` (جديد، 10 اختبارات)
- `tests/agent-outbox-db.test.mjs` (جديد، PG18)

## التحقق المنفَّذ (على الشجرة النهائية)

| # | الأمر | النتيجة |
|---|---|---|
| 1 | `node --test tests/agent-t11-memory-handoff-outbox.test.mjs` | 10/10 PASS (exit 0) |
| 2 | `node --test tests/agent-runtime.test.mjs tests/agent-integration-flow.test.mjs tests/agent-durable-outbox.test.mjs tests/agent-memory.test.mjs tests/agent-kernel-t08.test.mjs` | 70/70 PASS (exit 0) |
| 3 | `node --test tests/agent-*.test.mjs tests/api-contract*.test.mjs tests/governance-*.test.mjs tests/kernel*.test.mjs tests/migration-order.test.mjs tests/model-enrollment.test.mjs` | 357 PASS / 5 SKIP / 0 FAIL (exit 0) |
| 3b | `node --test tests/migration-order.test.mjs` | 8/8 PASS، `0056` داخل fresh+delta (exit 0) |
| 4 | `KERNEL_AGENT_MEMORY_TEST_DATABASE_URL=… node --test --test-concurrency=1 tests/agent-memory-db.test.mjs` | 1/1 PASS (exit 0) — RLS/ACL/TTL/حذف على PG18.6 |
| 5 | `KERNEL_AGENT_OUTBOX_TEST_DATABASE_URL=… node --test --test-concurrency=1 tests/agent-outbox-db.test.mjs` | 1/1 PASS (exit 0) — unique idempotency + RLS + lease |
| 6 | `npm run build` | exit 0، 67 صفحة، `brightai-seo-coverage PASS` |
| 7 | `git diff --check` | exit 0 |

ملاحظة: تشغيل ملفَي DB في نفس عملية `node --test` بالتوازي أنتج `tuple concurrently updated` بسبب تعديل كتالوج الأدوار المشترك بين القواعد، وليس بسبب الكود؛ أُعيد التشغيل بالتسلسل (`--test-concurrency=1`) فنجح. لم يُعدّل أي اختبار لإخفاء الفشل.

## ربط المعايير (المقام ثابت: 83، بلا إضافة/حذف)

| المعيار | دليل محلي | الحالة |
|---|---|---|
| KE-01 | مصدر الهوية/المؤسسة عبر `authorize` لكل عملية، وعزل الذاكرة والـoutbox لكل tenant في الاختبارات والقاعدة | LOCAL PASS / TARGET NOT VERIFIED |
| KE-02 | خطة chain وindependent وفشل خطوة وسطية (رمي واستجابة) + bounded retries 3 ثم DEAD | LOCAL PASS / TARGET NOT VERIFIED |
| KE-03 | handoff مرتبط بـtenant/version/correlation ويُرفض أي مفتاح محتوى؛ RLS يمنع العبور | LOCAL PASS / TARGET NOT VERIFIED |
| KE-04 | كل وكيل يُفوَّض منفردًا، وفشل مستقل لا يلغي البقية | LOCAL PASS / TARGET NOT VERIFIED |
| R6-06 | durable outbox: idempotency فريد (23505)، lease حصري، recovery بلا صف جديد | LOCAL PASS / TARGET NOT VERIFIED |
| R6-07 | crash/restart: redelivery بنفس `event_id`، لا side effect ثانٍ للأحداث غير الآمنة | LOCAL PASS / TARGET NOT VERIFIED |

لم تُعدّل ملفات `Audit/R51/*.csv` أو `SCORECARD-83.csv` التاريخية، ولم يتغير المقام أو أي حالة Target؛ الإثبات أعلاه محلي فقط.

## Rollback

1. إعادة الملفات الخمسة إلى `HEAD` (`git checkout -- src/server/agents/{contracts,orchestrator,outbox,repository,runtime}.mjs`) وحذف اختبارَي T11 الجديدين.
2. `0056` إضافي فقط: أوقف الكتّاب، ثم `DROP INDEX aigas_agent_runs_correlation_idx; ALTER TABLE aigas_agent_runs DROP COLUMN handoff, DROP COLUMN agent_version, DROP COLUMN correlation_id;` إن لزم. إبقاء الأعمدة آمن ولا يغيّر سلوكًا؛ لا تحذف صفوف Runs.
3. عند تعطيل الإرسال: أوقف استدعاء `dispatchOutbox`/`retry` فقط؛ صفوف `aigas_outbox` تبقى PENDING ويمكن drain لاحقًا بلا فقد evidence. لا تحذف الصفوف ولا تلغِ الأدلة.
4. الذاكرة: تعطيل مسارات `memoryService.*` لا يحذف صفوفًا؛ استخدم `expireMemory`/`forget` المعتمدين عند الحاجة مع إيصال الحذف.
5. تنظيف موارد الاختبار: `dropdb aigas_t11_memory` و`dropdb aigas_t11_outbox` وإيقاف PG18 المؤقت على 5433.
