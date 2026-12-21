# تسليم SEO-04 — هندسة الروابط وإعادة التوجيه

> نطاق هذا الملف: جرد ما يجب أن يعالجه SEO-04، **دون تنفيذ**. لم يُعدَّل أي redirect أو URL واسع في SEO-03.

## 1. الحالة الفعلية (مقاسة)

- إجمالي العناوين في حصر SEO-01: **637** (الملف `../SEO-01/MASTER-URL-INVENTORY.csv` و`INDEXATION-COVERAGE.csv`).
- توزيع التصنيف: `REDIRECT` 407 · `UNVERIFIED` 109 · `ELIGIBLE` 83 · `ALTERNATE` 18 · `NOINDEX` 9 · `NON-HTML` 8 · `HTTP 404` 3.
- جدول التحويلات الحالي: `redirects.json` — **364** مدخلًا (source → destination). `npm run seo:verify` اختبر 374 حالة تحويل (بما فيها اختلافات الأحرف والاستعلام) بلا فشل: 0 blocking.
- الروابط الداخلية الفريدة المفحوصة: **1147**; لا حوادث redirect chain من الروابط الداخلية؛ أقصى عمق 3.
- سلوك `publicRedirect` في `src/server/seo/redirects.mjs`: يحوّل 301 للنسخ القديمة، والأحرف الكبيرة للصفحات العامة المعروفة، ويحافظ على محددات مساحة العمل آمنة (workspace/returnTo/request/event) ومعلمات UTM/gclid المحدودة.

## 2. ما يدخل SEO-04 (مصنّفًا)

### 2.1 نسخ URL غير الرسمية والمعلمات
| النوع | العدد في خط الأساس | مثال | ملاحظة |
|---|---:|---|---|
| `?from=` (سياق مركز المعرفة) | 13 | `/products/firewall/?from=%2Fdocs%2F` | canonical يشير للعنوان الرسمي؛ وظيفة الرجوع للمعرفة تعتمد عليه |
| `?scenario=` | 8 | `/products/risk-engine/?scenario=demo-v1-summary-redact` | يختار سيناريو المعاينة داخل صفحة المنتج |
| `?utm_*` | 5 | `/products/human-gate/?utm_source=seo-audit` | تُمرَّر عبر redirects؛ الرسمية تحتفظ بها التحليلات |
| `index.html` | 113 | `/about/index.html` | تحويلات .html/index.html قائمة في `redirects.json`؛ تحقق من الاستمرارية |
| اختلافات حالة الأحرف | 4 | `/PRODUCTS/FIREWALL/` | يعالجها `publicRedirect` 301 للصفحات المسجلة |
| `.html` legacy | ضمن 364 تحويلًا | `/about.html` | تُحوَّل 301 |

### 2.2 مسارات قديمة ظهرت في سجلات Googlebot (404) — أدلة Edge
من Cloudflare (2026-12-14..21): Googlebot استقبل **682×404**. أكثر المسارات:
- `/kernel/chat/` (18)، `/kernel/reports/` (8)، `/docs/kernel-audit-evidence/` (12)، `/docs/kernel-nvidia-proxy/` (10)، `/docs/kernel-policies/` (9)، `/docs/kernel-production-vs-demo/` (9)، `/docs/human-approval-layer/` (10)، `/docs/ai-governance-platform/` (8)، `/docs/sdaia-ai-risk-management-framework/` (8)
- `/answer/ai-safety-platform-enterprise/` (14)، `/answer/nca-ecc-controls/` (12)، `/answer/pdpl-ai-compliance/` (10)
- `/blog/` (12) ومسارات `/blog/*` متعددة (10–13 لكل مسار)
- `/tools/ai-governance-controls/` (10)، `/cookie-policy/` (10)، `/privacy-policy/`، `/authors/compliance-officer/` (8)، `/hub/` و`/hub/sdaia-ai-risk-management/` (وُجد 502/404 سابقًا؛ حاليًا 301 إلى `/docs/topics/ai-risk/`)، `/en/sales-deck/`، `/design/*`، `/offline/`
> المسارات متكررة يوميًا تقريبًا؛ يجب أن يقرر SEO-04 لكل مجموعة: تحويل 301 إلى أقرب صفحة رسمية ذات صلة، أو الإبقاء 404 مع سبب موثق (لا تحويل عشوائي إلى الرئيسية).

### 2.3 سلاسل وحلقات التحويل ومسارات التحقق
- لا حلقات تحويل مرصودة (اختبار `seo:verify` يفحصها).
- مسارات تعتمد على المعلمات أو حالة الصفحة: `from`, `scenario`, `utm_*`, `returnTo`, `workspace`, `request`, `event` — كلها عبر `src/server/seo/redirects.mjs` و`src/shared/access-journey.mjs` و`src/data/page-discovery.ts`.
- روابط داخلية إلى وجهات محوّلة: مغطاة بـ`npm run seo:verify` (`link-redirect-chain` مراقب).

### 2.4 المكوّنات المسؤولة
- `redirects.json` (364 مدخلًا) و`scripts/verify-routes.mjs`.
- `src/server/seo/redirects.mjs` (تطبيع الحروف والمحددات).
- `src/pages/**` (المسارات الرسمية والـ legacy `.astro` غير الموجودة).
- `src/data/page-discovery.ts` و`src/components/ArticleContext.astro` (سياق `from`).
- `src/features/governance-lab/**` و`src/features/governance-lab/human-gate/Workspace.astro` و`src/pages/products/secure-chat.astro` (معلمات scenario).
- `src/scripts/knowledge-context.ts` (استعادة سياق مركز المعرفة).

### 2.5 روابط خلفية إلى مسارات قديمة
- غير متاحة: Ahrefs connector يعمل لكن API أعاد `Insufficient plan`، وSemrush غير متصل. الأدلة الوحيدة غير المباشرة هي طلبات Googlebot على مسارات 404 أعلاه.

## 3. قواعد التنظيف الآمن (يجب أن يلتزمها SEO-04)
1. لا تحذف أو تعيد توجيه مسار يستخدمه `from` لحفظ سياق الرجوع إلى مركز المعرفة؛ افصل `canonical` عن وظيفة السياق.
2. لا تعطّل `scenario` في صفحات المنتج لأنه يحدد المعاينة التفاعلية؛ بدلًا من ذلك ثبّت canonical على المسار الرسمي (قائم فعلًا) واختبر ألا تكشف النسخ `?scenario=` أي عنوان جديد في الخريطة أو الروابط.
3. لا تحوّل 404 إلى الرئيسية كقاعدة؛ لكل مسار قديم هدف دلالي أو يبقى 404 مع توثيق.
4. لا تحذف تحويلات قائمة دون تحقق من الزيارات والروابط الداخلية.
5. أي تحويل جديد: اختبار إضافته إلى `redirects.json` و`npm run seo:verify` قبل الإغلاق.

## 4. اختبارات القبول المقترحة لـSEO-04
- [ ] جرد نهائي لكل مسار 404 ظاهر لدى Googlebot مع قرار (301 هادف / 410 / إبقاء 404).
- [ ] صفر حلقة تحويل وصفر سلسلة > 1 (ما لم يُصرّح بها).
- [ ] `npm run seo:verify` بلا blocking، و`npm run test:seo` ناجح.
- [ ] اختبارات canonical للنسخ `?from=` و`?scenario=` و`?utm_*` (موجودة، تُبقى).
- [ ] اختبار عودة سياق مركز المعرفة (`knowledge-return` في seo-verify).
- [ ] عدم إضافة أي مسار قديم إلى `sitemap-0.xml`.
- [ ] توثيق أثر Googlebot 404 بعد النشر (T+7/T+14).
