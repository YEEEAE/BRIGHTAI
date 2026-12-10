# R10.0 — مخطط النشر والخدمات

**الحالة الحالية:** غير متسق؛ الدومين العام يمر عبر Worker إلى static origin، بينما SSR على خدمة Node منفصلة غير جاهزة للتحويل. لم يُنفذ أي تغيير خارجي.

## المسار الحالي المرصود

`Browser → Cloudflare proxy/Worker route → CNAME origin brightai-4x39.onrender.com → Render Static Site (dist/client)`

- Cloudflare Worker `brightai-ga4-edge` routes: `brightai.live/*`, `www.brightai.live/*`; version المنشور `12999260-8fae-4585-a11a-62df22e4342f` (100%). لا bindings مكتشفة. الرسم لا يثبت سلوك الكود ولا حركة المرور الفعلية.
- DNS record لكل من apex وwww هو CNAME proxied إلى `brightai-4x39.onrender.com`.
- Render `BRIGHTAI` Static Site: build `npm ci && npm run build`; publish path `dist/client`; آخر deploy حي `69e872cc5b635a21af817e6a5ef4e2050c53c7d4`.
- Render `brightai-r51-audit`: Node web service، URL `https://brightai-r51-audit.onrender.com`، Ohio، `npm ci && npm run build` / `npm start`، auto deploy off؛ آخر deploy حي `72050901a30c4d89fd87a53e1cf1f59deb36adb6`. إعداد Health Check في API فارغ خلاف `render.yaml` المحلي (`/readyz/`).
- Render `brightai-auth-staging`: Node، URL `https://brightai-auth-staging.onrender.com`، آخر deploy حي `f3aed4f472da24a24bac3c986536668020d3da33`؛ Readiness `/readyz/` حسب الخدمة. ليس دليل قبول staging حديثة.

## بنية المصدر

Astro 7.4.13، `output: server`, `@astrojs/node` 11.1.14 standalone، Node المعلن 22.23.5 وnpm 10.9.7. الصفحة العامة وبعض الوثائق prerendered، والمسارات الحساسة والديناميكية خادمية. خادم Node يخدم `dist/client` للأصول والصفحات المسبقة إضافةً إلى SSR.

## مقارنة البنية

| المعيار | A — Unified SSR على Node واحد | B — Hybrid static + routing انتقائي عبر Worker |
|---|---|---|
| الأمان | نقطة أصل واحدة؛ تطبيق middleware يطبق auth/no-store | يتطلب match دقيق لكل مجموعات `/auth`, `/app`, `/api`, `/demo` ومنع cache leakage |
| الأداء | Node يخدم الصفحات العامة المسبقة مع الأصول؛ قد يزيد حمل HTML العام | static CDN يبقى سريعًا للعام، لكن edge routing يزيد التعقيد |
| الصيانة | أقل عدد قواعد origins ومسارات نشر | يلزم الحفاظ على Worker route/rewrite وtest parity |
| المصادقة والكوكيز | نفس origin للصفحات والكوكيز؛ أبسط | نفس public host ممكن، لكن اختلاف origin الداخلي يتطلب تحقق cookie/headers |
| التكلفة | استخدام الخدمة الحالية؛ تأكيد الخطة/السعة قبل cutover | دون خدمة إضافية إذا Worker الحالي قابل للتوسع، لكن جهد وصيانة أعلى |
| SEO | prerender موجود؛ SSR fallback لكل المسارات | SEO العام يبقى static، المسارات الخاصة noindex |
| قابلية التوسع | Node واحدة حاليًا؛ قياس capacity مطلوب | static يفصل الحمل العام عن SSR |
| أخطاء التوجيه | منخفضة بعد ربط دومين واحد والتحقق | أعلى بسبب قواعد المسارات وتداخلات worker/cache |
| التراجع | إرجاع DNS target إلى static محفوظ | rollback لقواعد Worker مع إبقاء DNS/Origins على حالها |

## توصية مشروطة

الخيار A هو أبسط closure مناسب لأن التطبيق أصلًا يولد SSR + static artifacts كوحدة واحدة، ولأن Worker route قائم عبر كامل النطاق. **لكن لا cutover** حتى: (1) فحص كود Worker المنشور وإثبات أنه يمرر الطلبات للـorigin دون host pin مخفي، (2) نجاح نشر Node على SHA معتمد، (3) `/readyz/` ثابت 200 في origin مع توثيق dependencies، (4) توثيق/إضافة apex وwww إلى domains خدمة Node، (5) smoke tests مع rollback جاهز. إذا لم يكن Worker transparent، يلزم تصميم Hybrid بدقة وخطة نشر منفصلة؛ لا نفترض ذلك.

## أهداف قبل الموافقة

- الحفاظ على Worker GA4 والـDNS proxy وSEO؛ عدم حذف static service.
- Edge bypass للمسارات الخاصة قائم؛ لا cache للمصادقة أو الحساب أو APIs أو Set-Cookie أو `/demo/*` الخاص.
- SSL/TLS الحالي `Full`؛ `always_use_https=off`, `min_tls_version=1.0`, HSTS setting off. لا تعديل تلقائي؛ تغيير أمان مستقل يحتاج خطة وموافقة.
- الإصدار الحي Node يجب أن يتطابق مع `69e872cc5b635a21af817e6a5ef4e2050c53c7d4` أو SHA مصرح جديد موثق. لا تضعف release provenance.