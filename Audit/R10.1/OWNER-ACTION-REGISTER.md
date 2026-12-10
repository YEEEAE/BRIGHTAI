# سجل إجراءات المالك — R10.1

**لا يوجد Production GO.** التغييرات أدناه خارجية ولم تُنفذ. الموافقة على مرشح Node لا تعني الموافقة على DNS أو نشر الإنتاج.

## إجراء 1 — تعريف قاعدة BRIGHT AI المعزولة

المالك يزوّد `Neon Project ID`, `Branch ID`, و`Database name` المخصصة لـBRIGHT AI، ويؤكد أنها ليست مشروع QC أو قاعدة مشتركة. لا ترسل `DATABASE_URL` أو كلمات مرور في المحادثة. تضاف القيم السرية عبر Render dashboard بعد اعتماد المصدر والفرع.

المشروع المرصود `wispy-hat-00021838` مرتبط بأدلة QC و`qclevel.top`; لن يُستخدم.

## إجراء 2 — تفويض إعداد مرشح Node فقط

الخدمة المستهدفة: Render `brightai-r51-audit` (`srv-dc400fk9v7es73df3cc0`) على `main`، Auto Deploy يبقى off، ولا custom domain أو DNS change.

التغييرات المطلوبة بعد موافقة صريحة:

1. حذف قيمة Render dashboard `AIGAS_RELEASE_SHA=72050901a30c4d89fd87a53e1cf1f59deb36adb6` فقط. لا تعدّل `scripts/build-version.mjs` ولا تعطّل `AIGAS_REQUIRE_PINNED_RELEASE`; يعتمد البناء على `RENDER_GIT_COMMIT` الرسمي ويفشل إذا لم يطابق المصدر.
2. ضبط Render Health Check Path إلى `/readyz/` كما في `render.yaml`.
3. ضبط/التحقق من متغيرات اتصال Neon على قاعدة BRIGHT AI المعزولة فقط. لا expose secrets ولا ترسلها خارج dashboard.
4. تنفيذ manual deploy للـcandidate على SHA `69e872cc5b635a21af817e6a5ef4e2050c53c7d4` بعد التأكد من أن هذا ما زال SHA المعتمد عند لحظة التنفيذ. لا deploy إلى Static production service.
5. قبول/رفض المرشح حسب `/healthz/`, `/readyz/`, route matrix، auth E2E، العزل، والمنتجات. إذا readiness 503 يبقى المرشح غير مقبول ولا تغيير DNS.

## إجراء 3 — موافقة cutover إنتاج منفصلة

لا تُطلب الآن؛ بوابات القبول فاشلة. بعد نجاح candidate، يقدم طلب منفصل يحدد DNS CNAME target النهائي الذي يعطيه Render، custom domains، Worker origin behavior والنسخة المنشورة، SSL/cache، SHA، اختبارات pass/fail وخطة rollback. لا تغيير DNS/Worker/custom domains أو production deploy قبل هذه الموافقة الجديدة.

## إقرار صريح مطلوب للإجراء 2

لتنفيذ الإجراء 2 فقط، أرسل معرّفات قاعدة BRIGHT AI المعزولة (Project/Branch/Database) وعبارة الموافقة التالية أو ما يطابقها:

> «أوافق على إزالة `AIGAS_RELEASE_SHA=72050901…` وضبط Health Check `/readyz/` ثم نشر SHA الحالي على Render candidate `brightai-r51-audit` فقط، بعد استخدام قاعدة Neon المعزولة التي حددتها. أبقي Auto Deploy متوقفًا، ولا أوافق بهذا على DNS أو Worker أو custom domains أو تحويل الإنتاج.»

إن لم تتوفر قاعدة معزولة صحيحة، لا توافق على تهيئة اتصال Neon؛ أرسل معرّفاتها أولًا.