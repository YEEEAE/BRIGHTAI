# تقرير — استحقاقات المنتجات والقناة التجارية ورحلة PoV

التاريخ: 2026-11-30
HEAD: `44884295`
النطاق: KE-04 / PJ-04 / PJ-05، والموانع F08 / F15.

## 1. ما نُفّذ

### استحقاقات مستقلة للمنتجات
- جدول `aigas_product_entitlements` و`aigas_product_entitlement_events` في `migrations/0053_aigas_product_entitlements.sql`.
- نوع ترخيص `SUBSCRIPTION` / `PERPETUAL` / `ON_PREMISE`، وحالة `PENDING` / `ACTIVE` / `SUSPENDED` / `EXPIRED` / `REVOKED`.
- الترخيص الدائم بلا تاريخ انتهاء، والترخيص المحدد المدة يشترط نافذة صحيحة. الانتهاء يُشتق من وقت الخادم عند القراءة حتى قبل مهمة تنظيف.
- `Kernel` ليس صفًا ولا منتجًا ولا رسمًا مستقلًا. لا يوجد `product_slug='kernel'` في القيد.
- الكتابة عبر دالة مراجعة واحدة `aigas_set_product_entitlement` تتطلب مشغّلًا معتمدًا من سجل المشغلين، وليست خدمة ذاتية للمستأجر.
- `src/server/kernel/entitlements.mjs` يشتق الحالة ويقرأها، و`access.mjs` يدمجها كمصدر تجاري منفصل، و`administration.mjs` يربطها بمفتاح تفعيل المنتج.
- `policies.mjs` يضيف `entitlementPolicyGate`: الترخيص النشط لا يتجاوز `BLOCK` من Kernel.

### القناة التجارية والاستقبال
- `src/server/contact/enterprise-inquiry.mjs` لا يفتح القناة إلا عند `BRIGHTAI_INQUIRY_CHANNEL_KIND=TEST_INBOX` مع مرجع اعتماد ورمز وURL معتمد.
- تحقق server-side صارم: `submissionId` + `email` + `message` فقط؛ أي حقل إضافي يُرفض قبل الإرسال.
- Idempotency: إعادة نفس `submissionId` بنفس المحتوى تعيد نفس الإيصال دون إرسال ثانٍ؛ اختلاف المحتوى يعيد 409.
- Rate limit داخل العملية: 5 لكل 10 دقائق و20 لكل 24 ساعة لكل مفتاح عميل، مع `Retry-After`.
- لا يُعلن النجاح إلا بإيصال `received` من القناة يحمل `receiptId` و`receivedAt`.
- `enterprise-inquiry.ts` و`enterprise-request-modal.ts` يعرضان الإيصال، ويتعاملان مع 429 و409 دون إرسال بيانات إضافية.

### الأسعار والشروط
- `src/data/commercial-offer.mjs` هو المصدر الوحيد لأي سعر أو نموذج ترخيص أو SLA.
- السجل الافتراضي `NOT_APPROVED` بلا أسعار. `pricing.astro` يعرض حالة صريحة تمنع العرض التجاري غير الموافق، ولا يعرض رقمًا.
- `products/[product].astro` يوضح أن حالة العرض غير معتمدة، وأن Kernel مشمول، وأن المنتجات مستقلة.

### رحلة PoV والوصول
- `src/shared/access-journey.mjs`: لكل منتج أربع مراحل ثابتة: عرض ← تجربة ← نتيجة ← طلب وصول، مع مسار PoV ببيانات اصطناعية.
- `request-access.astro` يعرض جدول الرحلات الخمس ويذكر قناة الاختبار المعتمدة.
- `trial.mjs` يضيف `povLifecycle`: مرحلة، تنبيه انتهاء قبل 24 ساعة، وحذف/تصدير بحالة `PENDING_APPROVAL` بلا تنفيذ تلقائي.
- `buildPovReport` يضم `pov` إلى تقرير المخرجات؛ البيانات اصطناعية افتراضيًا ولا يوجد تحصيل أو تجديد أو تحويل تلقائي.

## 2. أدلة التحقق

| الدليل | الأمر | النتيجة |
|---|---|---|
| حزمة الاختبارات المركزة + العقد | `node --test tests/entitlements.test.mjs tests/commercial-offer.test.mjs tests/access-journey.test.mjs tests/enterprise-inquiry.test.mjs tests/pov.test.mjs tests/identity.test.mjs tests/trial.test.mjs tests/api-contract.test.mjs tests/product-navigation.test.mjs` | PASS — 230/230 |
| دورة الترخيص على PG18.6 مع RLS | `KERNEL_ENTITLEMENT_TEST_DATABASE_URL=... node --test tests/entitlement-db.test.mjs` | PASS — 1/1 |
| إيصال من قناة اختبار حقيقية عبر الخادم المبني | `node tests/conversion-recovery.e2e.mjs` | PASS — «durable loopback receipt, retry» |
| البناء | `npm run build` | PASS — 67 صفحة عامة |

ملاحظات الأدلة:
- اختبار DB استخدم قاعدة محلية معزولة على PostgreSQL 18.6، ودور `aigas_app_login` مع `SET ROLE aigas_runtime`، وأثبت: التفعيل، التعليق، الانتهاء، عزل مستأجر آخر، رفض `kernel`، ورفض دور المستأجر غير المشغّل.
- اختبار القناة استخدم صندوق اختبار HTTPS على loopback بمرجع اعتماد صريح، وأثبت إيصالًا حقيقيًا، idempotency، 409، 429، ورفض الحقول الإضافية والأصل غير الموثوق.
- لم تُستخدم أي بيانات عملاء أو مزود خارجي.

## 3. القيود والمفتوح

- `KE-04` و`PJ-04` ما زالا بحاجة إلى `PASS_VERIFIED` في البيئة المستهدفة (staging/production)؛ هذا التقرير LOCAL فقط.
- لا توجد أسعار أو SLA أو شروط خدمة معتمدة؛ الصفحة تعرض حالة `NOT_APPROVED` صراحة.
- قناة `TEST_INBOX` المحلية مخوّلة للاختبار فقط. لا توجد قناة إنتاج معتمدة، ولم يُدّعَ إرسال إنتاجي.
- Idempotency وrate limit داخل العملية ليسا مخزنًا دائمًا مشتركًا بين النسخ؛ relay مسؤول عن الحد الدائم. هذا قيد موثق لا ادعاء.
- تفعيل/تعليق الترخيص متاح عبر دالة DB وخدمة `setProductEntitlement`؛ لم يُضف مسار HTTP للمشغل في هذا النطاق.
- لا تحصيل مدفوع، ولا فاتورة، ولا تجديد تلقائي، ولا تحويل تلقائي من PoV إلى شراء.

## 4. الملفات الجوهرية
- `migrations/0053_aigas_product_entitlements.sql`
- `src/server/kernel/entitlements.mjs`
- `src/server/contact/enterprise-inquiry.mjs`
- `src/data/commercial-offer.mjs`
- `src/server/kernel/trial.mjs`
- `src/shared/access-journey.mjs`
