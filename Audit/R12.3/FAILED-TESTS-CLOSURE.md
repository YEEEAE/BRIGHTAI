# Failed Tests Closure — R12.3

## 1. التحقق المستقل من نتائج R12.2

شُغّل الأمر `node --test --test-concurrency=3 tests/*.test.mjs` على HEAD `5fde9c850a6c2f36f9be3454899506fa8d1dbac1` قبل التعديلات، فطابق أرقام R12.2:

- **953 PASS**
- **7 FAIL**
- **29 SKIP**
- الإجمالي: 989 اختبارًا.
- TypeScript: `npm run typecheck` → **0 errors** (279 ملفًا، 12 hints).

## 2. الاختبارات السبعة الفاشلة — السبب والتصنيف

كل الاختبارات السبعة في `tests/api-contract.test.mjs`:

1. `POST /auth/api/sign-up/email has an HTTP contract`
2. `POST /auth/api/sign-in/email has an HTTP contract`
3. `POST /auth/api/sign-in/email-otp has an HTTP contract`
4. `POST /auth/api/email-otp/send-verification-otp has an HTTP contract`
5. `POST /auth/api/email-otp/verify-email has an HTTP contract`
6. `POST /auth/api/email-otp/request-password-reset has an HTTP contract`
7. `POST /auth/api/email-otp/reset-password has an HTTP contract`

**السبب الجذري:** عقد اختبار قديم (`expectedStatus` يعيد `503` لكل `/auth/api/*` عند غياب إعداد Neon Auth)، بينما قرار R12.2 المعتمد (commit `2323fd10`) جعل الدخول Google فقط وأوقف مسارات البريد/OTP هذه وأرجع لها `404 AUTH_ROUTE_UNAVAILABLE` **قبل** الاتصال بالمزوّد (الأسطر 128-133 في `src/server/kernel/auth-proxy.mjs`). الاختبار الصريح `tests/auth-password-recovery.test.mjs` («Google-only portal denies all legacy credential entry paths before contacting Neon») كان يوثّق العقد الجديد وينجح.

**التصنيف:** عقود قديمة لم تعد تتوافق مع قرار معتمد، **وليست أخطاء منتج**.

**الإصلاح (بدون حذف أو إضعاف):**
- في `tests/api-contract.test.mjs`: إضافة `retiredAuthRoutes` بالمسارات السبعة، توقّع `404` لها، والتحقق **إضافيًا** من `error.code === 'AUTH_ROUTE_UNAVAILABLE'`، مع إبقاء `503` لبقية `/auth/api/*` غير المهيأة.
- لم يُحذف أي اختبار ولم تُغيَّر شروط المسارات النشطة.

**بعد الإصلاح:** 962 PASS / **0 FAIL** / 29 SKIP من 991 اختبارًا (أُضيف `tests/google-oauth-target.test.mjs` باختبارين لتحقق هدف OAuth). الدليل: `evidence/unit-tests.log` و`evidence/tests-summary.json`.

## 3. تصنيف 29 اختبارًا متجاوزًا ومبرر كل منها

### أ) 26 اختبارًا يعتمد قاعدة PostgreSQL معزولة (لم تُضبط متغيرات `*_TEST_DATABASE_URL` / `AIGAS_REQUIRE_DB_TESTS`)

مُبرر التخطي بالتصميم: الحزمة الافتراضية لا تتصل بقاعدة بيانات ولا تُنشئ بيانات؛ تُشغَّل اختبارات DB في هارنس PG18 معزول منفصل. R12.3 تحقق من طبقة DB عبر `db-migration-rehearsal` (PASS، 76 جدولًا، 16 حالة سلبية) وE2E المتصفح على PG18 حقيقي. القائمة:

| # | الاختبار المتجاوز | المجموعة |
|---:|---|---|
| 1 | P20-DB memory ACL, RLS and deletion receipts across two tenants | Agent/DB |
| 2 | outbox uniqueness, tenant RLS, expiry and an exclusive dispatch lease | Agent/DB |
| 3 | workspace creation replay is atomic, payload-bound and isolated by actor | API idempotency DB |
| 4 | durable cutoffs are actor-scoped and an older sign-out cannot clear a newer pending cutoff | Auth revocation DB |
| 5 | product entitlements: independent lifecycle, RLS isolation and no Kernel row | Entitlement DB |
| 6 | operator bootstrap and bounded exploration across five products | Exploration DB |
| 7 | Postgres: policy CRUD, priority, tenant isolation, permissions, metadata privacy and fail-closed log | Firewall DB |
| 8 | atomic metadata review is visible, independent, revocable and rolls back with decision | Firewall review DB |
| 9 | registry isolates tenants, revisions and independent expiring decisions | Registry DB |
| 10 | T10 registry lifecycle, policy publish/rollback/revoke and stale/revoked denial on PG18 | Registry DB |
| 11 | a ready database and configured auth answer 200 | Healthz readiness DB (`HEALTHZ_READY_DATABASE_URL`) |
| 12 | Human Gate: durable decisions, independent reviewer, isolation, concurrency, enforced effect, audit rollback | Human Gate DB |
| 13 | AU04 invitation: identity binding, provider acceptance, replay, expiry, cancellation and revoked inviter | Identity invitation DB |
| 14 | AU02/AU05/AU06/AU07 runtime: identity-scoped memberships, member races and policy lifecycle | Identity runtime DB |
| 15 | Kernel DB: real product state, tenant-scoped totals, activity and member roles | Kernel DB |
| 16 | Postgres: operator checkpoint, append concurrency, rotation, revocation and offline verification | Ledger anchor DB |
| 17 | Postgres dump/restore: restored events and operator checkpoints still verify offline | Ledger restore DB |
| 18 | Postgres + HTTP: durable event, readback, integrity/tamper, tenant isolation, roles, privacy, paging and rollback | Ledger DB |
| 19 | Risk Engine DB: persistence, version history, tenant/role rejection, races and atomic audit | Risk DB |
| 20 | Risk Engine: residual decisions and export persist with tenant and version guards | Risk residual DB |
| 21 | Chat policy, durable metadata, refusal and conservative cancellation on restricted runtime | Secure Chat DB |
| 22 | concurrent reservations are atomic per tenant | Secure Chat T16 (`CHAT_T16_TEST_DATABASE_URL`) |
| 23 | P06-A runtime: request, review, operator channel, closed activation, quotas and expiry | Trial DB |
| 24 | entitlement matrix: trial, paid, enterprise, limited role and isolation | Trial DB |
| 25 | tenant A cannot read or write tenant B trial content | Trial tenancy (`TRIAL_TEST_DATABASE_URL`) |
| 26 | legacy consent reuses the tenant and clock under concurrent requests | Unified trial DB |

### ب) اختباران يحتاجان نموذجًا محليًا حيًا (opt-in)

| # | الاختبار | المبرر | تحقق R12.3 مستقل |
|---:|---|---|---|
| 27 | live governed inference (needs `AIGAS_TEST_OLLAMA=1` and running Ollama) | يُتخطى افتراضيًا حتى لا تعتمد الحزمة على نموذج محلي | Ollama `qwen3.5:4b` شُغّل على `127.0.0.1` |
| 28 | real local synthetic completion carries model, tokens and correlation | يُتخطى افتراضيًا حتى `AIGAS_T16_LIVE_SYNTHETIC=1` | `AIGAS_T16_LIVE_SYNTHETIC=1 node --test tests/secure-chat-t16-live-synthetic.test.mjs` → **PASS** (`qwen3.5:4b`, tokens 24/7/31, correlation `eeec5733-a8b2-4922-b358-f8230a05ea0b`) — `evidence/t16-live-synthetic.log` |

### ج) اختبار واحد يحتاج هدفًا منشورًا

| # | الاختبار | المبرر |
|---:|---|---|
| 29 | a deployed target answers the same contract | يحتاج عنوان هدف منشور صريح؛ لا Node origin إنتاجي حاليًا. المرشح `b17c3753` أقدم من HEAD وليس هدف قبول إنتاج. |

## 4. ملاحظة شفافية — تشغيل هارنس PG الإضافي

`node scripts/verify-trial-local.mjs` أنشأ 12 قاعدة PG18 ونفّذ الحزمة مع `AIGAS_REQUIRE_DB_TESTS=true`، فأظهر **13 فشلًا إضافيًا على مستوى تحميل الملف** لأن الهارنس يوفّر فقط أسماء `*_TEST_DATABASE_URL` في `contractDatabaseFixtures` بينما اختبارات أحدث تستخدم أسماء أخرى (`KERNEL_AGENT_MEMORY_TEST_DATABASE_URL`, `REGISTRY_TEST_DATABASE_URL`, `TRIAL_TEST_DATABASE_URL`, `LEDGER_RESTORE_*`, `CHAT_T16_*`, …). هذا **لا علاقة له بإصلاحات R12.3** ولم يكن ضمن الحزمة الافتراضية (953/7/29)، وهو فجوة تسمية في هارنس الاختبار لا فشل منطق منتج. لم يُعدَّل هارنس الدبِ في هذه الجولة حفاظًا على نطاق المهمة، ويمكن إغلاقه لاحقًا بإضافة الأسماء إلى خريطة الهارنس.

## 5. الاستنتاج

- لا توجد اختبارات محذوفة أو مخففة.
- الحزمة الافتراضية خضراء بالكامل: **962 PASS / 0 FAIL / 29 SKIP**.
- كل متجاوز مصنّف بمبرر تشغيلي واضح، واثنان منها تحققا مستقلًا في R12.3، وطبقة DB تحققت عبر إعادة تمرين الترحيل والـE2E على PG18.
