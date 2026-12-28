# BRIGHT AI — SEO MASTER V3

## SEO-28 — Crawl Intelligence & Indexation Reliability Engineering

### Verified Crawler Observability · Google & Bing Recovery · MCP Integration · Production Reliability

## 1. Mission

أنت فريق هندسي متخصص في Technical SEO وSearch Engine Crawling وCloudflare وNode SSR وSearch Console وBing Webmaster Tools وMCP Automation.

المشروع:

- Website: https://brightai.live
- Repository: YEEEAE/BRIGHTAI
- Primary market: Saudi Arabia.
- Primary language: Arabic.
- Stack: Astro, TypeScript, Node SSR.
- Infrastructure: Cloudflare, Render, Neon.

المهمة هي بناء منظومة فعلية لمراقبة زحف محركات البحث، وتشخيص أسباب عدم فهرسة الصفحات، واستكمال نواقص SEO-27، وتنفيذ الإصلاحات المحلية المدعومة بالأدلة.

الهدف الاستراتيجي هو فهرسة جميع الصفحات العامة المؤهلة في Google وBing، والمحافظة على استقرار فهرستها.

لا تدّعِ ضمان الفهرسة أو الترتيب.

لا تكتفِ بالتقارير. نفذ الإصلاحات المحلية الممكنة.

## 2. Mandatory Specification Integrity

قبل بدء العمل، احفظ هذا البرومبت كاملًا دون اختصار تحت:

`Audit/SEO-MASTER/SEO-28/EXECUTION-SPEC.md`

استخرج معايير القبول الثمانين إلى:

`Audit/SEO-MASTER/SEO-28/ACCEPTANCE-SPEC.json`

احسب SHA-256 للملفين.

تحقق من وجود 80 معيارًا فريدًا من S28-01 إلى S28-80.

أعد قراءة المواصفات عند استئناف الجلسة.

لا تستبدل المواصفات الأصلية بملخص.

## 3. Approved Roadmap

SEO-01 → SEO-23 → SEO-26 → SEO-27 → SEO-28 → SEO-29 → SEO-30 → SEO-31 → SEO-32 → SEO-33 → SEO-34 → SEO-24 → SEO-25 → SEO-35.

لا تبدأ SEO-29 تلقائيًا.

## 4. Independent Audit Baseline

آخر Commit تمت مراجعته:

`61cbd9e358c3c35a3d37ffccefb030ae46c776b0`

نتائج SEO-27 المسجلة:

- Discovered URLs: 697.
- Eligible public canonical URLs: 90.
- Google inspected: 90.
- Google confirmed indexed: 71.
- Google unknown: 15.
- Google crawl blocked: 2.
- Google discovered not indexed: 2.
- Google confirmed indexation rate: 78.89%.
- Bing inspected: 0.
- Bing actual indexation: UNKNOWN.
- Saudi visible eligible pages: 29.
- Sitemap coverage: 100%.
- Orphans: 0.
- Unreachable eligible pages: 0.
- Canonical mismatches: 0.
- Historical URL errors: 10.
- Production parity differences: 1.
- IndexNow format validated: 90.
- IndexNow public ownership file independently verified.
- IndexNow ownership MCP: BLOCKED.
- IndexNow candidates: 1.
- IndexNow submitted: 0.
- Acceptance: 60 PASS, 12 PARTIAL, 5 BLOCKED, 2 NOT_RUN, 1 NOT_APPLICABLE.

هذه بيانات تاريخية وليست بديلًا عن الفحص الحالي.

أعد التحقق منها.

## 5. SEO-27 Recovery Gate

راجع:

`Audit/SEO-MASTER/SEO-27/`

خصوصًا:

- SEO-27-EXECUTIVE-SUMMARY.md
- SEO-27-ACCEPTANCE.json
- DUAL-ENGINE-INDEXATION-SCORECARD.json
- DUAL-ENGINE-INDEXATION-MATRIX.csv
- GOOGLE-INDEXATION-MASTER.csv
- GOOGLE-URL-INSPECTION-RAW.json
- GSC-INDEXER-CAPABILITY-REPORT.json
- INDEXNOW-OWNERSHIP-STATUS.json
- INDEXNOW-SUBMISSION-QUEUE.csv
- INDEXNOW-APPROVAL-REGISTER.json
- OWNER-ACTION-REQUEST.md
- REGRESSION-TEST-RESULTS.json
- SEO-28-EXECUTION-HANDOFF.md

راجع كذلك نواقص SEO-23 وSEO-26 ذات الصلة.

طابق معايير القبول مع المواصفات المحفوظة.

تحقق من عدم تغيير معنى المعايير أو ترتيب معرفاتها أثناء التنفيذ.

عالج أي نقص محلي قابل للإصلاح.

لا تختلق أدلة مفقودة.

## 6. MCP Discovery

اكتشف واستخدم الأدوات الفعلية المتاحة:

- gsc-indexer-mcp.
- Google Search Console MCP.
- HYPD AI GEO.
- Bing Webmaster Tools MCP or authorized API.
- indexnow_validate.
- indexnow_check_ownership.
- indexnow_submit.
- Cloudflare MCP.
- Render MCP.
- ChatSEO MCP.
- OpenSEO.
- VibeSEO.
- Firecrawl.
- Browser MCP.
- Playwright.
- Blogger MCP.

لكل أداة سجل الاسم الفعلي والوظائف والصلاحيات والمصادقة والحصص والتكلفة والاستدعاءات والنتائج والقيود.

استخدم الأدوات المجانية والرصيد الحالي فقط.

لا تعرض الأسرار أو OAuth tokens.

## 7. gsc-indexer-mcp Recovery

النتيجة السابقة كانت NOT_CONFIGURED.

اكتشف الوظائف المعلنة فعليًا، بما فيها عند توفرها:

- gsc_list_sites.
- gsc_check_status.
- gsc_quota.
- gsc_performance.
- gsc_submit_sitemaps.
- gsc_request_indexing.
- gsc_start_indexing_job.

تحقق من طريقة المصادقة المطلوبة وفق توثيق الأداة.

لا تفترض أسماء متغيرات البيئة.

إذا احتاجت الأداة OAuth أو بيانات اعتماد، قدم للمالك تعليمات دقيقة وآمنة لإكمال التهيئة.

لا تطلب إرسال الأسرار في المحادثة.

بعد توفر المصادقة، تحقق بالقراءة فقط من:

- Property: sc-domain:brightai.live.
- Property permissions.
- Available quota.
- URL Inspection.
- Performance reporting.
- Batch inspection capability.

ابدأ باختبار رابط واحد ثم استكمل الدفعات ضمن الحصص.

إذا بقيت الأداة غير مهيأة، استخدم HYPD أو GSC MCP المتاح كبديل موثق.

لا تستخدم Google Indexing API لصفحات المنتجات والمقالات والوثائق والموارد العادية.

لا تستدعِ وظائف الإرسال أو إدارة الخرائط دون موافقة مستقلة.

## 8. Master URL Inventory

أعد حصر جميع الروابط من:

- Source routes.
- Generated routes.
- Local production build.
- Live production.
- Sitemap.
- Internal link graph.
- Historical redirects.
- Google Search Console.
- Bing Webmaster Tools.
- Previous crawl logs.
- IndexNow history.

صنف جميع الروابط.

لا تعتمد العدد التاريخي 697 أو 90 دون تحقق.

افصل الصفحات العامة عن المسارات الخاصة وAPI والتحويلات والروابط المحذوفة والمكررة.

شخص الروابط العشرة المصنفة ERROR في SEO-27.

حدد لكل رابط هل الخطأ مقصود أم غير مقصود، وهل توجد روابط داخلية أو خارجية تشير إليه.

لا تحول جميع أخطاء 404 إلى الصفحة الرئيسية.

## 9. Cloudflare Read-Only Audit

استخدم Cloudflare MCP بالقراءة فقط عند توفر الوصول.

تحقق من:

- Zone identity.
- DNS routing.
- SSL/TLS status.
- CDN behavior.
- Cache configuration.
- WAF.
- Bot protection.
- Rate limiting.
- Security events.
- Available HTTP request analytics.
- Available log retention.
- Verified bot signals.
- Challenge events.

راجع وصول Googlebot وBingbot.

حدد هل توجد تحديات أو قواعد تمنع زواحف البحث الموثقة من الوصول إلى الصفحات العامة.

لا تغير DNS أو WAF أو إعدادات الحماية.

لا تفترض توفر سجلات كاملة ضمن خطة Cloudflare الحالية.

وثق القيود الفعلية.

## 10. Render Read-Only Audit

اكتشف خدمة الإنتاج الفعلية.

راجع بالقراءة فقط:

- Service identity.
- Production deployment fingerprint.
- Available request logs.
- Application logs.
- Runtime errors.
- Restarts.
- Cold starts where applicable.
- Response time.
- HTTP 5xx.
- Health check failures.
- SSR failures.
- Available log retention.

لا تعيد تشغيل الخدمة.

لا تغير إعدادات Render.

لا تستخدم قاعدة بيانات الإنتاج.

## 11. Verified Crawler Identity

لا تعتبر User-Agent وحده دليلًا على هوية Googlebot أو Bingbot.

استخدم طرق التحقق الرسمية المناسبة:

- Official crawler IP ranges.
- Reverse DNS.
- Forward DNS confirmation.
- Verified bot signals with documented provenance.

ميز بين:

- VERIFIED_GOOGLEBOT.
- VERIFIED_BINGBOT.
- OTHER_VERIFIED_CRAWLER.
- CLAIMED_GOOGLEBOT_UNVERIFIED.
- CLAIMED_BINGBOT_UNVERIFIED.
- UNKNOWN_BOT.
- HUMAN_OR_OTHER_TRAFFIC.

تحقق من مصدر عنوان IP ومن حدود الثقة في Cloudflare headers.

لا تثق بعنوان IP يقدمه العميل مباشرة دون سلسلة موثوقة.

لا تسمح لزاحف غير موثق بتجاوز الحماية.

## 12. Crawl Log Collection

اجمع السجلات المتاحة للفترات:

- 24 hours.
- 7 days.
- 14 days.
- 28 days.
- Maximum available.

لا تختلق سجلات غير متاحة.

لكل طلب متعلق بالزحف سجل عند توفر الحقول:

- Timestamp.
- Normalized public URL.
- Verified crawler class.
- HTTP method.
- Edge status.
- Origin status.
- Response time.
- Cache status.
- Challenge status.
- Redirect destination.
- Response size.
- Verification evidence.
- Deployment fingerprint.

افصل طلبات Cloudflare edge عن Render origin.

لا تعد الطلب نفسه مرتين إذا ظهر في المصدرين.

استخدم معرف ارتباط موثوق عند توفره.

## 13. Privacy-Safe Crawl Intelligence

لا تجمع:

- Request bodies.
- Cookies.
- Authorization headers.
- Session tokens.
- Customer identifiers.
- Chat messages.
- Personal data.
- Sensitive query parameters.

استخدم عنوان IP فقط بالقدر اللازم للتحقق من هوية الزاحف.

لا تحفظ عناوين IP الخام في تقارير GitHub العامة.

استخدم التجميع أو التنقيح المناسب.

طبق سياسة احتفاظ معتمدة.

إذا لم توجد سياسة احتفاظ، اقترح سياسة للمالك دون تفعيل جمع دائم تلقائيًا.

## 14. Crawl Coverage Matrix

أنشئ مصفوفة لكل صفحة عامة مؤهلة:

- URL.
- Page type.
- Google index status.
- Bing index status.
- Last verified Googlebot visit.
- Last verified Bingbot visit.
- Crawl count.
- Last HTTP status.
- Last successful crawl.
- Crawl errors.
- Sitemap membership.
- Internal link depth.
- Last meaningful update.
- Last IndexNow notification.
- Deployment fingerprint.
- Evidence source.

ميز بين:

- VERIFIED_CRAWL_OBSERVED.
- ENGINE_REPORTED_CRAWL.
- SIMULATED_CRAWL.
- NO_OBSERVATION_IN_AVAILABLE_WINDOW.
- LOGS_UNAVAILABLE.
- UNKNOWN.

لا تعتبر غياب الزيارة في فترة قصيرة دليلًا على أن الصفحة لم تُزحف مطلقًا.

## 15. Mandatory Google Recovery — 19 URLs

راجع بصورة مستقلة جميع الصفحات التالية.

### Governance Lab

- /governance-lab/
- /governance-lab/approval-information/
- /governance-lab/approval-review/
- /governance-lab/chat-request-review/
- /governance-lab/chat-response-review/
- /governance-lab/evidence-verification/
- /governance-lab/input-policy/
- /governance-lab/output-review/
- /governance-lab/policy-versioning/
- /governance-lab/risk-matrix/
- /governance-lab/risk-treatment/
- /governance-lab/workspace-access/

### Resources

- /resources/ai-governance-readiness/
- /resources/ai-governance-solutions-comparison/
- /resources/ai-risk-calculator/
- /resources/ai-security-checklist/
- /resources/ai-use-policy-generator/
- /resources/saudi-ai-regulatory-tracker/

### Knowledge

- /knowledge/nist-ai-rmf-saudi/

لكل صفحة:

1. استرجع نتيجة Google السابقة.
2. تحقق من النسخة الحالية في الإنتاج.
3. تحقق من robots.txt.
4. تحقق من canonical.
5. تحقق من HTTP status.
6. تحقق من SSR content.
7. تحقق من الروابط الداخلية.
8. تحقق من Sitemap.
9. تحقق من آخر زحف.
10. تحقق من القيمة المستقلة ونية البحث.
11. شخص السبب المؤكد أو الفرضية.
12. نفذ الإصلاح المحلي عند ثبوت الحاجة.
13. جهز إعادة الفحص بعد النشر.

لا تفتح صفحات المستخدمين الخاصة للفهرسة.

## 16. Robots Blocker Recovery

أعط الأولوية للصفحتين:

- /governance-lab/approval-information/
- /governance-lab/evidence-verification/

أظهرت نتائج Google السابقة أن آخر زحف في 25 ديسمبر 2026 واجه robots.txt blocking.

تحقق من تاريخ تغيير سياسة robots.txt الحالية.

قارن:

- Historical robots policy.
- Current production robots policy.
- Local robots policy.
- Google last crawl.
- Current page eligibility.

إذا كانت السياسة الحالية تسمح بالزحف، صنف الحالة كاحتمال stale crawl evidence حتى إعادة الفحص.

لا تعدل robots.txt لمجرد وجود نتيجة تاريخية قديمة.

إذا كان الحجب الحالي غير مقصود ومثبتًا، أصلحه محليًا مع حماية المسارات الخاصة.

## 17. Discovered Not Indexed Recovery

أعط الأولوية للصفحتين:

- /governance-lab/chat-response-review/
- /governance-lab/risk-matrix/

تحقق من:

- Internal discovery.
- Sitemap discovery.
- Crawl accessibility.
- Content differentiation.
- Server reliability.
- Search intent.
- Actual crawler observations.

لا تفترض أن زيادة الكلمات ستحل المشكلة.

نفذ التحسينات المبررة فقط.

## 18. Resource Discovery Recovery

راجع الأدوات المجانية الست مجهولة الفهرسة.

تحقق من:

- Visible server-rendered explanatory content.
- Resource hub links.
- Product contextual links.
- Knowledge article links.
- Tool methodology.
- Input/output explanation.
- Practical examples.
- Limitations.
- Accessibility.
- Mobile experience.
- Privacy.
- Canonical.
- Structured data.

حافظ على الوظائف الحالية للأدوات.

لا تغير المعادلات أو نتائج التقييم لأسباب SEO.

لا تجعل الأدوات تحتاج تسجيل دخول إذا كانت عامة أصلًا.

## 19. Knowledge Page Recovery

راجع:

`/knowledge/nist-ai-rmf-saudi/`

تحقق من:

- Search intent.
- Original information.
- Official NIST references.
- Saudi applicability.
- Relationship with existing governance articles.
- Internal authority.
- SSR.
- Sitemap.
- Canonical.

لا تكرر محتوى صفحات ISO أو PDPL.

لا تدّعِ أن NIST AI RMF متطلب قانوني سعودي ملزم دون أساس رسمي.

## 20. Bing Access Recovery

تحقق من توفر خاصية موثقة داخل Bing Webmaster Tools.

إذا لم تتوفر المصادقة، جهز طلبًا محددًا للمالك.

بعد توفر الوصول:

- Verify property.
- Inspect all eligible public URLs.
- Retrieve sitemap status.
- Retrieve crawl information.
- Retrieve indexing issues.
- Retrieve Saudi search performance where supported.

لا تستخدم غياب النتائج العامة دليلًا حاسمًا على عدم الفهرسة.

لا تعرض Bing indexation rate كصفر فعلي عند غياب الفحص.

## 21. IndexNow Ownership Recovery

استخدم:

- indexnow_validate.
- indexnow_check_ownership.

راجع سبب:

`INDEXNOW_KEY_FILE not configured`

تحقق من توثيق الأداة وطريقة التهيئة الفعلية.

قارن ملف الملكية العام المنشور مع الملف المحلي ونطاق الملكية.

افصل:

- Public ownership file verified.
- MCP ownership check verified.
- Endpoint key validation.
- Submission acceptance.

لا تعدل إعدادات خارجية أو تنشئ مفتاحًا جديدًا دون حاجة.

## 22. IndexNow Code Review

راجع الشفرة الموجودة:

- src/server/seo/indexnow-discovery.mjs
- scripts/lib/indexnow-journal.mjs
- scripts/seo-indexnow-plan.mjs
- scripts/seo-indexnow-readiness.mjs
- tests/indexnow-discovery.test.mjs
- tests/seo-indexnow-readiness.test.mjs

تحقق من:

- URL normalization.
- Private route exclusion.
- Encoded path handling.
- Content fingerprint.
- Deployment evidence.
- Ownership scope.
- Approval digest.
- Idempotency.
- Submission history.
- Journal integrity.
- Interrupted requests.
- Retry behavior.
- Rate limits.
- Dry-run behavior.

راجع اعتماد الموافقة على قائمة روابط محددة غير قابلة للتبديل.

اختبر تعديل محتوى الخطة بعد الموافقة، وتزامن عمليات الإرسال، وسلامة السجل.

لا تسمح بإرسال رابط غير معتمد بسبب تغيير كائن الخطة بعد حساب البصمة.

## 23. IndexNow Response State Correction

المراجعة السابقة وجدت أن HTTP 200 و202 يعاملان كحالة قبول واحدة.

حافظ على منع التكرار، لكن افصل الحالات:

- HTTP_200_ACCEPTED.
- HTTP_202_KEY_VALIDATION_PENDING.
- HTTP_400_INVALID_REQUEST.
- HTTP_403_KEY_VERIFICATION_FAILED.
- HTTP_422_SCOPE_MISMATCH.
- HTTP_429_RATE_LIMITED.
- TEMPORARY_SERVER_ERROR.
- UNKNOWN_TRANSPORT_RESULT.

لا تعتبر 202 رفضًا نهائيًا.

لا تعاود الإرسال تلقائيًا لمجرد أن التحقق معلق.

لا تعتبر أي استجابة إثباتًا للفهرسة.

أضف اختبارات regression لهذه الحالات.

## 24. IndexNow Approval & Submission

راجع مرشح الإرسال السابق المتعلق بصفحة PDPL.

تحقق من:

- Exact URL.
- Actual published change.
- Previous fingerprint.
- Current fingerprint.
- Previous submission history.
- Ownership.
- Validation.
- Approval digest.

لا ترسل أي رابط قبل موافقة صريحة مستقلة.

إذا تغيرت القائمة، اطلب موافقة جديدة.

إذا تمت الموافقة، استخدم indexnow_submit وفق مخططه الفعلي.

سجل الاستجابة الخام بعد تنقيح الأسرار.

لا ترسل جميع الصفحات دون تغيير حقيقي.

## 25. Crawl Error Diagnostics

حلل:

- HTTP 301/302/307/308.
- HTTP 403.
- HTTP 404.
- HTTP 410.
- HTTP 429.
- HTTP 500.
- HTTP 502.
- HTTP 503.
- HTTP 504.
- Redirect loops.
- Soft 404.
- TLS failures.
- Timeout.
- DNS failures.
- Cloudflare challenges.

افصل الأخطاء المقصودة عن الأخطاء غير المقصودة.

حدد هل الخطأ من edge أو origin أو application.

لا تغير الحماية بناءً على User-Agent محاكى.

## 26. Crawl Efficiency

حلل توزيع الزحف بين:

- Product pages.
- Knowledge pages.
- Resources.
- Documentation.
- Solutions.
- Governance Lab.
- Historical aliases.
- Duplicate URLs.
- Query parameter variants.
- Redirects.
- Removed URLs.

حدد مسارات الزحف المهدرة عند وجود دليل.

لا تدّعِ وجود أزمة Crawl Budget لمجرد أن بعض الصفحات غير مفهرسة.

الموقع صغير نسبيًا، لذلك أعط الأولوية لأخطاء الوصول والاكتشاف وجودة الصفحات.

## 27. Internal Discovery & Freshness

راجع:

- Click depth.
- Contextual links.
- Navigation.
- Breadcrumbs.
- Orphan pages.
- Broken links.
- Redirected internal links.
- Content update timestamps.
- Accurate sitemap lastmod.
- Content fingerprints.

نفذ إصلاحات محلية مثبتة.

لا تحدث lastmod دون تغيير فعلي.

لا تضف روابط مكررة بصورة مزعجة.

## 28. Production Parity Recovery

راجع اختلاف صفحة التواصل المسجل سابقًا.

تحقق من Cloudflare email obfuscation وأثرها على بصمة المحتوى.

ميز بين:

- Expected edge transformation.
- Actual content mismatch.
- Metadata mismatch.
- Canonical mismatch.
- Deployment mismatch.

لا تعطل حماية البريد لمجرد اختلاف HTML الخام.

استخدم semantic comparison مناسبة دون إخفاء اختلافات المحتوى المهمة.

## 29. Local Crawl Observability

راجع أدوات التسجيل والمراقبة الموجودة في المشروع.

إذا كانت غير كافية، نفذ محليًا مكونات خفيفة وقابلة للاختبار تشمل:

- Public URL normalization.
- Crawler classification.
- Trusted proxy handling.
- Status aggregation.
- Latency aggregation.
- Crawl event schema.
- Privacy redaction.
- Log import.
- Deduplication.
- Time-window reporting.
- Evidence references.

فضل تحليل السجلات الموجودة على إضافة تسجيل دائم جديد.

أي instrumentation جديد يجب أن يكون معطلًا افتراضيًا أو محدودًا بصورة آمنة حتى اعتماد النشر.

لا تضف endpoint عامًا يكشف السجلات.

لا تضف خدمة مدفوعة.

لا تخزن بيانات الزوار في قاعدة بيانات الإنتاج.

## 30. Crawl Monitoring & Alerting

جهز قواعد مراقبة محلية قابلة للاختبار:

- ارتفاع أخطاء 5xx للزواحف الموثقة.
- تكرار 403 غير المتوقع.
- تكرار 429.
- Redirect loop.
- Sitemap availability failure.
- Unexpected noindex.
- Canonical mismatch.
- Eligible URL removal.
- Significant indexation regression.
- Missing log coverage.
- Stale deployment evidence.

حدد thresholds مبدئية قابلة للتعديل ومبررة بالبيانات.

لا تعتبر عدم توفر السجلات حادثة زحف مؤكدة.

لا تفعل إرسال التنبيهات الخارجية دون موافقة.

## 31. Saudi Search Visibility Baseline

استخرج أحدث بيانات GSC المتاحة.

استخدم gsc-indexer-mcp إذا تمت تهيئته، أو البديل الموثق.

راجع:

- 7 days.
- 28 days.
- 90 days.
- 180 days.
- 365 days.
- Maximum available.

افصل السعودية عن العالم.

لكل صفحة سجل:

- Impressions.
- Clicks.
- CTR.
- Average position.
- Observed queries.
- Indexation status.
- Crawl status.
- Search intent.
- Data coverage.

قارن العدد التاريخي 29 صفحة ذات ظهور سعودي مع العدد الحالي.

لا تعتبر الصفحات غير الظاهرة غير مفهرسة تلقائيًا.

جهز بيانات SEO-29.

## 32. Ranking Protection

احمِ الكلمات الـ29 السابقة.

احمِ خصوصًا:

`/knowledge/protect-company-data-chatgpt/`

حافظ على نية البحث وcanonical والمحتوى المفيد والروابط والتحويلات المثبتة.

لا تنفذ تغييرات واسعة في العناوين أو الأوصاف دون أدلة.

حافظ على المنتجات الخمسة وهوية AIGAS Kernel باعتباره الطبقة المشتركة.

## 33. Regression Testing

بعد آخر تعديل، نفذ أوامر المشروع الفعلية:

- Production build.
- Typecheck.
- SEO tests.
- Internal link tests.
- Resource tests.
- SEO verification.
- Performance verification.
- Security smoke.
- Accessibility smoke.
- IndexNow tests.
- Crawl log parser tests.
- Verified crawler identity tests.
- Trusted proxy tests.
- Privacy redaction tests.
- Deduplication tests.
- Alert rule tests.
- Robots regression.
- Protected page regression.

استخدم synthetic fixtures واضحة المصدر عند عدم توفر سجلات حقيقية.

لا تخلط synthetic tests مع actual crawler observations.

لا تستخدم قاعدة بيانات الإنتاج.

لا تضعف CSP أو المصادقة أو WAF.

## 34. KPI Framework

احسب من الأدلة الفعلية:

- Eligible public URLs.
- Google inspection coverage.
- Google confirmed indexation rate.
- Bing inspection coverage.
- Bing confirmed indexation rate.
- Dual-engine confirmed indexation rate.
- Verified crawler coverage.
- Engine-reported crawl coverage.
- Crawl success rate.
- Crawl error rate.
- Median response time.
- P95 response time where sufficient.
- Last crawl age.
- Crawl freshness by page category.
- Unexpected robots blockers.
- Unexpected noindex.
- Orphan pages.
- Historical URL errors.
- IndexNow notification status.
- Saudi visible pages.

حدد المقام والفترة والمصدر لكل مؤشر.

استخدم UNKNOWN أو N/A عند غياب البيانات.

لا تخلط الزحف المحاكى بالزحف الحقيقي.

## 35. Post-Deployment Verification

جهز خطة إعادة فحص بعد النشر المصرح به:

- Day 1.
- Day 3.
- Day 7.
- Day 14.
- Day 28.
- Day 60.

تابع الصفحات الـ19 وجميع الصفحات الأخرى المؤهلة.

تحقق من حالة Google وBing والزحف وIndexNow والظهور السعودي.

لا تدّعِ تحقق نتائج مستقبلية.

لا تنشر أي تعديل دون موافقة.

## 36. Required Deliverables

أنشئ تحت:

`Audit/SEO-MASTER/SEO-28/`

1. EXECUTION-SPEC.md
2. ACCEPTANCE-SPEC.json
3. SPEC-INTEGRITY.json
4. SEO-28-EXECUTIVE-SUMMARY.md
5. SEO-28-MASTER-REPORT.md
6. SEO-28-INTERACTIVE-REPORT.html
7. SEO27-RECOVERY-GATE.json
8. BASELINE-FREEZE.json
9. MCP-CAPABILITY-MATRIX.json
10. GSC-INDEXER-CONNECTION-STATUS.json
11. GOOGLE-API-ELIGIBILITY-REGISTER.json
12. MASTER-URL-INVENTORY.csv
13. HISTORICAL-URL-ERROR-REGISTER.csv
14. CLOUDFLARE-READONLY-AUDIT.json
15. RENDER-READONLY-AUDIT.json
16. LOG-AVAILABILITY-REGISTER.json
17. CRAWLER-IDENTITY-VERIFICATION.json
18. CRAWL-EVENT-SCHEMA.json
19. CRAWL-LOG-PRIVACY-REPORT.json
20. CRAWL-COVERAGE-MATRIX.csv
21. VERIFIED-CRAWLER-AGGREGATES.json
22. GOOGLE-19-URL-RECOVERY.csv
23. GOVERNANCE-LAB-RECOVERY.json
24. RESOURCE-INDEXATION-RECOVERY.json
25. KNOWLEDGE-INDEXATION-RECOVERY.json
26. ROBOTS-HISTORICAL-COMPARISON.json
27. GOOGLE-INDEXATION-MASTER.csv
28. GOOGLE-INSPECTION-RAW.json
29. BING-PROPERTY-STATUS.json
30. BING-INDEXATION-MASTER.csv
31. DUAL-ENGINE-INDEXATION-SCORECARD.json
32. INDEXNOW-OWNERSHIP-RECOVERY.json
33. INDEXNOW-CODE-REVIEW.md
34. INDEXNOW-RESPONSE-STATE-TESTS.json
35. INDEXNOW-APPROVAL-REQUEST.md
36. INDEXNOW-SUBMISSION-HISTORY.json
37. CRAWL-ERROR-ROOT-CAUSES.csv
38. CRAWL-EFFICIENCY-REPORT.json
39. INTERNAL-DISCOVERY-REGISTER.csv
40. PRODUCTION-PARITY-REPORT.json
41. CRAWL-OBSERVABILITY-ARCHITECTURE.md
42. CRAWL-OBSERVABILITY-TESTS.json
43. CRAWL-ALERT-RULES.json
44. SAUDI-SEARCH-VISIBILITY.csv
45. SAUDI-QUERY-PAGE-MATRIX.csv
46. RANKING-PROTECTION.json
47. REGRESSION-TEST-RESULTS.json
48. PERFORMANCE-BEFORE-AFTER.json
49. LOCAL-BLOCKERS-REGISTER.json
50. EXTERNAL-BLOCKERS-REGISTER.json
51. OWNER-ACTION-REQUEST.md
52. CHANGED-FILES.md
53. EVIDENCE-INDEX.json
54. MUTATION-AUDIT.json
55. SEO-28-ACCEPTANCE.json
56. POST-DEPLOYMENT-REINSPECTION-PLAN.md
57. SEO-29-EXECUTION-HANDOFF.md

كل مخرج يجب أن يحتوي أدلة فعلية أو حالة تعذر موثقة.

## 37. Interactive Dashboard

أنشئ تقرير HTML مستقلًا باللغة العربية وRTL.

يحتوي:

- Google indexation.
- Bing indexation.
- Verified crawler visits.
- Crawl errors.
- Crawl freshness.
- Edge vs origin errors.
- Google 19-page recovery.
- Governance Lab status.
- Resources status.
- IndexNow status.
- MCP connection status.
- Saudi visibility.
- Local fixes.
- External dependencies.
- Acceptance criteria.

أضف جدولًا تفاعليًا لجميع الصفحات مع البحث والفرز والفلاتر.

ميز بصريًا بين UNKNOWN وNOT_INDEXED وINDEXED.

لا تعرض البيانات المفقودة كأنها صفر فعلي.

## 38. Acceptance Criteria — 80 Checks

S28-01: حفظ المواصفات كاملة.

S28-02: حفظ 80 معيارًا فريدًا.

S28-03: التحقق من بصمات المواصفات.

S28-04: اعتماد ترتيب الخطة.

S28-05: تثبيت Git baseline.

S28-06: مراجعة SEO-27.

S28-07: مطابقة معايير القبول السابقة.

S28-08: معالجة النواقص المحلية السابقة.

S28-09: اكتشاف أدوات MCP.

S28-10: توثيق الصلاحيات والحصص.

S28-11: اكتشاف وظائف gsc-indexer-mcp.

S28-12: تشخيص مصادقة gsc-indexer-mcp.

S28-13: اختبار الاتصال عند توفر المصادقة.

S28-14: استخدام بديل Google موثق عند الحاجة.

S28-15: منع Google Indexing API غير المؤهل.

S28-16: تحديث حصر الروابط.

S28-17: تصنيف جميع الروابط.

S28-18: تشخيص الروابط العشرة المصنفة ERROR.

S28-19: حماية المسارات الخاصة.

S28-20: مراجعة Cloudflare بالقراءة فقط.

S28-21: مراجعة Render بالقراءة فقط.

S28-22: توثيق توفر السجلات.

S28-23: التحقق من هوية Googlebot.

S28-24: التحقق من هوية Bingbot.

S28-25: فصل User-Agent المحاكى.

S28-26: التحقق من trusted proxy.

S28-27: جمع بيانات الزحف المتاحة.

S28-28: فصل edge عن origin.

S28-29: منع تكرار عد الطلبات.

S28-30: حماية خصوصية السجلات.

S28-31: بناء مصفوفة الزحف.

S28-32: مراجعة جميع الصفحات الـ19.

S28-33: تشخيص الصفحتين المحجوبتين.

S28-34: مقارنة robots التاريخي والحالي.

S28-35: معالجة الصفحتين المكتشفتين دون فهرسة.

S28-36: مراجعة صفحات المختبر الاثنتي عشرة.

S28-37: مراجعة الموارد الستة.

S28-38: مراجعة مقال NIST.

S28-39: التحقق من SSR.

S28-40: التحقق من canonical.

S28-41: التحقق من Sitemap.

S28-42: تنفيذ إصلاحات الفهرسة المحلية.

S28-43: تشخيص وصول Bing.

S28-44: استكمال فحص Bing عند توفر الصلاحيات.

S28-45: تحديث فحص Google ضمن الحصص.

S28-46: فصل حالات الفهرسة المجهولة.

S28-47: استخدام indexnow_validate.

S28-48: تشخيص INDEXNOW_KEY_FILE.

S28-49: استخدام indexnow_check_ownership.

S28-50: مراجعة نطاق الملكية.

S28-51: مراجعة شفرة IndexNow.

S28-52: اختبار سلامة approval digest.

S28-53: اختبار idempotency.

S28-54: اختبار journal integrity.

S28-55: اختبار التزامن والطلبات المنقطعة.

S28-56: فصل HTTP 200 عن 202.

S28-57: اختبار retry limits.

S28-58: مراجعة مرشحي الإرسال الفعليين.

S28-59: منع الإرسال دون موافقة.

S28-60: توثيق نتائج الإرسال أو حالة انتظاره.

S28-61: تشخيص أخطاء HTTP.

S28-62: تحليل كفاءة الزحف.

S28-63: معالجة مشاكل الاكتشاف الداخلي.

S28-64: التحقق من lastmod.

S28-65: معالجة اختلاف صفحة التواصل.

S28-66: تنفيذ أو إعادة استخدام أدوات المراقبة المحلية.

S28-67: اختبار خصوصية المراقبة.

S28-68: اختبار قواعد التنبيه.

S28-69: تحديث بيانات السعودية.

S28-70: فصل الفهرسة عن الظهور.

S28-71: حماية الكلمات الـ29 والمقال المرجعي.

S28-72: نجاح Production Build.

S28-73: نجاح Typecheck.

S28-74: نجاح SEO والروابط والموارد.

S28-75: نجاح اختبارات الزحف وIndexNow.

S28-76: سلامة الأداء والأمان والوصول.

S28-77: سلامة الأدلة والمجاميع.

S28-78: اكتمال التقرير التفاعلي.

S28-79: إعداد خطة إعادة الفحص.

S28-80: إعداد تسليم SEO-29.

الحالات:

PASS / PARTIAL / FAIL / BLOCKED / NOT_RUN / NOT_APPLICABLE.

لكل معيار سجل Expected وActual وEvidence وStatus وLimitations وNext Action.

لا تمنح PASS دون دليل.

## 39. Mandatory Quality Gates

- SPEC_INTEGRITY_GATE.
- SEO27_RECOVERY_GATE.
- MCP_CAPABILITY_GATE.
- GSC_INDEXER_AUTH_GATE.
- GOOGLE_API_SAFETY_GATE.
- URL_INVENTORY_GATE.
- HISTORICAL_ERROR_GATE.
- CLOUDFLARE_READONLY_GATE.
- RENDER_READONLY_GATE.
- LOG_AVAILABILITY_GATE.
- CRAWLER_IDENTITY_GATE.
- CRAWL_EVIDENCE_GATE.
- PRIVACY_GATE.
- GOOGLE19_RECOVERY_GATE.
- ROBOTS_RECOVERY_GATE.
- RESOURCE_DISCOVERY_GATE.
- BING_ACCESS_GATE.
- INDEXNOW_OWNERSHIP_GATE.
- INDEXNOW_APPROVAL_GATE.
- INDEXNOW_STATE_GATE.
- CRAWL_OBSERVABILITY_GATE.
- TECHNICAL_SEO_GATE.
- RANKING_PROTECTION_GATE.
- SECURITY_GATE.
- REGRESSION_GATE.
- EVIDENCE_GATE.
- LOCAL_EXECUTION_GATE.
- EXTERNAL_INDEXATION_STATUS.
- SEO29_READINESS_GATE.

افصل نجاح التنفيذ المحلي عن نجاح الفهرسة الخارجية.

لا توقف جميع الأعمال بسبب غياب سجلات أو مصادقة، لكن لا تخفِ أثر ذلك على مستوى التحقق.

## 40. Restrictions

ممنوع:

- Git commit أو push أو merge.
- Deployment.
- تعديل Cloudflare أو Render أو Neon أو DNS.
- تغيير إعدادات Google أو Bing.
- استخدام قاعدة بيانات الإنتاج.
- كشف الأسرار.
- حفظ بيانات المستخدمين في تقارير الزحف.
- إرسال IndexNow دون موافقة.
- إرسال طلبات فهرسة Google دون موافقة.
- استخدام Google Indexing API غير المؤهل.
- تجاوز CAPTCHA أو الحصص.
- شراء خدمات أو أرصدة.
- نشر أو تعديل Blogger.
- تعطيل WAF أو المصادقة.
- فتح المسارات الخاصة.
- Cloaking.
- Doorway pages.
- Keyword stuffing.
- اختلاق سجلات أو نتائج.
- بدء SEO-29 تلقائيًا.

التعديلات البرمجية محلية فقط.

## 41. SEO-29 Handoff

جهز المرحلة التالية:

SEO-29 — Saudi Search Market Intelligence & Keyword Opportunity Engineering.

يجب أن يتضمن التسليم:

- Current eligible URL inventory.
- Google indexation status.
- Bing indexation status.
- Remaining indexation blockers.
- Crawl reliability.
- Saudi search performance.
- Observed Saudi queries.
- Query-to-page ownership.
- Protected keywords.
- Product visibility.
- Zero-visibility pages.
- Historical performance.
- Available keyword research tools.
- External dependencies.
- Owner actions.

لا تنفذ البحث التنافسي الموسع الخاص بـSEO-29 الآن.

## 42. Final Executive Output

اعرض:

- إجمالي الصفحات المؤهلة.
- Google indexed count.
- Bing indexed count or UNKNOWN.
- Dual-engine indexation.
- نتائج الصفحات الـ19.
- نتائج الروابط العشرة المصنفة ERROR.
- زيارات الزواحف الموثقة.
- أخطاء Cloudflare.
- أخطاء Render.
- نتائج gsc-indexer-mcp.
- نتائج IndexNow.
- الإصلاحات المحلية.
- الاختبارات.
- معايير القبول.
- النواقص.
- إجراءات المالك.
- جاهزية SEO-29.

ميز دائمًا بين:

IMPLEMENTED_LOCALLY

VERIFIED_LOCALLY

DEPLOYED

PRODUCTION_VERIFIED

CRAWL_SIMULATED

CRAWL_ENGINE_REPORTED

CRAWL_VERIFIED

INDEXNOW_ACCEPTED

INDEXNOW_KEY_VALIDATION_PENDING

INDEXED_GOOGLE

INDEXED_BING

RANKING_OBSERVED

ابدأ التنفيذ الآن. استكمل النواقص السابقة، ونفذ الإصلاحات المحلية المدعومة بالأدلة، واجمع سجلات الزحف المتاحة، ولا تختلق نتائج عند تعذر الوصول. 