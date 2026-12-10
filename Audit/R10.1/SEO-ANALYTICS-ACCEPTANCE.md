# SEO والتحليلات — R10.1

**الحالة: PARTIAL محليًا؛ Analytics ingestion وSEO بعد التحويل NOT TESTED.**

## SEO

- `npm run test:seo`: 22 PASS بعد بناء نظيف.
- `npm run test:links`: 73 صفحة، 298 هدفًا فريدًا، 132 مسار خادم، صفر روابط مكسورة في الاختبار المحلي السابق.
- `/` و`/demo/governance/` أعادا 200 على الدومين. صفحة governance تحمل `noindex, follow` لأنها مختبر تجريبي.
- المسارات الخادمية المهمة تعيد 404 على Static origin. canonical/sitemap/robots للـSSR لم تُعد فحوصها عبر Node حية.
- لا Browser/Chrome DevTools متاح لاختبار console، network، cookies أو mobile.

## Analytics

- Worker المحلي يضم GA4 tag `G-9LMB4PGTWJ` وallowlist للمسارات/UTM/referrer وإخفاء `/app/`, `/auth/`, `/api/`؛ اختبارات المصدر لا تثبت النسخة المنشورة أو استقبال الأحداث.
- PostHog MCP يتطلب تسجيل دخول؛ لم تُقرأ أحداث PostHog. Google Analytics/Windsor.ai MCP غير متاح.
- لا property ID secret أو event payloads أو بيانات مستخدم أرسلت من هذه الجولة.
- توثيق سابق يرصد Worker منشورًا لا يثبت تكافؤ المصدر الحالي؛ يلزم مقارنة النسخة المنشورة واختبار consent/privacy بعد الإعداد.

## المطلوب بعد الجاهزية

اختبر `/robots.txt`, `/sitemap-index.xml`, canonical/redirects للـSSR من Node ثم من الدومين، لا cache للصفحات الخاصة، واحصر analytics في الصفحات العامة بعد موافقة معالجة البيانات. تحقق من وصول events الفعلية دون معرّفات أو محتوى خاص. لا ادعاء أداء/CWV؛ لا قياس ميداني متاح.