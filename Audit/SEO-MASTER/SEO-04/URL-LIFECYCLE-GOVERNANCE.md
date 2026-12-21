# حوكمة دورة حياة URL — BRIGHT AI (SEO-04)

**المبدأ:** One Valuable Page. One Official URL. One Canonical Identity. One Consolidated Search Destination.

## المصادر الوحيدة للحقيقة

- سجل الصفحات العامة: `src/server/seo/page-registry.mjs` — يقرر أي مسار يُفهرس ويظهر في Sitemap.
- جدول التحويلات: `redirects.json` — 301 في `redirects[]` و410 في `gone[]` (مع سبب إلزامي).
- سياسة المعلمات: `src/server/seo/parameter-policy.mjs`.
- الفاحص المشترك: `src/server/seo/url-governance.mjs` + بوابة `scripts/seo-verify.mjs` + اختبارات `tests/seo-url-governance.test.mjs`.

## عند إنشاء صفحة جديدة

1. أضف المدخل في `page-registry.mjs` (path/type/cluster/intent/primary/keywords/goal).
2. تأكد أن `title` و`description` فريدان وأن الكلمة الأساسية تظهر في المحتوى.
3. أضف الروابط الداخلية من صفحة ذات صلة (وليست رابطًا وحيدًا معزولًا).
4. لا تُنشئ صفحة منتج سادسة أو نسخة تجارية مكررة من المنتجات الخمسة.
5. شغّل `npm run test:seo` ثم `npm run seo:verify` — يجب أن يمر البناء وعدد الصفحات المطابق للسجل.

## عند تغيير عنوان صفحة

1. حدّد العنوان السابق وأضفه إلى `redirects.json` (301 إلى العنوان الرسمي الجديد).
2. حدّث كل الروابط الداخلية والـStructured Data و`llms.txt` (المولّد من السجل).
3. غيّر سجل الصفحة والـcanonical؛ لا تُبقِ الاثنين.
4. اختبر: 301 واحد بلا سلسلة، query preservation، canonical نظيف، عدم دخول المصدر إلى Sitemap.
5. إن كان للصفحة أثر خارجي، دوّنها في تقرير لاحق لمراجعة الروابط الخلفية (لا تُعدّل مواقع خارجية).

## عند إزالة صفحة

1. هل للمحتوى نية مستقلة وبديل رسمي؟ إن نعم → 301 إلى البديل الدلالي.
2. إن أُزيل نهائيًا وبلا بديل وبلا نية بحث → أضف `{"source": "…", "reason": "…"}` في `gone[]` ليعيد 410.
3. إن كان المورد غير معروف أو لا يوجد دليل → اتركه 404 ولا تُحوّله للرئيسية.
4. أزل أي رابط داخلي إليها من المكونات، وأبقِ الأدلة التاريخية في Git.

## قواعد الأمان

- الوجهة يجب أن تكون مسارًا داخليًا مطلقًا (`/…`) وليست `//host` أو URL خارجيًا — يفرضه `isSafeInternalLocation` و`validateRedirectGraph`.
- التحويلات تعمل على GET/HEAD فقط.
- تطبيع حالة الأحرف يقتصر على صفحات السجل العامة (`pageFor`) ولا يمس API/المصادقة/المعرّفات.
- معلمات الاختيار (`workspace`, `request`, `event`, `returnTo`) تُحفظ فقط في تحويلات المختبر وفق allowlist ولا تمنح صلاحية.
- `token` وreturnTo الخارجي يُحذفان من أي تحويل عام.
- لا تعتمد على robots.txt للحماية؛ الحماية خادمية.

## البوابة (Definition of Done لأي تغيير روابط)

- `npm run typecheck` = 0 أخطاء
- `npm run test:seo` = كل الاختبارات ناجحة (يشمل `seo-url-governance`, `seo-redirects`, `sitemap-regression`)
- `npm run seo:verify` = 0 blocking
- لا نشر/دفع إلا بتفويض المالك الصريح، ثم تُنفذ خطة `POST-DEPLOYMENT-MONITORING-PLAN.md`.

## الملكية

- المسارات وسجل الصفحات والتحويلات: فريق الموقع (مالك المشروع).
- أي استثناء (تحويل مؤقت 302/307، استعادة صفحة محتوى، تغيير عنوان منتج) يحتاج قرار مالك موثقًا في هذه الوثيقة أو في سجل الأدلة.
