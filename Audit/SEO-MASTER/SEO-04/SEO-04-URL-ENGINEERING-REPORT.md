# SEO-04 — تقرير هندسة الروابط واستعادة السلطة البحثية

**التاريخ:** 2026-12-21T12:39:25Z · **HEAD:** `200258d9a524b48ee82651dd3ca93c2db4e7dc88` · **الحالة المحلية:** PASS · **النشر:** لم يحدث (الإنتاج على `200258d9a`)

> هذا تقرير تنفيذي محلي. كل رقم محلي مُشتق من ملفات المشروع ونتائج أدوات فعلية؛ كل رقم خارجي منقول من أدلة SEO-03 المحفوظة أو من قياس حي لحظي ويُوسم بذلك. لا توجد بيانات روابط خلفية أو GSC جديدة.

## 1. تثبيت الحالة المرجعية

| الطبقة | الحالة |
|---|---|
| Local Source | HEAD `200258d9a524b48ee82651dd3ca93c2db4e7dc88` + تغييرات SEO-04 غير المُرسلة |
| Local Runtime | خادم إنتاج محلي (build ناجح 83 صفحة) — `seo:verify` 509 حالة تحويل، 7 حالات 410، 0 مانع |
| GitHub Source | HEAD نفسه (لا commit جديد) |
| Live Production | Render `brightai-production` — deploy `dep-dckhd1ks728c73cuif7g`، commit `200258d9a`، live منذ `2026-12-21T12:08:23Z` (Render MCP) |
| Search Engine State | آخر قياس محفوظ SEO-03: 69 مفهرسة / 14 مجهولة؛ لا GSC connector هذه الجلسة |
| Edge | Cloudflare — أدلة SEO-03 المحفوظة (2026-12-14..21)؛ إعادة الاستعلام رجعت عينات غير مستقرة من `httpRequestsAdaptiveGroups` |

## 2. الحصر الموحد

- `MASTER-URL-INTELLIGENCE.csv`: **734** عنوانًا. يتضمن 83 صفحة عامة، 499 تحويل 301، 7 مسارات 410، وبقية عناوين SEO-01 (API/مصادقة/موارد/متغيرات) مع `NOT AVAILABLE` للقيم غير المتاحة (لا أصفار مزيفة).
- `LEGACY-URL-RECOVERY.csv`: **200** أصلًا تاريخيًا (50 دليلًا قديمًا، 97 مقال مدونة، 15 Answer، 27 صفحة قديمة، 11 مسار Kernel). المحتوى القديم مستخرج من `git 983a7e042^` (commit إعادة البناء 2026-10-30).
- **قرارات الاستعادة:** 181 أصلًا تاريخيًا → 301 (إجمالي 135 مدخل تحويل جديد بعد دمج المكرر مع الموجود)، 6 → 410، 2 → إبقاء 404 (`/events/`, `/calculator/roi/`) للمراجعة. لم تُستعد صفحة محتوى جديدة لأن كل نية موجودة تغطيها صفحة رسمية حالية.

## 3. التحقيق في طلبات 404 لدى Googlebot

المصدر: `Audit/SEO-MASTER/SEO-03/CRAWLER-ACCESS-EVIDENCE.json` (Cloudflare، 2026-12-14..21؛ User-Agent مُعلن وليس هوية مثبتة). إجمالي Googlebot 404 = **682**.

| المسار | طلبات 404 | حالة الإنتاج قبل النشر | الحالة المحلية بعد الإصلاح | القرار |
|---|---:|---:|---:|---|
| `/kernel/chat/` | 18 | 301 | 301 | 301 `/products/secure-chat/` |
| `/answer/ai-safety-platform-enterprise/` | 14 | 404 | 301 | 301 `/products/` |
| `/blog/ai-implementation-cost-saudi/` | 13 | 404 | 301 | 301 `/pricing/` |
| `/answer/nca-ecc-controls/` | 12 | 404 | 301 | 301 `/knowledge/ai-cybersecurity-nca/` |
| `/blog/` | 12 | 301 | 301 | 301 `/docs/` |
| `/blog/ai-vs-machine-learning-explained/` | 12 | 404 | 301 | 301 `/knowledge/ai-governance-saudi/` |
| `/docs/kernel-audit-evidence/` | 12 | 404 | 301 | 301 `/products/ledger/` |
| `/blog/sdaia-allam-model-enterprise/` | 12 | 301 | 301 | 301 `/knowledge/sdaia-generative-ai-guidelines/` |
| `/api/measurement-status/` | 10 | 200 | 200 | KEEP 404 / INVESTIGATE FURTHER `` |
| `/cookie-policy/` | 10 | 404 | 301 | 301 `/privacy/` |
| `/tools/ai-governance-controls/` | 10 | 404 | 301 | 301 `/compliance/` |
| `/docs/human-approval-layer/` | 10 | 404 | 301 | 301 `/products/human-gate/` |

- التحويلات التي كانت تصيب 404 سابقًا رغم وجودها في `redirects.json` (مثل `/kernel/chat/`, `/blog/`) كانت بسبب نشر سابق أقدم من إضافة التحويل؛ الإنتاج الحالي يعيد 301 لها بالفعل (قياس حي).
- `/api/measurement-status/` يعيد 200 محليًا وفي الإنتاج وهو مسار API غير مفهرس ولا يحمل قيمة بحث.
- المسارات التي لم تُحوّل (مثل `/events/*`, `/calculator/roi/`) بقيت 404 لعدم وجود بديل دلالي أو دليل قيمة — سُجلت في `LEGACY-URL-RECOVERY.csv` و`DEFERRED-GAPS-REGISTER.csv`.

## 4. سلطة المنتجات الخمسة

| المنتج | الكلمات (قياس seo:verify) | مطابقة بصمة SEO-03 | مرادفات قديمة مُوجّهة |
|---|---:|---|---:|
| `/products/firewall/` | 5710 | YES | 9 |
| `/products/risk-engine/` | 5468 | YES | 6 |
| `/products/human-gate/` | 5422 | YES | 8 |
| `/products/ledger/` | 5612 | YES | 12 |
| `/products/secure-chat/` | 5588 | YES | 7 |

- لا تغيير على العناوين الخمسة الرسمية ولا إنشاء صفحات تجارية مكررة.
- `validateProductCanonicalProtection` يمنع أي صفحة `products/*` سادسة أو تكرار الكلمة المفتاحية الأساسية.

## 5. التحويلات: سلاسل وحلقات

- `REDIRECT-MASTER-REGISTER.csv`: 506 صفًا (499 تحويلًا + 7 gone) بمصدر كل تحويل ونوعه وسياسة الاستعلام والأمان والتغطية.
- `REDIRECT-CHAIN-REPORT.json`: **0** سلسلة؛ 17 زوجًا من صيغتي الشرطة المائلة لنفس المصدر القديم تشير لنفس الوجهة (توحيد Trailing slash مقصود ومحمي من التحويل الذاتي في الكود).
- `REDIRECT-LOOP-REPORT.json`: **0** حلقة.
- التحويلات الجديدة كلها 301 إلى صفحات 200 مسجلة؛ لا وجهة مفقودة (`validateRedirectGraph` 0 مشاكل).
- `410` مصدر واحد لكل من `/design/*` الخمسة و`/offline/` و`/demo/workshop-preview/` مع سبب موثق.

## 6. سياسة المعلمات

| المعلمة | الفئة | Canonical | سلوك التحويل |
|---|---|---|---|
| `from` | CONTEXTUAL | stripped — canonical is always the clean public path | preserved on same-page alias/case redirects; never forwarded to external links |
| `scenario` | FUNCTIONAL | stripped — canonical is always the clean public path | preserved on same-page redirects |
| `utm_source` | TRACKING | stripped | preserved on public redirects (<= 256 chars) |
| `utm_medium` | TRACKING | stripped | preserved on public redirects (<= 256 chars) |
| `utm_campaign` | TRACKING | stripped | preserved on public redirects (<= 256 chars) |
| `utm_content` | TRACKING | stripped | preserved on public redirects (<= 256 chars) |
| `utm_term` | TRACKING | stripped | preserved on public redirects (<= 256 chars) |
| `gclid` | TRACKING | stripped | preserved on public redirects (<= 256 chars) |
| `fbclid` | TRACKING | stripped | preserved on public redirects (<= 256 chars) |
| `msclkid` | TRACKING | stripped | preserved on public redirects (<= 256 chars) |
| `returnTo` | AUTHENTICATION | private route — never indexable, never canonicalised | preserved only on /app/lab/kernel/ alias redirects and only when productForReturnTo matches |
| `workspace` | SECURITY-SENSITIVE | private route — never indexable | preserved on lab alias redirects only (UUID) |
| `request` | SECURITY-SENSITIVE | private route — never indexable | preserved on /app/lab/human-gate/ alias redirects only (UUID) |
| `event` | SECURITY-SENSITIVE | private route — never indexable | preserved on /app/lab/ledger/ alias redirects only |
| `track` | FUNCTIONAL | stripped (page is noindex, follow) | not redirected |
| `product` | FUNCTIONAL | stripped (noindex page) | not redirected |
| `q` | FUNCTIONAL | stripped — canonical is /docs/ | preserved on alias redirects |
| `token` | SECURITY-SENSITIVE | private — never indexable | DROPPED on public alias redirects (never forwarded) |
| `*` | UNKNOWN | stripped — canonical is always the clean path | preserved verbatim on same-path redirects; dropped on lab selector redirects |

- التطبيق: `src/server/seo/parameter-policy.mjs` ودفعه `redirects.mjs`. لم يتغير سلوك `from` (استعادة `/docs/?q=…` PASS في `seo:verify`) ولا معلمات الحملات.
- `scenario`: قيم صحيحة/قديمة/غير معروفة كلها 200 مع canonical نظيف في 22 حالة اختبار؛ التحديد التفاعلي داخل الصفحة لم يُختبر بمتصفح هذه الجولة (PARTIAL).
- `returnTo/workspace/request/event`: selectors تُحفظ فقط في تحويلات `/app/lab/*` وفق allowlist؛ `token` وreturnTo الخارجي يُحذفان (`/demo/governance/?returnTo=https://evil.example&token=secret` → `/app/lab/`).

## 7. الأمان واختبارات الرفض

- `URL-SECURITY-VALIDATION.json`: 0 مشكلة في الرسم البياني، 3 حالات سلبية HTTP PASS: 
  - `/PRODUCTS/FIREWALL/?next=https://evil.example/` → 301 داخلي فقط إلى `/products/firewall/…` (نفس الأصل).
  - `/demo/governance/?returnTo=https://evil.example&token=secret` → `/app/lab/` بلا المعلمات الحساسة.
  - `/%2F%2Fevil.example/` → 400.
- اختبارات الوحدة: رفض التحويل الذاتي، الحلقات، السلاسل، الوجهة الخارجية/المفقودة، تسرب Sitemap، غياب سبب Gone، تعارض Gone/Redirect، تجاوز ترميز المسار.
- لم تُجرَ أي اختبارات هجومية على الإنتاج.

## 8. الروابط الداخلية والـSitemap

- `seo:verify`: 1,147 رابطًا داخليًا؛ 0 رابط مكسور؛ 0 رابط إلى تحويل قديم. 15 رابطًا يمر بخطوة 302 مصادقة لمجلدات `/app/lab/*` (وظيفية، تُترك).
- Sitemap: 83/83 مطابق للسجل؛ 0 مصدر تحويل؛ 0 معلمة؛ 0 مسار خاص؛ 0 Gone.
- `llms.txt`: 83 رابطًا مطابقًا؛ فحوص Structured Data كلها PASS؛ لا كيانات مكررة أُضيفت.

## 9. استجابات 503

- 18 استجابة Googlebot 503 على 6 مسارات عامة (2 لكل مسار) حسب أدلة SEO-03. هذه المسارات تعيد 200 الآن وفي القياس المحلي.
- Render: آخر نشرات ناجحة بلا فشل/restart ظاهر في صفحة الأحداث الأخيرة؛ Cloudflare WAF غير متاح على الخطة.
- **السبب غير مثبت.** لا علاقة له بالتحويلات. سُلّم إلى SEO-05 في `CRAWLER-5XX-INVESTIGATION.json` و`SEO-05-EXECUTION-HANDOFF.md`.

## 10. فرص استعادة السلطة البحثية

- `SEARCH-EQUITY-OPPORTUNITIES.csv`: 200 أصلًا برقم 0–100. الأوزان: إشارة الزحف 30، ملاءمة الوجهة 25، قيمة المحتوى 20، استقلال النية 15، عكس مخاطرة التنفيذ 10، **الروابط الخلفية وزن 0** لعدم توفرها. الثقة في الدليل منفصلة (MEDIUM/LOW)، ولا يوجد HIGH.
- أعلى 15 فرصة:

| # | الأصل | الأولوية | الثقة | القرار | طلبات 404 المُعلنة |
|---:|---|---:|---|---|---:|
| 1 | `/blog/ai-vs-machine-learning-explained/` | 86 | MEDIUM | 301 `/knowledge/ai-governance-saudi/` | 12 |
| 2 | `/blog/sdaia-allam-model-enterprise/` | 86 | MEDIUM | 301 `/knowledge/sdaia-generative-ai-guidelines/` | 12 |
| 3 | `/blog/ai-implementation-cost-saudi/` | 82 | LOW | 301 `/pricing/` | 13 |
| 4 | `/docs/human-approval-layer/` | 80 | MEDIUM | 301 `/products/human-gate/` | 10 |
| 5 | `/docs/kernel-audit-evidence/` | 77 | MEDIUM | 301 `/products/ledger/` | 12 |
| 6 | `/tools/ai-governance-controls/` | 75 | MEDIUM | 301 `/compliance/` | 10 |
| 7 | `/blog/ai-firewall-why-you-need-it/` | 70 | MEDIUM | 301 `/products/firewall/` | NOT AVAILABLE |
| 8 | `/blog/arabic-chatbot-customer-service-saudi/` | 70 | MEDIUM | 301 `/products/secure-chat/` | NOT AVAILABLE |
| 9 | `/docs/kernel-approvals/` | 70 | MEDIUM | 301 `/products/human-gate/` | NOT AVAILABLE |
| 10 | `/docs/kernel-audit-trail/` | 70 | MEDIUM | 301 `/products/ledger/` | NOT AVAILABLE |
| 11 | `/docs/kernel-chat/` | 70 | MEDIUM | 301 `/products/secure-chat/` | NOT AVAILABLE |
| 12 | `/docs/kernel-evidence/` | 70 | MEDIUM | 301 `/products/ledger/` | NOT AVAILABLE |
| 13 | `/answer/nca-ecc-controls/` | 68 | MEDIUM | 301 `/knowledge/ai-cybersecurity-nca/` | 12 |
| 14 | `/blog/ai-audit-trail-compliance-path/` | 66 | MEDIUM | 301 `/knowledge/ai-audit-trail/` | NOT AVAILABLE |
| 15 | `/blog/ai-audit-trail-saudi/` | 66 | MEDIUM | 301 `/knowledge/ai-audit-trail/` | NOT AVAILABLE |

- `BACKLINK-RECOVERY-REGISTER.csv`: Ahrefs → `Insufficient plan`؛ Semrush غير متصل؛ OpenSEO فارغ؛ GSC غير متاح. طلبات الزحف مؤشر تقني وليست روابط خلفية، ولم يُختلق أي رابط.
- المتابعة الخارجية (تحديث الروابط الخارجية/المراسلة) تخص SEO-17/18 ولم تُنفذ.

## 11. المقارنة قبل/بعد

| المقياس | قبل | بعد |
|---|---:|---:|
| العناوين المحللة | — | 734 |
| التحويلات | 364 | 499 |
| تحويلات جديدة | — | 135 |
| Gone 410 | 0 | 7 |
| سلاسل | 0 | 0 |
| حلقات | 0 | 0 |
| روابط داخلية مكسورة | 0 | 0 |
| Canonical مخالف | 0 | 0 |
| مسارات 404 لدى Googlebot مُعالجة محليًا | 0 | 18 من أعلى المسارات + مجموعات كاملة |
| روابط خلفية مؤكدة | غير متاح | غير متاح (لا اختلاق) |

المقاييس المحلية لا تُقدَّم كانخفاض فعلي في 404 لدى Google قبل النشر وإعادة القياس.

## 12. الفجوات والقبول

- 36 معيار PASS و4 PARTIAL (انظر `SEO-04-ACCEPTANCE.json`): S04-09 (روابط خلفية)، S04-18 (حافة/نطاق)، S04-22 (تفاعل scenario)، S04-28 (503).
- external verification: PENDING PRODUCTION VERIFICATION.
- خطة المراقبة: `POST-DEPLOYMENT-MONITORING-PLAN.md`.
- الحوكمة: `URL-LIFECYCLE-GOVERNANCE.md`.
- تسليم SEO-05: `SEO-05-EXECUTION-HANDOFF.md`.
