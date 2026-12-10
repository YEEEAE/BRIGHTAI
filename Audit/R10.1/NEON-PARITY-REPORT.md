# Neon parity وعزل البيانات — R10.1

**الحالة: BLOCKED — قاعدة BRIGHT AI الصحيحة غير محددة.** لم تُقرأ جداول أو صفوف، ولم تُجر استعلامات كتابة أو migrations.

## ما عُرف

Neon MCP كشف مشروعًا مرشحًا `wispy-hat-00021838` بمنطقة Ohio وفرعين `production` و`default`. سجلات تدقيق سابقة تربطه بنظام QC و`qclevel.top`. لم يستخدم هذا المشروع ولم تُقرأ بياناته. وجود أسماء `DATABASE_URL` و`NEON_AUTH_BASE_URL` و`NEON_AUTH_JWKS_URL` في Render لا يثبت أنها تشير إلى BRIGHT AI.

## ما لم يثبت

| شرط R10.1 | الحالة |
|---|---|
| Neon Project ID وBranch ID الخاصان بـBRIGHT AI | BLOCKED |
| Database identity وRuntime role | NOT TESTED |
| Migration head وSchema parity | NOT TESTED |
| جداول session وtrial وconsent وentitlements وledger | NOT TESTED |
| RLS وFORCE RLS وtenant isolation | NOT TESTED |
| صلاحيات الدور وRetention/Revocation/Purge jobs | NOT TESTED |
| Backup/restore وrecovery | NOT TESTED |

لم يُستخدم مشروع QC ولا توجد قيمة `DATABASE_URL` أو secret في هذا التقرير.

## أثر الفجوة

لا يمكن ضبط Render candidate أو تشغيل Auth/trial E2E أو إعلان عزل البيانات دون قاعدة معزولة معروفة. تشغيل اختبار على مشروع QC غير مقبول. اختبارات parity التاريخية على بيئات أخرى لا تثبت parity لقاعدة Render الحالية.

## المطلوب من المالك

تحديد Project ID وBranch ID وDatabase name المخصصة لـBRIGHT AI مع إثبات أنها معزولة عن QC، ثم توفير secrets مباشرة في قناة إعداد آمنة/لوحة Render بعد موافقة منفصلة. قبل أي migration: migration plan، schema diff، backup/recovery، compatibility analysis، rollback، وموافقة صريحة. لا migrations في R10.1.