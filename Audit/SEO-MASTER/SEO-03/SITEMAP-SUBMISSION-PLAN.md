# خطة تقديم خرائط الموقع — SEO-03

> حالة الخطة: **جاهزة للتنفيذ بعد اعتماد المالك ونشر SEO-03**. لا إرسال تلقائي ولا تعديل على Search Console تم في هذه المرحلة.

## الحالة الحالية (مقاسة)

| العنصر | القيمة | المصدر |
|---|---|---|
| `https://brightai.live/robots.txt` | 200؛ يعلن `Sitemap: https://brightai.live/sitemap-index.xml` | فحص حي 2026-12-21 |
| `https://brightai.live/sitemap-index.xml` | 200؛ فهرس يحتوي `sitemap-0.xml` فقط | فحص حي |
| `https://brightai.live/sitemap-0.xml` | 200؛ **83** عنوان URL فريد، مطابق للسجل والبناء | `SITEMAP-RECONCILIATION.json` |
| `https://brightai.live/sitemap.xml` | 301 (تحويل دائم) | فحص حي |
| خرائط Search Console المسجلة | 3: `sitemap-index.xml` (مُرسلة 2026-12-16)، `sitemap-0.xml` (2026-11-30)، `sitemap.xml` (2026-11-08) — كلها `submitted: 68` | `SEO-02/CONNECTOR-BASELINE.json` |
| آخر تنزيل للفهرس | `2026-12-19T11:57:03.661Z` (لـ `sitemap-index.xml`) — **قبل** إضافة الصفحات الـ14 في 2026-12-21 | نفسه |
| آخر نشر إنتاجي مثبت | `eda0ecc697f7` (live منذ 2026-12-21T11:40:27Z) | Render MCP |
| حالة 14 عنوانًا | `URL is unknown to Google` عند 2026-12-21T11:19Z | URL Inspection |

## الخريطة الرسمية المقترحة

1. **الخريطة المُقدَّمة الوحيدة:** `https://brightai.live/sitemap-index.xml` (فهرس XML).
2. **الخريطة الفرعية:** `https://brightai.live/sitemap-0.xml` (83 عنوان URL). لا حاجة لتقسيمها الآن: حجم الموقع صغير، والتقسيم بلا فائدة تشغيلية مثبتة.
3. `sitemap.xml` يبقى كما هو (301). لا يُحذف من Search Console دون موافقة المالك؛ لا تعارض في وجوده.

## خطة التنفيذ (بعد موافقة المالك على النشر)

1. **T0 بعد تأكيد النشر:** تثبيت SHA منشور، وتأكيد أن `sitemap-0.xml` الحي يعرض 83 عنوان URL، وأن `sitemap-index.xml` يشير إليه.
2. **إعادة إرسال `sitemap-index.xml` مرة واحدة** في Search Console (سبب محدد: الخريطة المُقدَّمة تغيّرت من 68 إلى 83 عنوانًا، وآخر تنزيل قبل إضافة الصفحات الـ14).
3. **التحقق:** لا تُكرر الإرسال قبل ظهور `Last downloaded` جديد. لا تُحذف `sitemap-0.xml` ولا `sitemap.xml` من القائمة.
4. **T+1 إلى T+3:** قراءة `Last downloaded` والحالة `Success`؛ إذا ظهر خطأ تحقق، يُنقل النص الحرفي للخطأ.
5. **T+7:** إعادة URL Inspection للصفحات الـ14 بالترتيب في `INDEXATION-REQUEST-QUEUE.csv`.

## ما لا تفعله هذه الخطة

- لا إرسال متكرر للخريطة بلا سبب.
- لا اعتبار إعادة إرسال الخريطة ضمانًا للفهرسة.
- لا استخدام Google Indexing API لصفحات المنتجات أو الأدلة (نوع محتوى غير مدعوم رسميًا).
