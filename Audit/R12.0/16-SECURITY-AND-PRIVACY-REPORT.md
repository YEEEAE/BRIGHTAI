# الأمن والخصوصية

## نتائج هذه الجولة

| الحالة | النتيجة |
|---|---|
| CSP على HTML | PASS (Node) |
| HSTS + nosniff + منع التأطير | PASS (HTTPS) |
| API مجهول | 401 (Node) / 404 (الإنتاج الثابت) |
| Traversal مُرمَّز على سطح خاص | **FAIL → أُصلح** (`%2e%2e` صُنِّف عامًا) |
| كتابة مجهولة | 401/403 |
| تسريب مسار خاص في الكاش | مغلق على HEAD (D1) — غير منشور |

## الإصلاح المنفذ

`scripts/server.mjs`: تصنيف السطح الخاص من الطلب الخام + رفض `encodedPathRejection` قبل المحوّل برد 400 يحمل `private, no-store` و`noindex`. اختبار `tests/private-surface-cache.test.mjs` → 4/4.

## ما لم يُنفذ

فحص أمني شامل (IDOR، SSRF، mass assignment، dependency audit)، واختبارات الإتاحة، واختبار حمل. لا يُدّعى أي امتثال (PDPL/NCA/SDAIA/ISO 42001) — لم يُنفذ تدقيق مطابقة.
