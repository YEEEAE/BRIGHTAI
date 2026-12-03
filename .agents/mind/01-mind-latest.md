# Project Mind — BRIGHTAI / AIGAS

## Current State
- 2026-12-03 MCP عالميًا في `~/.config/opencode/opencode.json`: `gsap-master` (npx `bruzethegreat-gsap-master-mcp-server@2.2.0`، 6 أدوات، حزمة غير مدققة)، `aseprite` (v0.11.0 في `~/.config/opencode/mcp/aseprite-mcp` بـ`uv run --no-sync`، 165 أداة)، و`rive` (remote `http://127.0.0.1:9791/mcp`، oauth false، 42 أداة). `rive` يعمل فقط وتطبيق Rive المكتبي مفتوح (session_info PASS)، و`aseprite` تحقّق في Phase 02 (MCP health/create/export PASS، Aseprite `1.3.18.6-dev`).
- 2026-12-02 SOURCE روابط داخلية: 0 هدف مكسور من 269 هدفًا على 84 صفحة، و0 `#fragment` مكسور؛ المسارات الخادمية (`/status/`، `/app/*`، `/auth/sign-up/`) تُحل من `dist/server/entry.mjs` لا كملفات HTML، والضمان `npm run test:links` المطلوب في CI؛ الحي 200 ينتظر T-01. `Audit/a3-internal-links-2026-12-02/REPORT.md`.
- 2026-12-02 سعر بداية AIGAS المتكاملة ٥٠٠ ريال سعودي شهريًا معتمد للعرض في المصدر؛ السعر النهائي بعرض مكتوب، وأسعار المنتجات الفردية وشروطها مستقلة. `SEO/outputs/sa-content-2026-12-02/`.
- 2026-12-02 SOURCE الحافة: Worker `brightai-ga4-edge` يضع الستة (CSP/HSTS/RP/XFO/PP/nosniff) على كل استجابة HTML بما فيها 404/5xx، بسياسة مطابقة لـNode يفرضها اختبار تكافؤ؛ المنشور ما زال يرسل `nosniff` فقط وينتظر نشرًا مصرحًا، وتقرير CSP حيًا يحتاج ربط Node (T-01).
- 2026-12-02 OWNER: `AIGAS_APP_ENABLED=true` في `render.yaml` لفتح `/app/trial/` و`/auth/sign-up/` بعقدهما؛ الرجوع `false` + إعادة نشر. حيًا ينتظر نشر SHA مصرح وربط `brightai.live` بخدمة Node.
- 2026-12-02 DONE مصدريًا ضابط المزوّد: `requireProviderProcessing` يُفرض داخل Groq (`groq-gateway`) ونقل Ollama (`localCompletion`/`localStructured`) قبل بناء الحمولة والحجز، والافتراضي 403 `PROCESSING_ENVELOPE_NOT_APPROVED`؛ اختبار دفاعي 5/5 و57/57 مركز و87/87 وbuild 67؛ المزوّد يبقى مغلقًا وstaging/live NOT VERIFIED. `docs/DATA-PROCESSING-ENVELOPE.md`.
- 2026-12-02 DONE مصدريًا T21 نقطة دخول واحدة: `gateway.authorize()` نقي fail-closed (403 `GATEWAY_POLICY_MISSING`)، و`agent-entry` يرفض 403 بعقد `aigas-governance-decision-v1` ويصدر إيصال EVENT موقّعًا فقط عند القبول، و`createGovernedRuntime` غلّف start/step/resume/retry/providerEvidence/providerAttempt وinstance هو المصدر الوحيد للمسارات؛ التحقق 27/27 + 88/88 + 43/43 وbuild 67؛ الحي معطّل (لا live/policy/key/store) وHTTP/staging NOT VERIFIED. `docs/GOVERNANCE-ENTRY.md`.
- 2026-12-01 DONE/T-02 تكافؤ DB: فرع الاختبار `ep-holy-shape` من 43→62 جدولًا و93→125 سياسة و15 FORCE RLS بعد تطبيق 0037→0057 (21 ترحيلًا) فوق نقطة استعادة موثقة؛ `PARITY` وصفر فرق و**53/53 إيصالًا APPLIED ببصمة مطابقة**؛ الإنتاج **31 جدولًا (لا 40)** وسياستان و0 إيصال و124 منحة جدول لـ`authenticated/anonymous` — **لم يُلمس** وينتظر موافقة مالك/نسخة استعادة. اختبارات `tests/*-db.test.mjs` 18/18 على PG18.6 محلي. `Audit/r8-t02-migration-parity-2026-12-01/REPORT.md`.
- 2026-12-01 BLOCKED T-01 ربط النطاق: `verify:origin` على `brightai-r51-audit.onrender.com` = `BIND_BLOCKED COMMIT_MISMATCH` — الخدمة `ready` لكن SHA `a9f19598c3e99087525bb84f3ce463decf250ede` غير موجود في المستودع ولا يساوي main `ad8890ed…` (main تقدّم من `60acfe1d` عبر التزام harness)، وآخر أثر بناء `2026-11-30T14:15Z`؛ `brightai.live` يخدم بناءً ساكنًا أقدم على 67/67 مسارًا (زحف 2026-12-02: 200/canonical/H1 سليم)، وربط Node لم يُثبت؛ Render MCP `unauthorized` ولا أداة نطاقات. محليًا: `healthz` 200 بعقد كامل، `app/` 503 لا 404، و`readyz` فشل يعيد مظروف API بدل المخطط الثابت (انحراف مسار فشل، موثّق في `docs/HEALTHZ-READINESS.md:36`). `Audit/t01-origin-bind-2026-12-01/REPORT.md`.
- 2026-12-01 J3 هوية النشر: `release_sha_mismatch(built,claimed)` صار قاتلًا في **كل** بناء عند وجود `AIGAS_RELEASE_SHA` (لا على Render فقط) وفي إقلاع `verifyReleaseArtifact`، ويُطبع رمزه بدل ثابت مبهم؛ `release:manifest` يحمل `commit` كاملًا و`sourceClean` ويرفض (`RELEASE_MANIFEST_UNVERIFIED`) بلا Git أو بادعاء مخالف؛ `smoke:healthz` يرفض SHA مختصرًا (exit 2). الحي يعيد `a9f19598…` على الأسطح الأربعة والبوابة ترفض `a91d4d0…` (4 FAIL) وتقبل `a9f19598`؛ لا نشر ولا رجوع (بلا تفويض). `Audit/j3-identity-bind-2026-12-01/REPORT.md`.
- 2026-12-01 CLOSED/SOURCE R8-T08 دورة Kernel: `invitationState` نُقلت إلى `src/server/kernel/invitations.mjs` (ورقة بلا استيرادات) و`service.mjs` يستوردها ثابتًا بدل `await import('./administration.mjs')`، و`administration` يعيد تصديرها؛ `tests/kernel-import-graph.test.mjs` يثبت غياب أي دورة في `src/server` (ثابت + `import()` حرفي). التحقق على `c92437b5` + شجرة العمل: 236/236 (identity/workspace-sso/api-contract/import-graph) وbuild 67؛ الدعوات على قاعدة اختبار وstaging NOT VERIFIED. `Audit/t08-kernel-cycle-2026-12-01/REPORT.md`.
- 2026-12-01 BLOCKED T07 CI: الوظيفتان `accessibility-performance.yml` و`security-t19.yml` لا تبدأان على أي SHA — تشخيص GitHub «account is locked due to a billing issue» مع 0 خطوات وبلا سجلات (آخر 50 تشغيلًا failure)؛ القفل إداري خارجي ولا تفويض دفع/تشغيل للوكيل. أُصلح السبب المستقل EV-038 (سر حرفي في `security-t19-egress`)، وأُضيف `scripts/ci-reports.mjs` (تقارير منقحة + بوابة `gate --require` fail-closed) إلى الوظيفتين مع رفع `ci-reports/` كأثر؛ محليًا على `74f0d303`: 41/41 أمني، عقد CI 3/3، إتاحة 11 مسارًا `failures: []`. سبب الالتباس المحلي: daemon `astro preview` قديم يخدم بناءً سابقًا؛ الاختبار الآن يوقفه ويرفض خادمًا غريبًا.
- 2026-12-01 PARTIAL T20 خصوصية/إقامة: `governance/data-envelope.mjs` سجل 10 فئات (مزوّد/منطقة/معالجون فرعيون/احتفاظ/حذف/تقليل/عدم تدريب/حضانة) مع بوابة `assertProcessingAllowed` fail-closed (403) و`minimizeRecord` allowlist و`retentionState` (لا يخمّن مدة) وDSR export/delete بإيصال digest وحجز قانوني و`verifyReceipt`؛ كل الفئات `NOT_APPROVED` (Ohio مرصودة مقابل افتراض السعودية). `env.mjs` يرفض `AIGAS_RESIDENCY_CLAIM` بلا منطقة `sa-*` ومرجعي السجل/التوقيع، و`AIGAS_NO_TRAINING_CLAIM` بلا دليل. الصفحات الأربع تقرأ `publicEnvelopeClaims()` فلا ادعاء إقامة/عدم تدريب بلا مستند؛ سجل التوقيع منفصل `PENDING`. التحقق: T20 12/12، حزمة 34/34، focused 248/248، build 67 exit 0، diff-check 0؛ لا route جديد (71/118/90). المفتوح: قرار مالك + توقيع مختص + قرار نقل/احتفاظ/حضانة ثم اختبار على بيئة معتمدة. `docs/DATA-PROCESSING-ENVELOPE.md`.
- 2026-12-01 PARTIAL T19 إغلاق أمني: egress allowlist واحدة في `src/server/security/egress.mjs` تُفرض قبل كل نداء مزوّد (Groq/Ollama) وترفض credentials/fragment/IP-literal/metadata مع `redirect:'error'`؛ `encodedPathRejection` يرفض 400 لأي مسار يُفكّ إلى فاصل أو `..` (المقيس: هذه المسارات 404 قبل المعالج)؛ رسالة خطأ «مملوكة» تُسقط عند stack/مسار داخلي وتُنقّح سرًّا؛ ردود API الناجحة `no-store` افتراضيًا مع إبقاء توجيه المسار الصريح؛ SBOM CycloneDX 417 مكوّنًا + `--check` لسياسة القفل. التحقق: 50/50 (T19+T09) exit 0، الحزمة 748/771 (1 فشل DB بيئي)، build 67 exit 0، diff-check 0. المفتوح: ruleset GitHub BLOCKED (إدارة)، advisories NOT RUN (بلا شبكة)، staging/live NOT VERIFIED. `Audit/t19-security-closure-2026-12-01/REPORT.md`.
- 2026-12-01 PARTIAL T17 مختبر الحوكمة/Live وواجهات المنتجات: كونسول يقرأ `GET /app/api/agents/runs/[runId]` عبر جلسة مساحة العمل ويعرض agent/model/latency/tokens/decision/approval/outbox من الخادم، و`SKIPPED` صريح لا يُحوَّل إلى COMPLETED؛ إصلاح مستمع النماذج العام؛ ARIA tabs/roving tabindex لـWorkbench؛ تركيز ناتج المحاكاة. التحقق: T17 E2E PASS (12 حالة×5 عروض، 62 لقطة، axe=0)، governance E2E PASS، API 228/228، agent 75/75، build 67 exit 0، diff-check 0. لا route جديد (71/118/90). target/staging حي NOT VERIFIED، وطلب `googletagmanager.com/td` من localhost على صفحات المنتج عيب قائم غير معالَج.
- 2026-12-01 PARTIAL T16 Secure Chat عقد إكمال: `validateCompletion`/`completionEvidence` يمنعان أي رد قبل فحص المخرجات ويضيفان mode/model/tokens/correlation بلا محتوى؛ `providerMode` يفصل SYNTHETIC_LOCAL عن LIVE_APPROVED؛ الوكيل يصدر executionReceipt؛ لا streaming. التحقق: Secure Chat 75/75 (1 SKIP حي)، API 223/223، build 67، Chrome PASS، إكمال loopback حقيقي qwen3.5:4b (24/7/31، correlation مثبت)؛ target/staging/provider حي NOT VERIFIED.
- 2026-12-01 PARTIAL T15 Ledger موقّع/قابل للتحقق: keyring `EVENT`/`ANCHOR` بحالات ACTIVE/RETIRED/REVOKED ونوافذ صلاحية؛ توقيع حدث لكل إلحاق وتصدير موقع؛ `0057` يضيف `aigas_ld_anchors` append-only و`scripts/ledger-anchor.mjs` dry-run/`--apply`؛ الفاحص المستقل يقبل keyring ويتحقق من التثبيتات؛ الوكيل لا يوقّع. التحقق: ledger 28 PASS، PG18.6 ثلاثة اختبارات DB 1/1 (ledger/anchor/restore)، migration-order 8/8، API 200/200، build 67 exit 0، diff-check 0؛ لا routes جديدة؛ custody/مرساة خارجية/staging NOT VERIFIED.
- 2026-12-01 PARTIAL T13 Risk methodology/agent: `draft-likelihood-impact-v1` يبقى `operational:false`، و`calibrated-likelihood-impact-v2` لا يُفعّل إلا بقرار OWNER مكتمل (هوية/دليل/تعليل/عينة≥20/ثقة 0.9–0.99/مراجعة مستقبلية)؛ thresholds وdata class وresidual documentation (تحتفظ بالمعادلة ولا تخفض بعدد الضوابط) وreview due معلنة؛ `acceptanceEvidence` digest حتمي؛ `methodologyRollbackImpact` يبطل review/acceptance مع `METHODOLOGY_REVIEW_REQUIRED` ورفض قبول المنهج القديم؛ Risk Agent ست أدوات تشمل `search_evidence` metadata-only و`json_advisory` بلا سلطة قبول. التحقق: risk 33 PASS/2 SKIP (DB)، API 228/228، agent 75 PASS/2 SKIP، governance 32 PASS/2 SKIP، build 67 exit 0، diff-check 0؛ اعتماد المالك الفعلي BLOCKED لغياب قراره، ومخزن الأدلة المأذونة وDB/staging NOT VERIFIED. `Audit/t13-risk-engine-methodology-2026-12-01/REPORT.md`.
- 2026-12-01 PARTIAL T12 Firewall hardening: `firewall-v4` يضيف views مشفّرة (percent/HTML/escape/base64/hex)، تطبيع المحارف غير المرئية والمتشابهة، ومطابقة القواعد الحرفية على العرض المطبّع/المفكوك؛ فحص المخرجات يمنع credential/injection المشفّر ويعيد matcher/version/reason دون النص؛ advisory النموذج metadata-only بعد preflight. corpus v1: TP18/FP1/TN7/FN1 بمقامات 19/8/27 (precision 18/19، recall 18/19، FPR 1/8، FNR 1/19). التحقق: firewall 57 PASS/1 SKIP، agent 75 PASS/2 SKIP، API 228/228، build 67 exit 0، diff-check 0؛ R7-06-03/R7-07-03 ما زالا BLOCKED/FAIL لسجل provider فارغ وبلا تفويض؛ staging/live NOT VERIFIED. `Audit/t12-firewall-hardening-2026-12-01/REPORT.md`.
- 2026-11-30 PARTIAL T11 ذاكرة الوكلاء وhandoff وoutbox: `handoffAllowed` يرفض أي مفتاح محتوى غير مولَّد (context/messages/prompt)؛ `createMemoryStore.transact` متسلسل بلا lost update؛ `countOutbox` و`backpressure` على backlog bounded؛ `orchestrator` يسجل فشل الخطوة الوسطية ويتابع `independent`؛ مخطط كتابة الذاكرة محدود بـ`MEMORY_LIMITS.maxValueChars`. التحقق: T11 10/10 وagent 70/70 و357 PASS/5 SKIP، PG18.6 memory DB 1/1 وoutbox DB 1/1 (unique+RLS+lease+lineage) وmigration-order 8/8، build 67 exit 0، diff-check 0؛ staging/production NOT VERIFIED. `Audit/t11-agent-memory-outbox-2026-11-30/REPORT.md`.
- 2026-11-30 PARTIAL T10 Registry وPolicy Packs versioned: `persistent-registry` يفرض capabilities≥1 وlinks requirement/control/finding/evidence≥1 بلا تكرار، ويعيد `authorized`/`denial` مع رفض REVOKED/EXPIRED؛ `policies` يضيف rollback إلى نسخة معتمدة سابقة (OWNER، expectedVersion، يرفض mandatory/stale) ويفصل رفض `POLICY_VERSION_STALE`/`POLICY_VERSION_REVOKED`؛ Secure Chat ثابت في product enums. التحقق: T10 جديد 3/3، registry DB 1/1، policy lifecycle DB 1/1، API contract 228/228، build 67 صفحة exit 0، diff-check نظيف؛ لا route جديد (71/118/90) وtarget/staging/UI حي NOT VERIFIED.
- 2026-11-30 PARTIAL T08 تشغيل الوكلاء المحكوم: كل وكيل من الخمسة يملك أداة منتج خادمية مسجّلة (`ledger-verify`/`human-gate-status`/`risk-assist`/`secure-chat-ready`) في `product-tools.mjs` بمدخلات strictObject fail-closed، و`firewall-evaluate` alias لمعالج القراءة نفسه؛ `runtime.start` يرفض handoff أو run أصل لا يطابق الأصل/المؤسسة/correlation/الخطوة، ويشترط وجود run الأصل داخل المؤسسة؛ إصلاح `listOutbox` في المخزن الذاكري كي لا تحجب مفاتيح idem الأحداث. التحقق: T08 7/7، حزمة agent/API/governance/enrollment 329 PASS + 1 SKIP + 0 FAIL، build 67 صفحة exit 0، diff-check نظيف؛ لا route جديد (المقام 71/118/90) وstaging/production وربط HTTP NOT VERIFIED.
- 2026-11-30 PARTIAL T07 بوابة حوكمة خادمية: `src/server/governance/gateway.mjs` — هوية وبصمات grant/policy/model/request، Risk 3×3 حتمي، input/output firewall، human gate بفصل مهام، مزود خلف `AIGAS_GOVERNANCE_GATEWAY=live` وإلا SYNTHETIC_LAB، state machine صريحة مع correlation/idempotency وعدّاد مزود، evidence سلسلة hash وfile store بقفل/fsync؛ unit 14/14 و55/55 وحزمة API 10/10 وbuild PASS؛ لا route جديد (المقام 71/118/90 كما هو) وربط HTTP/مزود حي NOT VERIFIED.
- 2026-11-30 PASS T05 عقود HTTP/API: register مشتق من السجل 71 مسارًا/118 method/90 عملية و61 wrapper و3 أسطح موثقة خارج المقام (SSO×2، openapi)؛ 228/228 اختبار API وbuild 67 صفحة؛ 401/403/405/429/503 حقيقية و409/422 على الحدود؛ staging/DB بحالة NOT VERIFIED. `Audit/t05-api-contract-2026-11-30/REPORT.md`.
- 2026-11-30 PARTIAL بوابة مصدر Render: `build-version` يقبل `RENDER_GIT_COMMIT` وحده ويشترط مطابقة `AIGAS_RELEASE_SHA` عند وجوده، ويرفض برمز سبب (`claim_mismatch`/`dirty_tree`/`no_claim`/`git_unavailable`)؛ الحي `/readyz/` يعرض artifact وclaimedCommit = `5387cdf` (بناء 2026-11-26) وconsistent=true، لذا الأرجح أن `AIGAS_RELEASE_SHA` ما زال `5387cdf` فيمنع أي التزام جديد؛ النشر التالي NOT VERIFIED.
- 2026-11-30 PARTIAL Codex Browser Use MCP: إعداد عالمي ومحلي باسم `browser-server`؛ إصدار server 1.0.3 مع browser-use 0.1.40؛ يتطلب OPENAI_API_KEY؛ التشغيل الكامل غير متحقق، والمنافذ 8000/9000 قد تتعارض وserver يستمع على 0.0.0.0.
- 2026-11-30 VERIFIED LOCAL MCP memory: `@modelcontextprotocol/server-memory@2.1.0` في `opencode.json` للمشروع وأيضًا في `~/.config/opencode/opencode.json` (نفس الاسم، كل الحقول مكرّرة، إعداد المشروع يحل محل العالمي)؛ يتطلب Node≥24 بينما خدمة OpenCode على Node22، لذا يستخدم مسارات fnm مطلقة خاصة بالجهاز؛ الرسم في `~/.local/share/opencode/memory/memory.jsonl`؛ connected وقراءة/كتابة Tool PASS؛ لا نشر.
- 2026-11-30 PARTIAL P25: إصلاح فقد تركيز فلتر المعرفة وتجاوز ISO؛ 67 صفحة محليًا على 9 عروض قبل الإصلاح و4 صفحات axe نهائيًا؛ CI/زحف الروابط/WCAG وCWV الميدانية غير متحققة. `Audit/p25-public-ux-2026-11-30/REPORT.md`.
- 2026-11-30 PARTIAL P108 Developer Workbench: كتالوج مشتق من registry (90 عملية/71 مسارًا) مع auth/schema/limits/errors/version وأمثلة اصطناعية، ونسخ/فلاتر/محاكاة بلا شبكة وdeep links؛ build 67 وcatalog 7/7 وAPI 200/200 وE2E PASS؛ الحي 404 وتنفيذ مصادق حي NOT VERIFIED.
- 2026-11-30 PARTIAL P12 مطابقة MagicPath: reset كامل، خمس فيكستات حتمية، رفض صريح، Ledger fail-closed، sidebar يمين 236px/#101019، و`/demo/developer-workbench/` من registry؛ UX-02 لا PASS (فروق خط/حركة/بيانات) وUX-04 PARTIAL؛ الأدلة في `Audit/p12-magicpath-parity-2026-11-30/`.
- 2026-11-30 BLOCKED حيًا P22: سجلا النموذج/المزود فارغان بلا مرجع موافقة مالك؛ probe `qwen/qwen3.8-27b` والاعتماد أعاد 401 → UNVERIFIED؛ لا inference (ميزانية 0)؛ enrollment وأدوات/مالية محليًا فقط.
- 2026-11-30 PARTIAL P21 outbox/تعافٍ: `0055` lease+provider attempts+usage (غير مطبق على بيئة)؛ dispatcher بlease وrecover يحوّل عدم يقين المزوّد بلا نداء ثانٍ، retry آمن فقط، resume يعيد فحص policy/quota/fingerprint، وإعادة الخطوة/الأداة لا تنفّذ مجددًا؛ unit 39/39 وagent suite 56/56 وbuild PASS؛ sink حقيقي/worker مجدول وstaging NOT VERIFIED. `Audit/p21-outbox-recovery-2026-11-30/REPORT.md`.
- 2026-11-30 PARTIAL ذاكرة الوكلاء (P20): 0054 يضيف ACL على tenant/user/agent/run/session وrole binding وconsent/TTL/versioning وreceipts حذف؛ `agents/memory.mjs` يفصل السياق القصير عن الدائم وينقّح قبل التخزين ويبطل cache عند الحذف/تبديل الدور ويرفض الأسرار/hidden reasoning؛ unit 13/13 وDB PG18.6 1/1 وagent regression 61/61 وbuild PASS؛ staging/production وموفر embeddings حي NOT VERIFIED. `Audit/p20-agent-memory-2026-11-30/REPORT.md`.
- 2026-11-30 PARTIAL استحقاقات/تجاري: 0053 يضيف تراخيص منتجات مستقلة (SUBSCRIPTION/PERPETUAL/ON_PREMISE) بدورة PENDING/ACTIVE/SUSPENDED/EXPIRED/REVOKED عبر مشغّل معتمد، وKernel بلا صف/رسم؛ `resolveProductAccess` يدمج الترخيص كمصدر منفصل ولا يتجاوز BLOCK. قناة الاستقبال لا تفتح إلا TEST_INBOX مصرّحًا مع idempotency وrate limit وإيصال حقيقي؛ الأسعار/SLA غير معتمدة وتُعرض حالة NOT_APPROVED صراحة. unit 230/230 وDB PG18.6 1/1 وconversion E2E PASS وbuild 67 صفحة؛ staging/production وقناة الإنتاج NOT VERIFIED. `Audit/commercial-entitlements-pov-2026-11-30/REPORT.md`.
- 2026-11-29 PARTIAL P11 أساس التجربة/المصادقة: auth E2E محلي كامل (JWT EdDSA/JWKS، Origin/CSRF، دعوة، trial 48h/expiry) + trial DB (حصص/إلغاء/انتهاء/one-per-identity/operator) PASS على PG18.6 + HTTP E2E مصادق لدورة kernel/operator والحصص والانتهاء وفصل self-service PASS؛ MFA مرفوض صراحة وSSO بلا IdP حي؛ البيئة المستهدفة NOT VERIFIED. `Audit/p11-trial-http-2026-11-30/REPORT.md`, `Audit/p11-trial-commercial-auth-2026-11-29/REPORT.md`.
- 2026-11-26 PARTIAL Firewall agent: API وحلقة metadata-only مع Kernel/Groq؛ مراجعة HG تربط الحمولة والمنحة وتعيد فحص المنحة؛ مفتاح الربط وتوحيد اسمَي مفتاح Groq محليًا PASS بلا اتصال خارجي؛ سجلا الاعتماد والميزانية غير مهيأة والبيئة المستهدفة NOT VERIFIED؛ تجربة فقط غير مدعومة في الربط؛ `Audit/firewall-agent-foundation-2026-11-26.md`, `Audit/firewall-groq-registry-pending-2026-11-26.md`.
- 2026-11-26 P03 أساس Agent Runtime محلي: `src/server/agents/` + 7 نقاط `/app/api/agents/`،ب lifecycle محدود/handoff/allowlist/policy recheck/HG pause/outbox ذري؛ unit 15/15 وAPI contract 194/194 وbuild PASS؛ Postgres/RLS وStaging/Production وPASS_VERIFIED NOT VERIFIED. `Audit/p03-agent-runtime-2026-11-26/REPORT.md`.
- 2026-11-26 P02 أساس Neon/RLS: 0047 أضيفت (7 جداول وكيل + RLS/FORCE + ACL + expiry + start/read(uuid))؛ DELTA_ORDER صار يشمل 0046/0047 بعد تحقق 31 جدولًا في prod؛ إصلاح owner-name في 0047 لا في 0018 (checksum مثبت)؛ دور aigas_app_login بـSET TRUE/INHERIT FALSE بلا منح مباشر؛ منع owner DSN في kernel/db.mjs. PG18 rehearsal: fresh 43/43 وdelta 44/44 و14/14 negative PASS؛ الفرع المعزول 54 جدولًا/112 سياسة/43 إيصالًا وتحقق وكيل PASS برجوع كامل؛ Staging 43 وProduction 31 لم تُلمس؛ خطتا delta جاهزتان؛ P15 بوابة الإنتاج. `Audit/r51-p02-2026-11-26/REPORT.md`.
- 2026-11-26 P01 أساس Node SSR: Blueprint يعيد استخدام brightai-r51-audit (free/ohio) ويُبقي /readyz/ فحصَ منصة و/healthz/ liveness؛ preview noindex بلا تغيير canonical؛ npm ci/build PASS و33/33 فحوص محلية و16/16 اختبارات؛ المرشح الحي ما زال SHA 5387cdf وRender بلا workspace محدد، بلا نشر. Audit/R51/P01-local/REPORT.json.
- 2026-11-26 NO-GO بوابة إطلاق مستقلة 13 على SHA `961836f8`: source 36.5% / local 54% / staging 10% / live 2.5%؛ بناء وSEO16 وhealth15 وAPI177 وauth/governance/design PASS، DB 16/18، conversion CTA وSecure Chat E2E FAIL؛ Neon prod بلا `aigas_runtime` و2/31 سياسات؛ MagicPath 50/50 وRender unauthorized. R4 أثبت تطابق R3.1/78 معيارًا و13 وزنًا؛ لا إعادة قياس عند HEAD `8e879ba…`؛ revision MagicPath غير مطابق، البصري BLOCKED؛ `Audit/outhers/release-gate-13-2026-11-26/REPORT.md`, `Audit/BRIGHTAI-R4-FORENSIC-AUDIT-MAGICPATH.md`.
- 2026-11-25 PARTIAL SEO/GEO/AEO: 315/315 عناوين الإنتاج GET200 وcanonical ذاتي؛ 251 خارج مسار الرئيسية و152 alias بلا 301؛ محليًا 67 عنوانًا و3 مراكز و5 رحلات منتج، Node16/16 وChrome FAQ76/76؛ النشر وCWV الميداني NOT VERIFIED؛ `Audit/seo-geo-2026-11-25/REPORT.md`.
- 2026-11-25 VERIFIED LOCAL UX: مراحل DEMO/PREVIEW/PILOT/PRODUCTION وحالات Contact وترتيب Ledger؛ Playwright 64/64 عبر 320/375/768/1440 وaxe صفر عند 375؛ App 503 محليًا وVoiceOver/NVDA والنشر NOT VERIFIED؛ `Audit/ux-audit-2026-11-25/REPORT.md`.
- 2026-11-25 PARTIAL P2: OIDC إضافي لكل مؤسسة مع Neon؛ 0045 يثبت الفرض عند غياب إعدادات IdP؛ اختبارات الهوية والترحيلات 18/18 وPG18 وبناء محلي PASS؛ موفر العميل والمتصفح ومسار الطوارئ والنشر NOT VERIFIED. `docs/IDENTITY-AND-INVITATION-RUNBOOK.md`.
- 2026-11-25 VERIFIED LOCAL CSP: فرض موحد في Node وAstro دون unsafe-eval أو inline scripts عامة؛ CSS خارجي وبلاغات محدودة بلا بيانات طلب؛ Chrome زار 77 مستندًا ونجح Auth اصطناعي وAPI GET/POST و35 اختبار Node؛ GA4 محاكى وCloudflare/Render NOT VERIFIED؛ `Audit/security-headers-2026-11-25/REPORT.md`.
- 2026-11-25 PARTIAL LOCAL Authorization: 0041 يمنع المشغّل الموقوف عبر التطبيق وRLS ويقيّد أسباب أحداث التجربة؛ فحص الدور لكل معاملة ورفض workspace المكرر؛ PostgreSQL18 39/39 وRLS 90/90 وChrome/Auth اصطناعي وbuild PASS؛ Staging/Production والتغطية الشاملة لكل دور ومسار NOT VERIFIED؛ `Audit/authorization-2026-11-25/REPORT.md`.
- 2026-11-25 PARTIAL accessibility/performance: Playwright+axe smoke لـ11 مسارًا، صفر مخالفات Axe وbuild/smoke PASS؛ `/app/trial/` محليًا 503، INP ميداني وCLS المستقر وCI البعيد غير متحقق؛ CSS غير المستخدم 49.8–92.6% للصفحات العاملة؛ `Audit/accessibility-performance-2026-11-25/REPORT.md`.
- 2026-11-24 PARTIAL SEO/GA4: 315 عنوانًا حيًا عبر خريطتين؛ الحالي 64 والإرثي 264؛ ‎/404/ الحي 200 و152 تحويلًا بلا 301 عند الفحص؛ محليًا 64 صفحة JSON-LD وتحميل GA4 المباشر و152 تحويلًا وحالات 404 و16 SEO +52 قياس PASS؛ `docs/SEO-AUDIT.md`.
- 2026-11-24 VERIFIED LOCAL Secure Chat: سجل النماذج فارغ؛ الإرسال يتطلب اعتمادًا ساريًا ومفتاحًا مخصصًا وسياسات وحصة وتدقيقًا وميزانية ودور aigas_runtime؛ Chrome وPG18 و60 اختبارًا PASS؛ أدلة المزوّد وسجلات الحافة NOT VERIFIED؛ `SECURITY-SECURE-CHAT.md`.
- 2026-11-24 VERIFIED LOCAL Design System: 16 مكونًا وtokens مشتركة ضمن `.ds-theme` في App Portal و`/docs/design-system/` المرجعية خارج الفهرسة؛ Chrome RTL/keyboard/focus وbuild 64 صفحة PASS؛ قارئات الشاشة والمطابقة الشاملة والنشر غير متحققة.
- 2026-11-26 PARTIAL وصول المنتج: `/request-access/` و`/contact/` ‏200 حيان؛ 90 رحلة CTA محليًا وAuth/PG18 وإيصال HTTPS اصطناعي PASS؛ MagicPath review مكتملة؛ واجهتا الإرسال وإتاحة التجربة 404 حيًا وتحويل contact القديم غير مطبق؛ `Audit/conversion-recovery-2026-11-26.md`.
- 2026-11-26 PARTIAL MagicPath P10: shell RTL responsive ومؤشرات Overview مشتقة من session في `/demo/governance/`; build/unit 5/5 وChrome E2E/axe/no-overflow 320/768/1440 وAPI contract 177/177 PASS؛ لقطتا المرشح 1440×900 و390×844؛ public functional 7/12، enterprise 0/12، visual parity 0/12 لغياب صورة المرجع. `Audit/magicpath-p10-2026-11-26/README.md`.
- 2026-11-24 VERIFIED LOCAL Trial: `0040` يحفظ نافذة PostgreSQL واحدة غير متجددة لكل حساب موثّق في مساحة اصطناعية؛ يبدأ بدور `aigas_runtime` وبعد فحوص الاعتماديات؛ قراءة فقط وعزل مستقل عن المنح الإدارية؛ PG18/Chrome محليان، والنشر وNeon الحي غير متحققين.
- 2026-11-24 VERIFIED LOCAL Auth: SDK عبر `/auth/api/` من نفس النطاق بكوكيز `__Host-` وحارس Origin؛ Chrome/PostgreSQL18/dور `aigas_runtime` يغطي التسجيل والرموز والجلسة والدعوة والوجهات؛ Neon حي قرأ جلسة فارغة 200، وتسليم البريد الفعلي والنشر غير متحققين.
- 2026-11-25 VERIFIED LOCAL probes: `/healthz` liveness 200 و`/readyz` readiness 200/503؛ GET/HEAD بصيغتي slash مباشرة، version/SHA؛ Blueprint يختبر `/readyz/`؛ Node16/16 وruntime21/21 مع PostgreSQL18 محلي؛ منشأ Render العام 404 للفحصين ونطاقا apex/www ‏403 من نقطة الفحص؛ SHA المنشور وإعدادات اللوحة NOT VERIFIED. `docs/HEALTHZ-READINESS.md`.
- 2026-11-24 PARTIAL Days17–25: العام/Render ‏200 وwww 301؛ 64/64 canonical/loader؛ sitemap.xml ‏264 و404/ ‏200؛ GA4 static API404→control true وEnhanced Measurement مخالف لقيد العقد؛ PostHog720936 صفر 17–23/Sentry لا مشاريع مرئية؛ Node/Chrome وهمي و57 tests PASS؛ M1–M3/W1–W3 مفتوحة؛ `Audit/days-17-25-measurement-2026-11-24/REPORT.md`.
- 2026-11-24 PARTIAL GA4 live: Worker `brightai-ga4-edge` منشور وroutes apex/www مفعّلة؛ CNAME proxied إلى Render origin؛ `workers.dev` معطل. عينة Firecrawl/DOM 4 URLs (apex, www, `/about/`, legacy `/blog/ai-governance/`) 200 مع config واحد وloader واحد؛ Worker يحقن الناقص في HTML GET 200 فقط، لا Range/HEAD/غير HTML؛ unit61 وbuild PASS. جرد الإرث متباين (251/254/264) والتغطية الشاملة NOT VERIFIED؛ GA4 ingestion/التقارير NOT VERIFIED لتعذر الموصل؛ `Audit/ga4-live-coverage-2026-11-24.md`.
- 2026-11-24 VERIFIED LOCAL تكامل المنتجات: قفل حوكمة للمؤسسة تحت RLS، Kernel GUARD مغلق عند الفشل، مراجعة HIGH وتصعيد Firewall بلا إرسال، وتراجع ذري للأدلة الإلزامية؛ PostgreSQL18 والتزامن وChrome LAB/GUARD PASS؛ Kernel REQUEST_APPROVAL العام يحجب واستئناف المزود غير مهيأ؛ `docs/PRODUCT-INTEGRATION-MATRIX.md`.


- 2026-11-26 PARTIAL Analytics/SEO: GA4 مقصور على brightai.live/www بلا وسم مكرر وتجزئة CSP محدَّثة بلا توسيع؛ README يبدأ بـCurrent Architecture وأرشيف تاريخي واضح؛ build PASS و67 صفحة واختبارات 65/66 (فشل قديم في ga4-attribution:30)؛ Windsor/GSC/OpenSEO/Firecrawl/Linear غير متاحة هنا، وstream مخصص وموافقة أحداث MagicPath والنشر NOT VERIFIED؛ `Audit/analytics-seo-2026-11-26/REPORT.md`.
- 2026-12-02 T-09 مصدرًا: عقد الحالة `{status, enabled, property, checkedAt}` من `src/server/observability/measurement-status.mjs`، ويرد 200 على `/api/measurement-status` وبها (داخل `apiBoundary`، لا 301)؛ القارئ يحذف الحالة ويبقي أحداث التفاعل متوقفة عند غياب العقد، ولا يقبل الملف الثابت إلا بعقد `measurement-control-v1`. الحي 404 لكل المسارات الديناميكية (منشأ ساكن، T-01) واختبار الحي FAIL 404 متوقع؛ `Audit/t09-measurement-status-2026-12-02/REPORT.md`.


## Ledger (الأحدث أولًا)


## [2026-12-03] — Phase 03 مرشحات بيكسل متعددة الطبقات
- **تم:** 7 مشاهد desktop + 5 تراكيب mobile مستقلة؛ 12 مصدر Aseprite بسبع طبقات لكل مشهد، و84 layer PNG و12 slice JSON.
- **التحقق:** أبعاد/طبقات/alpha/metadata PASS؛ الفن الهندسي NOT ACCEPTED؛ silhouette preview غير صالح؛ motion/occlusion وbrowser/Rive NOT RUN، وGSAP غير ظاهر ضمن MCP الحالي.
- **الحالة:** PARTIAL — محلي فقط؛ لا دمج أو commit أو push أو deploy.
- **ملفات:** `Audit/phase-03-production-2026-12-03/REPORT.md`, `Audit/phase-03-production-2026-12-03/ASSET-MANIFEST.json`.
- **مفتوح:** اعتماد فني، اختبار حركة/occlusion، عرض متصفح، Rive/GSAP، ومراجعة حقوق الاستخدام.

## [2026-12-03] — الاتجاه الإبداعي Phase 02
- **تم:** ثلاث دراسات عربية؛ الأطلس موصى به بانتظار موافقة المالك قبل الإنتاج.
- **التحقق:** Chrome PASS لـ18 تكوينًا و108 تفعيلًا بلوحة المفاتيح.
- **الحالة:** تسليم الدراسة للمراجعة دون دمج بالموقع.
- **ملفات:** `Audit/phase-02-creative-2026-12-03/REPORT.md`، `Audit/phase-02-creative-2026-12-03/PHASE-03.md`.

## [2026-12-02] — A3 صفر هدف رابط مكسور
- **تم:** `scripts/internal-link-graph.mjs` يمشي `dist/client` ويحل كل `<a href>` محلي إلى ملف ثابت أو مسار خادم من `dist/server/entry.mjs`، و`test:links` يفشل عند أي هدف أو `#fragment` مفقود.
- **التحقق:** PASS — 8/8، 84 صفحة، 269 هدفًا، 121 مسار خادم، 0 مكسور؛ RED بحقن `/a3-missing-target/` ثم GREEN؛ `ci-reports gate --require internal-links` PASS.
- **الحالة:** DONE مصدريًا؛ الحي NOT VERIFIED (T-01) وCI NOT ENFORCED (قفل فوترة T-07).
- **ملفات:** `scripts/internal-link-graph.mjs`, `tests/internal-link-graph.test.mjs`, `.github/workflows/accessibility-performance.yml`.
## [2026-12-02] — دمج كلمات البحث السعودية في المتن
- **تم:** دمج كلمات البحث في قسمين من متن كل رابط من الـ٦٧، وثلاثة أقسام لثماني صفحات أولوية؛ النص والمصادر في `SEO/outputs/sa-content-2026-12-02/body-integration.ar.md`.
- **التحقق:** SEO 22/22، العرض التجاري 2/2، Chrome جوال 67/67 وسطح المكتب 67/67؛ sitemap 67.
- **الحالة:** DONE محليًا؛ قياس الأثر بعد نشر مصرح، وروابط 404 المرصودة موثقة مع عناوينها الأصلية.
## [2026-12-02] — جرد متن ٦٧ صفحة وتسعير AIGAS
- **تم:** جرد المتن و١٧٠ حالة تفاعل و٦٧ خطة كلمات؛ سعر بداية للمنظومة ٥٠٠ ريال سعودي شهريًا في السجل وصفحة الأسعار.
- **التحقق:** SEO ‏22/22، عرض تجاري 2/2، Chrome ‏25 مسارًا × مقاسين PASS؛ SERP سعودي جوال 15/15، GSC ‏35 زوجًا، 7 صفحات قياس مخبري؛ CrUX غير متاح.
- **الحالة:** DONE محليًا؛ نتيجة BRIGHTAI العضوية و١٣ رابط GSC تعيد 404 حيًا، ولا نشر ضمن الجولة. `SEO/outputs/sa-content-2026-12-02/README.md`.
## [2026-12-02] — SEO/GEO جولة محلية على 67 صفحة
- **تم:** ربط 57 كلمة/59 استعلامًا/73 PAA بقرار موثق؛ تحسين H1/العناوين للمنتجات والقطاعات والرئيسية؛ FAQ+FAQPage لـ10 صفحات؛ 30 AnswerUnit جديدة وروابط أدلة مرتبطة.
- **التحقق:** PASS محلي — build 67، `test:seo` 22/22، a11y 0 failures، graph 0 يتيم/0 مكسور/عمق 3، والحي 67/67 200.
- **الحالة:** DONE محليًا / PARTIAL — لا نشر أو دفع؛ 15/15 SERP سطح المكتب SA عبر OpenSEO، الجوال NOT RUN، GSC صفحة غير متاح، CWV NOT RUN.
- **ملفات:** `SEO/outputs/BRIGHT-AI-SEO-MASTER-REPORT.md`, `src/data/paa-faqs.ts`, `src/components/FaqAnswers.astro`.
- **مفتوح:** نشر مصرح، SERP الجوال، وحسم تعارض السعر/الجاهزية بين الملف التعريفي وسجل العرض التجاري.
## [2026-12-02] — T-09 عقد نقطة حالة القياس (مصدرًا)
- **تم:** عقد `{status, enabled, property, checkedAt}` في وحدة واحدة؛ المسار بشرطة وبلا شرطة يرد 200 من `apiBoundary` بدل 301؛ القارئ لا يعرض حالة من ملف ثابت بلا عقد `measurement-control-v1` ويحذف الحالة عند غيابها.
- **التحقق:** PASS محلي — build 0، focused 40 PASS/1 SKIP، API 210/210، curl محلي 200 بالعقد، و`git diff --check` 0؛ الحي FAIL 404 متوقع.
- **الحالة:** PARTIAL — 200 على النطاق BLOCKED بـT-01 (منشأ ساكن + لا تفويض نشر)؛ لا commit/push.
- **ملفات:** `src/server/observability/measurement-status.mjs`, `scripts/server.mjs`, `tests/measurement-status-contract.test.mjs`, `Audit/t09-measurement-status-2026-12-02/REPORT.md`.
- **مفتوح:** نشر مصرح وربط `brightai.live` بخدمة Node، ثم `MEASUREMENT_STATUS_LIVE_URL=https://brightai.live/api/measurement-status npm run test:measurement`.
## [2026-12-02] — T-08 الستة على الحافة (مصدرًا)
- **تم:** `hardenEdgeResponse` في Worker GA4 يضع CSP/HSTS/Referrer-Policy/XFO/Permissions-Policy/nosniff على كل HTML (404/5xx/HEAD/206)؛ السياسة مكرّرة حرفيًا عن Node ويحرسها اختبار تكافؤ؛ `test:security:smoke` يقبل origin ويسجّل الرؤوس ونتيجة تقرير CSP.
- **التحقق:** PASS محلي — 76/76، smoke 84 مستندًا وصفر مخالفة (خطوط/صور/أنماط/سكربتات)، وبناء `brightai.live` الحي تحت CSP الحافة صفر مخالفة؛ الحي FAIL متوقع: `nosniff` فقط و`/api/security/csp-report/` ‏200.
- **الحالة:** PARTIAL — النشر وتقرير CSP الحي BLOCKED (بلا تفويض نشر؛ T-01).
- **ملفات:** `cloudflare/workers/ga4-injector/index.mjs`, `tests/security-headers-edge.test.mjs`, `tests/security-headers-smoke.mjs`, `Audit/t08-edge-headers-2026-12-02/REPORT.md`.
- **مفتوح:** نشر الـWorker المصرح ثم smoke حي، وربط Node لقبول البلاغات.
## [2026-12-02] — T-06 فتح بوابة التجربة بعد تفويض المالك
- **تم:** `AIGAS_APP_ENABLED=true` في `render.yaml` بعد تفويض المالك ليعيد `/app/trial/` 200 بدل 503؛ توسيع `tests/trial-http.e2e.mjs` بعقد الصفحتين العامتين (200/no-store/noindex/علامة العقد).
- **التحقق:** PASS محلي — trial HTTP E2E كامل على PG18.6؛ SSR إنتاجي: `/app/trial/` و`/auth/sign-up/` 200؛ 12/12 هدف `/app|/auth` عبر HTTP بلا كسر؛ unit 6/6.
- **الحالة:** PARTIAL — حيًا BLOCKED: `brightai.live` ما زال المنشأ الساكن (404 لكل الأسطح بما فيها `/healthz/`)؛ يلزم نشر من SHA مصرح وربط النطاق بخدمة Node، والوكيل لا ينشر.
- **ملفات:** `render.yaml`, `tests/trial-http.e2e.mjs`.
- **مفتوح:** T-01 ربط الدومين، إعادة نشر main مع `AIGAS_RELEASE_SHA` مطابق، ثم إثبات 200 حي.
## [2026-12-02] — فرض ضابط المعالجة عند كل نداء مزوّد
- **تم:** إضافة `requireProviderProcessing` وربطه كأول سطر في Groq gateway و`localCompletion`/`localStructured` قبل بناء الطلب أو الحجز؛ الحقن مقصور على اختبارات النقل ببيانات اصطناعية.
- **التحقق:** PASS محلي — gate 5/5، حزمة النقل/الخصوصية/الأمن 87/87، build 67 exit 0، diff-check 0؛ لا شبكة ولا بيانات حقيقية.
- **الحالة:** DONE مصدريًا؛ المزوّد مغلق افتراضيًا (403) حتى موافقة مالك؛ staging/live NOT VERIFIED.
- **ملفات:** `src/server/governance/provider-gate.mjs`, `src/server/ai/groq-gateway.mjs`, `src/server/secure-chat/ollama.mjs`.
## [2026-12-02] — T21 نقطة دخول حوكمة واحدة لكل تنفيذ وكيل
- **تم:** `gateway.authorize()` نقي لا يكتب ولا يستدعي مزودًا ويرفض 403 عند غياب السياسة؛ `agent-entry.mjs` نقطة الدخول الواحدة ترفض بعقد `aigas-governance-decision-v1` وتصدر إيصالًا EVENT موقّعًا/مسلسلًا، وترفض 503 إن تعذر التوقيع؛ `createGovernedRuntime` غلّف start/step/resume/retry/providerEvidence/providerAttempt، و`agents/instance` و`human-gate` يمرران عبره فقط.
- **التحقق:** PASS محلي — 27/27 (gateway+agent-contract-matrix+governance-entry)، 88/88 حزمة agent/secure-chat/human-gate، 43/43 secure-chat/risk/firewall/governance packs، build 67 exit 0، `git diff --check` 0.
- **الحالة:** DONE مصدريًا؛ PARTIAL حيًا — التنفيذ الحي معطّل بعلم `AIGAS_GOVERNANCE_GATEWAY` (يلزم live + سياسة + keyring + مخزن دائم)، وHTTP المصادق وstaging NOT VERIFIED.
- **ملفات:** `src/server/governance/{gateway,agent-entry,instance}.mjs`, `src/server/agents/{execution,instance}.mjs`, `tests/governance-entry.test.mjs`.
- **مفتوح:** إثبات 403 على HTTP مصادق؛ ربط `createFileStore` ودوام الإيصالات عند التفعيل الحي.
## [2026-12-01] — R8 T-02 تكافؤ الترحيلات على بيئة الاختبار
- **تم:** تطبيق 0037→0057 (21) على فرع الاختبار بعد dump موثق `sha256 8ca74fdb…`؛ توسيع `db-parity-diff` بـ`--csv` ورصد الإيصالات ونسبة الكائن لملف الترحيل؛ سكربت `db-local-fixtures` لعنقود PG18.6 محلي.
- **التحقق:** PASS — PARITY (62 جدولًا/125 سياسة/15 FORCE/49 دالة)، 53/53 إيصالًا ببصمة مطابقة و0 sha-mismatch، 18/18 اختبار `*-db`، والاستعراض المعزول 53/53 APPLIED + 16/16 سلبي.
- **الحالة:** DONE للاختبار؛ PARTIAL للإنتاج (31 جدولًا/2 سياسة/0 إيصال/124 منحة عميل) — لا كتابة بلا موافقة مالك ونسخة استعادة.
- **ملفات:** `scripts/db-parity-diff.mjs`, `scripts/db-local-fixtures.mjs`, `Audit/r8-t02-migration-parity-2026-12-01/REPORT.md`.
- **مفتوح:** خطة delta للإنتاج بنافذة موافقة؛ استعادة فعلية من الـdump لم تُختبر.
## [2026-12-01] — J3 ربط هوية النشر ورفض الادعاء المخالف
- **تم:** `releaseClaimReason` صريحة (`release_sha_mismatch/invalid/missing_value/unbound`) وقاتلة في كل بناء عند وجود `AIGAS_RELEASE_SHA` وليست حكرًا على علم pinned؛ `verifyReleaseArtifact` يسمّي الرمز وتُطبعه `server.mjs` بدل ثابت مبهم؛ `release:manifest` يضيف `commit` كاملًا و`sourceClean` ويرفض `RELEASE_MANIFEST_UNVERIFIED` عند تعذّر Git أو تعارض الادعاء.
- **التحقق:** PASS مصدريًا — 20 PASS/1 SKIP للوحدات والتكامل (ومنها 4/4 مع قاعدة جاهزة)، API 228/228، build 67، manifest 527 ملفًا لبصمة `3a5a61c2…`؛ Red/Green: الوحدة القديمة `BUILD_ACCEPTED` والجديدة `BUILD_REFUSED`؛ smoke محلي PASS 8/8 مع SHA مطابق و4 FAIL مع ادعاء خاطئ؛ رفض الإقلاع `exit 1` بلا مستمع.
- **الحالة:** PARTIAL — حيًا BLOCKED: `/readyz/` يعيد `a9f19598c3e99087525bb84f3ce463decf250ede` (كائنه غير موجود في المستودع) وليس رأس main `ad8890ed…`؛ لا نشر/دفع/رجوع (بلا تفويض). جسم 503 يبقى مظروف الخطأ المشترك وفق العقد الموثّق.
- **ملفات:** `scripts/build-version.mjs`, `scripts/release-manifest.mjs`, `tests/release-manifest.test.mjs`, `Audit/j3-identity-bind-2026-12-01/REPORT.md`.
- **مفتوح:** التزام محلي ثم manifest نظيف، ضبط `AIGAS_RELEASE_SHA` بالـSHA الكامل وإعادة النشر، ثم smoke بـ40 حرفًا؛ والرجوع المتاح `f0a40c1…` أو `a91d4d0…` فقط.
## [2026-12-01] — T-01 تحقق عقد المنشأ قبل ربط النطاق
- **تم:** قياس المرشح والنطاق بـ`verify:origin` (بصيغته الصحيحة: موضعي + `--expect-commit` + `--dns-target`)، وبناء/تشغيل محلي على 4321، وأرشفة كل الاستجابات في `Audit/t01-origin-bind-2026-12-01/`.
- **التحقق:** FAIL/BLOCKED على الربط — `COMMIT_MISMATCH` (المرشح `a9f19598…`، main `60acfe1d…`)، والنطاق `SURFACE_404`؛ محليًا healthz/app مطابقان للعقد وreadyz 503 بمظروف API لا بالمخطط الثابت.
- **الحالة:** BLOCKED — لم يُربط النطاق ولم تُنشأ خدمة ثالثة ولم يُعدّل كود أو DB؛ لا رجوع مطلوب (لا تغيير عند 2026-12-01T19:11Z).
- **ملفات:** `Audit/t01-origin-bind-2026-12-01/REPORT.md`, `scripts/verify-origin-contract.mjs`.
- **مفتوح:** إعادة نشر الخدمة من main؛ تفويض Render؛ انحراف مسار فشل `/readyz/`.

## [2026-12-01] — R8-T08 إغلاق دورة استيراد Kernel
- **تم:** `invitationState` إلى `src/server/kernel/invitations.mjs` بلا استيرادات؛ `service` يستوردها ثابتًا بدل `import()` عكسي؛ `administration` يعيد تصديرها؛ اختبار رسم `src/server` يمنع أي دورة.
- **التحقق:** PASS — build 67 و236/236 (identity 6/workspace-sso 1/api-contract 228/import-graph 1)، وخط أساس 235/235 قبل التعديل، واختبار عودة RED ثم استرجاع بـSHA-256 مطابق؛ DB SKIP 3 (قاعدة غير مهيأة).
- **الحالة:** DONE — F-08 CLOSED مصدريًا؛ قاعدة/staging NOT VERIFIED.
- **ملفات:** `src/server/kernel/invitations.mjs`, `tests/kernel-import-graph.test.mjs`, `Audit/t08-kernel-cycle-2026-12-01/REPORT.md`.

## [2026-12-01] — T07 تشغيلات CI: قفل فوترة وإصلاح فحص الأسرار
- **تم:** إثبات أن فشل الوظيفتين ليس من الـworkflow: `steps=[]` وتشخيص GitHub قفل فوترة على `033a68a9`/`f0a40c1c`/`74f0d303`.
- **تم:** إصلاح فحص الأسرار (علامة مفتاح حرفية في egress test تُبنى الآن وقت التشغيل) وإضافة `ci-reports.mjs` + بوابة `gate` fail-closed ورفع `ci-reports/` كأثر في الوظيفتين، مع اختبار عقد CI.
- **التحقق:** PASS محليًا — 41/41 أمني، عقد CI 3/3، smoke 11 مسارًا `failures: []`، sbom 417، YAML صالح؛ GitHub FAIL/BLOCKED (قفل فوترة، بلا سجلات).
- **الحالة:** PARTIAL — لا إغلاق لـR8-0007؛ إعادة التشغيل الفعلية ورفع الأثر وتفعيل required check NOT VERIFIED.
- **ملفات:** `scripts/ci-reports.mjs`, `.github/workflows/security-t19.yml`, `Audit/t07-ci-gates-2026-12-01/REPORT.md`.
- **مفتوح:** رفع قفل الفوترة من مالك الحساب ثم إعادة تشغيل على SHA ثابت؛ Harness الآلي يدفع «update site» ويغيّر المرشح أثناء العمل.
## [2026-12-01] — T20 سجل المعالجة والإقامة وDSR وبوابة الادعاءات
- **تم:** سجل 10 فئات بيانات مع مزوّد/منطقة/معالجين فرعيين/احتفاظ/حذف؛ بوابة معالجة fail-closed و`assertProcessingAllowed`؛ تقليل allowlist؛ احتفاظ لا يخمّن مدة؛ DSR تصدير/حذف بإيصال SHA-256 وحجز قانوني وعزل مؤسسة؛ `env.mjs` يرفض ادعاء إقامة مخالف للمنطقة أو بلا مرجع سجل/توقيع وادعاء عدم تدريب بلا دليل؛ الصفحات الأربع تعرض الحالة من `publicEnvelopeClaims()`.
- **التحقق:** PASS محلي — T20 12/12، T20+runtime-config+groq 34/34، focused 248/248، build 67 exit 0، `git diff --check` 0؛ Ohio/`aws-us-east-2` مقابل افتراض السعودية موثقان في السجل.
- **الحالة:** PARTIAL — كل الفئات `NOT_APPROVED`؛ قرار المالك والتوقيع المختص (منفصل `PENDING`) وقرار النقل/الاحتفاظ/الحضانة BLOCKED؛ لا route/عملية جديدة (71/118/90)؛ بيئة معتمدة NOT VERIFIED.
- **ملفات:** `src/server/governance/data-envelope.mjs`, `src/components/ProcessingEnvelopeStatus.astro`, `docs/DATA-PROCESSING-ENVELOPE.md`, `docs/DATA-ENVELOPE-SIGNOFF.md`.
- **مفتوح:** تعبئة قرار المالك والتوقيع المختص لفئات محددة، ربط DSR بمخزن فعلي، واختبار حذف/استعادة/عزل على بيئة معتمدة دون ادعاء امتثال.
## [2026-12-01] — T19 إغلاق أمن التطبيق والوكلاء وسلسلة التوريد
- **تم:** allowlist خروج واحدة تُفرض قبل نداء المزوّد؛ رفض مسارات مُرمّزة تُفكّ إلى فاصل/`..`؛ تنقية رسالة الخطأ المملوكة وبثّ no-store لردود API؛ SBOM حتمي + سياسة قفل + فحص أسرار ثابت؛ threat model و12 ضابطًا مع اختبارات سلبية.
- **التحقق:** PASS محلي — T19+T09 50/50 exit 0، الحزمة 748/771 (الفشل الوحيد `secure-chat-db` لغياب قاعدة محلية)، build 67 exit 0، diff-check 0، SBOM 417 مكوّنًا `sha256:a2ff22e1…`؛ فحص السيرفر المبني: `%2F`/`%5C`/double-encoded → 404 بلا معالج، والمسارات الشرعية تعبر البوابة.
- **الحالة:** PARTIAL — لا route/عملية جديدة (المقام 71/118/90)؛ GitHub ruleset وadvisories (شبكة) وstaging/live BLOCKED/NOT VERIFIED.
- **ملفات:** `src/server/security/egress.mjs`, `src/server/api/{routes,boundary}.mjs`, `scripts/sbom.mjs`.
- **مفتوح:** تفعيل required check إداريًا، تشغيل `npm audit` في CI، وإعادة القياس على target.
## [2026-12-01] — T17 كونسول تشغيل حي وواجهات المختبر
- **تم:** `runtime.get` يعيد `steps_detail` و`provider_attempts` (model/usage/latency) بحقول مُدقّقة؛ `governance-live` يعرض الهوية/الاستهلاك/القرار/الموافقة/أدلة outbox مع SKIPPED صريح وحالات 400/403/404/429/5xx/عقد مكسور؛ إصلاح التقاط النماذج؛ ARIA tabs لـWorkbench؛ تركيز ناتج المنتج.
- **التحقق:** PASS محلي — `governance-t17.e2e.mjs` (12×5، live fields/SKIPPED/errors، axe 0)، `governance-demo-browser.e2e.mjs`، API 228/228، agent 75/75، build 67 exit 0، `git diff --check` 0.
- **الحالة:** PARTIAL — قراءة التشغيل على بيئة مصرّح بها NOT VERIFIED؛ لا route/عملية جديدة (71/118/90)؛ MagicPath لم يُستدعَ (المرجع من الأثر المثبّت). `Audit/t17-governance-magicpath-2026-12-01/REPORT.md`.
- **ملفات:** `src/scripts/governance-live.ts`, `src/pages/demo/governance.astro`, `src/server/agents/runtime.mjs`.
- **مفتوح:** رصد `googletagmanager.com/td` من localhost على صفحات المنتج/Trust (عيب قائم قبل T17، لم يُعدّل حفاظًا على عقد GA4) وإثبات Live على target.
## [2026-12-01] — T16 عقد إكمال Secure Chat وإيصالات التنفيذ
- **تم:** توحيد `type/receipt` وفحص الاستهلاك في adapter؛ إضافة `validateCompletion` قبل العرض والتسوية و`completionEvidence` (mode/model/tokens/correlation بلا محتوى)؛ `providerMode` يفصل SYNTHETIC_LOCAL/LIVE_APPROVED ويُشتق في `listModels`؛ `executionReceipt` من الوكيل ورفض الردود المشوهة؛ العميل يرفض عرض رد دون إيصال مُتحقق؛ streaming معلن مغلق.
- **التحقق:** PASS محلي — Secure Chat 75/75 + 1 SKIP (اختبار حي اختياري)، API 223/223، build 67 exit 0، `git diff --check` 0، Chrome E2E PASS؛ إكمال اصطناعي حقيقي qwen3.5:4b عبر loopback: input 24/output 7/total 31 وservedModel/correlation مطابقان. `secure-chat-security` احتاج `AIGAS_API_ORIGINS` ومفتاح Ledger في التشغيل (لم يُعدّل الضابط؛ توقّع `INVALID_HISTORY` صُحّح إلى `INVALID_BODY` لأن مخطط الطلب يرفض دور system عند الحد).
- **الحالة:** PARTIAL — target/staging وprovider حي خارجي وGroq NOT VERIFIED؛ لا أسرار أو بيانات عملاء.
- **ملفات:** `src/server/secure-chat/{adapter,service}.mjs`, `src/server/agents/secure-chat-agent.mjs`, `tests/secure-chat-t16*.test.mjs`.
- **مفتوح:** إثبات على target عند توفره، وأي تفعيل live خارجي يتطلب اعتماد مالك منفصل.
## [2026-12-01] — T15 Ledger موقّع وقابل للتحقق المستقل
- **تم:** keyring متعدد المفاتيح (EVENT/ANCHOR، ACTIVE/RETIRED/REVOKED، نوافذ صلاحية) مع توافق المتغير المفرد؛ تحقق يحل مفتاح الإيصال فيبقى التاريخ بعد التدوير ويفشل عند الإلغاء؛ تثبيتات `0057` append-only بمفتاح منفصل وسكربت dry-run؛ الفاحص المستقل يتحقق من التوقيعات والتثبيتات ويرفض غياب جذر الثقة؛ الوكيل يمرر الحقائق بلا سلطة توقيع ويخفض الإقرار المتعارض.
- **التحقق:** PASS محلي — signing-keys 7/7 وحزمة ledger/agent 28/28، PG18.6 ثلاثة اختبارات DB 1/1 (ledger/anchor/restore)، migration-order 8/8، API 200/200، build 67 exit 0، `git diff --check` 0.
- **الحالة:** PARTIAL — لا routes جديدة (71/118/90)؛ custody الفعلي، مرساة خارجية، و`0057` على target/staging NOT VERIFIED؛ dump/restore محلي PASS.
- **ملفات:** `src/server/ledger/{signing,anchor,service,writer,ledger-agent}.mjs`, `migrations/0057_aigas_ledger_anchors.sql`, `tests/ledger-{signing-keys,anchor-db,anchor-restore}.test.mjs`.
- **مفتوح:** اعتماد custody/سياسة مفاتيح، ربط مرساة خارجية إن طُلبت، تطبيق 0057 وتشغيل سكربت التثبيت على بيئة معتمدة.
## [2026-12-01] — T13 منهج Risk Engine وAgent متعدد الأدوات
- **تم:** بوابة اعتماد methodology versioned (draft غير تشغيلي حتى قرار OWNER بدليل/عينة/ثقة/مراجعة)، تعريف thresholds/data class/residual/review due، دليل قبول بشري digest، rollback invalidation، وأدوات Agent الست مع `search_evidence` metadata-only و`json_advisory` بلا سلطة.
- **التحقق:** PASS محلي — risk 33 PASS/2 SKIP، API 228/228، agent 75 PASS/2 SKIP، governance 32 PASS/2 SKIP، build 67 exit 0، `git diff --check` 0؛ DB/staging NOT VERIFIED.
- **الحالة:** PARTIAL — owner-approved methodology BLOCKED لغياب قرار مالك فعلي؛ مخزن الأدلة المأذونة غير موصول؛ المقام `71/118/90` دون تغيير.
- **ملفات:** `src/server/risk-engine/{core,service,risk-agent,assist,evaluation,review}.mjs`, `tests/risk-methodology.test.mjs`.
- **مفتوح:** تزويد قرار OWNER الفعلي وربط مخزن أدلة مؤسسي ثم تطبيق DB/staging.
## [2026-12-01] — T12 تقوية Firewall وفحص المدخلات/المخرجات
- **تم:** `firewall-v4` views مشفّرة وتطبيع محارف غير مرئية/متشابهة ومطابقة حرفية على العرض المطبّع/المفكوك؛ فحص مخرجات يمنع credential/injection المشفّر ويعيد matcher/version/reason دون النص؛ advisory النموذج metadata-only بعد preflight.
- **التحقق:** PASS محلي — firewall 57 PASS/1 SKIP، agent 75 PASS/2 SKIP، API 228/228، build 67 exit 0، diff-check 0؛ corpus v1 TP18/FP1/TN7/FN1 بمقامات 19/8/27 والتكرار متطابق.
- **الحالة:** PARTIAL — R7-06-01/R7-06-02/R6-09/R6-11 محليًا؛ R7-06-03/R7-07-03 BLOCKED/FAIL لسجل provider فارغ وبلا تفويض مالك؛ staging/live NOT VERIFIED. المقام 83 دون تغيير.
- **ملفات:** `src/shared/firewall-policy.mjs`, `src/server/firewall/guard.mjs`, `src/server/firewall/metrics.mjs`, `tests/firewall-corpus.test.mjs`.
- **مفتوح:** اعتماد مزود مسجل، تطبيق/تشغيل staging، وتخزين قرار المخرجات في سجل إن طُلب.
## [2026-11-30] — T11 ذاكرة الوكلاء وhandoff وoutbox والتعافي
- **تم:** رفض أي مفتاح محتوى في handoff؛ تسلسل معاملات المخزن الذاكري؛ backlog/backpressure مع `countOutbox`؛ catch لفشل الخطوة الوسطية مع `reason` واستمرار independent؛ حد محتوى الذاكرة على `maxValueChars`؛ 0056 يخزّن correlation/agent_version/handoff على run row.
- **التحقق:** PASS محلي — T11 10/10، agent 70/70، حزمة 357 PASS/5 SKIP/0 FAIL، PG18.6 memory DB 1/1 وoutbox DB 1/1 وmigration-order 8/8، build 67 exit 0، `git diff --check` 0. فشل توازي ملفَي DB (`tuple concurrently updated`) عولج بـ`--test-concurrency=1` وكان سبب بيئيًا.
- **الحالة:** PARTIAL؛ لا route جديد؛ `0056` إضافي غير مطبق على target؛ staging/production/runtime worker الحقيقي NOT VERIFIED. المقام 83 وملفات Audit التاريخية بلا تغيير.
- **ملفات:** `src/server/agents/{contracts,orchestrator,outbox,repository,runtime}.mjs`, `migrations/0056_aigas_agent_run_handoff_lineage.sql`, `tests/agent-t11-memory-handoff-outbox.test.mjs`.
- **مفتوح:** تطبيق/تشغيل على staging، worker مجدول حقيقي، وتفعيل backpressure لدى المنتِج.
## [2026-11-30] — T10 Registry وPolicy Packs versioned
- **تم:** تشديد عقد السجل (capabilities≥1 وروابط requirement/control/finding/evidence≥1 بلا تكرار)، وإضافة `registryAuthorization` و`authorized/denial` لرفض النسخة REVOKED/EXPIRED؛ إضافة عملية `rollback` للسياسة إلى نسخة معتمدة سابقة بفصل مهام وحماية mandatory، وتفصيل رفض `POLICY_VERSION_STALE`/`POLICY_VERSION_REVOKED`؛ إثبات Secure Chat في enum المنتجات.
- **التحقق:** PASS محلي — T10 3/3 (UI contract + عقد المنتجات + PG18 lifecycle)، registry DB 1/1، policy lifecycle DB 1/1، API contract 228/228، build 67، `git diff --check` exit 0.
- **الحالة:** PARTIAL — لا route جديد (71/118/90)؛ سياسات target/staging وواجهة المتصفح الحية وR7-05-03 NOT VERIFIED.
- **ملفات:** `src/server/governance/persistent-contract.mjs`, `src/server/governance/persistent-registry.mjs`, `src/server/kernel/policies.mjs`, `tests/governance-registry-t10.test.mjs`.
- **مفتوح:** اعتماد/تفعيل السياسات في target، ربط policy pack بسجل الوصول، واختبار UI مصادق حي.
## [2026-11-30] — دمج المهارات المتداخلة في `.opencode/skills`
- **تم:** دمج 10 مهارات متداخلة في مضيفاتها الطبيعية (continuous-learning→v2، homelab-network-readiness→setup، council-multi-model→council، crosspost→content-engine، research-ops→deep-research، frontend-slides→slides، dev-team→team-builder، autonomous-loops→continuous-agent-loop، strategic-compact→context-budget، unified-memory→knowledge-ops) مع نقل مراجع وسكربتات بدل حذفها.
- **التحقق:** PASS محليًا — 323 SKILL.md (كانت 333)، frontmatter YAML وname=dir سليمان، لا إحالات لعناوين محذوفة، `opencode.json` و`harness-audit.js` محدثان، `node --check` و`git diff --check` PASS.
- **الحالة:** DONE محليًا؛ لم يُعدّل `ecc-install-state.json` ولا commit/push، و`ecc` update قد يستعيد المحذوف أو يستبدل المدمج — NOT VERIFIED.
- **ملفات:** `.opencode/skills/`, `.opencode/opencode.json`, `.opencode/scripts/harness-audit.js`.
- **مفتوح:** إعادة الدمج عند ترقية ECC أو رفعه كمقترح upstream.

## [2026-11-30] — T08 تشغيل الوكلاء المحكوم وأدوات المنتج
- **تم:** تسجيل أدوات المنتج الأربع المعلنة بمعالجات خادمية fail-closed بدل `TOOL_UNAVAILABLE`، وربط `firewall-evaluate`، وتشديد `runtime.start` على هوية الأصل/التسليم، وإصلاح `listOutbox` الذاكري.
- **التحقق:** PASS محلي — T08 7/7 (5 مستقل + سلسلة خمسة + replay + deadline/revoke + forged handoff + عقد الأداة)، حزمة agent/API 329 PASS و1 SKIP و0 FAIL، build 67 صفحة exit 0، `git diff --check` exit 0.
- **الحالة:** PARTIAL — لا route جديد (المقام 71/118/90)؛ resume approval binding مغلق افتراضيًا، والبيئة المستهدفة وربط HTTP NOT VERIFIED.
- **ملفات:** `src/server/agents/product-tools.mjs`, `src/server/agents/runtime.mjs`, `tests/agent-kernel-t08.test.mjs`.
- **مفتوح:** ربط approved-action endpoint للتشغيل من HTTP مع رفع المقام صراحةً، وربط approval binding ثم staging.
## [2026-11-30] — T07 بوابة الحوكمة الخادمية
- **تم:** gateway موحّدة تمر بهوية/بصمات → risk → input firewall → human gate → provider → output firewall → evidence، بحالات صريحة ورفض zero-upstream عند BLOCK/WARN/ESCALATE/REJECT، وتقديم معتمد `execute` منفصل عن APPROVE، وتراجع feature flag إلى المختبر مع حفظ الأدلة.
- **التحقق:** PASS محلي — gateway 14/14 وحزمة firewall/risk/governance 55/55 وAPI contract 10/10 وbuild 67؛ exit 0؛ `git diff --check` نظيف.
- **الحالة:** PARTIAL — لا route جديد احترامًا للمقام المثبت 71/118/90؛ ربط HTTP/مزود حي وstaging NOT VERIFIED.
- **ملفات:** `src/server/governance/gateway.mjs`, `tests/governance-gateway.test.mjs`.
- **مفتوح:** تسجيل endpoint معتمد لاحقًا يتطلب رفع المقام وتحديث catalog/schemas صراحةً.
## [2026-11-30] — T05 إغلاق عقود HTTP/API
- **تم:** register مشتق من `routes.mjs` (71/118) وربط handler/authorization/schema/service/DB لكل `/app/api`؛ 61 wrapper بلا فقد أو تكرار؛ SSO×2 وopenapi موثقة خارج المقام؛ إضافة `x-aigas-coverage` للمستند المولّد دون تغيير العقد.
- **التحقق:** PASS محلي — 228/228 (contract 200، catalog 8، coverage 10، status 10)، build 67، `git diff --check`؛ 401/403/405/429/503 من handlers حقيقية، و409/422 على الحدود مع إثبات مصدرهما.
- **الحالة:** DONE محليًا؛ 409/422 المخزنان وstaging/production NOT VERIFIED؛ لا API version bump.
- **ملفات:** `src/server/api/coverage.mjs`, `src/server/api/openapi.mjs`, `tests/api-contract-coverage.test.mjs`, `tests/api-contract-status.test.mjs`.
- **مفتوح:** إثبات 409/422 على قاعدة بحالة اصطناعية عند توفر target.
## [2026-11-30] — إصلاح بوابة مصدر بناء Render
- **تم:** توحيد عقد البناء مع `kernel/version.mjs`: ادعاء المنصة `RENDER_GIT_COMMIT` كافٍ، و`AIGAS_RELEASE_SHA` اختياري ويجب أن يطابق عند وجوده؛ إضافة `safe.directory` للاستعلامات القراءة فقط ورمز سبب دقيق بدل `RELEASE_SOURCE_UNVERIFIED` المبهم.
- **التحقق:** PASS محلي — build 67 صفحة؛ نسخة نظيفة من `c14199e4` ببيئة Render: بناء و`verifyReleaseArtifact` PASS بادعاء المنصة فقط، وFAIL صريح عند SHA قديم أو شجرة قذرة؛ unit 14/14.
- **الحالة:** PARTIAL؛ فشل `1186bde` و`c14199e4` متسق مع `AIGAS_RELEASE_SHA` قديم = `5387cdf` (آخر بناء ناجح بالكود القديم كان يتطلب مطابقته)؛ التأكيد النهائي يحتاج قيمة اللوحة أو رمز السبب من النشر التالي.
- **ملفات:** `scripts/build-version.mjs`, `tests/build-version.test.mjs`.
- **مفتوح:** مسح/تحديث `AIGAS_RELEASE_SHA` في Render ثم إعادة نشر والتحقق من `/readyz/` بـ`consistent=true`.

## [2026-11-30] — memory MCP في إعداد المشروع
- **تم:** الخادم نفسه أُضيف تحت `mcp.servers.memory` في `opencode.json` مع كامل الحقول (مسارات Node24 المطلقة، مسار الرسم الثابت، pool)؛ إعداد المشروع يستبدل كائن الخادم العالمي عند تطابق الاسم.
- **التحقق:** PASS محلي — JSON صالح، `opencode mcp list` connected، `read_graph` يعمل، وgit diff يقتصر على الإضافة.
- **الحالة:** DONE؛ المسارات المطلقة خاصة بهذا الجهاز وتحتاج تعديلًا عند مشاركة الإعداد مع بيئة أخرى.
- **ملفات:** `opencode.json`.

## [2026-11-30] — إضافة memory MCP عالميًا
- **تم:** تسجيل خادم الذاكرة الرسمي تحت `mcp.servers.memory` بمسارات Node24 مطلقة، ومسار رسم ثابت خارج npx cache، وتفعيل pool؛ نسخة احتياطية مؤرخة للإعداد قبل التعديل.
- **التحقق:** PASS محلي — JSON صالح، `opencode mcp list` يعرض memory connected، واستدعاءات create/open/delete/read_graph تعمل ويُنشأ الملف في المسار المحدد؛ لا تغييرات ملفات المشروع.
- **الحالة:** DONE؛ التشغيل الفعلي بعد إعادة تشغيل الخدمة والاستخدام المطوّل NOT VERIFIED.
- **ملفات:** `~/.config/opencode/opencode.json`.

## [2026-11-30] — Developer Workbench من عقد API الحقيقي (P108)
- **تم:** كتالوج مشتق من `routes.mjs` (90 عملية/71 مسارًا) مع auth/scope/limits/errors/version وأمثلة اصطناعية؛ Explorer بفلاتر وتبويبات curl/Node/Python ونسخ ومحاكاة محلية دون شبكة وdeep links؛ صفحة `/docs/api-contract/` قابلة للتحقق.
- **التحقق:** PASS محلي — build 67، catalog 7/7، api-contract 200/200، governance E2E (نسخ/فلاتر/محاكاة، axe 0، لا mutating)، SEO 23/23، GET 200 للمسارين.
- **الحالة:** PARTIAL؛ الأمثلة محاكاة ولا تنفيذ مصادق حي؛ staging/production NOT VERIFIED.
- **ملفات:** `src/server/api/contract-catalog.mjs`, `src/pages/demo/developer-workbench.astro`, `tests/api-contract-catalog.test.mjs`.
- **مفتوح:** تنفيذ مصادق موثق لكل عملية وربط quota/حصة فعلية عند الحاجة. `Audit/p108-developer-workbench-2026-11-30/REPORT.md`.

## [2026-11-30] — P12 أساس مطابقة MagicPath ومختبر الحوكمة
- **تم:** reset يصفّر metrics/correlation/derived ويخفي سجل/فراغ Ledger؛ خمس فيكستات حتمية بلا شارة ثابتة؛ APPROVED/REJECTED صريحان؛ fail-closed بلا WebCrypto؛ sidebar يمين 236px وخلفية #101019؛ route مطوّر من سجل API بلا endpoint وهمي.
- **التحقق:** PASS محلي — build 67 صفحة، unit 51/51، governance E2E (320/390/768/1440، axe 0، modal/Escape، تصفير، رفض)، api-contract 200/200، 45 لقطة وقياسات x1204/236، وhomepage before/after متطابقة بايتًا.
- **الحالة:** PARTIAL — UX-01/03/05/06/07 PASS_VERIFIED محليًا، UX-02 لا PASS، UX-04 PARTIAL؛ staging/MagicPath MCP/quota وsecure-chat 503 NOT VERIFIED.
- **ملفات:** `src/pages/demo/governance.astro`, `src/scripts/governance-demo.ts`, `src/pages/demo/developer-workbench.astro`.
- **مفتوح:** P23–P25 للحركة/الخط/البيانات وtool-timeout، وتطبيق البيئة. `Audit/p12-magicpath-parity-2026-11-30/REPORT.md`.

## [2026-11-30] — P22 enrollment وعقود الأدوات والمالية
- **تم:** enrollment يشترط approval/provider/residency/retention/toolCapabilities؛ توحيد `GROQ_API_KEY` وسطح حالة بلا قيمة؛ probe مجاني وعقود لكل وكيل.
- **التحقق:** PASS محلي — 95/95 (14 جديدة) وbuild 67 صفحة؛ الحي 401 → UNVERIFIED؛ لا inference (ميزانية 0).
- **الحالة:** BLOCKED حيًا / PARTIAL مصدريًا؛ SC-02/FW-02 FAIL_VERIFIED وSC-05/FW-03 NOT VERIFIED.
- **ملفات:** `src/server/secure-chat/models.mjs`, `src/server/firewall/provider.mjs`, `tests/agent-contract-matrix.test.mjs`.
- **مفتوح:** اعتماد مالك وcredential صالح وسجل ميزانية مشترك ثم إثبات حي لكل وكيل. `Audit/p22-model-enrollment-2026-11-30/REPORT.md`.

## [2026-11-30] — Outbox/تعافٍ وتدفق الوكلاء (P21)
- **تم:** event registry versioned + event_id UUID حتمي؛ lease/dispatch/recover؛ retry للآمن فقط وعدم إعادة حدث المزوّد؛ محاولات مزوّد idempotent مع reconcile بلا نداء؛ resume recheck policy/quota/fingerprint؛ replay الخطوة/الأداة بلا أثر، ومنع tool بعد cancel/revoke.
- **التحقق:** PASS محلي — 39/39 جديدة و56/56 agent و574/3 قديمة (GA4×2/secure-chat-db) و16 SKIP؛ build 67 صفحة.
- **الحالة:** PARTIAL؛ BE-04/KE-02/03/04/LD-04/QA-04 محليًا فقط؛ sink/worker حقيقي وstaging/production NOT VERIFIED.
- **ملفات:** `migrations/0055_aigas_agent_outbox_lease_recovery.sql`, `src/server/agents/outbox.mjs`, `tests/agent-durable-outbox.test.mjs`.
- **مفتوح:** تطبيق 0055، جدولة worker، وجهة إرسال idempotent خارجية، قياس إنتاجي.

## [2026-11-30] — ذاكرة الوكلاء وعزل السياق (P20)
- **تم:** 0054 يوسّع `aigas_tenant_memory` بـACL وrole/consent/TTL/version/digest/embedding provenance و`aigas_memory_deletions` غير القابلة للتعديل و`aigas_memory_expire` manager-only؛ خدمة ذاكرة تفصل السياق القصير، تنقّح قبل persistence، تبطل cache عند الكتابة/الحذف/تغيير الدور، وتُعقّم tool results ضد poisoning.
- **التحقق:** PASS محلي — unit 13/13 (مؤسستان، cache، revocation، expiry، embedding) وDB PG18.6 1/1 (RLS/فصل/receipt/purge) وagent regression 61/61 وbuild 67 صفحة؛ الحزمة الكاملة 558 PASS/3 FAIL قديمة (ga4/secure-chat-db) و16 SKIP.
- **الحالة:** PARTIAL؛ DB-05/KE-03/SE-05 محليًا فقط، والبيئة المستهدفة وموفر embeddings NOT VERIFIED.
- **ملفات:** `migrations/0054_aigas_agent_memory_acl.sql`, `src/server/agents/memory.mjs`, `tests/agent-memory-db.test.mjs`.
- **مفتوح:** تطبيق 0054 على staging/production، ربط embeddings بمزود معتمد فعلي، وواجهة تصدير/حذف معتمدة.
## [2026-11-30] — استحقاقات المنتجات والقناة التجارية وPoV
- **تم:** 0053 لتراخيص مستقلة لكل منتج دون صف/رسم Kernel، ودمجها في access/administration مع منع تجاوز السياسة؛ قناة inquiry لا تعمل إلا TEST_INBOX مع idempotency/rate limit/إيصال؛ أسعار NOT_APPROVED صريحة ورحلة PoV بمخرجات وتنبيه انتهاء وحذف PENDING.
- **التحقق:** PASS محلي — unit 230/230، DB PG18.6 1/1 مع RLS والعزل، conversion E2E بإيصال loopback، build 67 صفحة.
- **الحالة:** PARTIAL؛ KE-04/PJ-04 محليان فقط، البيئة المستهدفة وقناة الإنتاج NOT VERIFIED.
- **ملفات:** `migrations/0053_aigas_product_entitlements.sql`, `src/server/kernel/entitlements.mjs`, `src/server/contact/enterprise-inquiry.mjs`.
- **مفتوح:** staging/production، قناة إنتاج معتمدة، أسعار/SLA/شروط معتمدة، مسار HTTP لمشغّل الترخيص.
## [2026-11-30] — HTTP E2E لدورة التجربة
- **تم:** اختبار HTTP مصادق لدورة المؤسسة (طلب/اعتماد/تفعيل/حصة/انتهاء/إلغاء/رفض/إغلاق) وفصل self-service 100 وحدة؛ إصلاح trial-db ليستخدم `aigas_app_login` بدل `aigas_runtime` NOLOGIN.
- **التحقق:** PASS محلي — trial-http E2E وtrial-db 1/1 وunit 3/3 وAPI 200/200؛ البيئة المستهدفة وIdP الحي NOT VERIFIED.
- **الحالة:** PARTIAL؛ PJ-02/PJ-03/PJ-06/BE-07 محليًا PASS.
- **ملفات:** `tests/trial-http.e2e.mjs`, `tests/trial-db.test.mjs`, `Audit/p11-trial-http-2026-11-30/REPORT.md`.
- **مفتوح:** staging/production وIdP/بريد حي، وربط قياس الحصة بمسارات المنتج إن اعتُمد.

## [2026-11-29] — أساس P11 للتجربة والرحلة التجارية والمصادقة
- **تم:** ربط auth E2E بدور `aigas_app_login` المحدود بدل DSN المالك؛ إبقاء CTA التجربة ظاهرًا في مختبر الحوكمة عند 320px.
- **التحقق:** PASS محلي — build وAPI 200/200 وunit 11/11 وPG18 لـtrial/invitation/identity وChrome auth E2E و90 رحلة CTA؛ البيئة المستهدفة وIdP/MFA/قناة الاستقبال الحقيقية NOT VERIFIED.
- **الحالة:** PARTIAL؛ PJ-01/02/03/05/06 محليًا PASS، PJ-04/SE-02 جزئيان، والتحقق المتخصص في P17–P19.
- **ملفات:** `tests/auth-browser.e2e.mjs`, `src/pages/demo/governance.astro`, `Audit/p11-trial-commercial-auth-2026-11-29/REPORT.md`.
- **مفتوح:** MFA وسياسة SSO وIdP حي، قناة استقبال معتمدة، أسعار/SLA معتمدة، تحقق staging/production.

## [2026-11-29] — استئناف Secure Chat وإثبات Ollama
- **تم:** ربط تنفيذ إذن Human Gate باستئناف نقطة Kernel في نفس المعاملة.
- **التحقق:** محوّل Ollama المحلي أعاد policy-check و393 token فعلية؛ 31 اختبارًا محليًا واختبار PostgreSQL للسياسة والحصة PASS.
- **الحالة:** PARTIAL؛ استمرار رسالة المتصفح بعد الموافقة والرحلة المتكاملة والوكلاء المتعددون بانتظار التحقق.

## [2026-11-29] — أساس Secure Chat Agent
- **تم:** تحصين ملكية التشغيل والتكرار والتزامات الموافقة ومخرجات الأدوات وملاحظات Secure Chat محليًا.
- **التحقق:** PASS محلي — 31 اختبار Runtime وFirewall بمخزن اصطناعي؛ عزل PostgreSQL والإلغاء بين العمليات والبيئة المستهدفة NOT VERIFIED.
- **الحالة:** PARTIAL؛ SC-03 وSC-05 وKE-02–04 بلا PASS_VERIFIED؛ `Audit/secure-chat-agent-2026-11-29/REPORT.md`.
- **مفتوح:** agent والربط بالبوابة والوكلاء والواجهة وملكية سياق الجلسة؛ استئناف Human Gate المعاملاتي واعتماد النموذج والميزانية وإثبات المزود.

## [2026-11-26] — أساس Risk Agent
- **تم:** خمس خطوات قراءة واستشارة ثابتة مع مصادر وإصدارات، وحظر قبول جديد مستحق للمراجعة؛ المنهج يبقى مسودة غير معتمدة.
- **التحقق:** PASS محلي — 25 اختبارًا، PostgreSQL18 للعزل والتزامن والقبول، build؛ المتصفح الموثق والنموذج الحي NOT VERIFIED.
- **الحالة:** PARTIAL؛ RE-01–04 والبيئة المطلوبة غير مثبتة، وربط P03 والأدلة المعتمدة والمقياس والموفر مفتوح.
- **ملفات:** `Audit/risk-agent-foundation-2026-11-26.md`.

## [2026-11-26] — إعداد Firewall وGroq المحلي
- **تم:** ربط API والأدوات وقرار HG بالحمولة والمنحة؛ إضافة مفتاح ربط محلي وتوحيد اسمَي مفتاح Groq باختيار المالك.
- **التحقق:** PASS محلي — build، API 200/200، اختبارات مركزة 56/56، PostgreSQL مؤقت 5/5؛ تطابق المفتاحين المحليين PASS.
- **الحالة:** PARTIAL؛ اتصال Groq والبيئة المستهدفة NOT VERIFIED، ولا PASS_VERIFIED للمعايير الثلاثة.
- **مفتوح:** اعتماد المؤسسة والمنطقة والاحتفاظ وعدم التدريب والميزانية، وسجلا الموفر والنموذج الفارغان؛ تنفيذ الموافقة الخارجي غير مهيأ.
- **ملفات:** `Audit/firewall-agent-foundation-2026-11-26.md`, `Audit/firewall-groq-registry-pending-2026-11-26.md`.

## [2026-11-26] — أساس P03 Kernel Agent Runtime
- **تم:** lifecycle/handoffs/allowlist/policy recheck/outbox ذري مع Kernel identity و7 endpoints مسجلة بالعقد.
- **التحقق:** PASS محلي — unit 15/15، API contract 194/194، build PASS؛ البيئة المستهدفة NOT VERIFIED.
- **الحالة:** PARTIAL؛ P20/P21/P23 تكمل التخصص، لا نشر ولا كتابة إنتاج.
- **ملفات:** `src/server/agents/runtime.mjs`, `src/server/agents/repository.mjs`, `tests/agent-runtime.test.mjs`.

## [2026-11-26] — إثبات استئناف P16 بعد فشل مرحلي وإيصال restore محلي
- **تم:** `resumeOrder` يعيد محاولة إيصال FAILED بشرط مطابقة sha256 ويرفض العبث/الثقوب؛ حالة فشل مرحلي ودورة dump/restore محليتان أُضيفتا إلى rehearsal.
- **التحقق:** PASS — unit 8/8؛ rehearsal PG18.6 fresh 43/43 وdelta 44/44 و16/16 negative (منها الاستئناف بعد الفشل وrestore بلا فقد صف اصطناعي)؛ `git diff --check` PASS.
- **الحالة:** PARTIAL؛ لا كتابة على Staging/Production؛ DB-01/02/03/06 تنتظر P15/P16 plans.
- **ملفات:** `scripts/migration-order.mjs`, `scripts/db-migration-rehearsal.mjs`, `tests/migration-order.test.mjs`, `Audit/r51-p02-2026-11-26/REPORT.md`.

## [2026-11-26] — أساس P02 لترحيلات Neon وعزل الوكلاء
- **تم:** 0047 additive وrunner delta يشمل 0046/0047، إصلاح اعتماد اسم المالك قابلاً للنقل، دور login محدود، وحماية من owner DSN؛ خطتا Staging/Production منفصلتان.
- **التحقق:** PASS محلي على PG18 (fresh 43/43، delta 44/44، 14/14) وPASS على الفرع المعزول (54 جدولًا/112 سياسة/43 إيصالًا، تحقق وكيل مُرجَع)؛ Staging/Production قراءة فقط.
- **الحالة:** PARTIAL؛ DB-01/02/03/06 لا تزال FAIL_VERIFIED في البيئات المستهدفة حتى P16/P34/P15.
- **ملفات:** `migrations/0047_aigas_agent_runtime_persistence.sql`, `scripts/migration-order.mjs`, `Audit/r51-p02-2026-11-26/REPORT.md`.
- **مفتوح:** تطبيق delta على Staging/Production بعد الموافقة وبوابة P15؛ إغلاق DB-05 في P20.
## [2026-11-26] — أساس P01 لمرشح Node SSR
- **تم:** توحيد Blueprint مع الخدمة القائمة brightai-r51-audit، فصل liveness/readiness، حماية preview من الفهرسة بلا لمس canonical، والإبقاء على static origin للتراجع.
- **التحقق:** npm ci/build PASS؛ 33/33 فحوص HTTP محلية و16/16 اختبارات صحية؛ live GETs مرجعية على SHA 5387cdf؛ Render workspace ورفع المرشح BLOCKED.
- **الحالة:** PARTIAL؛ لا PASS_VERIFIED على الإصدار الجديد قبل إذن النشر.
- **ملفات:** render.yaml، scripts/server.mjs، Audit/R51/P01-local/REPORT.json.
- **مفتوح:** تأكيد workspace Render وإذن النشر المعزول؛ التحقق المتخصص في P16/P28/P15.
## [2026-11-26] — R4 مطابقة أصول R3.1 ومخرجات التدقيق
- **تم:** استعادة المقارنة الأصلية 78/78 و13/13؛ Scorecard منفصلة source/local/staging/live؛ قبول MagicPath يثبت mismatch revision والبصري BLOCKED.
- **التحقق:** إعادة الحساب تطابق قياس R13؛ JSON/HTML تُفحص؛ لا إعادة تشغيل عند HEAD الحالي.
- **الحالة:** PARTIAL / NO-GO؛ أصول R3.1 لم تُعدّل.
- **ملفات:** `Audit/BRIGHTAI-R4-FORENSIC-AUDIT-MAGICPATH.md`, `Audit/BRIGHTAI-R4-SCORECARD-PARTIAL.json`.

## [2026-11-26] — دمج مجموعات إضافية من مهارات الإتاحة
- **تم:** جمع استراتيجية وخطة اختبار الإتاحة؛ وتوحيد هيكلة المحتوى ومراجعته وإعادة كتابته. حُذفت المداخل القديمة الثمانية بعد تحديث الإحالات.
- **التحقق:** `quick_validate.py` للمهارتين PASS؛ لا إحالات قديمة في `.agents/skills/`؛ `git diff --check` PASS.
- **الحالة:** DONE.
- **ملفات:** `.agents/skills/accessibility-testing-strategy/SKILL.md`, `.agents/skills/accessible-content-review/SKILL.md`.

## [2026-11-26] — بوابة إطلاق مستقلة 13
- **تم:** تثبيت SHA `961836f8` وإعادة قياس 78 شرطًا + 20 خلفيًا + 12 تصميميًا بمقاماتها؛ تقارير ومصفوفات محلية فقط.
- **التحقق:** build/seo/healthz/API/auth/governance/design PASS؛ DB 16/18؛ conversion وSecure Chat FAIL؛ Neon prod parity فاشل؛ MagicPath/Render BLOCKED.
- **الحالة:** NO-GO؛ لا نشر ولا كتابة GitHub/Neon/Render؛ Groq NOT_VERIFIED بلا إذن.
- **ملفات:** `Audit/release-gate-13-2026-11-26/REPORT.md`, `SCORECARD-78-MEASURED.json`.
- **مفتوح:** إذن Groq/Render/MagicPath/النشر؛ إصلاح CTA والفيكسات وتأكيد CSP.
## [2026-11-26] — توحيد المهارات المتداخلة
- **تم:** توحيد مسار SEO العام، دورة قرارات الوصول (توثيق/مراجعة/تسليم)، ومرجع UX writing؛ مداخل التوافق القديمة حُذفت لاحقًا بعد تحديث الإحالات.
- **التحقق:** 6 ملفات SKILL validation PASS؛ route/content assertions و`git diff --check` PASS.
- **الحالة:** DONE.
- **ملفات:** `.agents/skills/seo-optimizer/SKILL.md`, `.agents/skills/accessibility-decisions-document/SKILL.md`, `.agents/skills/ux-writing-content-design/SKILL.md`.

## [2026-11-26] — procurement/self-hosted readiness pack
- **تم:** حزمة أدلة محلية في `Audit/procurement-selfhost-2026-11-26/` — تقرير عربي، manifest بتجزئات، خريطة بطاقات مركز الثقة، أدلة مشتريات، مسودة DPA، وخطة قبول/استعادة؛ بلا نشر أو شراء أو توقيع.
- **التحقق:** SHA-256 من الملفات الفعلية PASS؛ Render MCP BLOCKED (لا workspace مختار)؛ MagicPath BLOCKED (الحصة 50/50)؛ لا تثبيت أو استعادة أو فحص egress.
- **الحالة:** PARTIAL؛ air-gap والتوقيع BLOCKED؛ القبول NOT RUN؛ لا ادعاء on-prem أو امتثال.
- **ملفات:** `Audit/procurement-selfhost-2026-11-26/README.md`, `deployment-package.manifest.json`, `SELF-HOST-READINESS-REPORT.ar.md`.

## [2026-11-26] — analytics/SEO وتوثيق
- **تم:** عزل GA4 عن dev host بلا وسم ثانٍ، تحديث تجزئة CSP دون توسيع السياسة، وREADME بمعمارية حالية وأرشيف واضح.
- **التحقق:** build PASS؛ 67 صفحة؛ 65/66 اختبار؛ حارس المضيف localhost/staging OFF وbrightai.live ON.
- **الحالة:** PARTIAL؛ أدوات Windsor/GSC/OpenSEO/Firecrawl/Linear غائبة، وstream وموافقة MagicPath والنشر NOT VERIFIED.
- **ملفات:** `src/components/GoogleAnalytics.astro`, `src/server/observability/security-policy.mjs`, `README.md`.
- **مفتوح:** فشل قديم في `tests/ga4-attribution.test.mjs:30`؛ لا حذف لملفات اللاحقة ` 2`.


## [2026-11-26] — تنفيذ shell محلي لـMagicPath P10
- **تم:** shell RTL responsive ومؤشرات جلسة اصطناعية في مختبر الحوكمة؛ بلا ربط enterprise API.
- **التحقق:** build PASS؛ unit 5/5؛ Chrome E2E/axe/no-overflow عند 320/768/1440 PASS؛ API contract 177/177؛ لقطتا مرشح 1440×900 و390×844.
- **الحالة:** PARTIAL؛ public 7/12، enterprise 0/12، visual parity 0/12 لغياب screenshot المرجع.
- **ملفات:** `src/pages/demo/governance.astro`, `src/scripts/governance-demo.ts`, `Audit/magicpath-p10-2026-11-26/README.md`.

## [2026-11-26] — MagicPath P10 baseline والقبول الجزئي
- **تم:** تثبيت project/component/revision وإعداد mapping وroute/action register وقبول 12 عنصرًا؛ لا تعديل لمصدر التطبيق أو مرجع MagicPath.
- **التحقق:** build PASS؛ unit 5/5 PASS؛ API contract E2E BLOCKED بسبب منع local network bind؛ لقطات المرجع/المرشح NOT CAPTURED.
- **الحالة:** PARTIAL؛ P10 غير مغلقة، visual parity وfunctional E2E NOT VERIFIED. `Audit/magicpath-p10-2026-11-26/README.md`.

## [2026-11-26] — إغلاق دورة Human Gate وLedger
- **تم:** مراجعة عقد lifecycle الحالي وتوثيق حدود التحقق؛ لا تعديل كود دون إعادة إنتاج فشل 403.
- **التحقق:** unit 4 PASS؛ DB integration 1 SKIP لغياب fixture المحلي؛ Neon staging غير ظاهر؛ public demo chain NOT IMPLEMENTED.
- **الحالة:** BLOCKED؛ لا كتابة إنتاج أو staging. `Audit/human-gate-ledger-lifecycle-2026-11-26.md`.

## [2026-11-26] — ربط استعادة التحويل P0
- **تم:** استلام مؤسسي بإيصال ومفتاح إعادة محاولة، وإتاحة 48 ساعة مشروطة بصلاحيات التجربة؛ MagicPath يحيل إلى صفحة التواصل.
- **التحقق:** روابط 90/90 وSEO 16/16 وAPI 177/177 وAuth/PG18 وإيصال محلي PASS.
- **الحالة:** PARTIAL؛ Node الحي وقناة الاستلام وتحويل الحافة مفتوحة. `Audit/conversion-recovery-2026-11-26.md`.

## [2026-11-26] — فشل بناء Render على Node قديم
- **التحقق:** Render FAIL على `40fd3ab367d3c5d41e870b144c57d992cc6be410` بسبب `NODE_VERSION=22.22.2` في سجل الخدمة؛ نفس المصدر مع Node `22.23.5` وAstro `7.4.13` build PASS محليًا وولّد مخرج SSR.
- **الحالة:** PARTIAL؛ سجل Render يستخدم `pnpm install && pnpm run build` بخلاف عقد `render.yaml`؛ هوية الخدمة وإعادة البناء على Render NOT VERIFIED.

## [2026-11-26] — استعادة التحويل P0
- **تم:** صفحة طلب عامة ثابتة وCTA موحّد؛ رابط 48 ساعة مشروط بجاهزية البوابة.
- **التحقق:** build وChrome 390/1440 وSEO 6/6 PASS محليًا.
- **الحالة:** PARTIAL؛ وصول الطلب وتفعيل التجربة ومودال MagicPath مفتوحة. `Audit/conversion-recovery-2026-11-26.md`.

## [2026-11-26] — مرشّح Node SSR P0
- **تم:** Astro 7.4.13 / Node adapter 11.1.14 / Node 22.23.5؛ إبقاء الحواجز والبوابة مغلقة؛ `docs/NODE-P0-DEPLOY-HANDOFF.md`.
- **التحقق:** build وhealth 16/16 وChrome smoke PASS؛ npm audit صفر؛ Auth E2E FAIL عند `/products/`؛ CI المرشّح وRender staging NOT VERIFIED.
- **الحالة:** PARTIAL / NO-GO؛ مرحلة 01 شرط للتفعيل؛ لا نشر ولا DNS.

## [2026-11-26] — مطابقة Schema وRLS
- **تم:** إنتاج Neon قراءة فقط: قيد Ledger الثلاثي وبلا runtime/ledger receipts؛ staging قيد خماسي و32 إيصالًا مطابقًا حتى 0036.
- **التحقق:** staging 5/5 وعزل Ledger وGUARD binding وrollback PASS؛ patch وحفظ التاريخ والاستعادة محليًا PASS؛ RLS ‏87/90.
- **الحالة:** PARTIAL؛ ذيل 0037–0045 واستعادة Neon وAPI المؤسسية مفتوحة؛ لا ربط مؤسسي. `Audit/schema-parity.md`.

## [2026-11-25] — مختبر الحوكمة الموحّد
- **تم:** `/demo/governance/` لأربعة منتجات بسياق اصطناعي لكل صفحة ونافذة 30 دقيقة، مع مسار 48 ساعة مستقل.
- **التحقق:** Node 7/7 وChrome للمختبر وPostgreSQL لعزل التجربة PASS؛ build الشجرة يتعطل بمسار design-system مكرر على HEAD، والبناء المعزول PASS.
- **الحالة:** PARTIAL؛ البيئة المستهدفة BLOCKED. `Audit/governance-demo-2026-11-25/REPORT.md`.

## [2026-11-25] — تدقيق الادعاءات
- **تم:** تعديل صياغة No-Training إلى متطلب مستهدف يحتاج إثبات المورد؛ سجل 15 ادعاءً وحدود الدليل في `Audit/CLAIMS-REVIEW-2026-11-25.md`.
- **التحقق:** build PASS؛ المراجعة جزئية، والامتثال الشامل/النشر/إقامة البيانات غير متحققين.
- **الحالة:** PARTIAL.

## [2026-11-25] — بوابة إطلاق BRIGHTAI
- **التحقق:** SHA `b0e1b398881262aa2d27da58496ef6d6ee8d0824`: build/SEO16/health16/UX64 PASS؛ Auth E2E FAIL في `/products/`؛ RLS 87/90.
- **الحالة:** NO-GO — Astro audit حرجة؛ health/ready/Auth/App ‏404 على النطاق والمنشأ؛ غياب CSP/HSTS في عينة النطاق؛ 4 أهداف روابط ‏404.
