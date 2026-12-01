# T17 — مختبر الحوكمة وLive Governance وMagicPath وواجهات المنتجات

> التاريخ: 2026-12-01 · الفرع: `main` · HEAD عند التنفيذ: `8d3f4593bc5a625517bb5665adcf7ab36ecbb515`
> البيئة: macOS محلي، Node 22.23.5، Astro build محلي، Chrome عبر Playwright. لا نشر، لا commit، لا push، ولا كتابة إنتاج.

## 1) ما نُفّذ

1. **Live Governance على الـAPI الحقيقي**: `GET /app/api/agents/runs/[runId]` عبر `appFetch` (جلسة + مساحة عمل يعاد تفويضهما خادميًا). لا POST، لا step، لا resume، لا retry، ولا نداء مزوّد.
2. **حقول تشغيل حقيقية**: الوكيل/الإصدار/السياسة/الحالة، المزوّد والنموذج من `provider_attempts`، زمن التشغيل من الخادم وزمن المزوّد من `started_at→settled_at`، الرموز من `usage`، القرار والموافقة من `steps_detail`، وأدلة التسليم من `outbox`. كل ذلك مقروء من مخزن التشغيل نفسه، وليس من قيمة واجهة.
3. **`SKIPPED` صريح**: غياب محاولة مزوّد أو نموذج أو بوابة بشرية أو حدث outbox يُعرض `SKIPPED · سبب` ولا يُستكمل تقديرًا، ولا يُحوَّل إلى `COMPLETED`. اختبار يثبت أن تشغيلًا مكتملًا بلا تلمترية لا يعرض تنفيذًا مكتملًا.
4. **حالات خادم صريحة**: 400/401/403/404/429/5xx واستجابة لا تطابق العقد تُعرض برسالة محددة، مع `aria-invalid` وتركيز على الحقل عند خطأ المعرّف، و`aria-busy` أثناء الجلب، وإلغاء الطلب عند تغيير الإدخال أو الجلسة.
5. **إصلاح خطأ حقيقي**: مستمع النموذج العام في مختبر الحوكمة كان يلتقط نموذج Live Governance (بلا `data-action`) ويسجّل «عملية خارج نطاق المختبر»؛ صار يلتقط `form[data-action]` فقط.
6. **Workbench**: تبويبات `role=tab` مع `id`/`aria-controls`/`role=tabpanel`/`aria-labelledby`، roving tabindex، أسهم واعية بـRTL، وتسميات `aria-label` لنسخ/محاكاة/لوحات المخرجات.
7. **Product labs**: تركيز ناتج المحاكاة بعد التشغيل والإعادة (بدل ضياع الموقع للمستخدم بالكيبورد)، و`tabindex=-1` على الناتج. الفحص الآلي غطّى المنتجات الستة عند 390/1024/1920 مع تحقق تركيز ناتج kernel.
8. **CSS للكونسول**: أنماط الكتل المبنية وقت التشغيل عبر `:global(...)`؛ بدونها كانت `dt/dd` تفقد شبكتها (عيب ظهر وأُصلح أثناء التحقق).

## 2) الملفات المتغيرة

| الملف | التغيير |
|---|---|
| `src/scripts/governance-live.ts` | إعادة بناء كونسول القراءة: تحقق عقد، مجموعات هوية/استهلاك/قرار/موافقة/أدلة، SKIPPED، حالات الخطأ، Abort + generation، a11y |
| `src/pages/demo/governance.astro` | نموذج Live مع وصف/`aria-describedby`، حاوية نتيجة `aria-live`، CSS كونسول، وثائق SKIPPED |
| `src/scripts/governance-demo.ts` | قصر مستمع الإرسال على `form[data-action]` |
| `src/pages/demo/developer-workbench.astro` | ARIA tabs/panels، تسميات أزرار ولوحات |
| `src/scripts/developer-workbench.ts` | roving tabindex + تنقل أسهم RTL + Home/End |
| `src/pages/demo/[product].astro` | نقل التركيز إلى ناتج المحاكاة |
| `src/server/agents/runtime.mjs` | `steps_detail` و`provider_attempts` (provider/model/usage/latency) في قراءة التشغيل، بحقول مُدقّقة فقط |
| `src/server/api/response-schemas.mjs` | توسعة عقد استجابة GET run بحقول اختيارية (بدون مسار أو عملية جديدة) |
| `tests/governance-t17.e2e.mjs` | اختبار T17 |
| `Audit/t17-governance-magicpath-2026-12-01/**` | تقرير + قياسات + 62 لقطة |

المقامات دون تغيير: 71 مسارًا / 118 method / 90 عملية (لا route جديد).

## 3) التحقق وأوامر الاختبار

| الأمر | النتيجة |
|---|---|
| `npm run build` | exit 0 — 67 صفحة + server |
| `node --test tests/api-contract.test.mjs tests/api-contract-catalog.test.mjs tests/api-contract-coverage.test.mjs tests/api-contract-status.test.mjs` | 228 pass / 0 fail |
| `node --test --test-concurrency=1 tests/agent-contract-matrix.test.mjs tests/agent-durable-outbox.test.mjs tests/agent-integration-flow.test.mjs tests/agent-kernel-t08.test.mjs tests/agent-memory.test.mjs tests/agent-runtime.test.mjs tests/agent-t11-memory-handoff-outbox.test.mjs` | 75 pass / 0 fail |
| `node tests/governance-demo-browser.e2e.mjs` | PASS — لا تراجع في المختبر الأصلي |
| `node tests/governance-t17.e2e.mjs` | PASS — أدناه تفصيله |
| `git diff --check` | exit 0 |

`governance-t17.e2e.mjs` يثبت:
- 12 حالة × 5 عرض (390/768/1024/1440/1920): رسم، `scrollWidth <= innerWidth`، لقطة، بلا أي مضيف خارجي غير GA4 المورّث.
- Live: الحقول agent/model/latency/tokens/decision/approval/evidence من استجابة خادم اصطناعية مطابقة للعقد؛ ثم تشغيل بلا تلمترية → `SKIPPED` وليس `COMPLETED`؛ ثم 403/503/عقد مكسور → رسائل محددة والنتيجة مخفية.
- Axe على نتيجة Live الممتلئة وأثناء الأخطاء: صفر مخالفات؛ وصفر مخالفات للمنتجات الستة عند ثلاثة عروض (18 فحصًا)، مع تحقق نقل التركيز إلى ناتج kernel.
- Workbench: تفعيل تبويب بالأسهم في RTL، roving tabindex، `aria-controls`/`aria-labelledby`، فلترة/فراغ/تصفير.
- لا طلب خارجي من صفحات المختبر أو Workbench، ولا خطأ console غير شبكي (pageerror/console.error) في الحالات الملتقطة أو كونسول Live.

## 4) مطابقة 12 حالة (11 قسمًا + modal)

المرجع المثبّت: `smartly-home-5770` / revision `476546341477171201` (أثر النشر المحفوظ في `Audit/outhers/p12-magicpath-parity-2026-11-30/evidence/`). لم يُستخدم MagicPath MCP في هذه المهمة؛ لا حصة ولا نداء.

| # | الحالة | الحالة | المبرر/الفارق |
|---|---|---|---|
| 1 | Overview | MATCHED (بنية) | أرقام الجلسة الحقيقية (1 أصل/0 أحداث) بدل عدّادات منتجات المرجع |
| 2 | Kernel | MATCHED (shell) | مثال دور حتمي محلي؛ لا pipeline مؤسسي في المختبر العام |
| 3 | Firewall | MATCHED | خمس فيكستات ALLOW/WARN/REDACT/ESCALATE/BLOCK؛ `DENY`→`BLOCK` وفق العقد |
| 4 | Risk Engine | DEVIATION JUSTIFIED | 3×3 `draft-likelihood-impact-v1`؛ لا تحويل صامت من 5×5 غير المعتمدة |
| 5 | Human Gate | MATCHED | لا نسخ لعيب المرجع: الرفض لا يعرض APPROVED (اختبار يثبته) |
| 6 | Ledger | MATCHED (نطاق) | سلسلة محلية غير موقّعة؛ التحقق يثبت الاتساق فقط |
| 7 | Secure Chat | MATCHED (route) | محاكاة محلية صريحة؛ لا مزوّد ولا إرسال |
| 8 | Registry | MATCHED (جلسة) | جرد اصطناعي محدود؛ لا ادعاء مخزون مؤسسي |
| 9 | Policy packs | MATCHED | حزم عرض مرتبطة بنسخة الأصل؛ لا ادعاء ISO 42001 |
| 10 | Developer Workbench | MATCHED | 90 عملية من السجل؛ الأمثلة غير قابلة للتنفيذ |
| 11 | Trust center | MATCHED (shell) | النطاق والأدلة محدودة، والمحتوى ليس نسخة المرجع |
| 12 | Enterprise modal | MATCHED | فتح/Escape/إعادة تركيز بلا إرسال؛ fallback محلي عند تعذّر الاستقبال |

قياسات 1440×952: `aside` عرض 236 (x=1204)، `h1` 30px/800 — مطابقة للمرجع. اللقطات في `evidence/candidate/` (60 لقطة للـ12 حالة + لقطتا Live). لا ندّعي overlay بكسل: المرجع المحفوظ 1440 فقط، والبقية مقارنة بنيوية/قياسية.

## 5) قيود غير متحققة

- **Live على بيئة حقيقية**: لا وصول إلى قاعدة/مساحة عمل مصرّح بها في هذه المهمة؛ القراءة أُثبتت ضد خادم محلي ومسار مُحاكى مطابق للعقد فقط. target/staging **NOT VERIFIED**.
- **MagicPath MCP**: لم يُستخدم (المرجع من الأثر المثبّت نفسه)؛ لا حصة مستهلكة.
- **مراقبة**: صفحات المنتجات وTrust تحمّل GA4 المورّث وتضبط `ga-disable` على غير hosts الإنتاج؛ رُصد طلب `googletagmanager.com/td` إلى `127.0.0.1` من `/demo/secure-chat/` أثناء الفحص. **عيب قائم قبل T17** ولم يُعدّل هنا حفاظًا على عقد وسوم GA4 المغطى باختبارات SEO/GA4، ويُسجّل كمشكلة مفتوحة للمالك.
- لا ادعاء WCAG شامل أو Production Ready أو E2E على بيئة منشورة. `PASS ≠ RELEASED`.

## 6) خطة التراجع

1. `git checkout -- src/pages/demo src/scripts/governance-live.ts src/scripts/governance-demo.ts src/scripts/developer-workbench.ts src/server/agents/runtime.mjs src/server/api/response-schemas.mjs` (تفكيك واجهة/عقد القراءة دون مساس بالبيانات).
2. إبقاء Live Data معطّلًا: الحقول الجديدة اختيارية؛ خادم أقدم يعمل وتظهر الحقول `SKIPPED`. لا migration ولا كتابة.
3. حذف `tests/governance-t17.e2e.mjs` و`Audit/t17-governance-magicpath-2026-12-01/` عند الحاجة لإرجاع شجرة الأدلة.
4. لا rollback بيانات: المهمة قراءة فقط؛ لا صفوف جديدة ولا outbox ولا Ledger.

## 7) معرّفات الأدلة

- E71-16 (المرجع الحي، 11/11 تنقل + viewports) — أُعيد استخدام أثره المثبّت بدل نداء حي.
- E71-03 (حالة Live قبل التغيير) — سياق فقط.
- E71-20 (حدود المحتوى) — سياق فقط.
- T17-L1: 12×5 لقطة + قياسات (`evidence/PARITY-MEASUREMENTS.json`, `CANDIDATE-STATES.csv`).
- T17-L2: Live fields/SKIPPED/errors (`tests/governance-t17.e2e.mjs` PASS).
- T17-L3: Workbench ARIA/keyboard.
- T17-L4: axe للمنتجات الستة × 3 عروض = 18 فحصًا، صفر مخالفات.
- T17-L5: API 228/228 + agent 75/75 + build 67.
