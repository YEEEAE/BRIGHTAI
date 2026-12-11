# خطة Cloudflare وDNS للتحويل — غير منفذة

**القرار الحالي: NO-GO.** النطاقان يوجهان إلى Static Site. لا تغيير للسجلات قبل نجاح المرشح والأصل والـWorker والقاعدة.

## الحالة المرصودة

- `brightai.live` و`www.brightai.live`: سجلات Cloudflare proxied، NS `brad.ns.cloudflare.com` و`celeste.ns.cloudflare.com`، والرد عبر `104.21.27.121` / `172.67.169.70`.
- الأصل الحالي: `brightai-4x39.onrender.com` → `gcp-us-west1-1.origin.onrender.com`.
- Worker `brightai-ga4-edge` يغطي `brightai.live/*` و`www.brightai.live/*`، وأثره المرصود: إضافة سكربت GA4 إلى صفحة SSR على نطاق الإنتاج فقط (`/demo/governance/` +4173 بايت).
- SSL mode: `Full` حسب سجل التدقيق السابق؛ لم يُعد فحصه (لا أدوات Cloudflare في هذه الجلسة).
- `www` يعيد التوجيه إلى apex.

## الخطة بعد قبول المرشح (تحتاج موافقة C منفصلة)

1. إضافة `brightai.live` و`www.brightai.live` كـCustom Domains على خدمة Node المعتمدة، وإكمال تحقق النطاق وTLS. لا تعتمد على DNS وحده.
2. مقارنة Worker المنشور بمصدر المشروع، وإثبات أن تمرير النطاق إلى Node لا يسبب إعادة دخول (loop) ولا يوجّه إلى أصل غير مقصود. إن لزم، نفّذ origin override للـWorker بعد اختبار خارج الإنتاج.
3. تغيير CNAME لـapex و`www` إلى target Node الموثق، مع إبقاء proxy والـWorker فقط بعد إثبات سلامة routing.
4. إبقاء Static Site وDNS القديم كخيار رجوع؛ لا حذف.
5. ضبط cache: `no-store` لـ`/app/`, `/auth/`, `/api/`، وكوكيز الجلسة، والردود الخاصة؛ وعدم كسر sitemap/robots.
6. تحقق مباشر من الأصل ثم النطاقين: TLS، `/healthz/`، `/readyz/`، canonical، 404، cookies، no-store، الأصول، sitemap/robots، GA4.
7. راقب logs وHTTP errors، واحتفظ بسجلات DNS والـWorker قبل/بعد.

## المخاطر

- Worker منشور غير مطابق أو حلقة fetch.
- تعارض custom domain مع Static Site.
- 503 readiness أو mismatch SHA يوقف الخدمة.
- cache/redirect/cookie خاطئ بعد التحويل.
- قيم `4xx/5xx` مخزنة على الحافة.

هذه الخطة ليست تفويضًا ولا تنفيذًا.
