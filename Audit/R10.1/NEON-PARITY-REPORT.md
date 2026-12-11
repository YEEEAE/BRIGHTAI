# Neon parity وعزل البيانات — R10.1

**الحالة: هوية قواعد Neon محددة بالكامل، والسبب الجذري لفجوة RLS مكتشف ومغلق في المصدر. لم يُنفّذ أي DDL أو migration على أي قاعدة سحابية.**

قراءة الكتالوج تمت عبر Neon MCP بجلسة المالك (منظمة `brightai`, `org-weathered-leaf-02280732`). لم تُقرأ أي قيمة سر أو صف أعمال، ولم يُستخدم مشروع QC.

## مصفوفة المشاريع (مقاسة الآن)

| المشروع | المعرف | الفرع | الجداول | السياسات | منح مفتوحة (`authenticated`/`anonymous`) | سجل الترحيل | جداول بلا RLS |
|---|---|---|---|---|---|---|---|
| AIGAS Kernel | `young-frog-60183055` | `br-young-bird-b43proeb` | 31 | 2 | **124** | لا يوجد `ops` | 0 |
| BRIGHTAI Auth Staging | `rapid-smoke-85386515` | `br-cold-fog-be0qasyy` | 76 | 149 | 0 | 58 صفًا حتى `0062` | **2** |
| aigas-r51-synthetic-audit | `raspy-surf-09603889` | `br-noisy-frog-bdwi4d6d` | 54 | 112 | 0 | حتى `0047` | 0 |
| aigas-staging (قديم) | `lucky-salad-43566291` | مؤرشف | — | — | — | — | — |

المشروع الذي رصدته تقارير قديمة `wispy-hat-00021838` ليس مشروعًا في هذه المنظمة، ويرتبط بأدلة QC/`qclevel.top`؛ لم يُقرأ ولم يُستخدم.

## ربط كل خدمة بقاعدتها

- `brightai-auth-staging` → `rapid-smoke-85386515` / `neondb`، وNeon Auth على `ep-soft-firefly-bee0gzzl.neonauth.c-9.us-east-2.aws.neon.tech`.
- `brightai-r51-audit` → `raspy-surf-09603889` (مخطط قديم عند `0047`؛ الخدمة تعمل بـ`72050901`).
- `.env` المحلي → `young-frog-60183055` (قاعدة الإنتاج). لا يُستخدم للاختبارات.

## الفجوة المكتشفة والمغلقة: RLS على جدولي التجربة

`0060_aigas_trial_workspace.sql` أنشأ 11 جدولًا وفعّل RLS على 9 فقط، فبقي:

- `public.aigas_trial_auth_events`
- `public.aigas_trial_rate_limits`

بدون RLS. هذا لا يعني «جدولين بلا سياسة» فقط: بدون `ENABLE ROW LEVEL SECURITY` تصبح كل سياسة على الجدول بلا أثر، بما فيها `aigas_client_deny`، أي أن مسار الرفض نفسه كان معطلًا. القياس على staging أكد الحالتين (`tables_without_rls = 2`).

الإصلاح في المصدر:

- `migrations/0066_aigas_abuse_table_rls.sql`: يفعّل RLS على الجدولين، يضيف سياسة رفض صارمة لدور العميل، وسياسة `INSERT` فقط لأحداث المصادقة، وpostconditions تفشل بصوت عالٍ إن بقي جدول بلا RLS.
- `scripts/migration-order.mjs`: `DELTA_ORDER` ينتهي الآن بـ`0066`.
- `scripts/db-migration-rehearsal.mjs`: ثابت دائم — لا يوجد جدول `public.aigas_*` بلا RLS في أي طور.

## دليل الـrehearsal (محلي، PostgreSQL 18.6)

```text
npm run db:migration:rehearsal
result: PASS
fresh:  62 ترحيلًا، 76 جدولًا، 0 مفقود
delta:  63 ترحيلًا (آخرها 0066)، 76 جدولًا، 0 مفقود
resume: 76 جدولًا، 0 مفقود
failureResume: 76 جدولًا، 0 مفقود
negative: 16/16 PASS (بما فيها جداول RLS السلبية)
invariants: 4/4 ok
```

قبل الإصلاح كان الـrehearsal يكشف بالضبط الجدولين أعلاه في كل الأطوار؛ بعده لا يكشف شيئًا. الدليل الكامل: `Audit/R10.1/evidence/migration-rehearsal-2026-12-11.json`.

## حالة staging الفعلية (لم تُرقَّ بعد)

- 76 جدولًا و149 سياسة، لكن السجل عند `0062` بـ58 صفًا فقط؛ لا إيصالات لـ`0063–0065`: `0063` يستبدل دالة trial-start، و`0064/0065` أعمدة إضافية غائبة.
- أعمدة `0064` (`aigas_trial_assessments.details`) و`0065` (`aigas_trial_approvals.description`) **غائبة** (`information_schema` = 0).
- RLS ما زال ناقصًا على الجدولين، لأن `0066` لم يُطبّق هناك.
- `blockPublicConnections=false` و`allowedIps=[]`: العزل منطقي على مستوى المشروع، وليس شبكيًا.

لذلك staging **ليست** عند رأس المخطط، وأي مسار Trial Risk/Approval جديد سيفشل هناك. هذا سبب كافٍ لعدم اعتمادها كبيئة قبول نهائية قبل ترقية مخطط مصرح بها.

## قاعدة الإنتاج: خطر عالٍ وموثق

31 جدولًا فقط، سياسيتان، **124 منحة** إلى `authenticated`/`anonymous`، ولا `ops` schema ولا سجل ترحيل. أي migration عليها سيتجاوز رأس المخطط الحالي بعشرات الملفات. لم تُلمس، ولم يُجرَ عليها أي فحص كتابة. المعالجة تحتاج نسخة استعادة معزولة، خطة diff، وموافقة منفصلة — ليست ضمن R10.1.

## ما لم يُنفّذ

لا DDL، لا migration، لا تعديل أدوار، لا كتابة صفوف، لا لمس قاعدة الإنتاج، ولا نشر. كل ما سبق قراءة كتالوج + rehearsal محلي.

## المطلوب من المالك

1. اعتماد ترقية مخطط staging من `0062` إلى `0066` بخطة lineage آمنة: backup/restore point، تطبيق `0063→0066`، إثبات checksums، ثم إعادة تشغيل rehearsal على نسخة staging.
2. أو اعتماد مشروع Neon جديد ومعزول بالكامل كبيئة قبول، مع تطبيق كل الترحيلات من الصفر.
3. تأكيد أن Render candidate يستخدم قاعدة القبول المعتمدة فقط، وأن الإنتاج لا يُرقّى ضمن هذه الجولة.
4. قرار منفصل لمعالجة قاعدة الإنتاج (124 منحة، 2 سياسة) بعد خطة استعادة وموافقة صريحة.
