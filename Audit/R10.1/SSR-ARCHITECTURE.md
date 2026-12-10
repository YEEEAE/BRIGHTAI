# بنية SSR المقترحة للتحويل

## الوضع الحالي

`المستخدم → Cloudflare proxy/Worker → brightai.live DNS → Render Static Site → dist/client`

الـStatic Site يخدم ملفات client فقط. مسارات Astro الديناميكية، صفحات trial والمصادقة وواجهات API لا تصل إلى خادم Node، لذلك تظهر 404.

## المسار المستهدف

`المستخدم → Cloudflare → brightai.live / www → Render Node candidate (بعد اعتمادها) → Astro SSR + ملفات dist/client → Neon BRIGHT AI/Auth + AIGAS Kernel`

خدمة Node واحدة هي خيار البنية المفضل **بشرط** أن تنجح الجاهزية والاختبارات. المشروع يبني مسبقًا الصفحات العامة والأصول في `dist/client`، ويبني SSR في `dist/server`; `scripts/server.mjs` يخدم الاثنين، ويحافظ على host/canonical checks وsecurity headers وhealth endpoints. هذا يقلل عدد origins وقواعد المسارات مقارنة بتوجيه Worker انتقائي.

## المقارنة

| المعيار | Unified SSR على Node | Static + path routing بالـWorker |
|---|---|---|
| توجيه `/app`, `/auth`, `/api` | Origin واحد | يحتاج match rules وتكافؤًا مستمرًا |
| Cookies والجلسات | نفس host وruntime | يحتاج تحقق دقيقًا من headers وcookies |
| الأصول العامة | SSR runtime يخدم `dist/client` | CDN static مستقل وأسرع محتملًا |
| التعقيد التشغيلي | أقل بعد ربط domains | Worker rules وcache/route overlap أكثر |
| المخاطر الحالية | Node غير جاهز | Worker المنشور لم يثبت أنه يوجّه للـNode |
| القرار | المفضل بعد البوابات | بديل فقط إذا تعذر توجيه Worker بشفافية |

## قيود قبل اعتماد المسار

المصدر المحلي لـ`brightai-ga4-edge` يستدعي `originFetch(request)` بالطلب الأصلي. لم يثبت أن هذا المصدر يطابق Worker المنشور، ولا أن تمرير النطاق نفسه إلى Render Node لا يسبب إعادة دخول إلى Worker أو يرسل طلبًا إلى origin غير مقصود. يلزم فحص نسخة Worker المنشورة أو تغييرها واختبار حلقة origin قبل cutover.

يلزم أن يثبت Node `/readyz/` 200 على SHA محدد مع DB/Auth؛ وأن تظهر custom domains على الخدمة الصحيحة؛ وأن تحافظ قواعد cache على `no-store` للمصادقة والجلسات وAPI وصفحات الحساب؛ وأن تبقى الأصول العامة قابلة للكاش وفق قواعد المشروع. يجب التحقق من redirects وcanonical وsitemap وrobots وcookies وsecurity headers وGA4.

لا يُستخدم staging كإنتاج، ولا تُحذف Static Site. لا يُنفذ DNS أو Worker change في هذه المرحلة.