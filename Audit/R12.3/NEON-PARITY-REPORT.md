# Neon Parity Report — R12.3

**المصدر:** Neon MCP قراءة فقط (`list_projects`, `list_branches`, `run_sql` SELECTs، `get_neon_auth_config`) بتاريخ 2026-12-15. **لم يُنفذ أي DDL.** البيانات الخامة: `evidence/neon-parity.json`.

## 1. جدول الفروع

| المشروع / الفرع | الاستخدام | الجداول العامة | السياسات | RLS مفعّل / FORCE | جداول `aigas_*` بلا RLS | `aigas_runtime` | مصادقة Google | Trusted Origins |
|---|---|---:|---:|---:|---:|---|---|---|
| `young-frog-60183055` / `br-young-bird-b43proeb` (production) | **الإنتاج** | **31** | **2** | 31 / 0 | 0 | **غير موجود** | **standard** (client id مضبوط، secret محجوب) | `https://brightai.live` |
| `raspy-surf-09603889` / `br-noisy-frog-bdwi4d6d` (audit) | قاعدة المرشح | 76 | 152 | 76 / 18 | 0 | موجود (NOLOGIN، 163 منحة) | shared (client null) | `https://brightai-r51-audit.onrender.com` |
| `rapid-smoke-85386515` / `br-cold-fog-be0qasyy` (staging) | staging | 76 | 149 | 74 / 18 | **2**: `aigas_trial_auth_events`, `aigas_trial_rate_limits` | موجود (163 منحة) | shared (client null) | `https://brightai-auth-staging.onrender.com` |
| `lucky-salad-43566291` / `br-rough-wind-bdkmg13n` (staging قديم) | قديم | 62 | 125 | 62 / 15 | 0 | موجود | shared | — |

ملاحظات:
- `young-frog` يحتوي `neon_auth` (9 جداول، 0 مستخدمين/جلسات/حسابات)، ومخططه العام 31 جدولًا فقط (لا جداول `aigas_trial_*`، `aigas_auth_revocations`، `aigas_exploration_grants` …). `authenticated` لديه 124 منحة جدول و`neondb_owner` 217؛ لا يوجد دور `aigas_runtime`.
- `audit` هو الوحيد الحالي المتكافئ تقريبًا (76 جدولًا، 0 جدول `aigas_*` بلا RLS، 152 سياسة) لكنه مخصص للاختبار ولا يجوز استخدامه إنتاجًا.
- `rapid-smoke` يحتاج `0066` (جدولا trial auth events/rate limits بلا RLS) وليس إنتاجًا.
- مصادقة الإنتاج: `require_email_verification: true`, `allow_localhost: false`, Google oauth type `standard` (هذا هو المسار المطلوب لـGoogle الحقيقي)، بينما audit/staging يستخدمون Google `shared` بلا client.

## 2. الفجوة الحاسمة

تشغيل تطبيق Node الحالي (R12.2/R12.3) على `young-frog` **غير ممكن/غير آمن**:
- `activateRuntimeRole` يتطلب `SET LOCAL ROLE aigas_runtime` مع `NOSUPERUSER NOBYPASSRLS`؛ الدور غير موجود.
- `probeDatabase` مع `AIGAS_REQUIRE_RLS=true` يتطلب `aigas_auth_revocations` مع RLS+FORCE وصلاحيات، وجداول `aigas_trial_workspaces` ودالة `aigas_run_trial_retention` → سيعيد `SCHEMA_MISSING`/`PRIVILEGE_DENIED`.
- RLS الحالية على 31 جدولًا بلا FORCE (0) وسياسيتان فقط؛ المخطط الحالي يتطلب 76 جدولًا/سياسات أحدث (مقارنة audit 152 سياسة، 18 FORCE).
- حساب Google الإنتاجي جاهز من ناحية Neon (standard client) لكنه لا يُستخدم حتى يوجد Node origin + علم `AIGAS_GOOGLE_OAUTH_ENABLED=true`.

## 3. خطة الإغلاق المقترحة (تتطلب تفويض المالك — لا تنفيذ آلي)

1. **نسخة استعادة/فرع اختبار:** أخذ snapshot/فرع من `young-frog` (أو restore branch) وعدم لمس الإنتاج أثناء التجربة.
2. **تحديد دلتا الترحيل:** قياس فارق المخطط بين فرع الاستعادة والمخطط الحالي (`76 جدولًا`) وتطبيق ترحيلات `migrations/` ذات الصلة على فرع الاختبار مع سجل إيصالات؛ تشغيل `scripts/db-migration-rehearsal.mjs` كمرجع (PASS: 76 جدولًا) و`scripts/db-parity-diff.mjs`/`capture-catalog` للتحقق من صفر فروق.
3. **بوابة الجودة على الفرع:** التحقق من:
   - 76 جدولًا عامًا، 0 جدول `aigas_*` بلا RLS، FORCE RLS حيث يلزم، سياسات كافية (مقارنة audit)،
   - وجود `aigas_auth_revocations`, `aigas_auth_revocation_attempts`, `aigas_trial_workspaces`, `aigas_trial_ledger`, `aigas_trial_approvals`, `aigas_trial_assets/assessments/firewall_checks/sessions/consents` ودوال `aigas_run_trial_retention`/`aigas_purge_trial_workspace` مع منح `aigas_runtime` الصحيحة ومنع EXECUTE عن الأدوار العميلة.
4. **دور التشغيل:** إنشاء/ضبط دور تسجيل دخول محدود (مثل `aigas_app_login`) عضو في `aigas_runtime` مع كلمة مرور قوية/تدوير، وضبط `AIGAS_DB_RUNTIME_ROLE=aigas_runtime`؛ تشغيل `scripts/verify-runtime-rls.mjs` و`audit-runtime-posture.mjs` قراءةً على الفرع.
5. **اعتماد الإنتاج:** بعد نجاح الفرع، جدولة نافذة صيانة + نسخة احتياطية + تطبيق الترحيلات على `br-young-bird-b43proeb` مع إيصالات وتحقق فوري من 76/RLS/الدور. عدم نسخ بيانات staging/audit إلى الإنتاج.
6. **حسابات Auth:** لا تغيير على Google provider الإنتاجي إلا بعد التحقق من Redirect URI في Google Console؛ التحقق من `trusted_origins` و`allow_localhost=false` (متحققان حاليًا).

## 4. الحالة

- **الإنتاج:** NOT READY — مانع P0 (مخطط/دور/RLS).
- **audit:** صالح للاختبار فقط (76/152/0).
- **staging:** يحتاج إغلاق RLS لجدولين + تحديث commit؛ غير مستخدم كإنتاج.
