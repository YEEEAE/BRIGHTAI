# SEO والتحليلات — R10.1

**الحالة: PARTIAL — الأساس التقني مثبت على الأصلين، لكن قياس الاستقبال الميداني وCWV غير متاح، وSEO ما بعد cutover غير مختبر.**

## SEO — مقاس الآن

- `node --test` لحزمة SEO: **22/22 PASS** (sitemap regression، seo build، redirects، editorial schema، keyword coverage).
- `tests/internal-link-graph.test.mjs`: **9/9 PASS**.
- `/robots.txt` (200): `User-agent: * / Allow: / / Sitemap: https://brightai.live/sitemap-index.xml`.
- `/sitemap-index.xml` (200) يشير إلى `https://brightai.live/sitemap-0.xml`.
- `/` على الإنتاج وعلى staging: `canonical=https://brightai.live/`، `h1=1`، `json-ld=1`، والصفحات العامة متطابقة بايتًا ببايت.
- صفحات المنتجات الخمس العامة 200 على الأصلين.
- المسارات الخادمية تعيد 404 على الإنتاج، فهي غير قابلة للفهرسة هناك؛ هذا صحيح لأنها ليست صفحات عامة، لكنه يعني أيضًا أن canonical/redirects لها لم تُختبر على النطاق العام.

## التحليلات

- GA4 ID: `G-9LMB4PGTWJ`، موجود في HTML الأصلين.
- على staging، تجزئة السكربت المضمن `sha256-rXFghexfQr0YH3VpkNUqc0owijMnd5VBvAIUyE0QhrE=` موجودة في CSP، أي أن تفعيل CSP على الإنتاج لا يكسر GA4.
- الصفحات prerendered تحمل GA4 لأن البناء يستخدم `site=https://brightai.live`؛ صفحات SSR على staging تحذف الوسم لأن المضيف ليس إنتاجيًا، وهذا سلوك مقصود في `src/components/GoogleAnalytics.astro`.
- الفرق الوحيد المرصود: `/demo/governance/` على الإنتاج أطول بـ4173 بايت، والسبب إضافة Worker `brightai-ga4-edge` للسكربت عند الحافة.
- لا PostHog ولا GA4 MCP متاح؛ لم تُقرأ أحداث ولا بيانات مستخدم. لا إرسال لأي محتوى أو معرّف.

## ما لم يُثبت

| البند | الحالة |
|---|---|
| استقبال أحداث GA4 فعليًا (Realtime/DebugView) | NOT TESTED |
| Consent/privacy بعد cutover | NOT TESTED |
| Core Web Vitals ميدانية | NOT TESTED (لا بيانات ميدانية) |
| SEO بعد تغيير الأصل إلى Node | NOT TESTED |
| Worker المنشور ومطابقته للمصدر | NOT VERIFIED |

## المطلوب بعد cutover

افحص robots/sitemap/canonical/redirects من النطاق بعد التبديل، وتأكد من بقاء `no-store` للمسارات الخاصة، وأن GA4 يرسل أحداثًا عامة فقط بعد موافقة المعالجة. لا ادعاء أداء أو ترتيب بحثي.
