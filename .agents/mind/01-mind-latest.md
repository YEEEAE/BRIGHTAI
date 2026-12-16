 # Project Mind — BRIGHTAI / AIGAS

## Current State
- 2026-12-16 R12.8 PARTIAL / NO-GO: Render live 7483f413، حُفظت متغيرات Groq الثلاثة دون نشر. المفتاح الأساسي المحلي مكرر والبديل مرفوض؛ لا تفعّل معالجة العملاء. 0067/0068 محليان فقط.
- D10 LOCAL PARTIAL على b316a216a + working tree، نظام عرض مشترك للمختبر والحساب. D09 صور Audit فقط. D11 لم يبدأ.
- 2026-12-16 R12.6 HISTORICAL: live 0abee874 (Render Free Ohio + Neon aws-us-east-2)، محلي 8bf60ff5 على origin/main. حصة محاولات استدلال/منتج ذرية (20/100، fail-closed إنتاجيًا) وChrome محلي كامل على qwen3.5:4b PASS؛ لا GPU سعودي/مسار خاص/اعتماد معالجة/نشر. Audit/R12.6/
- 2026-12-16 VERIFIED Render brightai-production autoDeployTrigger=commit on YEEEAE/BRIGHTAI main. Push to main triggers production deployment.
- 2026-12-16 R12.5.3 supersedes R12.5 infrastructure counts below. Production Node srv-dcgqkp8n74is73flf1dg live a74f2d5f (Render + readyz R12.6), extended saved, ready 200. Neon prod 76/152/18 FORCE, GUARD CHECK NOT VALID. Cloudflare apex/www proxied to brightai-production.onrender.com, Full (strict), both verified. Public CTA reaches Google (Chrome 1366/390). Staging 7386c821 reaches Google in Chrome. Audit/R12.5.3/
- 2026-12-16 MCP عالمي: `cloudflare-api` remote على `https://mcp.cloudflare.com/mcp` (OAuth افتراضي)؛ `opencode mcp list` = needs authentication حتى يكمل المستخدم التفويض؛ لا أدوات متاحة قبل المصادقة.
- 2026-12-15 R12.5 LOCAL: D12 مغلق محليًا (`css-what@8.1.0` override، audit 0، build/typecheck PASS)؛ `/readyz/` يرفض نقص 0064–0066 (`SCHEMA_MISSING`)؛ حزمة 994 اختبارًا: 965 PASS/0 FAIL/29 SKIP؛ rehearsal PG18 76 جدولًا/0 RLS PASS؛ حيًا الإنتاج static 6ad2af2 و7 مسارات 404، staging 69e872cc 404 ومخطط 0062 بجدولين بلا RLS، production 31 جدولًا/بلا `aigas_runtime`/بلا snapshot، score إنتاجي 0/100؛ لا تنفيذ خارجي. `Audit/R12.5/`.
- 2026-12-15 R12.4 VERIFIED Render static d5d86c69 via Cloudflare brightai-4x39. 7 lab routes, Google entry /auth/sign-in/ and readiness 404. Neon production 31 tables without runtime, staging two tables without RLS. NO-GO.
- 2026-12-15 R12.3: إصلاح 7 اختبارات عقد قديم → الحزمة 991 اختبارًا: 962 PASS / 0 FAIL / 29 SKIP، typecheck/build PASS، rehearsal PG18 76 جدولًا PASS، E2E Chrome (Google fixture + 5 منتجات + Ollama محلي `qwen3.5:4b` مع متابعة محادثة) PASS. أصلح OAuth: منع النقر المكرر + قائمة سماح صارمة لهدف المزوّد + توحيد زر الحساب؛ أصلح إظهار متابعة Secure Chat. `Audit/R12.3/` (13 ملفًا + evidence/).
- 2026-12-15 R12.3 حيًا: `brightai.live` ما زال Render static `5fde9c85` (custom domains verified، autoDeploy=yes): 7 مسارات رسمية و`/auth` و`/healthz` و`/readyz` و`/app/api` = 404، و`/lab/*` (+`/demo/governance/`) = 200 قديمة تُخالف التحويل الرسمي، والهيدرات `nosniff` فقط. المرشح `brightai-r51-audit` = `b17c3753`: 7 مسارات 200/no-store وAPIs 401 لكنه بلا `AIGAS_GOOGLE_OAUTH_ENABLED`/`AIGAS_REQUIRE_PINNED_RELEASE` وعلى Neon audit. staging `69e872cc` و`/app/lab/` 404.
- 2026-12-15 R12.3 Neon: production `young-frog` 31 جدولًا/2 سياسة/بلا `aigas_runtime` (Google standard provider مفعّل، trusted `https://brightai.live`، صفر مستخدمين)؛ audit `raspy-surf` 76/152/0 بلا RLS؛ staging `rapid-smoke` 76/149 وجدولان بلا RLS. لا DDL سحابي. LOCAL PASS محدود؛ STAGING BLOCKED؛ PRODUCTION NO-GO.
- 2026-12-15 R12.2 SOURCE: CTA «جرّب» يبدأ Google OAuth مباشرة (POST /auth/google/start) ثم /app/lab/ أو المنتج؛ /auth/sign-in يفحص الجلسة ويحوّل تلقائيًا؛ الموافقة تنشئ مساحة 48h دون تصفير الحالي؛ إصلاح سباق خروج المختبر. E2E محلي PASS (Chrome/PG18)؛ حيًا Static 404 وبانتظار ربط النطاق.
- 2026-12-15 R12.1 VERIFIED Render MCP read restored. Cloudflare apex/www → brightai-4x39 (static b1441a25, autoDeploy=yes), audit b17c3753, staging 69e872cc. No independent Node prod. Neon production requires email verification, audit/staging do not.
- R12.1 PARTIAL local: explicit exploration allowlist (distinct from withTrial), reset OTP, 80 fixed cases. Production 9/80, seven lab 404s. NO-GO. deploy:preflight requires clean pinned build.
- 2026-12-15 R10.4: سبعة مداخل /app/lab/ عامة SSR حتى عند تعطيل البوابة، والواجهة الخاصة بجلسة موثقة فقط. Node وWorker محليًا public/verified وno-store. المنشور 404 للسبعة.
- 2026-12-15 R12.0 HISTORICAL: النشر على الخدمة الفرعية تم فعليًا عبر Render REST API (`api.render.com/v1`؛ MCP ما زال `unauthorized`) — المتاح لدى المالك: `brightai-r51-audit` = `b17c3753` حيًا، 87.72/100. `brightai.live` ما زال موقعًا ثابتًا (13.46) لأن له Custom Domains على `BRIGHTAI` static (`srv-d7m5bcjbc2fs73826v20`, autoDeploy=yes). `AIGAS_RELEASE_SHA` يجب أن يكون SHA كاملًا 40 حرفًا وإلا فشل البناء fail-closed. التجربة تمنح حصة 100/منتج؛ `AIGAS_TRIAL_OPERATIONS=extended` على المرشح فقط يفتح التشغيل (افتراضيًا مغلق). Risk write نجح؛ Firewall يصدر `DENY/NO_ACTIVE_POLICY`؛ Human Gate يشترط سياسة منشورة (OWNER)؛ Ledger فارغ؛ Chat `NO_APPROVED_MODEL`. الحزمة `Audit/R12.0/` (33 ملفًا) مولّدة بـ`scripts/r12-report.mjs`.
- 2026-12-15 خطر تشغيلي: `.env` المحلي يربط `DATABASE_URL`/`NEON_AUTH_*` بمشروع `young-frog` فرع `production`؛ أي `start:local` أو `start:trial` يكتب على إنتاج Neon. لا تشغيل بـ`.env` حتى يُضبط فرع معزول.
- staging 69e872cc تاريخي (R10.1)، لم يُعد اختباره في R11.1.
- Neon: staging `rapid-smoke` عند `0062` (76 جدولًا/149 سياسة/جدولا abuse بلا RLS)؛ prod `young-frog` 31 جدولًا/سياسيتان/124 منحة؛ audit `raspy-surf` 76 جدولًا وRLS على `aigas_trial_workspaces` (R12.0؛ سطر `0047` السابق غير مطابق للمقاس)؛ `0066` يغلق RLS وrehearsal PASS (0 بلا RLS)؛ لا DDL سحابي.
- 2026-12-15 Ollama مثبت محليًا مع `qwen3.5:4b` (MLX/nvfp4) على `127.0.0.1:11434` ويُشغّل عند الطلب؛ إكمال Secure Chat المحلي الحقيقي + متابعة PASS؛ مزود الإنتاج وسياسة المعالجة ما زالا `NOT_APPROVED` (لا localhost من Render ولا تعريض 11434).
- 2026-12-09 SOURCE R8.3 Human Gate: وحدة مستقلة `src/features/governance-lab/human-gate/` موصولة بـ`decideApproval` (SQL ذري + `approval-authority.mjs` + `0065` وصف/مهلة) ومسار advisory استشاري؛ التحقق: وحدة 10/10 وعقود 26/26 وbuild 68 وE2E EXIT 0 (median 58ms/max 78ms) وaxe 0 ومقارنة 96.5/100؛ حي/staging NOT VERIFIED وغير مرحّل. `Audit/R8.3/CLOSURE.md`.
- 2026-12-10 R8.10 على `5edb26589839672aca621ccafa99f818aa8dc838`: `BLOCKED — OWNER ACTION REQUIRED`, score 29/100؛ لا `LOCAL ACCEPTED` ولا `PRODUCTION READY`. كان `0065` مفقودًا من `DELTA_ORDER` وأُضيف محليًا؛ focused 61/61، وtrial unit/build PASS. Typecheck عالمي: 243 خطأ في 36 ملفًا، دون تصنيفها مقابل baseline. مزوّد الذكاء الاصطناعي ما زال مغلقًا (`NOT_APPROVED`)؛ النتائج والإجراءات في `Audit/R8.10/`.
- 2026-12-03 MCP عالميًا في `~/.config/opencode/mcp/aseprite-mcp` بـ`uv run --no-sync`، 165 أداة)، و`rive` (remote `http://127.0.0.1:9791/mcp`، oauth false، 42 أداة). `rive` يعمل فقط وتطبيق Rive المكتبي مفتوح (session_info PASS)، و`aseprite` تحقّق في Phase 02 (MCP health/create/export PASS، Aseprite `1.3.18.6-dev`).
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
- 2026-11-30 PARTIAL استحقاقات/تجاري: 0053 يضيف تراخيص منتجات مستقلة (SUBSCRIPTION/PERPETUAL/ON_PREMISE) بدورة PENDING/ACTIVE/SUSPENDED/EXPIRED/REVOKED عبر مشغّل معتمد، وKernel بلا صف/رسم؛ `resolveProductAccess` يدمج الترخيص كمصدر منفصل ولا يتجاوز BLOCK. قناة الاستقبال لا تفتح إلا TEST_INBOX مصرّحًا مع idempotency وrate limit وإيصال حقيقي؛ الأسعار/SLA غير معتمدة وتُعرض حالة NOT_APPROVED صراحة. unit 230/230 وDB P

## Ledger (الأحدث أولًا)

## [2026-12-16] — تحميل المختبر
- **تم:** إصلاح روابط الشعار المتداخلة وتجاوز العرض وإضافة مهلة 20 ثانية لملخص المساحة.
- **التحقق:** build وChrome محلي بعرض 390 و1280 مع تعليق الطلب وإعادة المحاولة ببيانات اصطناعية PASS.
- **الحالة:** PARTIAL — سبب التعليق على الموقع الحي غير مثبت، دون نشر.

## [2026-12-16] — R12.8 PARTIAL
- **تم:** عقود مشغّل ذرية، فصل تراخيص ما بعد التجربة، ميزانية PostgreSQL اختيارية، حصر قرار Groq الاصطناعي زمنيًا.
- **التحقق:** 526 PASS محليًا، Chrome بهوية اصطناعية وaxe، Groq مباشر اصطناعي 5/5 منفصل، مسار OTP القديم FAIL.
- **مفتوح:** Gate Zero، مفاتيح API، الدفع، استكمال دورة المؤسسة، المعالجة والنشر والقبول. راجع `Audit/R12.8/FINAL-CLOSURE.md`.

## [2026-12-16] — D10 دمج المختبر
- **تم:** تنقل متجاوب ونشاط من السجل وتنسيق المنتجات والحساب والموافقة. اختبار اختياري D10_VISUAL=1 في google-direct-auth.
- **التحقق:** build/typecheck PASS، Chrome + PG18 بهوية اصطناعية PASS، 126 قياس عرض و28 Axe بلا مخالفات، الاستدلال مغلق.
- **الحالة:** PARTIAL — المطابقة الكاملة والتفاعلات والتدقيق المتصل مفتوحة. راجع Audit/R12.6-D10/FINAL-CLOSURE.md.


## [2026-12-16] — D08 الحساب والإعدادات
- **تم:** مرجع تفاعلي محلي دون Juice، يفصل النشاط عن رصيد الاستدلال غير المتاح في الملخص.
- **التحقق:** Chrome 320–1440 PASS ببيانات افتراضية.
- **الحالة:** DONE للتصميم فقط دون دمج أو تعديل Neon Auth.
- **ملفات:** `Design/R12.6-D08/README.md`.

## [2026-12-16] — D07 Kernel
- **تم:** مرجع Juice تفاعلي واحد للمنتجات الخمسة، يفصل المخطط عن التشغيل. activity لا يعيد مرجع ربط.
- **التحقق:** Chrome محلي 320–1440 وdesign:check PASS.
- **الحالة:** DONE للتصميم فقط، دون جلسة حية أو دمج.
- **ملفات:** `Design/R12.6-D07/README.md`.

## [2026-12-16] — تنظيف تصدير Juice وحماية الدفع
- **تم:** إزالة 3 مواضع لمفتاح Stripe شكلي من `Design/R12.6-D02/juice.html` واستبدالها بـ`DEMO_REDACTED_`، وإضافة حارس `scripts/tryjuice-guard.mjs` وخطافات `.githooks` وتوثيق التصدير الآمن؛ إعادة كتابة الـ Commits المحلية غير المنشورة في Commit واحد نظيف فوق `origin/main` مع الحفاظ على D00–D06.
- **التحقق:** `design:check` PASS (130 ملفًا)، `test:tryjuice` 4/4 PASS، فحص المدى غير المنشور PASS، فحص Playwright للعرض والمقاسات PASS دون فرق بصري في الحالة الافتراضية.
- **الحالة:** DONE محليًا — بانتظار موافقة المالك على `git push`.
- **ملفات:** `Design/R12.6-D02/juice.html`، `scripts/tryjuice-guard.mjs`، `Design/TRYJUICE-SAFE-EXPORT.md`.

## [2026-12-16] — R12.6-D04 مرجع بوابة القرار البشري
- **تم:** مرجع تصميم واحد لـHuman Gate من توليد Juice واحد ثم إعادة بناء على D00 والعقد الفعلي: طبقات B1–B4، ست حالات، الرموز الستة للمنع، اعتماد/رفض متساويان + حوار تأكيد، وصفوف «غير مدعوم» للتصعيد والإرجاع.
- **التحقق:** `node Design/R12.6-D04/verify.cjs` PASS — 92 رمز D00، تباين AA على أربعة عروض، مسار القرار، الحالات الثماني، 320–1440، تركيز الدرج والحوار؛ اللقطات من التشغيل نفسه.
- **الحالة:** DONE للمعاينة المحلية؛ لا جلسة حية ولا خادم ولا قارئ شاشة. أربع قيم لون تجاوزت D00 لأجل AA وموثقة كفرق.
- **ملفات:** `Design/R12.6-D04/index.html`، `verify.cjs`، `README.md`.
## [2026-12-16] — R12.6 حصة الاستدلال وقبول محلي
- **تم:** حصة محاولات استدلال/منتج ذرية قبل نداء المزود عبر Ledger وقفل المستأجر؛ fail-closed إنتاجيًا بلا `AIGAS_TRIAL_INFERENCE_LIMIT`؛ لا ترحيل.
- **التحقق:** build/typecheck PASS، 39 استدلال/سياسة/حصة + 25 تجربة + 4 DB (PG18) PASS، Chrome محلي كامل للمنتجات الخمسة PASS بعد التغيير.
- **الحالة:** PARTIAL — NO-GO؛ لا GPU/مسار خاص/اعتماد معالجة/نشر. ميزانية الرموز لكل اشتراك مفتوحة.
- **ملفات:** `Audit/R12.6/TRIAL-ENTITLEMENTS.json`، `Audit/R12.6/MODEL-RECEIPTS/browser-pass.json`.
## [2026-12-16] — R12.5.3 نقل النطاقين
- **تم:** ربط النطاقين بخدمة Node بعد موافقة المالك، مع إبقاء Static للتراجع.
- **التحقق:** 96 GET PASS، بدء Google 200 ثم Google 200، الحساب الحقيقي معلّق. Audit/R12.5.3/CUTOVER-VERIFIED.json
## [2026-12-16] — R12.5.3
- **تم:** نشر dep-dcgs4hec6qcc73ft45lg بعد ضبط extended بتفويض صريح. لم يتغير DNS.
- **التحقق:** PG18 987 PASS و7 SKIP، نجح 5 منها منفصلة. Node origin PASS. النطاق العام 7/7 مختبر 404.
- **الحالة:** PARTIAL — Render domain mapping وTLS ودخول Google الحقيقي معلقة. Audit/R12.5.3/
## [2026-12-16] — Cloudflare API MCP
- **تم:** إضافة `cloudflare-api` remote MCP إلى `~/.config/opencode/opencode.json` على `https://mcp.cloudflare.com/mcp` (OAuth افتراضي Code Mode: search/execute/docs/whoami).
- **التحقق:** PASS — JSON صالح، و`opencode mcp list` يعرض الخادم بـ`needs authentication`.
- **الحالة:** PARTIAL — التفويض في المتصفح خطوة مستحقة على المستخدم (`/mcps` أو `opencode mcp auth cloudflare-api`)؛ لا push/deploy/تغيير cloudflare.
- **ملفات:** `~/.config/opencode/opencode.json` (نسخة احتياطية مؤرخة).
## [2026-12-15] — R12.5 تجهيز تفعيل الإنتاج
- **تم:** إغلاق D12 محليًا عبر override `css-what@8.1.0`؛ تقوية `/readyz/` لتشترط مخطط التجربة 0064–0065 وRLS/سياسات 0066؛ تجهيز تقارير وخطة/طلب اعتماد R12.5 من قراءة Render CLI/Neon MCP/dig/curl.
- **التحقق:** PASS محليًا — audit 0، build 75 صفحة، typecheck 0 أخطاء، 994 اختبارًا (965 PASS/0 FAIL/29 SKIP)، rehearsal PG18 76 جدولًا/0 RLS/16 سلبيًا، 7 مسارات محلية 200 وlegacy 301 وخطوط أمان كاملة.
- **الحالة:** BLOCKED خارجيًا — D8–D11 تحتاج تفويض المالك (commit/push، Neon staging/prod snapshot+ترحيل، Render Node إنتاجي، Cloudflare cutover، Google حقيقي)؛ score إنتاجي 0/100؛ لا push/deploy/DDL/DNS.
- **ملفات:** `src/server/kernel/db.mjs`, `package.json`, `Audit/R12.5/APPROVAL-REGISTER.md`.
- **مفتوح:** حِزم الاعتماد 1–5؛ الإنتاج ما زال static؛ staging 404؛ حقيقة Google الإنتاجي غير مثبتة.
## [2026-12-15] — R12.4 قبول مستقل
- **تم:** إصلاح استشارتي Human Gate وLedger، عرض Firewall وChat، تباين Kernel، عزل 26 قاعدة، ومعالجة رجوع CTA عند غياب مسار الدخول.
- **التحقق:** 988 PASS / 4 SKIP، استدلال محلي من الواجهات الخمس مع إيصالات وChrome بمصادقة اصطناعية، 7 live synthetic PASS، بناء وأنواع وروابط وCTA ثابت وNode PASS.
- **الحالة:** PARTIAL — الإنتاج 404، Google الحقيقي والرحلات المتكاملة غير مثبتة. `Audit/R12.4/`.
## [2026-12-15] — R12.3 إغلاق OAuth المحلي وتجهيز الإنتاج
- **تم:** إصلاح عقد 7 اختبارات (مسارات بريد/OTP متقاعدة 404) دون حذف؛ منع تكرار OAuth بالنقر المزدوج وقائمة سماح صارمة لهدف المزوّد وتوحيد زر Google؛ إصلاح إظهار متابعة Secure Chat؛ إعلان متغيرات الإنتاج في `render.yaml`.
- **التحقق:** PASS محليًا — typecheck/build 0، 962 PASS/0 FAIL/29 SKIP (991)، rehearsal PG18 76 جدولًا، E2E Chrome (5 منتجات + Ollama محلي `qwen3.5:4b` + متابعة) PASS؛ حيًا الإنتاج static 404 و`/lab/*` 200 قديمة؛ المرشح بلا Google flag؛ Neon production 31 جدولًا/بلا `aigas_runtime`.
- **الحالة:** LOCAL PASS محدود · STAGING BLOCKED · PRODUCTION NO-GO؛ لا push/deploy/DNS/DDL.
- **ملفات:** `src/shared/google-oauth-target.mjs`, `src/scripts/google-start.ts`, `Audit/R12.3/`.
- **مفتوح:** إجراءات المالك A–I في `Audit/R12.3/OWNER-ACTION-REGISTER.md` (commit/push، Neon production، Render Node، Cloudflare، Google حقيقي، مزوّد AI).
## [2026-12-15] — R12.2 رحلة Google المباشرة
- **تم:** زر CTA يبدأ Google OAuth عبر `startGoogleOAuth` دون صفحة دخول وسيطة؛ `/auth/sign-in/` يفحص الجلسة ثم يحوّل تلقائيًا؛ الحفاظ على allowlist وCSRF والكوكيز؛ الموافقة تُنشئ مساحة 48h والمنتجات الخمسة دون تصفير تجربة قائمة؛ إصلاح سباق redirect عند تسجيل الخروج من المختبر.
- **التحقق:** PASS محليًا — build/typecheck 0 أخطاء؛ focused 62/62؛ E2E متصفح Chrome على PG18: جديد/حالي/جلسة/جوال/سطح مكتب/إلغاء/فشل/انتهاء/منتج محدد/0 عدم 404؛ الحزمة 953 PASS و7 FAIL سابقة (عقد مسارات البريد القديمة 404/503) و29 SKIP.
- **الحالة:** PARTIAL — الإنتاج `brightai.live` ما زال يوجّه Static ويعيد 404/`s-maxage=300`؛ الربط بخدمة Node يحتاج تفويض المالك.
- **ملفات:** `src/pages/auth/sign-in.astro`, `src/scripts/google-start.ts`, `tests/google-direct-auth.e2e.mjs`.
- **مفتوح:** ربط النطاق بخدمة Node ونشر build المصرح به.
## [2026-12-15] — R12.1
- **تم:** فصل تصاريح Extended، معالجة جلسة غير موثقة واستعادة الحساب، تثبيت المقام وبوابة الإصدار.
- **التحقق:** build/typecheck PASS، 961 PASS و29 SKIP، PG18 isolated 22 PASS بعد إعادة فحص exploration، Ollama 6 PASS بعد مهلات.
- **الحالة:** PARTIAL — تعذّر قبول المتصفح الكامل، لا نشر أو تغيير خارجي. Audit/R12.1/
## [2026-12-15] — R12.0 نشر فرعي حقيقي
- **تم:** نشر `b17c3753` على `brightai-r51-audit` عبر Render API؛ `AIGAS_RELEASE_SHA` كامل؛ `AIGAS_TRIAL_OPERATIONS=extended` على المرشح فقط؛ إثبات كتابة Risk وفتح حصة التجربة.
- **التحقق:** PASS — 87.72/100 (51/56)، I7 وX4 يعملان حيًا، private-surface 4/4، preflight 10/10.
- **الحالة:** PARTIAL — الإنتاج ما زال ثابتًا؛ Firewall بلا سياسة؛ Human Gate يحتاج سياسة منشورة؛ Ledger فارغ؛ Chat بلا مزود.
- **مفتوح:** ربط `brightai.live` بخدمة Node (قرار مالك)، نشر سياسة OWNER، اعتماد مزود النموذج.
## [2026-12-15] — R12.0 قبول آلي وإصلاحان
- **تم:** قبول آلي من HTTP فعلي (`scripts/r12-acceptance.mjs`)؛ إصلاح traversal مُرمَّز كان يصنّف سطحًا خاصًا كعام؛ إغلاق آمن `SIGTERM`؛ preflight نشر 10/10؛ حزمة `Audit/R12.0/` مولّدة من المصفوفات.
- **التحقق:** PASS — production 13.46 · candidate 79.78 · local 31.33؛ build 75 صفحة؛ private-surface 4/4؛ preflight 10/10 + drain نظيف.
- **الحالة:** PARTIAL — القطع والنشر يحتاجان صلاحية/تفويض؛ التجربة للقراءة فقط.
- **ملفات:** `scripts/server.mjs`, `scripts/r12-acceptance.mjs`, `Audit/R12.0/23-FINAL-SCORECARD.json`.
- **مفتوح:** B1 ربط النطاق، B2 Render API، B3 نشر HEAD، B4 منح تشغيل للتجربة، B5 مزود النموذج.
## [2026-12-15] — R11.1 استعادة المختبر
- **تم:** إثبات أن 0/7 و0/9 سببهما خدمة الاستضافة الثابتة على النطاق لا الكود؛ إصلاح D1 (404 الخاصة بلا سياسة كاش/فهرسة في `scripts/server.mjs`) وD2 (`Cloudflare-CDN-Cache-Control` ناقص في حارس الحساب).
- **التحقق:** PASS — Candidate 19/19 و22/49 (28%)، Local 95/95 و21/49، Production 1/19 و1/49 (2.5%)؛ build وtypecheck 0 خطأ، اختبار انحدار جديد 3/3، حزمة 41/41، متصفح ضيف 18/18.
- **الحالة:** PARTIAL — المنتجات وKernel والجلسة BLOCKED، والربط/التحويلات على السطح الثابت خارج التفويض.
- **ملفات:** `scripts/server.mjs`, `src/middleware.ts`, `Audit/R11.1/REPORT.md`.
- **مفتوح:** ربط النطاق بخدمة Node ونشر D1/D2، تحويلات السطح الثابت عبر Render، وفرع Neon معزول لحساب اختبار.

## [2026-12-15] — R10.4
- **تم:** ربط بيانات SSR بالمولد، توحيد التحويلات وحماية الفهرسة والكاش.
- **التحقق:** build/typecheck PASS، 85 اختبارًا و22 فحص Chrome، 75 رابط اكتشاف. `Audit/R10.4/`.
- **الحالة:** PARTIAL — 404 حي، التشغيل بحساب وقاعدة فعلية غير مختبر، دون ترحيل أو نشر.

## [2026-12-11] — R10.7 استحقاقات مؤسسية + تحقق محلي كامل
- **تم:** `access.mjs` + `withTrial` يدعمان عضوية مؤسسية وترخيصًا نشطًا (لا يُفرض انتهاء 48h على مدفوع)، و`MEMBER→ANALYST` بدل `ADMIN`، ومنع تجربة موازية لعضو مؤسسة، وحراسة `/app/profile|settings/` على الخادم.
- **التحقق:** PASS محليًا — build 68/typecheck 0، حزمة 938/1/29 (الفشل `ci-workflow-contract` سابق)، استحقاقات 8/8، DB 13/14 (فشل `risk-engine-db` سابق)، inference 6/6، 9/9 مسارًا خاصًا 302، e2e متصفح PARTIAL لعيوب harness.
- **الحالة:** CONDITIONAL ACCEPTANCE محليًا؛ staging BLOCKED (بناء `72050901` من 2026-12-02 وportal DISABLED، ومخطط 0063)؛ production NO-GO (static، `/app/lab/` 404، 31 جدولًا).
- **ملفات:** `src/server/trial/access.mjs`, `src/server/trial/service.mjs`, `Audit/R10.7/R10.7-FINAL-CLOSURE.md`.
- **مفتوح:** موافقات A–E: نشر staging + تحديث `AIGAS_RELEASE_SHA`، تطبيق 0064–0066 بعد snapshot، Google OAuth حقيقي، قرار مخطط الإنتاج، قرار واجهات المؤسسة المفقودة.

## [2026-12-11] — R10.6 تطبيق AIGAS موحّد بمصادقة أولًا
- **تم:** حراسة `/app/lab/*` على الخادم 7/7 إلى sign-in مع allowlist `returnTo`، وحذف الطبقة العامة والتجربة الموازية، وشل موحّد + دورة حياة داخل التطبيق.
- **التحقق:** PASS محليًا — build 68، typecheck 0، 109 اختبارًا مختارًا، 287 API، 25 تجربة؛ HTTP 7/7 302 لغير المصادق و200 بجلسة اختبار. DB/OAuth/48h/staging/production NOT RUN.
- **الحالة:** PARTIAL — تكامل قاعدة البيانات staging غير متحقق؛ لا push/deploy/DDL.
- **ملفات:** `src/middleware.ts`, `src/features/governance-lab/app/LabApp.astro`, `Audit/R10.6/R10.6-FINAL-CLOSURE.md`.
## [2026-12-11] — R10.1 إغلاق فجوة RLS وإثبات OAuth/inference
- **تم:** `0066` يفعّل RLS على جدولي التجربة وثابت rehearsal يمنع أي جدول `aigas_*` بلا RLS؛ `DELTA_ORDER` حتى 0066.
- **تم:** إثبات inference محكوم محليًا 6/6 على `qwen3.5:4b`، وسلسلة Google OAuth حتى شاشة الموافقة مع رفض CSRF/state.
- **التحقق:** PASS — rehearsal 76 جدولًا/0 RLS ناقص/16 سلبي، build 68، حزمة 965/1/28 (الفشل `ci-workflow-contract` 401 فقط).
- **الحالة:** BLOCKED — production Static؛ المرشح محجوب بـ`AIGAS_RELEASE_SHA` قديم؛ staging عند 0062؛ لا نشر/DNS/DDL.
- **ملفات:** `Audit/R10.1/FINAL-CLOSURE-REPORT.md`, `migrations/0066_aigas_abuse_table_rls.sql`, `Audit/R10.1/evidence/google-oauth-chain-2026-12-11.json`.
- **مفتوح:** موافقتا A/B (Render env + ترقية staging إلى 0066) ثم cutover منفصل.

## [2026-12-11] — R10.1 مرشح Node وNeon staging
- **تم:** حفظ `/readyz/`؛ لا نشر جديد؛ current-live smoke 8/8 وlocal health 12/12. `69e872…` آخر SHA لتطبيق المصدر؛ main تقدم بملفات تدقيق فقط.
- **التحقق:** BLOCKED — staging يفتقد أعمدة `0064/0065` و`resumeOrder` يرفض ledger غير المتصل؛ تشغيل Ollama رفض ربط المنفذ (`EPERM`).
- **الحالة:** BLOCKED — لا تغيير env، نشر، DDL، inference، production، DNS، أو Cloudflare.
- **ملفات:** `Audit/R10.1/evidence/neon-staging-schema-gap-2026-12-11.json`.
- **مفتوح:** اعتماد خطة ترحيل staging فقط، مع الحفاظ على receipts الحالية.

## [2026-12-10] — MCP عالمي HorizonX
- **تم:** `horizonx` في `~/.config/opencode/opencode.json` كـ`remote` على `https://horizonx.so/api/mcp` بـ`oauth: {}` (نسخة احتياطية قبل التعديل).
- **التحقق:** PASS — JSON صالح، و`opencode mcp list` يعرضه `needs authentication`؛ مصرف OAuth: `https://horizonx.so` (DCR + PKCE S256).
- **الحالة:** PARTIAL — ينقص تسجيل دخول المستخدم (`opencode mcp auth horizonx`) وإعادة تشغيل الجلسة لتحميل أدواته.

## [2026-12-10] — R8.10 إغلاق تدقيق مستقل جزئي
- **تم:** إضافة `0065` إلى `DELTA_ORDER` بعد اكتشاف فجوة بين fresh وdelta؛ تحديث اختبارات stale وتأكيد استثناء demo التحليلي دون تخفيف CSP.
- **التحقق:** PASS — focused 61/61، trial unit وbuild؛ BLOCKED — sweep كامل بسبب localhost EPERM؛ typecheck 243 خطأ بأداة غير مثبتة؛ sign-off file تغيّر أثناء المهمة وغير معتمد.
- **الحالة:** BLOCKED — OWNER ACTION REQUIRED؛ 29/100، لا قبول محلي ولا جاهزية إنتاج.
- **ملفات:** `Audit/R8.10/FINAL-CLOSURE-REPORT.md`, `Audit/R8.10/OWNER-ACTION-REGISTER.md`.

## [2026-12-09] — R8.3 Human Gate داخل مختبر الحوكمة
- **تم:** وحدة مستقلة بأربعة ملفات تحل محل منطق Human Gate المشترك في `trial-workspace.ts`؛ قرار خادمي ذري (`FOR UPDATE` ثم `UPDATE … WHERE status='PENDING'` مع فحص المهلة والربط وفصل المهام) وقواعد نقية في `approval-authority.mjs`.
- **تم:** `0065` يضيف وصف الطلب ومهلته؛ `POST …/approvals/{id}/advisory` استشاري فقط (`ADVISORY_ONLY`)؛ دليل firewall مربوط بـ`check_id`/`rule_version` في نفس حدث السجل.
- **التحقق:** PASS — وحدة 10/10، عقود 26/26، build 68 صفحة، E2E EXIT 0 (`r83_final_1796899458`، median 58ms/max 78ms)، axe 0، مقارنة بصرية 96.5/100.
- **الحالة:** DONE (PARTIAL: نجاح Ollama محجوب بسياسة معالجة `PENDING`؛ لا مراجع ثانٍ في مساحة أحادية المالك).
- **ملفات:** `src/server/trial/service.mjs`, `src/server/trial/approval-authority.mjs`, `Audit/R8.3/CLOSURE.md`.
- **مفتوح:** التغييرات غير مرحّلة، ولا push/deploy؛ وهذا الملف نفسه مقتطع نهاية السطر 36 منذ commit `b4b3658c` ولم يُعد بناؤه.
