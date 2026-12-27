# SEO‑16 — Entity SEO, E‑E‑A‑T & Brand Trust Engineering — Execution Handoff

> لا يبدأ تنفيذ SEO‑16 في SEO‑15. المرحلة الحالية محلية فقط (HEAD `4796412d719709050bf5091aeefa9c90dc7a9002` مع working tree غير ملتزم؛ لا commit/push/deploy). تُقرأ أولًا في SEO‑16: `.agents/mind/01-mind-latest.md`، تعليمات المشروع، و`Audit/SEO-MASTER/SEO-15/SEO-15-ACCEPTANCE.json`.

## 1. حالة التسليم
- **LOCAL_EXECUTION_GATE:** PASS؛ **LOCAL_VERIFICATION_STATUS:** PASS (جميع الأهداف القابلة للتنفيذ محليًا تحققت على النسخة النهائية)؛ **EXTERNAL_MEASUREMENT_STATUS:** PARTIAL؛ **EVIDENCE_INTEGRITY_STATUS:** COMPLETE؛ **TOPICAL_ARCHITECTURE_STATUS:** IMPLEMENTED_AND_VERIFIED_LOCALLY.
- 43 PASS / 7 PARTIAL / 0 FAIL / 0 BLOCKED في سجل S15‑01..50. PARTIALs هي: S15‑07 حجم/CPC/KD، S15‑20 مرجعية وأمانة تنظيمية تحتاج مراجعة، S15‑27 تواريخ دورة المحتوى، S15‑33 تغطية AEO الحرفية، S15‑34 استشهاد AI الفعلي، S15‑35 الاسم القانوني/الشهادات وsameAs، S15‑45 CWV الميداني.
- لا توجد Blockers محلية في `LOCAL-BLOCKERS-REGISTER.json`؛ LB‑01 وLB‑02 أُغلقا وعبرهما 3 تشغيلات لكل اختبار. التفاصيل في `SEO-14-LOCAL-VERIFICATION-CLOSURE.json`.

## 2. ما يملك العميل/العناوين للعلامة
- اسم العلامة المستخدم عربي/إنجليزي: **BRIGHT AI** (تظهر تركتها المطبوعة BRIGHTAI، ومؤسسة مُشرقة BRIGHT AI). لا تتغير عناوين URL ولا canonical في SEO‑16 دون تفويض موثق وRegistry وقرار.
- `AIGAS Suite` هو الاسم الجامع؛ خمسة منتجات: Firewall، Risk Engine، Human Gate، Ledger، Secure Chat. `AIGAS Kernel` طبقة حوكمة مشتركة **ليست منتجًا سادسًا**.
- الكيانات الرسمية المرتبطة: PDPL وSDAIA وNCA وNDMO وISO/IEC 42001 وISO/IEC 23894 وNIST AI RMF وOWASP GenAI Security. خريطة العلاقات وحدودها في `SEMANTIC-ENTITY-GRAPH.json` و`SAUDI-REGULATORY-KNOWLEDGE-MAP.json`.
- لا `sameAs` غير مثبت؛ لا اشتقاق من حساب قديم غير موثق. يتحقق SEO‑16 من الحساب القانوني/الاسم التجاري قبل إضافة أي مهمة.

## 3. فجوات SEO‑16 المعروفة
1. **الهوية القانونية:** الاسم القانوني/الترخيص/العنوان/ريسبونسية الاتصال غير موثقة في المصدر؛ لا تختلق. اجمع سجل توثيق حقيقي وحدوده.
2. **الإثباتات الخارجية:** الشهادات والاعتمادات (ISO 42001 وNCA وPDPL compliance) تحتاج وثيقة ونطاق/تاريخ/جهة منح؛ لا يمكن اعتبار المواءمة شهادة أو ادعاء امتثال كامل. استخدم `PRODUCT-CLAIM-PROTECTION.json`.
3. **Author/Reviewer حقيقي:** `src/data/editorial.ts` يفصل `approvedReview` ولا يعتمد مراجعة من دون `contentRevision` وevidenceURL ونطاق. لا تنشئ مراجعين أو مؤلفين وهميين.
4. **External Mentions & Backlinks:** غير متاحي القياس هذه المرحلة (OpenSEO list_projects فارغ؛ لا اتصال مزود خلفي). SEO‑16 يجب أن يوثّق إذا ربط مزودًا فعليًا فقط.
5. **Verified Business Info & Certifications:** لا تنسخ شهادة من معرفة خارجية ولا تدع أن SASO لديها الشهادة = BRIGHT AI لديها الشهادة.
6. **AI Citation E‑E‑A‑T:** جاهزية الاستشهاد في `GEO-CITATION-READINESS.json`، لا تستنتج استشهادًا فعليًا.
7. **Review lifecycle:** owner وreviewer وnext review ناقصان وتُظهر `CONTENT-LIFECYCLE-REGISTER.csv` قيم NOT VERIFIED/UNSCHEDULED — يجب ملؤها بحوكمة صريحة لا بيانات اصطناعية.

## 4. ما يجب أن يتحقق منه SEO‑16 قبل التنفيذ
- اقرأ `ENTITY-CONSISTENCY-AUDIT.json` و`STRUCTURED-DATA-VALIDATION.json` و`EVIDENCE-FRAMEWORK-VALIDATION.json`. لا تقفز إلى تعديل العناوين المحمية (29 كلمة؛ `RANKING-PROTECTION.json`) أو `/knowledge/protect-company-data-chatgpt/`.
- لا تعِد حساب Google/GSC بطريقة تخترع ظهورًا. إن استخدمت Google SEO MCP فهو قراءة؛ 7/28/90/180/365 حتى 2026‑12‑24 في `SITEWIDE-GSC-BASELINE.json`. الصفوف الناقصة UNKNOWN وليست صفرًا.
- في أي إعادة قياس، استخدم منافذ ونوافذ متكافئة. لا تغيّر المنهجية دون ملاحظة قبل/بعد. لا تدّعِ ترتيبًا أو ROI من PageRank المحاكاة.
- لا تمس بأي شيء Runtime/API/DB/مصادقة/الأسعار/التجربة/الـCSP. الـ`E2E` الجديد test fixtures محلية. لرد على LB‑03: Ollama الحي NOT RUN، LB‑04: CWV الميداني BLOCKED، LB‑05: legal review NOT COMPLETED.

## 5. خطوات إعادة التحقق المعتمدة على `HEAD` الحالي
```sh
npm ci                             # إنشغال بيئة نظيفة؛ لا تثبيت حزم جديدة دون إذن
npm run build
npm run typecheck
npm run test:seo                   # 61/61 خلال SEO‑15، يبني ثم يتحقق
node scripts/seo-verify.mjs        # بعد build: 84 200 / 1212 links / 511 redirects / 7 gone / 0 blocker
node scripts/seo12-authority.mjs dist/client /tmp/site-graph.json
node scripts/seo-topical-audit.mjs verify dist/client /tmp/site-graph.json Audit/SEO-MASTER/SEO-15
npm run test:links
node scripts/seo-onpage-audit.mjs --check
npm run test:evidence
node scripts/seo-evidence-index.mjs --phase SEO-14 --check
node scripts/seo-evidence-index.mjs --phase SEO-15 --check   # بعد استكمال الأدلة والـindex
```
- لاختبار `LB‑01` و`LB‑02`: يتطلبان PostgreSQL 18 محلية **قاعدة فارغة مخصصة لكل اختبار** وChrome. راجع `tests/helpers/secure-chat-lab-fixture.mjs` و`tests/secure-chat-security.e2e.mjs`، ثم `e.g. env -i ... CHAT_SECURITY_TEST_DATABASE_URL=... CHAT_LAB_TEST_DATABASE_URL=... node --experimental-test-module-mocks tests/secure-chat-security.e2e.mjs`. جرّب التشغيل 3 مرات. `npm run build` ليس ضمن الاختبارين.
- الصور والـverification: `Audit/SEO-MASTER/SEO-15/evidence/verification/`. لا تعيد استخدام نتائج أقدم إذا تغيّر dist/source؛ أعد الفحص المنطبقة فقط وتحديث المؤشر بحسب الحاجة.

## 6. مخرجات مفيدة للوكيل القادم
`BASELINE-FREEZE.json` و`SITEWIDE-CONTENT-INVENTORY.csv` و`MASTER-TOPICAL-AUTHORITY-MAP.json` و`SEMANTIC-ENTITY-GRAPH.json` و`MASTER-AEO-QUESTION-BANK.csv` و`AEO-COVERAGE-MATRIX.csv` و`PRODUCT-TOPIC-MATRIX.csv` و`TOPICAL-AUTHORITY-SCORECARD.json` و`SEO-15-INTERACTIVE-REPORT.html` و`EVIDENCE-INDEX.json`. القيود والقرارات في `SEO-15-EXECUTIVE-SUMMARY.md` و`POST-DEPLOYMENT-MEASUREMENT-PLAN.md`.

## 7. صراحة الحدود
- ملفات `Audit/SEO-MASTER/SEO-14/` التاريخية لم تُكتب أو تُعِد إنتاجها. `EVIDENCE-INDEX.json` الحالي يفتح SEO‑15 فقط. Historical missing 306 ملف فريد مفقود فعليًا (إعادة تحقق بعد 309 صفًا خامًا؛ 3 عناصر directory/reference أوضحها `EVIDENCE-FRAMEWORK-VALIDATION.json`).
- 160 إجابة في بنك AEO تغطي 142 مرجعًا قديمًا من 302، مع إجابات جديدة تكمل الفجوة. عدّ «EXACT_OTHER_ROUTE_REVIEW» مرشحًا لا تغطية مثبتة.
- أي زيادة في words أو صفحات لا تعني Authority أو تصنيفًا. ولا تتجاوز حدود المنتجات: Secure Chat/ Ledger / Risk Engine / Human Gate / Firewall.
- لا ننشر ولا نُثبّت commit (إن لم يأمر المالك) في SEO‑15 أو SEO‑16. هذه مذكرة نقل معرفي.
