# R12.8.2-B — Security & Isolation Closure

**Scenario:** `AIGAS-SECURITY-ISOLATION-E2E-001`
**Status:** DONE — محليًا ضمن حدود التفويض
**Verdict:** **CONDITIONAL GO** محليًا / **NO-GO** للإنتاج حتى إجراءات المالك
**Date:** 2026-12-17

## 1. النطاق والحدود
- العمل كله محلي المصدر والتحقق؛ لا دفع، لا نشر، لا كتابة على إنتاج Neon/Render/Cloudflare/DNS/OAuth، ولا تدوير مفاتيح.
- لم يُنشأ مزوّد AI جديد ولم يتغير نموذج التشغيل: بوابة واحدة، Groq فقط، `GROQ_MODEL` من البيئة، ومفتاح `GROQ_API_KEY` القانوني.
- لم يُستخدم إلا مزوّد محلي حتمي ومصادقة محلية في السيناريو؛ لا معالجة بيانات عملاء ولا استدلال بعيد حقيقي.

## 2. الأدوار وأقل صلاحية PostgreSQL
- `aigas_runtime` يبقى `NOSUPERUSER NOBYPASSRLS`، ويُفعّل داخل المعاملة بـ`SET LOCAL ROLE`، ويُرفض DSN المالك (`OWNER_DSN_REFUSED`) قبل أي استعلام.
- أُغلقت ثغرة الإعداد: `requireRlsPosture` أصبح fail-closed في `NODE_ENV=production` حتى لو غاب `AIGAS_REQUIRE_RLS=true`.
- فحص RLS الدوري أكد أن `aigas_runtime` ليس مالكًا ولا يتجاوز RLS.

## 3. RLS على كل الجداول
- 80 جدول `aigas_*` بلا أي جدول RLS معطّل، وFORCE RLS قائم على جدولي محتوى Secure Chat وعلى جداول إضافية مقصودة.
- فحص `verify-runtime-rls.mjs` الكامل: **90/90 PASS** بعد تصحيح توقعات قديمة (تراكمت من 0066–0068) وليس بعد تخفيف الضوابط.

## 4. منع العملاء (Defense in Depth)
- أُضيف `migrations/0069_aigas_security_hardening.sql` (محلي فقط):
  - تثبيت سياسة `aigas_client_deny` RESTRICTIVE على كل جدول `aigas_*` يفتقدها (كانت 17 جدولًا بلا سياسة منع).
  - سحب EXECUTE من PUBLIC ومن `authenticated/anonymous/authenticator` عن دالة trigger `aigas_trial_ledger_reject_mutation()`.
  - تأكيد fail-closed داخل الترحيل عند أي جدول بلا RLS أو بلا منع أو دالة trigger قابلة للتنفيذ.
- لا توجد منح جداول لـ`authenticated/anonymous` على أي جدول `aigas_*`؛ وفحص `SET LOCAL ROLE authenticated` رفض القراءة بـ`42501`.

## 5. عزل المستأجرين — Firewall
- مستأجر A ينشئ قاعدة `DENY` مخصصة وتُطبق عليه؛ مستأجر B لا يراها ولا يحذفها ولا يطبق عليه أثرها؛ والعضو العادي ممنوع من الإدارة (`403`).

## 6. عزل المستأجرين — Risk Engine
- مستأجر A ينشئ أصلًا وتقييمًا؛ مستأجر B لا يرى الأصل في القائمة/التصدير ويحصل على `404` عند القراءة أو التعديل المباشر.

## 7. عزل المستأجرين — Human Gate
- مستأجر A ينشئ سياسة وطلب مراجعة؛ مستأجر B لا يرى الطلب ولا يستطيع اتخاذ قرار عليه (`404`) ويبقى الطلب `PENDING`.

## 8. عزل المستأجرين — Ledger
- مستأجر A ينشئ حدثًا ويحصل على تصدير موقّع؛ مستأجر B يحصل على `404` للحدث والتصدير، و`403` عند اختيار مساحة A؛ والعضو العادي لا ينشئ حدثًا (`403`).

## 9. عزل المستأجرين — Secure Chat
- نقطة النماذج تعيد هوية المستأجر الصحيحة فقط دون تسريب المستأجر الآخر.
- إلغاء B لطلب يحمل UUID خاصًا بـA لا يغيّر حالة طلب A؛ وإلغاء A الصحيح يغيّره. جداول المحتوى غير قابلة للقراءة بدور التشغيل (`42501`) ولا تملك مسار وصول.

## 10. عزل Kernel ومسار العمل والملخص الذكي
- لوحة Kernel تعيد المستأجر الصحيح وتفرض `403` عند اختيار مساحة مستأجر آخر حتى لعضو مسجّل.
- إنشاء مسار عمل + فحص Firewall + ملخص AI لمستأجر A نجح؛ محاولة B على نفس المسار رفضت `WORKFLOW_NOT_FOUND` قبل أي استدعاء مزوّد، ولا يوجد أي حدث للمسار في سجل B.

## 11. المصادقة والجلسات
- رفض طلبات بلا رمز (`401`)، ورمز موقّع بمفتاح أجنبي، وجمهور/مُصدر خاطئ، ودور `anonymous`، وحساب مُبطَل عبر `aigas_auth_revocations` (`401`).
- JWT يبقى EdDSA مع تحقق issuer/audience/age وتقييد UUID، وفحوص `auth-revocation-db` ناجحة.

## 12. CSRF والمسارات والمدخلات
- طلب كتابة بأصل خارجي أو بلا Origin يُرفض `403 ORIGIN_REJECTED` دون أي تغيير.
- مسار بفاصل مشفّر (`%2F`) يُرفض ولا يصل إلى API خاصة.
- التحقق من المخططات والحدود موجود في المشترك (`kernelHandler`) واختبارات T19 الأمنية 68/68 PASS.

## 13. التفويض المركزي والأدلة
- كل المنتجات تمر عبر `tenantGuard` + `requireProductAccess` + `setTenantScope` داخل معاملة، والهوية تأتي من JWT لا من الجسم.
- اختبارات DB أكدت أن RLS يخفي صفوف A عن نطاق B على Firewall/Risk/Human Gate/Ledger/Secure Chat/سجل التجربة، ورفض إدخال صف ب`tenant_id` أجنبي (`42501`).
- سجلات Ledger و`aigas_trial_ledger` ترفض التعديل/الحذف من دور التشغيل (append-only).

## 14. حماية الأسرار
- لا أسرار في الردود أو سجلات الخادم أو تقارير القبول؛ فحص كل استجابات السيناريو والسجلات لم يجد المفتاح الاصطناعي ولا الأسرار ولا سلسلة الاتصال.
- سياسة `GROQ_API_KEY` القانوني مع alias القديم كبديل عند الفراغ فقط دون دمج القيم المختلفة.

## 15. حوكمة معالجة AI وترتيب الحصة
- تحليل AI يرفض أي سيناريو غير مسجل بـ`403 PROCESSING_ENVELOPE_NOT_APPROVED` قبل أي استدعاء مزوّد، ورفض B لفحص A يحدث قبل المزوّد أيضًا.
- أُصلح ترتيب فحص الحصة في `explainTrialFirewall/Risk/Approval/Ledger`: تُستهلك محاولة الاستدلال داخل نطاق المستأجر قبل حل إعداد المزوّد، مع بقاء رفض الصلاحيات/المورد قبل أي استهلاك. `tests/trial-inference-quota-db.test.mjs` أصبح PASS.
- الحصة والحواجز والميزانية لم تُخفف؛ لا مزوّد أو نموذج جديد.

## 16. سلامة أدلة Ledger والبيانات
- حدث `kernel.workflow_summary.completed` مخزّن كبيانات تشغيلية فقط، لا يحتوي نص الملخص ولا المفتاح، ومرتبط بمسار عمل المستأجر.
- تصدير Ledger الموقّع نجح لمستأجر A، وسلسلة الفحص/التحقق واختبارات Ledger DB ناجحة.
- `0069` يسحب صلاحية تنفيذ دالة trigger من العملاء ويمنع أي تراجع مستقبلي صامت.

## 17. سيناريو القبول والتحقق النهائي
- `tests/security-isolation.e2e.mjs` → **15/15 PASS** على PostgreSQL 18 محلي بدور `aigas_runtime`، بمستأجرين اصطناعيين، والمنتجات الخمسة + Kernel، وفحوص DB مباشرة.
- `node scripts/verify-runtime-rls.mjs` → **90/90 PASS**.
- `node scripts/db-migration-rehearsal.mjs` → **PASS** (80 جدولًا، fresh/delta/resume/failureResume).
- `npm run typecheck` → **PASS** (0 errors / 0 warnings / 13 hints).
- `npm run build` → **PASS**.
- `node --test tests/*.test.mjs` → **1078 tests: 1045 pass، 0 fail، 33 skip**.
- `AIGAS_REQUIRE_DB_TESTS=true node --test tests/*-db.test.mjs` → **26/26 PASS**.
- `KERNEL-INTELLIGENCE-E2E-001` محلي → **PASS**.

## الملفات الرئيسية
- `migrations/0069_aigas_security_hardening.sql`
- `src/server/kernel/db.mjs`
- `src/server/trial/service.mjs`
- `scripts/verify-runtime-rls.mjs`
- `scripts/migration-order.mjs`
- `scripts/db-local-fixtures.mjs`
- `tests/migration-order.test.mjs`
- `tests/security-isolation.e2e.mjs`
- `Audit/R12.8.2-B/SECURITY-ACCEPTANCE.json`

## حدود معلنة
- الترحيل 0069 والتحقق من دور التشغيل على قاعدة الإنتاج يتطلبان قرار المالك وتنفيذه عبر مسار النشر المعتمد؛ لم يُطبّق شيء على الإنتاج.
- توقيع المختص لنقل المعالجة الاصطناعية الخارجية ما زال غير مسجل؛ فئة بيانات العملاء تبقى `NOT_APPROVED`.
- السيناريو استخدم مزوّد Groq محليًا حتميًا ومصادقة محلية؛ لم يُجرَ استدلال بعيد حقيقي في هذه المهمة.
- نتائج `KERNEL-INTELLIGENCE-E2E-001` وحدات الحماية القائمة تبقى محلية ولا تعني جاهزية إنتاج.

## إجراءات المالك المطلوبة
1. مراجعة وتطبيق `0069_aigas_security_hardening.sql` في البيئة المعتمدة ثم تشغيل rehearsal/RLS verifier قبل النشر.
2. تأكيد أن `DATABASE_URL` في الإنتاج بدور تسجيل دخول محدود مع `SET ROLE aigas_runtime` و`AIGAS_REQUIRE_RLS=true` (الإنتاج الآن fail-closed بدون RLS مفروضة).
3. تسجيل توقيع المختص لنقل المعالجة الاصطناعية أو الإبقاء على حجب بيانات العملاء.
4. تشغيل فحوص الصحة والجاهزية بعد النشر قبل فتح الحركة.

## درجة الجاهزية والقرار
- **جاهزية الأمان الهندسي المحلي:** 92/100
- **جاهزية النشر الإنتاجي:** 65/100 (تنتظر تطبيق المالك والتحقق)
- **الدرجة الإجمالية:** 78/100
- **القرار النهائي:** **CONDITIONAL GO** محليًا — **NO-GO** للإنتاج حتى إتمام إجراءات المالك أعلاه.


## تحديث R12.8.2-B.1 — إغلاق B-01/B-02 (2026-12-18)
- **B-01 مغلق:** طُبقت `0067` و`0068` و`0069` على فرع الإنتاج `young-frog-60183055`/`production` مع إيصالات `ops.aigas_migration_ledger` (55 صفًا، 80 جدولًا، 0 RLS معطل، 0 سياسة `aigas_client_deny` ناقصة).
- **B-02 مغلق:** تم التحقق من `aigas_app_login` و`aigas_runtime` على الإنتاج، ومن أن `/readyz/` على commit `d8ac9ecc8` يعيد `ready` عبر بوابة الجاهزية المقوّاة الجديدة.
- **الأدلة النهائية:** `Audit/R12.8.2-B.1/PRODUCTION-DB-CLOSURE.md` و`Audit/R12.8.2-B.1/PRODUCTION-DB-ACCEPTANCE.json`. الأدلة التاريخية أعلاه محفوظة كما هي.
