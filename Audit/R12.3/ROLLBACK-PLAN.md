# Rollback Plan — R12.3

## 1. قبل أي تغيير (استعداد)

1. احفظ: SHA الحالي لكل خدمة، متغيرات Render (أسماء + قيم غير سرية)، Custom Domains، DNS/CNAME، Worker routes وإعدادات Cloudflare، إصدارات Neon (LSN/فرع استعادة).
2. تحقق من استرجاع فرع Neon/backup ونجاح `db-migration-rehearsal`؛ أوقف التنفيذ إذا تعذر ضمان الاسترجاع.
3. لا تحذف جداول/بيانات أثناء التراجع؛ الترحيلات forward-only تبقى (بما فيها `aigas_auth_revocations`) لتجنّب فقدان الحالة.

## 2. تراجع مصادقة Google (أسرع مسار)

- اضبط `AIGAS_GOOGLE_OAUTH_ENABLED=false` على خدمة Node (أو أعد النشر بالقيمة `false`)، وأعد تشغيل الخدمة. يتوقف بدء/إكمال Google فورًا، وتبقى الصفحات العامة/المصادقة غير المتاحة بحالة آمنة. لا تعطل `AIGAS_REQUIRE_RLS` أو التحقق من SHA.
- إن كان العطل من إعداد Neon Auth (Google provider/Trusted Origins): استعد الإعداد السابق الموثق في Neon Console؛ لا تحذف مستخدمين/جلسات.

## 3. تراجع إصدار Node

1. أعد نشر آخر SHA إنتاجي سليم المثبت (Render deploy للـSHA السابق أو إعادة تفعيل النشر السابق) مع `AIGAS_RELEASE_SHA` المطابق و`AIGAS_REQUIRE_PINNED_RELEASE=true`. لا تخفّض التحقق لتجاوز فشل.
2. تحقق: `/readyz/` 200 وcommit=SHA، 7 مسارات 200/301 صحيحة، `/auth/sign-in/` لا 404، APIs 401، لا loops.
3. إن كان العطل في قاعدة البيانات (RLS/صلاحيات/مخطط): أوقف الكتابة عبر إبقاء الخدمة read-only/معطلة إن لزم، واستعد فرع Neon من نقطة الاستعادة المعتمدة، ثم أعد التحقق من 76 جدولًا/RLS/دور التشغيل قبل إعادة الخدمة.

## 4. تراجع Cloudflare/DNS (أثناء cutover)

1. استعادة CNAME لـ`brightai.live` و`www.brightai.live` إلى `brightai-4x39.onrender.com` (proxied) كما كان قبل التحويل، أو إعادة ربط Custom Domains إلى خدمة `BRIGHTAI` الثابتة `srv-d7m5bcjbc2fs73826v20`.
2. استعد routes Worker السابقة إن غُيّرت (سجل R12.1: routes إلى `brightai-ga4-edge`؛ `brightai-ga4-edge` نفسه لا يزال).
3. انتظر انتشار DNS (عادة دقائق)؛ تحقق من `dig` و`curl -I https://brightai.live`. **تنبيه:** الرجوع إلى static يعيد 404 للمسارات الخاصة ويُظهر أثر `/lab/*` القديم؛ هذا تراجع أدنى (marketing static فقط) ولا يُستخدم إلا لإيقاف ضرر.

## 5. تراجع المتغيرات المحددة

- أزل/أعد `AIGAS_API_ORIGINS`، `AIGAS_TRIAL_OPERATIONS`، `AIGAS_GOOGLE_OAUTH_ENABLED` إلى قيمتها السابقة الموثقة.
- إن أُضيف دور Neon جديد/كلمة مرور: دوّر/أوقف الدور الجديد فورًا؛ لا تلمس مالك الجداول.
- إن أُزيلت أسرار من static: لا داعي للتراجع عنها (لا تستخدمها الشيفرة).

## 6. معايير النجاح بعد التراجع

- `/readyz/` (إن بقي Node) أو حالة static موثقة؛ لا 5xx متزايدة؛ لا حلقة تحويل؛ لا تسريب كاش للأسطح الخاصة؛ الخدمة المستقرة على SHA سابق معروف.
- توثيق الحادث في `Audit/R12.3/` مع الوقت والسبب والقرار (KEEP/ITERATE/ROLLBACK).

## 7. ما لا يُفعل

- لا `reset --hard` أو حذف بيانات/جداول ترحيل لإخفاء مشكلة.
- لا تعطيل `AIGAS_REQUIRE_PINNED_RELEASE` أو تغيير `AIGAS_RELEASE_SHA` لقيمة غير مطابقة.
- لا استخدام قاعدة staging/audit كإنتاج للتراجع.
