# خطة Cloudflare وDNS للتحويل — غير منفذة

**القرار الحالي: NO-GO.** Cloudflare apex و`www` يوجهان إلى Static Site. لا تغيّر السجلات قبل اجتياز Node/Neon/Auth/المنتجات والـWorker.

## الحالة الراهنة

- `brightai.live` و`www.brightai.live`: CNAME proxied إلى `brightai-4x39.onrender.com`.
- Worker `brightai-ga4-edge` يغطي `brightai.live/*` و`www.brightai.live/*`.
- SSL mode `Full`؛ `always_use_https=false`.
- source المحلي لـWorker يمرر `originFetch(request)`، لكن النسخة المنشورة لم تطابق/تُراجع في هذه الجولة.
- خدمة Node `brightai-r51-audit` ليس لديها Health Check حي مضبوط وفشل نشر SHA الحالي.

## خطة التنفيذ المقترحة بعد القبول والموافقة

1. تجهيز Node candidate على قاعدة BRIGHT AI المعزولة فقط، مع إزالة claim القديم وضبط `/readyz/` بعد موافقة المالك؛ Auto Deploy يبقى off.
2. نشر SHA كامل محدد على candidate والتحقق من artifact/runtime identity والجاهزية والمسارات والمصادقة والعزل والمنتجات وAI على بيانات اصطناعية معتمدة.
3. استرجاع Worker المنشور ومقارنته بمصدر المشروع. إثبات أن origin fetch لا يعود إلى route نفسه. إن تطلب الأمر، تنفيذ Worker origin override أو تعديل route على Worker بعد خطة/موافقة مستقلة واختبارها خارج الإنتاج.
4. التأكد من إضافة `brightai.live` و`www.brightai.live` إلى Custom Domains لخدمة Node. لا تعتمد على DNS وحده؛ استخدم Render target الموثق من لوحة الخدمة وتحقق من domain verification وTLS.
5. بعد موافقة cutover منفصلة، غيّر CNAME apex وwww إلى Node target المعتمد مع بقاء Cloudflare proxy والـWorker فقط إذا ثبت سلامة origin routing. لا تحذف Static Site.
6. تحقق مباشرة من Render origin ثم عبر النطاقين: TLS، `/healthz/`, `/readyz/`, canonical, 404، صفحات عامة، auth cookies، API no-store، الأصول، sitemap/robots وGA4. لا cache لمسارات `/app/`, `/auth/`, `/api/` أو الاستجابات الخاصة/المحتوية على cookies.
7. راقب Render logs وHTTP errors، واحتفظ بسجلات DNS القديمة للرجوع.

## المخاطر والبوابات

- Worker منشور غير مطابق أو loop في `fetch(request)`.
- Render custom domain غير مثبت أو domain collision مع Static Site.
- 503 readiness أو mismatch SHA يوقف الخدمة.
- caching/redirect/cookie errors بعد تحويل origin.
- ثغرات npm متوسطة غير معالجة؛ لم يجر إصلاح force.
- Google OAuth callbacks وGA4 قد تتأثر بتغيير origin.

لا يمكن تثبيت DNS target النهائي أو Worker change في التقرير دون فحص نشر Worker ووجود خدمة Node جاهزة. هذه الخطة ليست تفويضًا أو تنفيذًا.