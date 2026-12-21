# الملفات المتغيرة — SEO-04

## تغييرات SEO-04 (من تنفيذ الوكيل)

| النوع | الملف | الوصف |
|---|---|---|
| M | `package.json` | إضافة tests/seo-url-governance.test.mjs إلى test:seo |
| M | `redirects.json` | +135 تحويل 301 و+7 مداخل 410 (المجموع 499/7) |
| M | `scripts/server.mjs` | إرجاع 410 Gone لمسارات gone[] |
| M | `src/middleware.ts` | معالجة 410 المبكرة وعدم تمرير Location غير موجود |
| M | `src/server/seo/redirects.mjs` | دعم gone[]، فحص الوجهة الداخلية، استخدام parameter-policy |
| M | `scripts/seo-verify.mjs` | فحص redirect graph و410 وأمان الروابط وكانونيكال المعلمات |
| A | `src/server/seo/parameter-policy.mjs` | سجل سياسة معلمات URL |
| A | `src/server/seo/url-governance.mjs` | فاحصات حوكمة الروابط (سلاسل/حلقات/منتجات/Sitemap) |
| A | `tests/seo-url-governance.test.mjs` | 15 اختبار وحدة إيجابية/سلبية |
| A | `Audit/SEO-MASTER/SEO-04/**` | حزمة التسليم والأدلة |
| M | `.agents/mind/01-mind-latest.md` | سطر Ledger مختصر عند الإغلاق |

- لا commit، لا push، لا deploy. الملفات أعلاه في working tree فقط.
- تغييرات أخرى موجودة في working tree **غير تابعة لهذه المهمة** وظهرت/تغيّرت أثناء الجلسة (لا تُعدَّل ولا تُنسب إلى SEO-04): `scripts/tryjuice-guard.mjs`، ملفات `src/features/governance-lab/human-gate/*`، `tests/human-gate-gd17-presentation.test.mjs`، `tests/r1271-secret-scanner.test.mjs`، و`Audit/R12.8.2-G/*` (منها G-D17.1).
- الملفات المولدة أثناء البناء (`dist/`, `.astro/`) غير مضافة إلى Git.

## ملخص الأثر

- إجمالي مداخل التحويلات: 364 → 499 (+135)؛ gone: 0 → 7.
- لم تُحذف أي تحويلات قائمة.
- لم تُعدّل الصفحات أو المحتوى أو المصادقة أو صلاحيات القاعدة.
