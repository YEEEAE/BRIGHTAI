# R12.8.2-E — PRODUCT-EVOLUTION-CLOSURE

> التاريخ: 2026-12-18 | الفرع: `main` | HEAD: `99212d8bd7a4649a89ed00ac92c8010ad723e2d9` | شجرة العمل: معدّلة محليًا، بلا commit أو دفع أو نشر.
> القرار: **CONDITIONAL GO محدود النطاق** — لا يُعدّ Phase E مكتملًا بنسبة 95%؛ يُسمح بتسليم Phase F على العقود المتحققة فقط.

## 1. الملخص التنفيذي

نُفّذ شريحة هندسية قابلة للتحقق داخل البنية القائمة دون تغيير حدود السلطة الحتمية أو عزل المستأجرين أو نموذج Groq الواحد:

- **E-LG-01 — بحث الأدلة باللغة الطبيعية:** محلّل حتمي بقائمة سماح يحوّل الاستعلام العربي/الإنجليزي إلى مرشحات مسموحة، ثم SQL معاملات فقط (`modelUsed=false`). أُضيف API `POST /app/api/trial/workspace/ledger/search`، وعقود الطلب/الاستجابة/OpenAPI، وزر واجهة في سجل الأدلة.
- **ربط الأدوات المحكومة تشغيليًا:** أصبحت أدوات القراءة فقط (`firewall-findings`, `risk-assessment`, `approval-state`, `ledger-evidence`) تُنفّذ فعليًا داخل معاملة المستأجر قبل استدلال Firewall وRisk Engine وHuman Gate وLedger، إضافة إلى `workflow-state` في Kernel. الاختيار خادمي حتمي، والنتيجة تُقارن بالحالة الحتمية وترفض عند اختلافها (`TOOL_EVIDENCE_MISMATCH`)، ويُسجّل `tool_audits` في Ledger.
- **Kernel workflow-summary-v2:** أضيفت `recommendations` (1–5) كمخرج مطلوب ومنقول إلى `ai_output.recommendations`؛ لذلك يمر Kernel في تقييم الجودة الحتمي بدل فشله في `recommendation_usefulness`، وتُعرض التوصيات في العقد المنظم.
- **D-03 عزل الذاكرة:** صار السياق المحكوم يرفض fail-closed أي صف بلا مستأجر/مستخدم/دور/جلسة/ACL/موافقة/بصمة محتوى/انتهاء صالح، ويرفض تلوث الجلسة أو انتهاء الصلاحية أو السحب.
- **D-01 / D-02:** رُفع مستوى توثيق مصادر المعرفة (PDPL، مبادئ أخلاقيات SDAIA، NCA ECC) مع إبقاء الفصل بين المتحقق والجزئي والمعلق، وأُضيف تحقق من دعم الادعاءات للمواد/الأطر في `assertClaimSupport` مع بوابة سياق ترفض المصادر غير المتحققة.
- **إصلاحات قبول حقيقية:** أُصلح خطأ `created_at` (Date) في `rich-output` الذي كان يفشل عقد العرض لسجل الأدلة، وخطأ احتساب `tool_call_count` في `orchestration`، وتحديث fixtures الاختبارية، وأُضيف سيناريو القبول الواحد `AIGAS-AI-NATIVE-EVOLUTION-E2E-001`.

**التحقق النهائي:** `build` PASS، `typecheck` PASS (0 أخطاء)، وحدة 12/12 PASS، وسيناريو E2E شامل PASS محليًا باستخدام مزوّد Groq الحتمي المحلي (6 استدعاءات محاكاة للنموذج `openai/gpt-oss-120b`)؛ **التحقق الحي من Groq: NOT RUN**. سجل الأدلة المدعوم بأدلة: `Audit/R12.8.2-E/evidence/ai-native-evolution-e2e.json`.

## 2. حالة المشروع قبل التنفيذ

- HEAD `99212d8bd...` هو نفسه آخر مرجع مستقل لـ Phase D، وشجرة العمل كانت نظيفة عند بداية الجلسة.
- Phase D (تاريخيًا): 30 تعليمة نشطة، 24 مؤجلة، 7 عمليات ذكاء، 23 مصدر معرفة، 24 مقطعًا، 7 أدوات قراءة فقط، 6 فئات ذاكرة، 13 بُعد تقييم. لم تُعدّ هذه القيم قدرات تشغيلية دون فحص.
- Phase D acceptance كان `NOT RUN`، والتحقق الحي من Groq `NOT RUN`؛ بقي هذا التصنيف التاريخي محفوظًا.
- الفحص الحالي: 30 تعليمة نشطة/24 مؤجلة، 54 إجمالًا، 7 عمليات، 23 مصدرًا/27 مقطعًا، 14 مصدرًا متحققًا (3 سلطة تنظيمية متحققة، 10 إرشادات متحققة، 1 داخلي متحقق)، 1 جزئي، 8 معلقة، 6 مصادر بترخيص مقيّد، وتقييم حتمي 13 بُعدًا بلا حَكَم LLM.

## 3. المهارات والأدوات المستخدمة فعليًا

- Skills: `engineering-skill-router`, `bright-ai-aigas` (أُعيد استدعاؤهما في بداية الجلسة)، ومهارات الهندسة/الحوكمة/الاسترجاع المحكوم/الذاكرة/الأمان/التحقق المعتمدة في السياق السابق.
- MCP/الأدوات: Context7 (`resolve_library_id` لـ Zod وGroq TypeScript)، بحث ويب للوثائق الرسمية (NCA/NIST/OWASP/PDPL)، أدوات الملفات والطرفية، PostgreSQL 18.6 محلي قابل للتخلص، وNode.js 22.23.5. لم تُستخدم أدوات كتابة خارجية.
- لم تُستخدم GitHub MCP للدفع أو الكتابة؛ المستودع البعيد للقراءة فقط، ولا commit/دفع/نشر في هذه الجلسة.

## 4. اكتشاف القدرات الموجودة (Capability Discovery)

| المنتج | العملية القائمة | نقطة الدخول | الحالة الفعلية قبل التعديل |
|---|---|---|---|
| AI Firewall | فحص حتمي + شرح استشاري | `/app/api/trial/workspace/firewall-advisory`, واجهة Firewall | شرح عبر البوابة الموحدة + تقييم؛ الأداة غير مربوطة |
| Risk Engine | منهجية وتقييم حتمي + شرح/ضوابط | `/risk-advisory`, واجهة Risk | شرح + controls/treatment؛ الأداة غير مربوطة |
| Human Gate | حالة طلب وقرار بشري + توصية | `/approvals/[id]/advisory`, واجهة Gate | توصية + اعتبارات؛ لا طلب معلومات (C-04) |
| Ledger | سلسلة hash + شرح فئة | `/ledger/advisory`, `mountLedger` | شرح فئة فقط؛ لا بحث لغوي طبيعي |
| Secure Chat | محادثة محكومة اصطناعية | `/secure-chat`, واجهة full trial | إكمال محاكى عبر المزوّد؛ لا أدوات ديناميكية/مستندات |
| Kernel | ملخص مسار عمل | `/workflows/[id]/summary` + `/app/lab/kernel` | سياق مشترك + `workflow-state` + cache؛ لا توصيات مطلوبة |

## 5. ما تم تنفيذه

### 5.1 E-LG-01 — البحث الحتمي في الأدلة

- ملف جديد: `src/server/ai/evidence-query.mjs` — `EVIDENCE_QUERY_VERSION = aigas-evidence-query-v1`، مرشحات: منتجات، أنواع أحداث، قرارات، `workflowId`, `referenceId`, `correlationId`, نطاق زمني ISO، حد أقصى 100. يرفض الاستعلام غير المفهوم بـ`EVIDENCE_QUERY_UNRECOGNIZED` ولا يسمح بأي SQL حر.
- `src/server/trial/service.mjs`: `searchLedger` ضمن `withTrial(... product:'ledger')`؛ SQL معاملات يبدأ بـ`tenant_id = $1`؛ لا إدراج للنص الخام في SQL؛ `search.modelUsed=false`، `search.parser=DETERMINISTIC_ALLOWLIST`، `sql.parameterized=true`.
- API/عقود: `src/server/api/routes.mjs`، `request-schemas.mjs`، `response-schemas.mjs`، `docs/openapi/trial-workspace.json`، ومسار `[...resource].ts`.
- واجهة: `Chain.astro` + `controller.ts` — زر «بحث في السجل»، حالة نتيجة/خطأ، `Enter`، وتحديث النتائج من الخادم مع إبقاء التصفية المحلية.

### 5.2 D-07 — ربط الأدوات المحكومة (5 عمليات)

`src/server/ai/tool-planning.mjs` يعرّف خطة أدوات حتمية لكل عملية:

| العملية | الأداة | التحقق |
|---|---|---|
| `firewall/trial-explanation` | `firewall-findings` | تطابق action/rule مع الفحص |
| `risk-engine/trial-explanation` | `risk-assessment` | تطابق score/risk level |
| `human-gate/trial-advisory` | `approval-state` | تطابق status |
| `ledger/trial-explanation` | `ledger-evidence` | تطابق hash/sequence |
| `kernel/workflow-summary` | `workflow-state` | الحالة الحتمية عبر المحرك |

- التنفيذ داخل `withTrial` وبصلاحية الدور؛ `modelSelectable=false` و`SERVER_DETERMINISTIC`؛ لا loops ولا أدوات كتابة.
- التسجيل: `tool_audits` و`tool_policy` في أحداث `*.advisory.completed` و`kernel.workflow_summary.completed`، مع `tool_call_count=1`.

### 5.3 Kernel `workflow-summary-v2`

- `src/server/ai/local-intelligence.mjs`: إلزام `recommendations` (1–5، كل عنصر 4–320 حرفًا) مع `summary`.
- `src/server/ai/output-contract.mjs`: نقل recommendations إلى `ai_output.recommendations`.
- `src/server/governance/synthetic-scenarios.mjs`: تحديث تعليمات السيناريو لطلب المخرجين.
- `tests/helpers/fake-groq-*.mjs`: تحديث المخرجات المحلية؛ سيناريو التقييم أصبح `recommendation_usefulness` PASS.

### 5.4 D-03 — إغلاق عزل الذاكرة

- `src/server/ai/governed-memory.mjs`: شرط إلزامي `tenant_id`, `id`, `memory_key`, `version`, `content_digest` (SHA-256 64 hex), `consent=true` عند الحاجة، `expires_at` صالح وغير منتهٍ، `scope`, `source`, `user_id`, `actor_role`, `acl_roles`، ومطابقة `session_id`/`run_id`؛ غياب أي حقل مطلوب = استبعاد fail-closed.
- `buildGovernedMemoryContext` يطلب `MEMORY_SESSION_SCOPE_REQUIRED` لذاكرة المحادثة و`MEMORY_RUN_SCOPE_REQUIRED` لذاكرة مسار العمل، ويُعيد `authoritative:false` دائمًا.
- اختبارات الوحدة والـE2E تحرس: صف مستأجر آخر، جلسة أخرى، بلا موافقة، منتهية، مسحوبة، وحقول ناقصة.

### 5.5 D-01/D-02 — ثقة المعرفة والادعاءات

- `knowledge-sources.mjs`: تحديث حقوق/نسخ/روابط SDAIA PDPL، مبادئ أخلاقيات SDAIA (إصدار مايو 2025)، NCA ECC 2:2024، مع إبقاء NDMO/DGA كـ`OFFICIAL_PORTAL_REACHED`/`PENDING_VERIFICATION` حيث لم يُتحقق النص الكامل؛ لا استنساخ لنصوص محمية ولا ادعاءات امتثال.
- `governed-retrieval.mjs`: `assertClaimSupport` يستخرج أرقام المواد (المادة/Article) ومعرّفات الأطر (`LLMxx`, `ASIxx`, `ISO/IEC xxxx`) ويتحقق من وجودها في النص المسترجع؛ يرفض `KNOWLEDGE_CLAIM_UNSUPPORTED`.
- `context-engine.mjs`: رفض أي عنصر معرفة غير متحقق (`KNOWLEDGE_TRUST_REQUIRED`).
- `unified-intelligence.mjs`: تحقق مراجع المعرفة (الحد الأقصى 10، النمط، العضوية في المسترجع، حالة التحقق) ثم `assertClaimSupport` على كل النصوص المتداخلة.

### 5.6 إصلاحات عاجلة اكتُشفت أثناء التحقق

- `rich-output.mjs`: `chronoEvent.timestamp` يحوّل `created_at` القادم من pg (Date) إلى ISO string قبل التحقق من schemas — كان يسبب `INVALID_RICH_OUTPUT` عند شرح Ledger.
- `orchestration.mjs`: `toolCallCount` في observation يأخذ `effectiveMeta.toolCallCount` بدل `toolAudits.length` — كان يفشل تحقق Kernel عند وجود أداة مسجلة.
- تحديث assertions قديمة في `advanced-intelligence.e2e.mjs` لتطابق العقد الفعلي (`assessment.assessment.risk_level` و`state === 'VERIFIED'`) دون إضعاف الفحص.

## 6. مصفوفة النضج

المستويات: L0 غائب، L1 مسجّل/مفاهيمي، L2 خلفية منفذة، L3 واجهة موصولة، L4 حوكمة+أدلة+تشغيل محلي متحقق، L5 متحقق تشغيليًا.

| القدرة | المستوى الحالي | الدليل |
|---|---:|---|
| Firewall: فحص حتمي + شرح استشاري + أداة دليل | L4 | E2E محلي، `tool_audits`، 422 للاقتباس الملفق |
| Risk Engine: منهجية حتمية + شرح/ضوابط + أداة تقييم | L4 | E2E محلي، حماية القرار الحتمي |
| Human Gate: قرار بشري + توصية + أداة حالة | L4 | E2E محلي، الحالة تبقى PENDING |
| Ledger: سلسلة hash + شرح + بحث NL جديد + أداة حدث | L4 | E2E محلي، `ledger/search` معزول بالمستأجر |
| Secure Chat: إكمال اصطناعي محكوم | L4 | E2E محلي، 6 استدعاءات، فحص مخرجات |
| Kernel: ملخص + سياق مشترك + أداة + توصيات | L4 | E2E محلي، `workflow-summary-v2`، cache |
| E-FW-01..05 (بقية تطور Firewall) | L1/L2 | تعليمات مؤجلة، لا عمليات تشغيلية |
| E-RE-01/03/04/06 (تطور Risk الإضافي) | L1/L2 | غير منفذة |
| E-HG-03/04/05/07 (قرار/أثر/طلب معلومات) | L1/L2 | غير منفذة؛ C-04/F-14 مفتوح |
| E-LG-03..06 (إعادة بناء/ارتباط/فجوات/تقارير) | L1/L2 | غير منفذة |
| E-SC-02/03/06/07 (مستندات/أدوات ديناميكية/وكلاء) | L1/L2 | غير منفذة |
| E-KR-03/04/05 الممتدة | L2/L4 جزئي | ملخص/توصيات فقط |

**تغطية معرفات القدرات المطلوبة (36 معرفًا):** 1 منفذ بالكامل (E-LG-01)، 15 مغطى جزئيًا، 20 غير منفذ. لا أدّعي نسبة موزونة 95%؛ الطريقة المعلنة هنا هي جرد صريح للحالات، والتفصيل في `PRODUCT-EVOLUTION-ACCEPTANCE.json`. هذا يفسر قرار CONDITIONAL GO.

## 7. إغلاق الملاحظات الموروثة

| المعرف | الحالة | ملاحظة |
|---|---|---|
| D-01 | PARTIAL | 14 متحقق/3 موثوقة تنظيميًا/1 جزئي/8 معلق؛ التحقق النصي الكامل للمصادر المعلقة يحتاج مصدرًا رسميًا/مراجعة بشرية. |
| D-02 | PASS محلي | سياق يرفض غير المتحقق؛ citations تتحقق من المصدر والادعاء؛ اختبار `fabricate` PASS. |
| D-03 | PASS محلي | حدود tenant/user/session/role/ACL/consent/expiry/revocation fail-closed. |
| D-04 / C-01 | HISTORICAL + PASS محلي | Phase D يبقى `NOT RUN` تاريخيًا؛ سيناريو Phase E أعاد تشغيل الرحلة الموروثة محليًا بنجاح. |
| D-05 / C-02 | NOT RUN | لا استدعاء Groq حي؛ المزوّد المحلي الحتمي هو المستخدم في القبول. |
| D-06 | PARTIAL | 23 مصدرًا/27 مقطعًا؛ العمق المعرفي قابل للتوسعة و8 مصادر معلقة. |
| D-07 | PASS محلي جزئي | 5 عمليات موصولة بأدوات؛ `knowledge-search` و`workspace-metadata` مسجلان وغير موصولين بعملية منتج. |
| D-08 | NOT IMPLEMENTED | لا اختيار أدوات بالنموذج؛ الاختيار خادمي حتمي ومحدود (مقصود ضمن الميزانية). |
| D-09 / C-03 | محفوظ | المعالجة الخارجية تبقى اصطناعية فقط؛ لا تجاوز عبر التلخيص/الذاكرة/الأدوات. |
| D-10 | PASS محلي | build/typecheck/unit/E2E على الحالة النهائية؛ لا يعني Production Ready. |
| C-04 / F-14 | مفتوح | E-HG-07 طلب المعلومات لم يُنفذ؛ يحتاج عقد حالات وترحيل. |
| C-05 | محفوظ | مسار `hasSeededSyntheticProvenance` القديم لم يُوسّع؛ يفضل تدقيقه لاحقًا. |
| C-06 | محفوظ | لا تغيير على الحصص التجارية أو الشراء. |
| C-07 | مُعالج في السيناريو الجديد | إنشاء مجلد الأدلة عند الطلب؛ أخطاء الكتابة ليست بوابة قبول. |
| B-03 / B-07 / B-08 / B-10 / B-11 | كما هي | تفويض المعالجة المتخصص، OAuth الإنتاج، الإقامة، والتعافي خارج نطاق هذه الشريحة. |

## 8. الأدوات والذكاء التشغيلي

- السجل المركزي: 7 أدوات، جميعها `readOnly=true`، بلا كتابة؛ القدرات الممنوعة: SQL/Shell/Filesystem/HTTP إداري/أسرار/كتابة قاعدة.
- العمليات الموصلة: Firewall، Risk Engine، Human Gate، Ledger، Kernel (5).
- الأدوات غير الموصلة: `knowledge-search` (مسترجعة عبر طبقة المعرفة لا كأداة منتج)، `workspace-metadata`.
- لا أدوات ديناميكية يختارها النموذج، ولا loops؛ أي توسعة مستقبلية يجب أن تمر بـ`maxToolCallsPerRequest` والتفويض.

## 9. المعرفة والاسترجاع

- 23 مصدرًا، 27 مقطعًا، `fullTextIncluded=false`.
- توزيع الثقة: `VERIFIED_AUTHORITATIVE` 3، `VERIFIED_GUIDANCE` 10، `VERIFIED_INTERNAL` 1، `PARTIAL_REFERENCE` 1، `PENDING_METADATA` 8.
- الاسترجاع حتمي (BM25/trigram/تطبيع عربي/معرّفات/مرشحات) دون نماذج تضمين أو rerank.
- لا يعني وجود مرجع أن الادعاء مدعوم؛ `assertClaimSupport` يفرض ذلك، ويرفض ادعاء «المادة 99» غير الموجودة.

## 10. الذاكرة والاستخدام

- خمس/ست فئات ذاكرة موروثة كما هي؛ الفئات المحفوظة لا تُدخل إلا بموافقة ونطاق جلسة/تشغيل.
- الملخصات الناتجة عن النموذج `authoritative:false` ولا تُعد دليلًا.
- لا تخزين لأسرار أو استدلال مخفي؛ `sanitizeGovernedMemory` يعادِل حقن التعليمات.

## 11. الواجهات

- تم ربط البحث الجديد في سجل أدلة التجربة (زر، Enter، حالة، استرجاع).
- عمليات Firewall/Risk/Human/Ledger/Kernel لديها بالفعل أزرار/نتائج من Phase A.1/D؛ لم تُضف لوحات دردشة عامة.
- لا تعديل على التصميم العام أو صفحات المنتجات الأخرى.

## 12. الأمان والحدود الحتمية

- القرارات الحتمية لم تُغيّر: Firewall action/rule، Risk score/level، Approval status PENDING، Ledger hash chain VERIFIED، Kernel state WAITING_FOR_APPROVAL.
- RLS و`aigas_runtime` وwithTrial والعزل بين المستأجرين لم تُضعف؛ اختبار E2E رفض طلبات مستأجر آخر وأرجع 0 نتائج بحث لغير المصرح.
- لا كتابة في production ولا migrations ولا DNS ولا OAuth؛ لا أسرار في التقارير؛ لا دفع/commit.

## 13. FinOps والاستدلال

- 6 استدعاءات نموذج محلية محاكاة في السيناريو الشامل؛ نموذج واحد `openai/gpt-oss-120b`؛ لا نموذج إضافي ولا fallback صامت.
- لا استدعاء حي لـGroq (NOT RUN)؛ لا ادعاء لاستهلاك فعلي أو تكلفة مزوّد.
- لا تغيير على الحصص التجارية أو حدود الاستدلال.

## 14. التحقق النهائي

| الفحص | النتيجة | الدليل |
|---|---|---|
| `npm run build` | PASS | نهاية البناء 0 أخطاء |
| `npm run typecheck` | PASS | 288 ملفًا، 0 errors، 13 hints |
| `node --test tests/r1282d-intelligence.test.mjs tests/trial-openapi.test.mjs` | PASS 12/12 | يشمل الوثائق الجديدة |
| `node tests/ai-native-evolution.e2e.mjs` | PASS محلي | 6 استدعاءات deterministic provider؛ 5 عمليات أدوات؛ Ledger search معزول |
| `git diff --check` | PASS | لا أخطاء مسافات |
| Live Groq | NOT RUN | بانتظار تفويض/تحقق حي |

ملفات الأدلة:
- `Audit/R12.8.2-E/evidence/ai-native-evolution-e2e.json`

## 15. القدرات غير المتحققة تشغيليًا والمتبقية

- **ميزات مطلوبة غير منفذة:** E-FW-01..05 (بقية التطور الدلالي/السياسات/إعادة الصياغة/المحاكاة)، E-RE-01/03/04/06، E-HG-03/04/05/07، E-LG-03..06، E-SC-02/03/06/07، وامتدادات E-KR-03/04/05 غير المغطاة.
- **بلوكرات خارجية/حوكمية:** لا تفويض تحقق حي Groq؛ المصادر المعلقة (8) تحتاج تحققًا رسميًا؛ لا تفويض معالجة عملاء حقيقية؛ OAuth الإنتاج، الإقامة، التعافي، وتفويض المعالجة المتخصصة كما هي.
- **غير متحقق:** أي مخرج من نموذج حي؛ واجهات إضافية لغير Ledger؛ تعدد الأدوات بالنموذج؛ أداء/حمل إنتاجي.

## 16. قرارات تحتاج اعتماد المالك

1. اعتماد نطاق Phase E المحدود أو تمديد الجلسة لتنفيذ بقية E-FW/E-RE/E-HG/E-SC.
2. تفويض تحقق Groq حي لسيناريو القبول (استدعاءات محدودة).
3. قرار E-HG-07 (طلب معلومات) وتحديث عقد الحالات/الترحيل.
4. تفويض أي commit/دفع لاحقًا؛ غير مصرح حاليًا.
5. اعتماد تحديثات المعرفة المتبقية ومراجعة المصادر المعلقة.

## 17. تسليم R12.8.2-F — Generative UI

العقود الصالحة للاستهلاك:
- `local-intelligence.mjs` / `output-contract.mjs`: مخرجات Firewall، Risk، Human Gate، Ledger، Secure Chat، Kernel؛ كلها `authority=ADVISORY_ONLY` مع `decision_effect=NONE` وحدود معلنة.
- `rich-output.mjs`: كتل منظمة آمنة (مثل الملخصات والتنبيهات والتفاصيل)؛ لا HTML/JS/CSS من النموذج.
- القيم الحتمية: action/rule، score/risk level، approval status، ledger hash/sequence، workflow state/revision، usage metadata.
- المراجع: `evidence_references` متحققة بـhash، `knowledge_references` متحققة من المسترجع.
- الاقتراحات: **لا يوجد عقد proposed_action منفذ في هذه الشريحة**؛ لا يجوز اختلاقه.

فرص Phase F (مشروطة بالبيانات المتحققة):
- Firewall: علاقات تهديد/مقارنة سياسات/خط زمني تحقيق (عند تنفيذ E-FW).
- Risk: مصفوفة مخاطر/مقارنة inherent-residual/تبعيات معالجة (عند تنفيذ E-RE).
- Human Gate: مقارنة قرارات/اكتمال أدلة/تبعيات موافقات (عند تنفيذ E-HG).
- Ledger: خط زمني للأدلة/ارتباطات/مؤشرات سلامة (الأساسيات متاحة، والربط الكامل يحتاج E-LG-03..06).
- Secure Chat: تقارير تفاعلية/توصيات منظمة/اقتباسات معرفة (العقود الحالية محدودة).
- Kernel: مسارات عمل/تبعيات حوكمة/معوقات تشغيلية (المصدر الحالي ملخص مسار فقط).

## 18. الدروس المستفادة

- `created_at` من PostgreSQL يأتي ككائن Date، لا string؛ أي عقد zod يحتاج تحويلًا صريحًا قبل `buildRichOutput`.
- `requestMeta.toolCallCount` يجب أن يُدمج في observation بدل استبداله بطول `toolAudits` وإلا تنكسر أدلة تشغيل الأدوات.
- سيناريوهات الاختبار القديمة قد تحمل أسماء حقول قديمة؛ التحقق من العقد الفعلي أهم من إرضاء assertion قديم.
- `tool-planning` يفسر لماذا يجب أن يكون اختيار الأداة خادميًا: يمنع تسرب النص الخام إلى SQL/التفويض.

## 19. القرار النهائي

**CONDITIONAL GO (نطاق محدود):** يُسلَّم الأساس الهندسي المتحقق إلى Phase F على القدرات الخمس الموصولة والبحث الحتمي وتقوية الذاكرة/المعرفة، مع الإقرار الصريح بأن Phase E غير مكتمل وأن بقية القدرات المطلوبة (20 معرفًا غير منفذ و15 جزئيًا) تحتاج دورة تنفيذ لاحقة. لا GO كامل ولا Production Ready.
