# التغييرات

| الملف | التغيير | السبب | التحقق |
|---|---|---|---|
| `scripts/server.mjs` | تصنيف السطح الخاص من الطلب الخام + رفض traversal مُرمَّز برد 400 خاص | \`%2e%2e\` كان يُطبَّع فيُصنَّف خاصًا كعام (CSP أضعف + بلا no-store) | 4/4 اختبار |
| `scripts/server.mjs` | drain على SIGTERM/SIGINT + إغلاق قسري بعد 10s | أي إعادة نشر كانت تقتل الطلبات | preflight 10/10 + إغلاق نظيف |
| `tests/private-surface-cache.test.mjs` | حالة انحدار للـtraversal الخام عبر `node:http` | fetch يطبّع `%2e%2e` فلا يثبت العيب | 4/4 |
| `scripts/r12-acceptance.mjs` | أداة قبول آلية 14 مجالًا | لا درجة يدوية | تُنتج matrices |
| `scripts/deploy-preflight.mjs` | فحص جاهزية نشر لأي خدمة Node | النشر على خدمة فرعية | 10/10 |
| `Audit/R12.0/` | حزمة الأدلة | مخرج المرحلة | — |

**لم يُنفذ:** commit، push، deploy، migration إنتاجي، تغيير Render/DNS/Cloudflare/Neon settings.
