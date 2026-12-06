# AUTH R4 — التحقق من قاعدة البيانات

**الهدف:** Neon Staging `rapid-smoke-85386515` / `br-cold-fog-be0qasyy` / `neondb`.

## 1. الحالة قبل الترقية (مرصودة)

- 63 جدولًا عامًا، 126 سياسة، 18 FORCE RLS.
- ledger: **54 APPLIED**، head `0058_aigas_auth_revocations.sql`.
- تحقق البصمات: **54/54 مطابقة** لـ SHA-256 لملفات `migrations/` (مقارنة آلية محلية).
- المعلّق: `0011`, `0012`, `0013`, `0019` (upgrade-only، مستثناة من ترتيب التثبيت الجديد) + `0059`–`0062`.

## 2. نقطة الاستعادة

| النوع | المعرف | الحالة |
|---|---|---|
| Snapshot | `snap-misty-block-bef0av39` (r4-staging-before-0062) | موجود (حد snapshots على الخطة المجانية يمنع إنشاء snapshot جديد: HTTP 422 `snapshots limit exceeded`) |
| فرع استعادة | `br-noisy-sunset-be1uyox9` (r4-staging-pre-0059) | **ready**، LSN `0/21F5858`، منشأ `parent-data` |
| اختبار استعادة سابق | `br-autumn-smoke-beuefegi` | مستعاد من snapshot، `restore_status: restored`، وطُبّقت عليه 0059–0062 سابقًا |

الاستعادة إلى فرع معزول مُثبتة عمليًا (الفرع المرجعي أعلاه). الاستعادة الفورية تغطي نافذة `history_retention_seconds = 21600` (6 ساعات) على Staging.

## 3. تطبيق 0059 → 0062

الطريقة: كل ترحيل نُفِّذ في **معاملة واحدة** تضم عبارات المخطط + إيصال `ops.aigas_migration_ledger` بالبصمة نفسها (نفس عقد `applyMigration` في `scripts/migration-order.mjs`). استُخدم Neon SQL API مع تقسيم العبارات (يرفض API العبارات المتعددة المُجهَّزة).

| الترحيل | SHA-256 | إيصال |
|---|---|---|
| `0059_aigas_account_deletion_requests.sql` | `67bcddea00ccde1a…e507fc` | APPLIED |
| `0060_aigas_trial_workspace.sql` | `b2803c5cdd9d1550…1a9403` | APPLIED |
| `0061_aigas_trial_lifecycle_authorization.sql` | `89223f82f7622eaf…f1380d` | APPLIED |
| `0062_aigas_auth_revocation_recovery.sql` | `0c7c67196a63d6e0…dccf4` | APPLIED |

**إثبات أمانة المحتوى:** `compare_database_schema(staging, base=br-autumn-smoke-beuefegi)` أعاد **diff فارغًا (0 بايت)**. الفرع المرجعي بُني آليًا من ملفات المصدر، فتطابق المخططين يثبت أن التطبيق ينتج العقد نفسه.

## 4. الحالة بعد الترقية

- ledger: **58 APPLIED**، head `0062_aigas_auth_revocation_recovery.sql`، صفر FAILED.
- 76 جدولًا عامًا، 149 سياسة، **18 FORCE RLS**، 16 جدول `aigas_trial_*` بـRLS مفعّل و36 سياسة عليها.
- `aigas_trial_lifecycle` موجود (NOLOGIN، NOSUPERUSER، NOBYPASSRLS).
- الدوال الأمنية: `aigas_run_trial_retention`, `aigas_purge_trial_workspace`, `aigas_start_trial_workspace`, `aigas_is_trial_workspace`, `aigas_trial_rate_limit`, `aigas_trial_ledger_reject_mutation` — كلها مملوكة `neondb_owner` و`search_path = pg_catalog, pg_temp`.
- التطبيق القديم المنشور بقي `ready` بعد الترقية (`database: READY`)، لأن الترقية إضافية.

## 5. مصفوفة الصلاحيات (كتالوج + سلوك)

| الفحص | النتيجة | الطريقة |
|---|---|---|
| `aigas_runtime` EXECUTE على `aigas_run_trial_retention` | **false** | `has_function_privilege` |
| `aigas_runtime` EXECUTE على `aigas_purge_trial_workspace` | **false** | كتالوج |
| `aigas_runtime` EXECUTE على `aigas_start_trial_workspace` | true (مقصود) | كتالوج |
| `aigas_runtime` UPDATE على `aigas_trial_workspaces` | **false** | كتالوج |
| `aigas_runtime` UPDATE/DELETE على `aigas_trial_ledger` | **false** | كتالوج |
| `aigas_trial_lifecycle` EXECUTE على scheduler | true (مقصود) | كتالوج |
| `aigas_trial_lifecycle` SELECT على assets/ledger/workspaces/tenants | **false** | كتالوج |
| سلوكي: `SET LOCAL ROLE aigas_runtime; DELETE FROM aigas_trial_workspaces` | **42501 permission denied** | تنفيذ فعلي في معاملة |
| سلوكي: `SET ROLE aigas_trial_lifecycle; SELECT count(*) FROM aigas_trial_assets` | **42501 permission denied** | تنفيذ فعلي |
| سلوكي: `SET ROLE aigas_trial_lifecycle; SELECT aigas_run_trial_retention(false)` | **0** (نجح) | تنفيذ فعلي |
| سلوكي: `SET ROLE aigas_runtime; SELECT aigas_run_trial_retention(false)` | **42501 permission denied on function** | تنفيذ فعلي |
| سلوكي: `aigas_runtime` INSERT لأصل بـ`tenant_id` غير مطابق للنطاق | **RLS violation 42501** | تنفيذ فعلي |

**تنظيف:** منح العضوية المؤقت اللازم لـ`SET ROLE` أُزيل؛ حالة `pg_auth_members` عادت مطابقة للحالة الأصلية (admin=true, inherit=false, set=false، grantor=`cloud_admin`) لكلا الدورين. لا صفوف تجريبية متبقية (`trial_assets = 0`, `trial_workspaces = 0`, `trial_deletions = 0`).

## 6. التحقق من سلوك دورة الحياة محليًا (PG 18.6)

- `tests/trial-tenancy-db.test.mjs`: عزل Tenant A/B PASS.
- `tests/auth-revocation-db.test.mjs`: قطع الإبطال الذري واستعادة المحاولة PASS.
- `tests/trial-workspace.e2e.mjs`: مسار كامل إنشاء → موافقة → انتهاء → purge PASS مع axe.

## 7. الإنتاج (قراءة فقط)

| العنصر | القيمة |
|---|---|
| Public tables | 31 |
| RLS policies | 2 |
| أدوار `aigas*` | 0 |
| `ops.aigas_migration_ledger` | غائب |
| `aigas_auth_revocations` / `aigas_self_service_trials` / `aigas_trial_workspaces` | غائبة |
| `neon_auth` schema | موجود، 9 جداول |
| الحجم | 9.9 MB |

لم يُنفَّذ أي تعديل على الإنتاج. خطة الترقية في [AUTH-R4-RELEASE-APPROVAL.md](AUTH-R4-RELEASE-APPROVAL.md) و[AUTH-R4-PRODUCTION-VERIFICATION.md](AUTH-R4-PRODUCTION-VERIFICATION.md).

## 8. ملاحظات هندسية

- 0060 يفعّل RLS على جداول التجربة دون `FORCE`، ويستخدم سياسة `aigas_client_deny` RESTRICTIVE لأدوار API بدلًا من FORCE؛ هذا مقصود لأن دوال `SECURITY DEFINER` المالكة يجب أن تعمل. العقد مطابق للمصدر (diff = 0).
- 0059 يعتمد على `neon_auth."user"` — موجود على Staging والإنتاج.
- `scripts/apply-migrations.mjs` لم يُستخدم مباشرة لأن DSN المحلي الوحيد المتاح يشير إلى فرع اختبار قديم (`ep-holy-shape`) لا إلى Staging، و`.env` الرئيسي يشير إلى **الإنتاج** (`ep-quiet-resonance`)؛ لم يُستخدم أي منهما على Staging.
