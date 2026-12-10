# القبول الأمني والخصوصية — R10.1

**الحالة: PARTIAL محليًا؛ BLOCKED للإنتاج.** لا يوجد تدقيق أمني حي شامل أو إثبات tenant isolation على قاعدة BRIGHT AI.

## أدلة محلية

- `npm run test:security:smoke`: PASS على 73 مستندًا مبنيًا (النتيجة المسجلة في سياق تنفيذ R10.1).
- حزمة الاختبارات الأوسع: 172 PASS، 1 SKIP، 0 FAIL؛ تشمل اختبارات provenance وhealth/auth/products/security بحسب سجل التنفيذ.
- `npm audit`: 5 حزم متأثرة بمستوى moderate، وصفر high/critical. تشمل `@astrojs/node`, `astro`, `css-select`, `css-what`, `svgo`، وثلاثة advisories لـ`css-what`.
- لا تشغيل لـ`npm audit fix --force`، ولا تعطيل RLS/Auth/CSRF/RBAC/ABAC أو release provenance.

## الفجوات

| الضابط | الحالة |
|---|---|
| RLS وcross-tenant denial على Neon BRIGHT AI | BLOCKED — قاعدة غير محددة |
| OAuth/session/CSRF/cookie flags في رحلة منشورة | NOT TESTED |
| CSP/XSS/SSRF/SQLi وAPI authorization على الخدمة الحية | NOT TESTED |
| rate limiting 429 وtimeouts في الإنتاج | NOT TESTED |
| AI prompt-injection/output controls مع مزود حي | NOT TESTED؛ inference غير متاح والسياسة NOT_APPROVED |
| retention/purge scheduler وbackup/restore فعلي | NOT TESTED؛ لا نعد الكود دليلاً على scheduler حي |
| secrets isolation | قيم Render لم تُقرأ؛ أسماء المتغيرات فقط |
| worker security headers المنشورة | مصدر Worker المحلي غير مثبت التطابق |

## advisories

- [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4)
- [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942)
- [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff)

لم ينفذ تحديث تبعيات؛ مسار معالجة قد يتطلب ترقية كبرى في Astro، لذا يلزم تحليل توافق واختبارات منفصلة. لا شهادة امتثال أو اختبار اختراق أو اعتماد PDPL/NCA مثبت هنا. سجل معالجة البيانات يذكر أن جميع فئات المعالجة `NOT_APPROVED`.