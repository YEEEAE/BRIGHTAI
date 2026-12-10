# R10.0 — Neon schema parity

**الحالة: BLOCKED / NOT VERIFIED.** قراءات Neon كانت للـmetadata والـcatalog فقط؛ لم تُقرأ صفوف بيانات عملاء، ولم تُنفذ SQL كتابة أو migrations.

## قاعدة مرشحة لا قاعدة مثبتة

- Project: `wispy-hat-00021838`، PG18، region `aws-us-east-2`.
- Branch: `br-bitter-river-b59dpz92`, name `production`, primary/default, state `ready`.
- Database: `neondb`.
- `Render` يُظهر أسماء `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL` للخدمة Node، لكن لا يتيح القيم. لا يمكن ربط الـhost/branch/database المسجلة بـNeon المرصود من أسماء المتغيرات وحدها.
- مشروع Neon ثانٍ `super-dream-61259417` اسمه `qc-staging`. وجوده يزيد ضرورة التحقق من اختيار المشروع/الفرع الصحيح، ولا يثبت أنه بيئة AIGAS.

## Catalog observations

`get_database_tables` أعاد جداول في schema `neon_auth` وschema `qc` (يشمل `qc.schema_migrations`)؛ لم تظهر جداول عامة بأسماء `aigas_*` ضمن catalog result. النتيجة ليست إثباتًا أن Render يستخدم هذا الفرع، ولا حُسمت حالة RLS أو grants أو constraints أو سياسات tenant isolation من قراءة الأسماء وحدها.

مصدر المستودع يحوي migrations مرتبة `0001` إلى `0065`; لا يمكن مقارنة applied migration ledger دون إثبات اتصال الخدمة بالفرع المستهدف. لا نعتبر اسمي `production` أو `qc-staging` دليلاً على غرضهما.

## مصفوفة parity

| عنصر | مصدر repo | فرع Neon المرشح | حكم |
|---|---|---|---|
| الهوية/الاتصال | env names فقط في Render | branch/db مرشح | NOT VERIFIED |
| migration head | حتى `0065` في source | لم تُقرأ سجلات `qc.schema_migrations` | NOT VERIFIED |
| AIGAS tables | migrations `public.aigas_*` في source | catalog يعرض `qc` و`neon_auth`, بلا AIGAS table names ظاهرة | POSSIBLE MISMATCH؛ linkage غير مثبت |
| RLS/FORCE RLS/policies | تعريفات migrations | لم تُفحص من فرع مؤكد | NOT VERIFIED |
| trial/workspace/membership/consent/product entitlements | schema requirements بالمستودع | لا صفوف ولا parity check موثق على target | NOT VERIFIED |
| revocation, audit, retention/purge scheduler | migrations/code | لا أدلة تشغيلية ميدانية | NOT VERIFIED |

## إجراء آمن بعد التحديد

1. يحدد المالك قاعدة/فرع الإنتاج الفعلي مع ربط آمن (دون مشاركة connection string في التقرير).
2. خذ snapshot/backup موثقًا وتأكد من الاستعادة على فرع اختباري؛ لا production migration الآن.
3. نفّذ catalog/schema diff read-only بين مصدر migrations وآخر migration مطبق، يشمل الجداول والسياسات والقيود والمنح؛ افحص RLS وtenant isolation.
4. إن ظهر drift، أعد migration rehearsal على فرع مؤقت مع `scripts/db-migration-rehearsal.mjs`; اكتب خطة additive/rollback مستقلة، ولا تشغلها على production دون موافقة صريحة.

لا migrations ولا snapshots أو تغييرات branches نُفذت في هذه المهمة.