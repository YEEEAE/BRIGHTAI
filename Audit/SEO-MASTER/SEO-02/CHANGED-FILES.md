# الملفات المعدلة

- `package.json` — يضيف أمر القبول seo:verify.
- `scripts/seo-build.mjs` — يرفض المسارات المبنية بلا سياسة ويطابق السجل مع الخريطة.
- `scripts/seo-verify.mjs` — يفحص خادم Node وChrome والخرائط والروابط والمنتجات والحماية.
- `scripts/server.mjs` — يرسل توجيه الصفحات المستبعدة من سجل SEO.
- `src/layouts/BaseLayout.astro` — يحسم سياسة الفهرسة ويصل Article بكيان WebPage واحد.
- `src/server/seo/indexability.mjs` — يصدّر سياسة noindex المشتركة.
- `src/server/seo/page-registry.mjs` — يعرّف استبعادات HTML المقصودة.
- `src/server/seo/redirects.mjs` — يحوّل صيغ حالة الأحرف المعروفة إلى العنوان العام الرسمي.
- `tests/seo-redirects.test.mjs` — يغطي GET وHEAD والحفاظ على query وحدود المسارات المعروفة.

تتضمن حزمة `Audit/SEO-MASTER/SEO-02/` نتائج التشغيل المحلية وقراءات الخدمات والتقرير. توجد تغييرات Human Gate مستقلة في شجرة العمل.
