# تحليل السبب الجذري

## RCA-1 — الإنتاج يخدم موقعًا ثابتًا (سبب كل 404)

**الدليل:**
- `/app/lab/` و`/auth/trial/` و`/healthz/` و`/readyz/` كلها **404 بحجم متطابق 12641** على `brightai.live`، مع `cache-control: public, max-age=0, s-maxage=300` — وهي سياسة السطح الثابت.
- نفس المسارات على `https://brightai-r51-audit.onrender.com` تُرجع 200 مع سياسة التطبيق (`no-store`).
- بصمة HTML للرئيسية متطابقة بين الاثنين ⇒ نفس المصدر، خدمة استضافة مختلفة.
- Apex على Cloudflare (172.67.169.70, 104.21.27.121)، NS = brad.ns.cloudflare.com, celeste.ns.cloudflare.com، لكن الأصل خلف Cloudflare هو الموقع الثابت.

**الحكم:** ليست مشكلة كود ولا DNS معطوبًا؛ هي **ربط نطاق بخدمة النوع الخطأ**. الإصلاح تغيير ربط Origin لا تعديل تطبيق.

## RCA-2 — المنشور متأخر عن HEAD

المرشح يعلن `1c0138433f227cf8cf71c76e31a3a4f46e61da9e` بينما HEAD `bcad6575871885030673bef5edf8d7f25d05233e`. الإصلاحان D1 وX4 في HEAD وليسا في المنشور، ولهذا يفشلان حيًا فقط:
- `infra.I7` Private 404 carries a no-store policy → 404
- `security.X4` Encoded traversal under a private surface is refused with the private policy → 301
- `trial.T5` Trial grants at least one real product operation → ""
- `firewall.F3` Firewall returns a decision and separates benign from injection → ""
- `risk.R3` Risk register accepts a tenant write → ""
- `gate.G3` Human Gate accepts a review request from the tenant → 403
- `ledger.L3` Ledger holds evidence produced by product operations → ""
- `chat.C3` Secure Chat can send a governed message to a real model → "NO_APPROVED_MODEL"

## RCA-3 — التجربة لا تسمح بأي عملية

`EXPLORATION_CAPABILITIES` قائمة ثابتة خادمية: `dashboard`, `list`, `browse`, `actions`, `history`, `revisions`, `treatments`. كل كتابة/قرار/تنفيذ يرفض 403. النتيجة: Ledger فارغ، Human Gate لا يقبل طلبًا، Risk للقراءة، Firewall لا يصدر قرارًا، Secure Chat بلا نموذج.

**الحكم:** فجوة **سياسة استحقاق** بين هدف «تجربة 48 ساعة تشغيلية» والتنفيذ الحالي «استكشاف للقراءة فقط». العلاج قرار مالك + منح تشغيل محدود بحصص على الخادم.

## RCA-4 — عيب أمني أُصلح هذه الجولة

محلّل `URL` في WHATWG يطبّع `%2e%2e` قبل قراءة `pathname`، فصار `/app/lab/%2e%2e/%2e%2e/etc/passwd` يُقيَّم كـ`/etc/passwd` ⇒ سطح عام ⇒ CSP بـ`frame-ancestors 'self'` و`referrer-policy: strict-origin-when-cross-origin` وبلا `no-store`، ويُعاد 301 قبل middleware.

**الإصلاح:** تصنيف السطح ورفض الـtraversal من **الطلب الخام** قبل المحوّل، مع 400 وسياسة خاصة كاملة. اختبار: 4/4.

## RCA-5 — عيب تشغيلي أُصلح

لا معالج `SIGTERM`: أي إعادة نشر تقتل الطلبات الجارية. أُضيف drain مع مهلة 10s ثم إغلاق قسري، وتُحقّق سلوكيًا.
