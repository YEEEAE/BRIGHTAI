#!/usr/bin/env python3
"""Generate the remaining mandated documents, refresh execution state, validate all
59 deliverables, and write the hashed evidence index."""
import csv, hashlib, json
from pathlib import Path

D = Path('Audit/SEO-MASTER/SEO-30')
REPO = Path('.')

REQUIRED = [
    'EXECUTION-SPEC.md', 'ACCEPTANCE-SPEC.json', 'SPEC-INTEGRITY.json', 'EXECUTION-STATE.json',
    'SEO-30-EXECUTIVE-SUMMARY.md', 'SEO-30-MASTER-REPORT.md', 'SEO-30-INTERACTIVE-REPORT.html',
    'SEO28-RECOVERY-GATE.json', 'SEO29-RECOVERY-GATE.json', 'BASELINE-FREEZE.json',
    'MCP-CAPABILITY-MATRIX.json', 'GSC-INDEXER-STATUS.json', 'MASTER-URL-INVENTORY.csv',
    'HISTORICAL-ERROR-RECOVERY.csv', 'GSC-SA-BASELINE.csv', 'GSC-GLOBAL-BASELINE.csv',
    'GSC-CANONICAL-RECONCILIATION.json', 'GOOGLE-INDEXATION-STATUS.csv', 'BING-INDEXATION-STATUS.csv',
    'GOOGLE-19-URL-RECOVERY.csv', 'ZERO-VISIBILITY-REGISTER.csv', 'PAGE-ROOT-CAUSE-MATRIX.csv',
    'MASTER-KEYWORD-UNIVERSE.csv', 'KEYWORD-PROVENANCE-REGISTER.csv', 'PAGE-KEYWORD-OWNERSHIP.csv',
    'PAGE-KEYWORD-COVERAGE.json', 'KEYWORD-OPPORTUNITY-SCORECARD.csv', 'SEARCH-INTENT-MATRIX.csv',
    'RANKING-SEGMENTATION.csv', 'QUICK-WIN-REGISTER.csv', 'PRODUCT-ACTIVATION-REPORT.json',
    'SOLUTIONS-ACTIVATION-REPORT.json', 'KNOWLEDGE-ACTIVATION-REPORT.json',
    'RESOURCE-ACTIVATION-REPORT.json', 'LAB-ACTIVATION-REPORT.json',
    'DOCUMENTATION-ACTIVATION-REPORT.json', 'SUPPORTING-PAGES-REPORT.json',
    'INTERNAL-AUTHORITY-MATRIX.csv', 'TOPIC-CLUSTER-MAP.json', 'SAUDI-SERP-OBSERVATIONS.csv',
    'CANNIBALIZATION-PREFLIGHT.csv', 'REGULATORY-CLAIM-VALIDATION.json', 'RANKING-PROTECTION.json',
    'PAGE-IMPLEMENTATION-CHANGESET.json', 'BEFORE-AFTER-EVIDENCE.json', 'IMPLEMENTATION-COVERAGE.json',
    'INDEXNOW-READINESS.json', 'BLOGGER-PROPOSED-CHANGESET.json', 'REGRESSION-TEST-RESULTS.json',
    'PERFORMANCE-BEFORE-AFTER.json', 'LOCAL-BLOCKERS-REGISTER.json', 'EXTERNAL-BLOCKERS-REGISTER.json',
    'OWNER-ACTION-REQUEST.md', 'CHANGED-FILES.md', 'EVIDENCE-INDEX.json', 'MUTATION-AUDIT.json',
    'SEO-30-ACCEPTANCE.json', 'POST-DEPLOYMENT-MEASUREMENT-PLAN.md', 'SEO-31-EXECUTION-HANDOFF.md',
]

# ---------------- SEO-30-EXECUTIVE-SUMMARY.md ----------------
exec_summary = """# SEO-30 — Executive Summary

> التاريخ: 2026-12-28 | الموقع: https://brightai.live | الحالة: تنفيذ محلي مكتمل ومتحقق محليًا؛ النشر والفهرسة والترتيب الخارجية غير منفذة.
> التمييز: ما تحت `VERIFIED_LOCALLY` محلي فقط. `DEPLOYED=false`، `PRODUCTION_VERIFIED=false`، `INDEXED_BING=UNKNOWN`، `RANKING_OBSERVED` غير مؤكد.

## النتيجة
- **النطاق:** 90 صفحة عامة مؤهلة (100% مراجعة بالاستخراج الآلي + فحص مستهدف)، 653 صفًا في مخزون الروابط المصنّف.
- **معايير القبول:** 80 معيارًا — **72 PASS / 7 PARTIAL / 1 BLOCKED / 0 FAIL**.
- **البوابات:** 34 بوابة — **28 PASS / 4 PARTIAL / 1 BLOCKED / 1 EXTERNAL_RESULT_UNKNOWN**.
- **عيوب محلية مؤكدة:** 4 عيوب على صفحتين (`/resources/ai-risk-calculator/` و`/resources/ai-governance-readiness/`)، أُصلحت وتحققت محليًا؛ 88 صفحة بلا عيب محلي مؤكد.
- **الاختبارات النهائية (بعد آخر تغيير مصدري):** exit 0 لـbuild (90 صفحة)، typecheck (0 أخطاء/0 تحذيرات/28 تلميحات)، seo:verify (90 مسارًا، 1,297 رابطًا، 0 مانع)، performance (90/0)، SEO 74/74، links 20/20، resources 11/11، resource browser 3/3، IndexNow 21/21، security smoke PASS، accessibility smoke PASS.

## أرقام GSC (خاصية المالك، نهائية حتى 2026-12-25)
| الفترة | السعودية | العالمي |
|---|---|---|
| 7d | 2 نقرة / 158 ظهورًا | 2 / 278 |
| 28d | **4 / 638** | 18 / 1,124 |
| 90d | **15 / 1,849** | 42 / 3,115 |
| 180d / 365d | 15 / 1,877 | 42 / 3,226 |

- 180d و365d متطابقان لأن بيانات الخاصية تبدأ 2026-06-29. صفوف GSC المعادة ليست إجمالي الخاصية.

## Google URL Inspection (نقطة زمنية 2026-12-28، 90 رابطًا)
- 71 `Submitted and indexed` | 17 `URL is unknown to Google` | 2 `Blocked by robots.txt` (آخر زحف 2026-12-25).
- robots المنشور الحالي (مُجلب 2026-12-28) يسمح بمسارات الصفحتين المحجوبتين؛ لم يُعدّل robots ولم يُطلب زحف/فهرسة.
- 4 إشارات `orphan` من Google ليست يتامى محليًا (90/90 عمق ≤3، 0 يتيم، كل صفحة ≥2 روابط داخلية في main).

## الكلمات والتنافس
- 665 كلمة مدعومة بالأدلة (853 صف مصادر)، 90 صف ملكية، 90 صف نية بحث، 665 صف تقييم فرص.
- الفئات: P0 33 / P1 33 / P2 7 / P3 26 / UNKNOWN 566 (غياب طلب متحقق — لم تُختلق أحجام/KD/CPC).
- 42 Quick Win، 43 صف تداخل/تكرار محتمل، 30 استعلامًا سعوديًا رُصد عبر Firecrawl؛ ظهور BRIGHTAI 3 مرات (10، 8، 1) وليست ترتيب Google مؤكدًا.
- الامتثال التنظيمي: 58 صفحة تذكر إطارًا تنظيميًا، 0 صفحة بادعاء امتثال/شهادة صارم غير مدعوم (فحص وصفي لا رأي قانوني).

## الإصلاحات المحلية المثبتة
1. `CALC-01`: حقلا المخاطر المتبقية (الاحتمال/الأثر) كانا خارج النموذج؛ أُضيف `form="risk-form"` وعاد الحساب 6/25 في Chromium.
2. `CALC-02`: مصفوفة المخاطر تتجاوز أفقيًا على 320/390px؛ أُصلح بقاعدة `.resource-library .risk-matrix` وتحققت المحاذاة بلا تجاوز على 320/390/1440.
3. `CALC-03`: نص منهجية التصعيد أهمل أسبقية نطاق الخطر الكامن وموافقة الإدارة/المراجعة البشرية؛ صُحّح واختُبرت الحالات الحدية.
4. `READY-01`: رابطان بعنوان «مولد سياسة استخدام الذكاء الاصطناعي» كانا يشيران لمسار خاطئ؛ صُحّحا إلى `/resources/ai-use-policy-generator/` بدليل RED/GREEN.

## ما لم يُنفذ (خارجي/صلاحيات)
- لا commit ولا push ولا merge ولا deploy ولا إرسال IndexNow ولا طلب فهرسة Google ولا تعديل Blogger ولا تغيير robots/redirects.
- **المالك مطلوب لـ:** نشر التغييرات، إعادة فحص/طلب فهرسة الصفحتين المحجوبتين بعد النشر، قرار دورة حياة 10 روابط `ERROR` التاريخية (حاليًا 404)، اعتماد تغييرات Blogger المقترحة، منح وصول Bing/Cloudflare/Render/أدوات الأحجام عند الحاجة.
- **غير متاح/غير متحقق:** Bing Webmaster Tools (UNKNOWN وليس 0%)، gsc-indexer OAuth (استُخدم google-seo المصرح)، سجلات Cloudflare/Render، أحجام البحث المدفوعة، إعادة تحقق مستقلة عبر وكيل فرعي (حد الاستخدام).

## المخرجات
- 59 ملفًا مطلوبًا مكتملة غير فارغة تحت `Audit/SEO-MASTER/SEO-30/` مع `EVIDENCE-INDEX.json` ببصمات SHA-256 و`final-validate-deliverables.txt`.
- التقرير التفاعلي: `SEO-30-INTERACTIVE-REPORT.html` (عربي RTL، 8 تبويبات، بحث/فلترة/ترتيب لكل الصفحات والمعايير).
- التقرير الكامل: `SEO-30-MASTER-REPORT.md` | خطة القياس: `POST-DEPLOYMENT-MEASUREMENT-PLAN.md` | تسليم SEO-31: `SEO-31-EXECUTION-HANDOFF.md`.
- SEO-31 **لم يبدأ**.
"""
(D / 'SEO-30-EXECUTIVE-SUMMARY.md').write_text(exec_summary, encoding='utf-8')

# ---------------- SEO-30-MASTER-REPORT.md ----------------
master = """# SEO-30 — Master Report

> Zero-Visibility Page Recovery & Sitewide Ranking Activation — BRIGHTAI / AIGAS
> التاريخ: 2026-12-28 | النطاق المحلي | 90 صفحة مؤهلة | 59 مخرجًا

## 1. الغاية والمنهجية
- استعادة ما يمكن استعادته محليًا من SEO-28/SEO-29، أرشفة وتدقيق جميع الصفحات العامة المؤهلة (90 صفحة من sitemap)، تشخيص الظهور الصفري، تنفيذ الإصلاحات المحلية المثبتة فقط، وحماية الترتيب القائم.
- العمل بدفعات (~10 صفحات) موثقة قبل الانتقال؛ التغطية الكلية 100% عبر `PAGE-AUDIT-RAW.json` + `COMBINED-PAGE-EVIDENCE.json` + التقارير السبعة للتصنيفات.
- لا تُعرض الفرضية كسبب مؤكد، ولا يُختلق حجم بحث أو ترتيب أو نتيجة اختبار أو نتيجة خارجية.

## 2. حفظ المواصفة ومعايير القبول
- `EXECUTION-SPEC.md` (49 قسمًا مرقمًا) و`ACCEPTANCE-SPEC.json` (S30-01..S30-80) و`SPEC-INTEGRITY.json` (SHA-256) و`BASELINE-FREEZE.json` (HEAD `3300a21541d369875a915af961a48a546247f629`) و`EXECUTION-STATE.json`.
- التقييم النهائي في `SEO-30-ACCEPTANCE.json`: 72 PASS / 7 PARTIAL / 1 BLOCKED (البوابات: 28/4/1/1).
- الحالات غير الكاملة أسبابها موثقة: S30-07 (مواصفة SEO-29 الأصلية غير متاحة)، S30-09 (وصول خارجي)، S30-17 (دورة حياة ERROR التاريخية)، S30-34 (تكرار دلالي يحتاج SEO-32)، S30-58 (Quick Wins تحتاج دليل SERP)، S30-61 (Firecrawl ليس Google SERP)، S30-64 (Bing)، S30-74 (فجوة Before metadata لأول تعديل للحاسبة).

## 3. تعافي SEO-28 وSEO-29
- `SEO28-RECOVERY-GATE.json`: فجوات SEO-28 المحلية عولجت (فحص 90 رابطًا، GSC كامل، ملف ERROR غني، IndexNow readiness)؛ الخارجي يبقى مفتوحًا.
- `SEO29-RECOVERY-GATE.json`: أُنتجت المخرجات المفقودة المسمّاة (كون كلمات، ملكية، تقييم، ظهور صفري، تغطية، نية، Quick Wins، تداخل، مصادر). المواصفة الحرفية لـSEO-29 غير متاحة فلا يُدّعى مطابقة حرفية.

## 4. الأدوات والصلاحيات
- `MCP-CAPABILITY-MATRIX.json`: استُخدم `google-seo` المصرح (siteOwner) لبيانات GSC وURL Inspection؛ `gsc-indexer` غير مهيأ (`GSC-INDEXER-STATUS.json`)؛ Blogger استُخدم قراءة فقط (list_posts/get_post)؛ Firecrawl للرصد العام.
- لم يُستخدم Google Indexing API (غير مؤهل للصفحات العادية)؛ لم تُرسل IndexNow؛ لم تُعدّل إعدادات OAuth أو تُكشف أسرار.

## 5. GSC: السعودية مقابل العالمي والمصالحة
- `GSC-SA-BASELINE.csv` و`GSC-GLOBAL-BASELINE.csv`: نوافذ 7/28/90/180/365 يومًا + طلب 16 شهرًا؛ السعودية 28d 4/638 و90d 15/1,849 و365d 15/1,877.
- `GSC-CANONICAL-RECONCILIATION.json`: إجماليات الخاصية منفصلة عن صفوف الصفحات/الاستعلامات؛ 158 مسارًا تاريخيًا مرتبطًا بمانيفست 301، 3 صيغ شرطة مائلة، 10 مسارات تاريخية غير محلولة (حاليًا 404) منفصلة؛ 9 كلمات branded مفصولة؛ الاستعلامات المجهولة محذوفة من التصدير.

## 6. مخزون الروابط والتشخيص التاريخي
- `MASTER-URL-INVENTORY.csv`: 653 صفًا مصنفًا (canonical مؤهل، alias→301، redirect لسطح خاص، 410، gated، private/app، API، noindex، تاريخي GSC، ERROR تاريخي).
- `GOOGLE-19-URL-RECOVERY.csv`: 19 رابطًا مطلوبًا محدثًا في 2026-12-28 (17 UNKNOWN، 2 Blocked by robots at last crawl 2026-12-25).
- الصفحتان المحجوبتان: robots الحالي يسمح؛ لا تغيير مفترض أن Google أعاد الزحف.
- `HISTORICAL-ERROR-RECOVERY.csv`: 10 روابط ERROR تاريخية؛ كلها 404 حاليًا، بلا تحويل، مع إشارات مرجعية وبيانات GSC تاريخية صغيرة؛ دورة الحياة/النية غير مثبتة فلم يُنشأ أي تحويل.
- الحماية: `/app/`، `/auth/`، `/api/` محجوبة في robots، واختبار الأمان المحلي PASS؛ لم تُفتح أي مسار خاص.

## 7. تغطية الصفحات (90/90)
| الفئة | العدد |
|---|---|
| knowledge | 33 |
| governance-lab | 13 |
| resources | 11 |
| supporting | 9 |
| products | 6 |
| solutions | 6 |
| documentation | 4 |
| authors | 3 |
| pillars | 3 |
| home | 1 |
| kernel | 1 |

- تقارير التفعيل: `PRODUCT-ACTIVATION-REPORT.json`، `SOLUTIONS-ACTIVATION-REPORT.json`، `KNOWLEDGE-ACTIVATION-REPORT.json`، `RESOURCE-ACTIVATION-REPORT.json`، `LAB-ACTIVATION-REPORT.json`، `DOCUMENTATION-ACTIVATION-REPORT.json`، `SUPPORTING-PAGES-REPORT.json`.
- لا عنوان/وصف/H1/canonical/JSON-LD مفقود؛ لا تكرار في title/description؛ 90/90 عربية RTL؛ 90/90 عمق نقر ≤3؛ 0 يتيم في الروابط الأساسية.

## 8. الظهور الصفري والتقسيم
- `ZERO-VISIBILITY-REGISTER.csv`: 60 صفحة (35 بلا ظهور مباشر 365ي، 6 بإشارة تحويل تاريخي، 17 مجهولة لـGoogle، 2 محجوبة robots بآخر زحف).
- `RANKING-SEGMENTATION.csv`: A=2، B=17، C=35، D=7، E=6، F=6، G=3، H=1، J=13.
- `PAGE-ROOT-CAUSE-MATRIX.csv`: 90 صفحة عبر 17 فحصًا؛ التصنيف: NO_ISSUE_FOUND 59، SUPPORTED_HYPOTHESIS 17، UNVERIFIED_HYPOTHESIS 12، CONFIRMED_ROOT_CAUSE 2 (حجب robots بآخر زحف فقط، وrobots الحالي يسمح).

## 9. الكلمات والملكية والنية والفرص
- `MASTER-KEYWORD-UNIVERSE.csv`: 665 كلمة من GSC (5 نوافذ SA/عالمي + 90ي query-page) + Google Autocomplete + تصريحات التسجيل؛ بلا حشو.
- `KEYWORD-PROVENANCE-REGISTER.csv`: 853 صف مصدر. `PAGE-KEYWORD-OWNERSHIP.csv`: 90 صفحة. `SEARCH-INTENT-MATRIX.csv`: 90 صفحة. `PAGE-KEYWORD-COVERAGE.json`.
- `KEYWORD-OPPORTUNITY-SCORECARD.csv`: 665 صفًا بأوزان 25/20/15/15/10/10/5 واكتمال أدلة منفصل؛ P0 33، P1 33، P2 7، P3 26، UNKNOWN 566 (لا أحجام/KD/CPC مختلقة).
- `CANNIBALIZATION-PREFLIGHT.csv`: 43 صف تداخل (20 حالة GSC باستعلام متعدد الصفحات + عبارات مشتركة)؛ لا حذف/دمج لعدم إثبات التكرار.
- `QUICK-WIN-REGISTER.csv`: 42 استعلامًا سعوديًا بموقع متوسط 4–30؛ الإجراءات محددة ولم يُنفذ تعديل Quick Win لغياب دليل SERP وحماية الصفحات القائمة.
- `SAUDI-SERP-OBSERVATIONS.csv`: 30 استعلامًا عبر Firecrawl (3 ظهورات: 10، 8، 1)؛ ليست ترتيب Google مؤكدًا. `COMPETITOR-KEYWORD-GAPS.csv` أولي من عناوين/روابط فقط.

## 10. الإصلاحات المحلية (Before/After)
- `PAGE-IMPLEMENTATION-CHANGESET.json` و`BEFORE-AFTER-EVIDENCE.json` و`IMPLEMENTATION-COVERAGE.json` وملفات الأدلة `matrix-browser.txt`، `mobile-overflow-*.txt`، `methodology-*.txt`، `readiness-*.txt`، `resources-test-*.txt`.
- 4 عيوب على صفحتين (CALC-01..03، READY-01) أُصلحت وتحققت محليًا في Chromium؛ الملفات المعدلة: صفحتا الموردين، `src/styles/resources.css`، اختبارات جديدة/محدثة، `package.json`.
- فجوة موثقة: title/headings/internal links قبل التعديل الأول للحاسبة لم تُلتقط (`NOT_CAPTURED_AT_FIRST_EDIT`)؛ بصمة HTML قبل/بعد موجودة والتغييرات الأخرى مفسرة بـdiff المصدر.
- الصفحات الأخرى لم تُعدّل: لم يثبت فيها عيب محلي.

## 11. الروابط الداخلية والمجموعات
- `INTERNAL-AUTHORITY-MATRIX.csv`: 90 صفحة — عمق، وارد main/nav، مراسي، روابط فئة، خارج sitemap.
- `TOPIC-CLUSTER-MAP.json`: 8 موضوعات (AI Governance 6، AI Security 9، AI Risk Management 10، Human Oversight 7، Auditability 6، Secure Enterprise AI 18، Saudi Regulatory Compliance 12، AI Governance Tools 24) مع صفحات محورية وتجارية وموارد وفروقات.
- `seo:verify`: 90 مسارًا، 1,297 رابطًا، 524 تحويلًا، 7 Gone، 0 مانع؛ link tests 20/20.

## 12. حماية الترتيب والامتثال التنظيمي
- `RANKING-PROTECTION.json`: 29 كلمة محمية + مقال ChatGPT المرجعي (`/knowledge/protect-company-data-chatgpt/`) دون تعديل؛ الحالة الحالية موثقة بلا ادعاء ترتيب.
- `REGULATORY-CLAIM-VALIDATION.json`: 7 أطر مصنفة (قانون/لائحة/إرشاد/طوعي)؛ 58 صفحة تذكر إطارًا؛ 0 ادعاء صارم غير مدعوم؛ جرد روابط رسمية؛ ليس رأيًا قانونيًا.

## 13. IndexNow وBlogger وBing
- `INDEXNOW-READINESS.json`: لا إرسال (`submission_performed=false`)، موافقة المالك مطلوبة، فصل الحالة، اختبارات 21/21.
- `BLOGGER-PROPOSED-CHANGESET.json`: فحص قراءة فقط (60 مقالًا مباشرًا؛ مقالان يحتويان روابط `/demo/governance/`)؛ لا تعديل. `BLOGGER-READ-RAW.json` و`BLOGGER-SPOTCHECK.json`.
- `BING-INDEXATION-STATUS.csv`: 90 صفًا UNKNOWN (لا وصول موثق).

## 14. الاختبارات النهائية (بعد آخر تغيير)
| الفحص | النتيجة | الدليل |
|---|---|---|
| build | PASS — 90 صفحة | `final-build.txt` |
| typecheck | PASS — 0 أخطاء/0 تحذيرات/28 تلميحات | `final-typecheck.txt` |
| seo:verify | PASS — 90/1297/524/7/0 مانع | `final-seo-verify.txt` |
| performance | PASS — 90 صفحة/0 فشل | `final-performance.txt` |
| SEO tests | 74/74 | `final-seo-tests.txt` |
| link tests | 20/20 | `final-link-tests.txt` |
| resource tests | 11/11 | `final-resource-tests.txt` |
| resource browser | 3/3 | `final-resource-browser.txt` |
| IndexNow tests | 21/21 | `final-indexnow-tests.txt` |
| security smoke | PASS | `final-security-smoke.txt` |
| accessibility smoke | PASS (0 فشل) | `final-accessibility-smoke.txt` |

`final-exit-codes.txt` يؤكد 0 لجميع الأوامر. هذه أدلة محلية ولا تعني Production Ready أو WCAG أو نجاح خارجيًا.

## 15. القيود المفتوحة
- `LOCAL-BLOCKERS-REGISTER.json`: LB-01 مواصفة SEO-29، LB-02 فجوة Before metadata، LB-03 صفحات المؤلف القديمة، LB-04 عدم إعادة تحقق مستقلة، LB-05 دورة حياة 10 ERROR.
- `EXTERNAL-BLOCKERS-REGISTER.json`: EB-01 النشر، EB-02 إعادة الفهرسة، EB-03 Bing، EB-04 gsc-indexer، EB-05 Cloudflare/Render، EB-06 أدوات الأحجام، EB-07 بيانات GSC حتى 2026-12-25، EB-08 Blogger، EB-09 عدم بدء SEO-31.
- `OWNER-ACTION-REQUEST.md` يجمع كل قرار/إجراء مطلوب من المالك.

## 16. الحالة النهائية
- `EXECUTION-STATE.json`: المرحلة `LOCAL_DELIVERABLES_COMPLETE_PENDING_OWNER_DEPLOYMENT`؛ المهام المحلية مكتملة ومتحققة؛ مهام خارجية محجوبة بصلاحيات/بيانات.
- `MUTATION-AUDIT.json`: HEAD لم يتغير؛ لا commit/push/deploy/IndexNow/indexing/Blogger/robots/redirects.
- SEO-31 لم يبدأ. سلم التسليم في `SEO-31-EXECUTION-HANDOFF.md`.
"""
(D / 'SEO-30-MASTER-REPORT.md').write_text(master, encoding='utf-8')

# ---------------- POST-DEPLOYMENT-MEASUREMENT-PLAN.md ----------------
plan = """# Post-Deployment Measurement Plan — SEO-30

> لا نتائج مستقبلية مختلقة هنا. الخطة تُنفذ بعد نشر معتمد من المالك فقط. المصدر الثابت: خاصية GSC المصرح بها (`https://brightai.live/`، siteOwner) عبر google-seo MCP، وURL Inspection، وIndexNow/Bing عند منح الوصول.

## 1. الأساس المرجعي (Baseline — قبل النشر)
- GSC (نهائي حتى 2026-12-25):
  - السعودية: 7d 2/158، **28d 4/638**، **90d 15/1,849**، 180d 15/1,877، 365d 15/1,877.
  - العالمي: 7d 2/278، 28d 18/1,124، 90d 42/3,115، 180d/365d 42/3,226.
- URL Inspection (2026-12-28): 71 indexed، 17 unknown، 2 blocked-at-last-crawl (2026-12-25).
- صفحات الظهور الصفري المباشر 365d: 60.
- كلمات بأدلة: 665 (P0 33/P1 33/P2 7/P3 26/UNKNOWN 566)؛ Quick Wins 42.
- SERP: 30 ملاحظة Firecrawl (ليست Google SERP) — تُستبدل بمصدر SERP مصرح إن توفر.

## 2. نوافذ القياس
| النقطة | بعد النشر | ما يُقاس |
|---|---|---|
| Day 3 | +3 أيام | تأكيد وصول ملفات الإنتاج (HTML/حاسبة/جاهزية/CSS) + robots + sitemap + لا أخطاء 5xx |
| Day 7 | +7 أيام | GSC 7d (SA/عالمي)؛ URL Inspection للصفحتين المحجوبتين + 17 المجهولة |
| Day 14 | +14 يومًا | GSC 14/28d؛ فحص أي تغيّر في الفهرسة؛ التحقق من روابط الحاسبة/الجاهزية في الإنتاج |
| Day 28 | +28 يومًا | GSC 28d SA/عالمي مقابل خط الأساس؛ الظهور الصفري المتبقي؛ Quick Wins المراقبة |
| Day 60 | +60 يومًا | GSC 28/90d؛ توسّع الكلمات؛ تدقيق التكرار قبل SEO-32 |
| Day 90 | +90 يومًا | GSC 90d SA/عالمي؛ URL Inspection كامل 90؛ تقييم ما إذا كان SEO-32 مقررًا |

## 3. المقاييس وطريقة الجمع (نفس الخاصية والنوافذ دائمًا)
1. **إجماليات الخاصية** (وليس مجموع الصفوف): نقرات/ظهور/CTR/متوسط الموقع لكل نافذة، مفصولة SA vs global. تذكير: 180d/365d متطابقان حتى تتراكم بيانات كافية.
2. **URL Inspection لـ90**: توزيع `Submitted and indexed` / `unknown` / `blocked` / `canonical mismatch`؛ مقارنة بالخط 71/17/2.
3. **الصفحتان المحجوبتان**: التأكد من `robots.txt` الإنتاج يسمح، ثم طلب إعادة الفحص/الفهرسة بموافقة المالك فقط؛ النجاح = تحول الحالة إلى indexed وبدء ظهور/نقرات إن وُجد طلب.
4. **17 المجهولة**: مراقبة اكتشافها بعد النشر والربط الداخلي؛ لا إجراء Indexing API.
5. **الظهور الصفري (60)**: تتبع أي ظهور مباشر 7/28/90d؛ فصل المجهولة والمحجوبة عن المفهرسة بلا ظهور.
6. **الكلمات**: تجميع استعلامات GSC الجديدة حسب الملكية؛ صحة العناوين/الوصف/CTR لـQuick Wins؛ لا أحجام/KD إلا من أداة مدفوعة مصرح بها.
7. **الإصلاحات المحلية**: غياب أخطاء console في الحاسبة/الجاهزية، صحة حساب المخاطر المتبقية 6/25، عدم تجاوز المصفوفة 320/390/1440، صحة رابط مولّد السياسة.
8. **التحويل/الأداء**: إن توفرت GA4/CrUX بصلاحية لاحقًا؛ محليًا SW فقط ولا يُدّعى CWV ميداني.
9. **الامتثال التنظيمي**: لا ادعاءات شهادات جديدة تظهر؛ مراجعة أي تعديل محتوى مستقبلي.

## 4. معايير القرار
- **استمرار المراقبة** إذا كانت النقرات/الظهور ثابتة أو تتحسن دون تراجع في الفهرسة.
- **تحقيق إضافي** إذا انخفض عدد المفهرس أو ظهر canonical mismatch أو تراجعت صفحات مفهرسة محمية.
- **إيقاف/مراجعة** إذا أظهر النشر أخطاء 5xx أو كسر مسارات أو تراجعًا في النقرات 28d بنسبة >20% مقارنة بخط الأساس مع عدم وجود تفسير موسمي/بيانات متأخرة.
- لا تُغيّر خط الأساس أو النوافذ بعد النشر لتجميل النتيجة.

## 5. أدوات/وصول مطلوب
- google-seo MCP (متاح مصرح) — GSC + URL Inspection.
- Bing Webmaster Tools (غير متحقق) — عند منحه يقاس الفهرسة (حاليًا UNKNOWN وليس 0%).
- Cloudflare logpull / Render (غير متاح) — قياس سجلات الزحف/أخطاء origin عند منحه.
- أداة أحجام/ترتيب مدفوعة أو Google SERP مصرح — لـQuick Wins والمنافسين.

## 6. مخرجات متوقعة بعد التنفيذ
- `MEASUREMENT-DAY-{3,7,14,28,60,90}.json` (أو تقرير موحد) يحتوي التاريخ، المصدر، القيم الفعلية، المقارنة بخط الأساس، والحالة. لا يُملأ هذا الملف بقيم مفترضة قبل النشر.
"""
(D / 'POST-DEPLOYMENT-MEASUREMENT-PLAN.md').write_text(plan, encoding='utf-8')

# ---------------- SEO-31-EXECUTION-HANDOFF.md ----------------
handoff = """# SEO-31 Execution Handoff

> الحالة: SEO-30 اكتمل محليًا ومتحقق محليًا؛ **SEO-31 لم يبدأ**. لا تبدأه دون قرار المالك. البدء لا يعني إذنًا بالنشر أو الإرسال؛ تبقى صلاحيات النشر/الفهرسة/IndexNow/Blogger للمالك.

## 1. الهدف والمدخلات
- SEO-30 أنتج أساسًا كاملًا: 90 صفحة مدققة، مخزون 653 رابطًا، 665 كلمة موثقة، 90 صف ملكية ونية، 42 Quick Win، 43 صف تداخل، 30 رصد SERP (Firecrawl)، حماية 29 كلمة ومقال ChatGPT، تقييم تنظيمي، وإصلاحات محلية متحققة.
- SEO-31 يفترض أن يبني على هذا ولا يعيد التدقيق من الصفر.

## 2. الملفات الأساسية التي يقرأها وكيل SEO-31
| الملف | الغرض |
|---|---|
| `SEO-30-MASTER-REPORT.md` / `SEO-30-EXECUTIVE-SUMMARY.md` | الخلاصة والنتائج |
| `SEO-30-ACCEPTANCE.json` | 80 معيارًا + 34 بوابة |
| `MASTER-URL-INVENTORY.csv` | تصنيف كل الروابط |
| `GOOGLE-INDEXATION-STATUS.csv` / `GOOGLE-19-URL-RECOVERY.csv` | حالة Google والروابط العشرين |
| `BING-INDEXATION-STATUS.csv` | UNKNOWN حتى منح الوصول |
| `MASTER-KEYWORD-UNIVERSE.csv` / `KEYWORD-OPPORTUNITY-SCORECARD.csv` / `QUICK-WIN-REGISTER.csv` / `CANNIBALIZATION-PREFLIGHT.csv` / `PAGE-KEYWORD-OWNERSHIP.csv` / `SEARCH-INTENT-MATRIX.csv` | الكلمات والفرص والتداخل |
| `PAGE-ROOT-CAUSE-MATRIX.csv` / `ZERO-VISIBILITY-REGISTER.csv` / `RANKING-SEGMENTATION.csv` | التشخيص والتقسيم |
| `INTERNAL-AUTHORITY-MATRIX.csv` / `TOPIC-CLUSTER-MAP.json` | الروابط الداخلية والمجموعات |
| `RANKING-PROTECTION.json` | المحميات (29 + مقال ChatGPT) |
| `REGULATORY-CLAIM-VALIDATION.json` | ضوابط الادعاءات التنظيمية |
| `BLOGGER-PROPOSED-CHANGESET.json` / `INDEXNOW-READINESS.json` | إجراءات معلقة |
| `LOCAL-BLOCKERS-REGISTER.json` / `EXTERNAL-BLOCKERS-REGISTER.json` / `OWNER-ACTION-REQUEST.md` | ما ينتظر المالك |
| `POST-DEPLOYMENT-MEASUREMENT-PLAN.md` | قياس ما بعد النشر |
| `EVIDENCE-INDEX.json` | بصمات الأدلة |

## 3. القرارات والعقود الملزمة
- التمييز الصارم: `AUDITED` ≠ `ISSUE_CONFIRMED` ≠ `IMPLEMENTED_LOCALLY` ≠ `VERIFIED_LOCALLY` ≠ `DEPLOYED` ≠ `INDEXED_GOOGLE` ≠ `RANKING_OBSERVED`.
- لا commit/push/deploy/IndexNow/indexing request/Blogger edit دون تفويض صريح للمالك.
- لا اختلاق أحجام/KD/CPC/ترتيب/اختبارات؛ UNKNOWN بدلًا من 0%.
- robots الحالي يسمح بالمسارات العامة ويحجب `/app/`، `/auth/`، `/api/`؛ لا تقوّض CSP/المصادقة/حماية المسارات الخاصة.
- لا تعديل صفحات محمية (29 كلمة + مقال ChatGPT) إلا بقرار موثق.
- لا بدء SEO-32 أو أي دمج واسع قبل مراجعة SEO-31 للنية/التكرار.
- SEO-30 لم يغيّر robots/redirects ولم ينشئ تحويلات للروابط الـ10 ERROR؛ قرار المالك مطلوب.

## 4. حالة التحقق الحالية (مؤكدة بـexit 0)
- build 90 صفحة؛ typecheck 0 أخطاء؛ seo:verify 90/1297/524/7/0؛ performance 90/0؛ SEO 74/74؛ links 20/20؛ resources 11/11؛ resource browser 3/3؛ IndexNow 21/21؛ security smoke PASS؛ accessibility smoke PASS.
- الأدلة في `REGRESSION-TEST-RESULTS.json` وملفات `final-*.txt`.

## 5. المفتوح/المحجوب الذي يورثه SEO-31
1. النشر: owner (EB-01) — لا `DEPLOYED` حتى إتمامه.
2. 2 صفحات robots-block-at-last-crawl و17 unknown: تحتاج نشرًا وإعادة فحص/طلب فهرسة بموافقة (EB-02).
3. Bing: UNKNOWN؛ منح وصول (EB-03).
4. gsc-indexer OAuth غير مهيأ (EB-04)؛ google-seo يعمل.
5. Cloudflare/Render logs غير متاحة (EB-05).
6. أدوات الأحجام/KD غير متصلة (EB-06)؛ 566 كلمة UNKNOWN.
7. مواصفة SEO-29 الأصلية مفقودة (LB-01)؛ قبل metadata للحاسبة (LB-02)؛ صفحات المؤلف القديمة (LB-03)؛ لا مراجع مستقل نهائي (LB-04)؛ دورة حياة 10 ERROR (LB-05).
8. Blogger proposed changeset ينتظر المالك (EB-08).
9. SEO-31 لم يبدأ (EB-09).

## 6. أولويات SEO-31 المقترحة (بعد موافقة المالك)
1. التحقق من مخرجات النشر والقياس وفق `POST-DEPLOYMENT-MEASUREMENT-PLAN.md` (Day 3/7/14).
2. إعادة فحص 19 رابطًا (خاصة 2 المحجوبتين) و17 المجهولة بعد النشر.
3. تفعيل Quick Wins الـ42 فقط بعد دليل SERP/محتوى؛ مع احترام حماية الصفحات.
4. مراجعة التداخل الـ43 وحسم صفحات SEO-32 المحتملة.
5. تحديث الملكية للكلمات غير المعيّنة (استعلامات بلا صفحة مثبتة) بأدلة.
6. جلب أحجام/ترتيب من أداة مصرح بها إن توفرت وإعادة تقييم الفرص (بدون اختلاق).
7. مراجعة تغييرات Blogger المقترحة وقرار المالك.
8. متابعة Bing وIndexNow فقط بموافقة مستقلة.

## 7. الخطوة التالية المصرح بها
إيقاف العمل عند SEO-30. طلب موافقة المالك لبدء SEO-31، وطلب اعتماد تفويض النشر/الفهرسة/الوصول الخارجي كلٌ على حدة. لا تنفيذ تلقائي.
"""
(D / 'SEO-31-EXECUTION-HANDOFF.md').write_text(handoff, encoding='utf-8')

# ---------------- EXECUTION-STATE.json ----------------
state = {
    'current_phase': 'LOCAL_DELIVERABLES_COMPLETE_PENDING_OWNER_DEPLOYMENT',
    'completed_tasks': [
        'Persisted and hash-verified specification and 80 acceptance criteria',
        'Reviewed SEO-28/SEO-29 artifacts and recorded recovery gates',
        'Used authorized google-seo MCP for GSC baselines, 5 windows, page/query exports and 90 URL inspections',
        'Built 653-row classified URL inventory and reacted to 10 historical ERROR URLs conservatively',
        'Extracted and audited all 90 eligible pages; built category activation reports and combined evidence',
        'Built keyword universe (665), provenance (853), ownership, intent, scoring, quick wins, cannibalization, SERP observations',
        'Implemented and verified 4 local resource defects on 2 pages with browser/unit evidence',
        'Ran final regressions after last source change: all exit 0',
        'Produced all 59 mandated deliverables and 80-criterion acceptance file',
        'Built standalone Arabic RTL interactive report and hashed evidence index',
        'Prepared post-deployment measurement plan and SEO-31 handoff',
    ],
    'pending_tasks': [],
    'blocked_tasks': [
        'Owner deployment, then Google recrawl/indexing request for 2 previously robots-blocked pages (DEPLOYED=false)',
        'Owner lifecycle decision for 10 historical ERROR URLs currently 404',
        'Owner review/approval of Blogger proposed changeset',
        'Bing access, Cloudflare/Render access, paid keyword volume tools, original SEO-29 verbatim spec',
        'SEO-31 must not start without owner approval',
    ],
    'evidence_references': [
        'EVIDENCE-INDEX.json', 'SEO-30-ACCEPTANCE.json', 'SEO-30-MASTER-REPORT.md',
        'SEO-30-EXECUTIVE-SUMMARY.md', 'SEO-30-INTERACTIVE-REPORT.html',
        'REGRESSION-TEST-RESULTS.json', 'MUTATION-AUDIT.json', 'BEFORE-AFTER-EVIDENCE.json',
        'PAGE-IMPLEMENTATION-CHANGESET.json', 'IMPLEMENTATION-COVERAGE.json',
        'MASTER-URL-INVENTORY.csv', 'MASTER-KEYWORD-UNIVERSE.csv', 'ZERO-VISIBILITY-REGISTER.csv',
        'PAGE-ROOT-CAUSE-MATRIX.csv', 'INTERNAL-AUTHORITY-MATRIX.csv',
        'LOCAL-BLOCKERS-REGISTER.json', 'EXTERNAL-BLOCKERS-REGISTER.json', 'OWNER-ACTION-REQUEST.md',
    ],
    'changed_files': [
        'src/pages/resources/ai-risk-calculator.astro',
        'src/pages/resources/ai-governance-readiness.astro',
        'src/styles/resources.css',
        'tests/resources-functional.test.mjs',
        'tests/risk-residual-browser.test.mjs',
        'tests/resources-browser.test.mjs',
        'package.json',
        '.agents/mind/01-mind-latest.md',
        'Audit/SEO-MASTER/SEO-30/ (59 deliverables + supporting evidence)',
    ],
    'last_verified_checkpoint': 'All 59 deliverables generated/validated; final regressions after last source change exit 0; acceptance 72 PASS/7 PARTIAL/1 BLOCKED (gates 28/4/1/1); evidence index hashed; no commit/push/deploy/indexing/Blogger/robots/redirect changes.',
    'next_action': 'Owner reviews diff and EVIDENCE-INDEX; commit/push/deploy via owner process, then execute POST-DEPLOYMENT-MEASUREMENT-PLAN.md; approve SEO-31 separately.',
    'limitations': [
        'Local verification only; DEPLOYED=false, PRODUCTION_VERIFIED=false, INDEXED_BING=UNKNOWN, no confirmed Google ranking.',
        'Original SEO-29 verbatim specification missing; calculator first-edit before title/headings/links not captured.',
        'Bing/Cloudflare/Render/paid volume tools unavailable; GSC data through 2026-12-25; anonymized queries omitted.',
        'Independent subagent recheck unavailable (usage limit).',
    ],
}
(D / 'EXECUTION-STATE.json').write_text(json.dumps(state, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

# ---------------- VALIDATION + EVIDENCE INDEX ----------------
def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()

REPO_FILES = [
    'src/pages/resources/ai-risk-calculator.astro',
    'src/pages/resources/ai-governance-readiness.astro',
    'src/styles/resources.css',
    'tests/resources-functional.test.mjs',
    'tests/risk-residual-browser.test.mjs',
    'tests/resources-browser.test.mjs',
    'package.json',
    '.agents/mind/01-mind-latest.md',
]

def write_index(validation_result):
    files = []
    for p in sorted(D.rglob('*')):
        if not p.is_file() or '__pycache__' in p.parts:
            continue
        if p.name == 'EVIDENCE-INDEX.json':
            continue
        files.append({
            'path': str(p).replace('\\', '/'),
            'size': p.stat().st_size,
            'sha256': sha(p),
            'kind': 'required_deliverable' if p.name in REQUIRED else 'supporting_evidence',
        })
    repo_entries = []
    for rf in REPO_FILES:
        p = REPO / rf
        if p.exists():
            repo_entries.append({'path': rf, 'size': p.stat().st_size, 'sha256': sha(p)})
    idx = {
        'generated': '2026-12-28',
        'root': 'Audit/SEO-MASTER/SEO-30',
        'algorithm': 'SHA-256',
        'self_excluded': 'EVIDENCE-INDEX.json',
        'required_deliverable_count': len(REQUIRED),
        'required_deliverables_present': len([x for x in files if x['kind'] == 'required_deliverable']) + 1,
        'self_note': 'EVIDENCE-INDEX.json is present and counted but excluded from its own hash list',
        'validation_log': 'final-validate-deliverables.txt',
        'validation_result': validation_result,
        'files': files,
        'repo_files': repo_entries,
    }
    (D / 'EVIDENCE-INDEX.json').write_text(json.dumps(idx, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    return idx

# first pass so validation sees EVIDENCE-INDEX.json in place
write_index('PENDING')

issues = []
lines = ['SEO-30 deliverable validation', 'date: 2026-12-28']
for name in REQUIRED:
    p = D / name
    if not p.exists():
        issues.append(f'MISSING {name}'); continue
    size = p.stat().st_size
    if size == 0:
        issues.append(f'EMPTY {name}'); continue
    status = 'OK'
    if name.endswith('.json'):
        try:
            json.loads(p.read_text(encoding='utf-8'))
        except Exception as e:
            issues.append(f'JSON_PARSE_FAIL {name}: {e}'); status = 'FAIL'
    elif name.endswith('.csv'):
        try:
            rows = list(csv.reader(open(p, encoding='utf-8')))
            if len(rows) < 2:
                issues.append(f'CSV_NO_ROWS {name}'); status = 'FAIL'
            elif any(len(r) != len(rows[0]) for r in rows):
                issues.append(f'CSV_ROW_WIDTH_MISMATCH {name}'); status = 'FAIL'
        except Exception as e:
            issues.append(f'CSV_PARSE_FAIL {name}: {e}'); status = 'FAIL'
    elif name.endswith('.md'):
        if p.read_text(encoding='utf-8').strip().startswith('#') is False:
            issues.append(f'MD_NO_HEADING {name}'); status = 'FAIL'
    elif name.endswith('.html'):
        h = p.read_text(encoding='utf-8')
        for token in ['lang="ar"', 'dir="rtl"', 'data-tab="overview"', 'data-tab="pages"', 'data-tab="visibility"', 'data-tab="roots"', 'data-tab="keywords"', 'data-tab="fixes"', 'data-tab="acceptance"', 'data-tab="blockers"', 'const DATA = ']:
            if token not in h:
                issues.append(f'HTML_MISSING {token}'); status = 'FAIL'
    lines.append(f'{status}\t{size}\t{name}')

acc = json.loads((D / 'SEO-30-ACCEPTANCE.json').read_text(encoding='utf-8'))
ids = [c['id'] for c in acc['criteria']]
expected_ids = [f'S30-{i:02d}' for i in range(1, 81)]
if ids != expected_ids:
    issues.append('ACCEPTANCE_IDS_MISMATCH')
if len(acc['quality_gates']) != 34:
    issues.append('GATES_COUNT_MISMATCH')
for c in acc['criteria']:
    for ev in c.get('evidence', []):
        if ev == 'final-validate-deliverables.txt':
            # written below in this same step
            continue
        if not (D / ev).exists() and not (REPO / ev).exists():
            issues.append(f'ACCEPTANCE_EVIDENCE_MISSING {c["id"]} {ev}')

idx_parse = json.loads((D / 'EVIDENCE-INDEX.json').read_text(encoding='utf-8'))
if idx_parse.get('required_deliverables_present') != len(REQUIRED):
    issues.append('EVIDENCE_INDEX_DELIVERABLE_COUNT_MISMATCH')

lines.append(f'required_count\t{len(REQUIRED)}')
lines.append(f'evidence_index_repo_files\t{len(idx_parse.get("repo_files", []))}')
lines.append(f'issues_count\t{len(issues)}')
for i in issues:
    lines.append(f'ISSUE\t{i}')
lines.append('RESULT\t' + ('PASS' if not issues else 'FAIL'))
(D / 'final-validate-deliverables.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
# post-write check for the log referenced by S30-77
if not (D / 'final-validate-deliverables.txt').exists():
    issues.append('VALIDATION_LOG_NOT_WRITTEN')

# second pass so the index records the validation log hash
final_idx = write_index('PASS' if not issues else 'FAIL')
print('validation:', 'PASS' if not issues else 'FAIL', 'issues:', issues[:20])
print('required', len(REQUIRED), 'evidence files', len(final_idx['files']), 'repo files', len(final_idx['repo_files']))
