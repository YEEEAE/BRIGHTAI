# SEO-16 — Entity, Trust & Authority Report

> تقرير تفصيلي للهوية والكيانات والادعاءات والأدلة. الميثودولوجيا أدناه تصف ما نُفِّذ فعليًا في هذه المرحلة.

## 1. Entity Identity
- **Brand:** BRIGHT AI · visual mark BRIGHTAI · trader name «مؤسسة مُشرقة BRIGHT AI».
- **Legal name:** «مؤسسة مُشرقة للخدمات التجارية» — مقدم من المالك، **OWNER_DECLARED_UNVERIFIED**، محجوب.
- **Official URL:** https://brightai.live/ · **Area:** السعودية.
- **Register:** `ENTITY-IDENTITY-REGISTER.csv`, `LEGAL-ENTITY-VERIFICATION.json`.

## 2. Entity Graph
`MASTER-ENTITY-GRAPH.json` يربط: Organization → Brand، WebSite → publisher/about، Organization hasPart 5 products، كل منتج isPartOf AIGAS و provider Organization، AIGAS Kernel كطبقة مشتركة، 3 Knowledge Hubs.
- معرفات ثابتة: `#organization`, `#brand`, `#website`, `#aigas`, `/products/<slug>/#software`.
- لا `@id` يمثل كيانين. `Brand` node جديد لا تعارض.

## 3. Schema
- كل صفحة: `Organization`, `Brand`, `WebSite`, `WebPage|AboutPage|CollectionPage|Article|…`, `BreadcrumbList`.
- Organizations keys: name, alternateName, description, url, logo, brand, areaServed, knowsLanguage, knowsAbout, hasPart.
- **ممنوع (بوابة):** sameAs, address, legalName, taxID, hasCredential, foundingDate, numberOfEmployees, aggregateRating, award, founder, contactPoint.
- Schema validity ≠ Rich Result eligibility ≠ Knowledge Panel.

## 4. Experience Evidence
`EXPERIENCE-EVIDENCE-REGISTER.csv`: 14 lab guides، 4 templates، 5 product demos — كلها DEMONSTRATION/SYNTHETIC؛ لا customer case.
`CUSTOMER-PROOF-REGISTER.csv`: 0 testimonials/logos/cases/pilots/savings.
`CUSTOMER-CASE-STUDY-TEMPLATE.md` جاهز.

## 5. Expertise & Certification
- `EXPERTISE-VERIFICATION.csv`: 6 credentials (AIGP, ISO 42001 Lead Implementer, ISO 42001 Lead Auditor, TAISE, CompTIA SecAI+, CRAGE) = NOT_VERIFIED، غير منشورة.
- `CERTIFICATION-SCOPE-AUDIT.csv`: لا شهادة منشأة أو منتج؛ المعايير تُشرح لا تُدّعى.

## 6. Author & Reviewer
- `/authors/`, `/authors/brightai-team/`, `/authors/yazeed-alshareef/` = status pages؛ `AUTHOR-PROFILE-AUDIT.json` بلا Person.
- `REVIEWER-GOVERNANCE-REGISTER.csv`: `approvedReview` ينتظر reviewer/revision/evidence؛ لا مراجعة موثقة؛ لا reviewedBy في JSON-LD.

## 7. Content Lifecycle & Editorial
- `CONTENT-LIFECYCLE-REGISTER.csv`: 84 صفحة مع sourceReview و cadence مقترحة (QUARTERLY/ANNUAL_POLICY) — ليس تاريخ مراجعة سابق.
- `EDITORIAL-STANDARDS-AUDIT.json`: ما طُبّق فعليًا على `/trust/#editorial-standards`.

## 8. Sources & Regulatory
- `SOURCE-PROVENANCE-REGISTER.csv`: 51 مصدرًا خارجيًا مستخدمًا في الصفحات + سجل 23 مصدرًا في `knowledge-sources.mjs`.
- `REGULATORY-CLAIM-VERIFICATION.csv`: PDPL/SDAIA/NCA/ISO/NIST/OWASP — لا ادعاء امتثال؛ `LEGAL-REVIEW-REQUEST.csv` للمختص.

## 9. Disambiguation & Authority
- `BRAND-DISAMBIGUATION-MATRIX.csv` + `BRAND-SERP-AUDIT.csv` + `EXTERNAL-AUTHORITY-INVENTORY.csv`.
- أمثلة: BrightAI (bright.ai)، Bright AI (تعليم لغات)، AIGAS UK — لا علاقة.
- مدونة blogspot وحساب شخصية @yeaeeae — غير مربوطة.
- `AI-ENTITY-RECOGNITION-BENCHMARK.json`: NOT RUN.

## 10. Scorecard
`EEAT-EVIDENCE-SCORECARD.json`: internal score 48/100، coverage 50%، verified 42 / owner-declared 19 / missing 39 / external 0. ليس Google E-E-A-T Score.
