# R12.8.2-D — Advanced Intelligence Engineering Closure

**Scenario:** `AIGAS-ADVANCED-INTELLIGENCE-E2E-001`  
**Repository baseline:** `33e3a6420cd605fd5a927b78752e6646c35506b2` (`main`) + working-tree changes محلية غير مدفوعة  
**Date:** 2026-12-18  
**Scope:** local source engineering only — لا push، لا deploy، لا تعديل إنتاج/Neon/Render/Cloudflare، ولا تفعيل مزوّد أو نموذج إضافي.  
**Decision:** **CONDITIONAL GO** محليًا لجودة المصدر القابلة للتدقيق — قبول نهائي `NOT RUN` بتوجيه المالك «تخطى all test» — **NO-GO** للإنتاج/الإطلاق.

---

## 1. المعمارية المكتشفة (Existing Architecture)

- **تعليمات:** `src/server/ai/prompt-registry.mjs` مع مكتبة Markdown في `src/server/ai/instructions/**` و`instructions-data.mjs` المضمّن، 7 عمليات وopuscules مشتركة/منتجات، تحقق digest وانحراف القرص، عقد مخرجات لكل منتج.
- **بوابة موحدة:** `unified-intelligence.mjs` (Groq فقط، `GROQ_MODEL` إلزامي من البيئة، لا افتراضي ولا fallback)، `provider-config.mjs`، `groq-gateway.mjs` (حدود طلب/ميزانية/مهلة/دائرة)، `local-intelligence.mjs` (عقود العمليات)، `tool-contract.mjs` القديم.
- **سيناريوهات اصطناعية:** `governance/synthetic-scenarios.mjs` (نصوص خادمية حتمية + تحقق byte-for-byte)، `remote-synthetic-policy.mjs` (طبقات fail-closed)، `synthetic-provenance.mjs` (B-09: بذور الخادم فقط).
- **عقد المخرجات والعرض:** `output-contract.mjs` + `rich-output.mjs` (v2) وربط `intelligence` في `trial/service.mjs`.
- **منتجات ومنطق حتمي:** `firewall/`, `risk-engine/`, `human-gate/`, `ledger/`, `secure-chat/`, `workflow/service.mjs`، `trial/service.mjs` (محاسبة حصة بحجز/تحرير، Ledger hash chain).
- **ذاكرة وأدوات قائمة:** `agents/memory.mjs` (جدول/ACL/تنقيح/hidden-reasoning/prompt-injection) و`agents/tool-executor.mjs` + `product-tools.mjs` (وكيل)، والتدقيق/الحوكمة في `governance/`.
- **لا نظام RAG/سجل معرفة/سياق مطبّع/سجل أدوات ذكاء مركزي** كان موجودًا قبل هذه المرحلة.

---

## 2. التحسينات المنفذة

### 2.1 هندسة التعليمات (D.02)
- إثراء المكتبة المشتركة (7 تعليمات) وتعليمات المنتجات النشطة بالتخصص المهني: الحدود الأمنية، مقاومة حقن التعليمات، التفسير التنظيمي، عدم اليقين، السلطة الاستشارية، الأدوات للقراءة فقط، وجودة العربية.
- نقل الأفكار المكررة إلى نصوص مركزة وأخفض حجمًا للحفاظ على **ميزانية الطلب الفعلية للبوابة (بايتات)**؛ 30 تعليمة نشطة + 24 مؤجلة صريحة، كل نشطة مرتبطة بعملية.
- **تركيب سياقي للتعليمات:** `composeContextInstructionPolicy` + `CONTEXT_POLICY_SCHEMA` (دور، حالة مسار، تصنيف بيانات، توفر أدلة، أدوات مسموحة، متطلبات مخرجات) ودمجها في `composeInstructionSystem({context})`؛ اختبار unittest مرّ سابقًا (قبل تعليمات التخطي).
- **تدقيق المكتبة:** `instructionAudit()` يرصد missing/conflicting/outdated/unused؛ `PROMPT_REGISTRY_VERSION` وdigests محفوظة؛ `verifyPromptRegistry` كما هو.

### 2.2 هندسة السياق (D.03)
- وحدة جديدة `src/server/ai/context-engine.mjs`: عقد `aigas-intelligence-context-v1` بستة أقسام منفصلة صراحة:
  1. `SYSTEM_INSTRUCTION` موثوق
  2. `VERIFIED_SYSTEM_FACTS` موثوق
  3. `RETRIEVED_KNOWLEDGE` غير موثوق مع هوية مصدر
  4. `GOVERNED_MEMORY` سياق مساعد غير موثوق
  5. `USER_CONTENT` غير موثوق
  6. `EXTERNAL_UNTRUSTED_CONTENT` (أدوات/مستندات) و`MODEL_INTERPRETATION` منفصلان
- تقليل البيانات (`minimizeFacts` يزيل مفاتيح السر ويحد العمق/الطول)، فحص نطاق المستأجر/المنتج/العملية (`assertContextScope`)، ميزانية رموز بأولويات (`allocateContextBudget`)، اقتطاع تاريخ المحادثة (`truncateConversationHistory`)، ملخص حقائق حتمي، digest provenance.
- كل طلب اصطناعي الآن يحمل Context policy + كتلة معرفة مُسترجعة داخل رسالة النظام بشكل محدد العناوين، ويُرفق للـreceipt سياقًا مطبّعًا (digest/عدّاد) دون نص خام.

### 2.3 المعرفة (D.04)
- `src/server/ai/knowledge-sources.mjs`: **23 مصدرًا** مرجعيًا موثقًا (السعودية: PDPL، مبادئ أخلاقيات SDAIA، NCA ECC، NDMO، DGA؛ دولية: NIST AI RMF 1.0، NIST AI 600-1، NIST CSF 2.0، OECD، UNESCO، OWASP LLM Top 10 2025، OWASP Agentic، MITRE ATLAS، CISA، ENISA، ISO/IEC 42001/23894/22989/27001/27701، ISO 31000، EU AI Act 2024/1689، ومرجع معماري داخلي لـAIGAS).
- `knowledge-registry.mjs`: مخطط صارم لكل مصدر (جهة، رابط رسمي https، اختصاص، تاريخ/إصدار، تصنيف، حالة الإلزام، نطاق المنتجات، applicability، ترخيص، حالة تحقق، superseded، authorityRank، visibility). فصل فئات الرؤية (عام/داخلي/خاص بمستأجر/مستند مستخدم/اصطناعي) ورفض تسرب الوثائق الخاصة.
- **صدق التحقق:** 6 مصادر رسمية بتحقق مباشر كامل (صفحات NIST AI RMF/OECD/UNESCO/OWASP LLM Top 10/MITRE ATLAS/EUR-Lex فُحصت فعليًا) + مرجع داخلي متحقق (المجموع 7)، 3 مصادر بتحقق جزئي (بوابة NCA الرسمية، وإشارتان من صفحة OWASP/NIST الرسمية)، **13 قيد التحقق المعلن** بسبب 404/403/تغيّر روابط أو محتوى PDF لم يُجلب. لا نص محمي منسوخ (ISO copyright restricted: metadata فقط، `fullTextIncluded=false`).
- التمييز بين التشريع الملزم/التنظيم/السياسة الإلزامية/المعيار الطوعي/الإطار/التوجيه/الممارسة الموصى بها؛ لا يُعرض أي إطار دولي كإلزام سعودي.

### 2.4 الاسترجاع المحكوم بدون نماذج إضافية (D.05)
- `governed-retrieval.mjs`: تطبيع عربي (تشكيل/تطويل/همزات/تاء مربوطة/ياء)، تطبيع إنجليزي، stopwords، **BM25** مع IDF، **trigram similarity**، مطابقة معرفات/بنود دقيقة (`ISO/IEC 42001`, `LLM01:2025`, `PDPL`, `Article N`...)، توسيع مصطلحات من `arabic-glossary.mjs` (ثنائي اللغة)، فلاتر (منتج/اختصاص/تصنيف/إلزام/تحقق/سلطة/مصدر)، ترتيب بسلطة المصدر وحالة التحقق، ميزانية توكن للسياق، وقفل الحصص.
- **تحقق الاستشهادات:** `resolveKnowledgeCitations` يرفض أي معرّف مجهول/غير مصرح/مستبدل/غير مُسترجع لهذا الطلب (`KNOWLEDGE_REFERENCE_UNVERIFIED`) بدل إسقاطه صامتًا؛ والبوابة تفرض ذلك على `knowledge_references` من النموذج.

### 2.5 الذاكرة المحكومة (D.06)
- `governed-memory.mjs`: 6 فئات (SESSION، CONVERSATION، WORKFLOW، USER_PREFERENCE، TENANT_KNOWLEDGE، CROSS_PRODUCT_OPERATIONAL) بسياسات غرض/نطاق/TTL/موافقة/أدوار/مصادر مسموحة؛ إعادة استخدام `sanitizeMemoryValue` (رفض الأسرار والاستدلال المخفي وتحييد حقن التعليمات) وربطها المخزن القائم `agents/memory.mjs` (أدوار/ACL/إبطال).
- منع اعتبار مخرج النموذج ذاكرة تشغيلية/معرفية؛ كل مدخلات الذاكرة `authoritative:false`؛ فحص tenant/expiry/revocation/deletion/version عند البناء؛ ذاكرة الجلسة غير مخزنة.

### 2.6 الأدوات المحكومة (D.07)
- `tool-registry.mjs`: **7 أدوات قراءة فقط** (firewall-findings، risk-assessment، approval-state، ledger-evidence، workflow-state، knowledge-search، workspace-metadata) بمخططات input/output صارمة، صلاحيات، نطاق مستأجر خادمي، تصنيف بيانات، timeout، حد استدعاءات، تدقيق بدون وسائط خامة، رفض أي أداة/حقل يلمس SQL/Shell/ملفات/HTTP/إدارة/أسرار/tenant/role. لا أدوات كتابة (`writeToolsEnabled=false`).
- تنفيذ فعلي في مسار Kernel: أداة `workflow-state` تُستدعى داخل معاملة المستأجر قبل الاستدلال وتُسجَّل نتيجة تدقيقها في Ledger؛ أي فشل يمنع الاستدلال. رفض الطلبات غير المصرح بها متحقق في unit test سابق وفي السيناريو (غير مُعاد تشغيله).

### 2.7 التنسيق (D.08)
- `orchestration.mjs`: يغلّف البوابة الموحدة القائمة (لا بوابة ثانية) بقيود: استدعاء استدلال واحد، حد أدوات، مهلة، ميزانية رموز، إلغاء، تحقق نطاق، تسجيل observation، منع إظهار CoT. يتصل بكل عمليات المنتجات الخمسة + Kernel + Secure Chat عبر `orchestrateIntelligenceAdvisory` في `trial/service.mjs`.
- `risk-engine/assist` يستخدم الآن سياسة سياق + استرجاع معرفة + تعليمات مركبة، مع بقاء fail-closed لسياسة المعالجة.

### 2.8 المخرجات المنظمة (D.09)
- توسيع `aiOutputSchema`/`output-contract.mjs`: `authority: ADVISORY_ONLY`، `decision_effect: NONE`، `knowledge_references` (متحقق منها خادميًا)، `findings`، `missing_information`، `assumptions`، `priority`؛ رفض المراجع غير المثبتة `KNOWLEDGE_REFERENCE_UNVERIFIED`؛ `mapAiOutput` لا يمرر إلا المراجع المصرح بها.
- إضافة الحقول الاختيارية لمخططات العمليات (`local-intelligence.mjs`) مع بقاء الحقول المحفوظة (سلطة/قرار/قياسات) خادمية فقط.

### 2.9 الذكاء المشترك بين المنتجات (D.10)
- `cross-product-context.mjs`: يبني حقائق مطبعة من سياق مسار العمل المثبت (firewall actions، risk highest/residual، approvals statuses، chat decisions، ledger refs، kernel origins) دون نصوص حرة، ويُدرج `cross_product_context` في مخرجات Kernel وLedger envelope.
- Kernel يجمع بين الأدلة من Firewall/Risk/Human Gate/Ledger/Chat عبر `getWorkflowSummaryContext` القائم (tenant-scoped) دون كسر استقلال المنتجات.

### 2.10 المراقبة والتقييم والكفاءة (D.11)
- `intelligence-observability.mjs`: `buildIntelligenceObservation` بقائمة مفاتيح آمنة (product/operation/model/prompt version/digests/context tokens/knowledge count/retrieval ms/tool calls/inference ms/tokens/validation/cache/usage/error category) وإسقاط أي مفاتيح prompt/محتوى/أسرار؛ `errorCategoryFor`؛ ربطها في `inferenceEvidence` وسجل `inference.released`.
- `intelligence-evaluation.mjs`: عقد تقييم حتمي بـ13 بُعدًا قابلًا للقياس + 3 rubrics بشرية، **بدون LLM Judge** و`modelIndependentValidation=false`؛ يكشف التجزئات غير المثبتة، الاستشهادات الملفقة، أرقام المواد غير الموجودة في المعرفة، ضعف العربية/الحشو، تجاوز السلطة، انحراف القرار الحتمي.
- `arabic-glossary.mjs`: معجم مصطلحات عربي-إنجليزي مشترك.
- **تحصين الكاش:** كاش ملخص Kernel أصبح مرتبطًا بتوقيع تفويض/سياسة (role/mode/state/access + processing switch + provider/model + prompt/context/knowledge digests)؛ تغيّر أي منها يبطل الكاش فلا يتجاوز رد مخزّن سياسة أمنية.
- **تسجيل الاستدلال:** جميع عمليات المنتجات تُرجع receipt.observation وقياسات السياق/المعرفة/الأدوات؛ Ledger يحتفظ بالبيانات الآمنة دون نص prompt أو الرد.

---

## 3. المكوّنات المعاد استخدامها (لا تكرار)

- بوابة Groq الموحدة (`unified-intelligence`, `groq-gateway`, `provider-config`) — لا مزوّد/نموذج ثانٍ.
- سجل التعليمات القائم وتنسيقه وتضمينه.
- نظام السيناريوهات الاصطناعية و«مصدر البذرة» وسياسة المعالجة البعيدة.
- عقود الإخراج والعرض الغني (`output-contract`, `rich-output`).
- مخزن الذاكرة والـACL القائم (`agents/memory.mjs`).
- خدمة المسارات (`workflow/service.mjs`) وLedger hash-chain ومحاسبة الحصص (حجز/تحرير).

---

## 4. تخصص الذكاء لكل منتج

| المنتج | التخصص | ما يبقى حتميًا |
|---|---|---|
| AI Firewall | شرح القرار، تحليل الحقن/التسريب، ملخص أمني، معالجة آمنة، استشهاد OWASP | `ALLOW/WARN/REDACT/ESCALATE/BLOCK` والقواعد |
| Risk Engine | تفسير الاحتمالية/الأثر، ضوابط سياقية، معالجة، متبقي | الدرجة والمنهجية و`controls_adjustment=NONE` |
| Human Gate | دعم قرار متوازن، مقارنة، مراجعة أدلة، توصية استشارية | حالة الموافقة وقرار المراجع البشري |
| Ledger | تفسير حدث/فئة، حدود السلامة، ملخص تدقيق، فجوات | السلسلة والتجزئات والتحقق التشفيري |
| Secure Chat | مساعدة مؤسسية محكومة، سياق محادثة، مخرجات غنية، بيانات منظمة | سياسات Firewall/Human Gate والعزل |
| AIGAS Kernel | تركيب سياق متعدد المنتجات، تنسيق، عروض/فجوات، خطوة تالية | حالة المسار والخطوات والقرارات والأدلة |

---

## 5. الأمان والحفاظ على الضوابط

- المعالجة الخارجية ما زالت **اصطناعية فقط** (`SYNTHETIC_REMOTE_INFERENCE` + provenance بذرة الخادم)؛ لا بيانات عملاء إلى Groq.
- لا تغيير على RLS/الأدوار/migrations أو الحصص التجارية.
- الأدوات كلها قراءة فقط ومقيّدة بمخطط/صلاحية/نطاق مستأجر؛ وسائط النموذج غير موثوقة.
- الكاش يخضع لإعادة تحقق تفويض/سياسة/إصدار تعليمات/معرفة.
- لا أسرار في observation/audit؛ تدقيق الأدوات يخزن digests فقط.
- `canary` لم تُفعّل أي أداة كتابة/وصول شبكي/ملفات.

---

## 6. حالة التحقق (صادقة)

بتوجيه المالك **«تخطى all test»** أُوقفت جميع الاختبارات.

| العنصر | الحالة | ملاحظة |
|---|---|---|
| وحدة جديدة `tests/r1282d-intelligence.test.mjs` | PASS سابقًا (9/9) | شُغّل قبل آخر تعديلات طفيفة على المكتبة/الفاليديتر؛ لم يُعد بعد التخطي |
| حزمة عقود/وحدات مركزة (prompt/contract/gateway/risk-assist/synthetic…) | PASS سابقًا (57) | قبل آخر تعديلات؛ لم تُعد بعد التخطي |
| `KERNEL-INTELLIGENCE-E2E-001` | PASS سابقًا | نجح بعد دمج الطبقات الجديدة قبل آخر تعديلات الفاليديتر/الشات؛ لم يُعد بعد التخطي |
| `AIGAS-ADVANCED-INTELLIGENCE-E2E-001` | **NOT RUN (نهائي)** | الملف جاهز؛ محاولة جزئية كشفت خللًا في فحص النص (مصفوفة `knowledge_references`) وأُصلح + أُصلح تمرير الاستشهادات في Secure Chat، ثم أُوقف التشغيل بتوجيه المالك |
| `npm run typecheck` / `npm run build` | آخر بناء PASS قبل التعديلات الأخيرة | لا إعادة تشغيل بعد التخطي؛ `node --check` ساكن PASS لكل الملفات المعدلة |
| استدلال Groq حي في D | NOT RUN | لا استدعاء حي هذه المرحلة؛ سياسة المعالجة لم تُوسّع |

---

## 7. القيود المتبقية

- **13 مصدرًا** معرفيًا بحالة `PENDING_VERIFICATION` (تعذر الجلب الرسمي في البيئة) — لا يُعرض أي منها بوصفه نصًا متحققًا؛ يلزم تحديث الروابط/التحقق الرسمي لاحقًا.
- النصوص الكاملة للمعايير المقيّدة الحقوق غير منسوخة قصدًا.
- قبول السيناريو الشامل النهائي **NOT RUN**؛ يلزم تشغيله قبل أي اعتماد/نشر.
- الذاكرة المحكومة مغطاة وحداتيًا (سياسات/عزل/انتهاء/سحب) وموصولة منطقيًا بالسياق، لكن تغذية صفوف ذاكرة حقيقية في قبول HTTP لم تُنفّذ.
- لا أدوات كتابة/تنفيذ أفعال (مقصود هذه المرحلة).
- **F-01 Secure Chat** يبقى مغلقًا جزئيًا: المسار الاصطناعي فقط؛ لا معالجة عملاء بعد.
- لا تغيير على واجهة العرض/التصميم (مؤجل لـF/G).

---

## 8. تسليم المرحلة E

الجاهزية للمرحلة التالية:
- اعتماد سياق/تعليمات/معرفة/ذاكرة/أدوات/مخرجات منظمة عبر البوابة الواحدة.
- أي عملية AI منتج جديدة يجب أن: تسجّل في `OPERATION_INSTRUCTIONS`/`OPERATION_CONTEXT_SCHEMAS`/`OPERATION_SURFACES`، تستخدم `buildOperationContext` + `orchestrateIntelligenceAdvisory`، وتضيف مخططًا في `local-intelligence.mjs`، وتُختبر عبر عقد التقييم.
- المرحلة E قد توسع قدرات المنتجات الذكية مع الحفاظ على: النموذج الواحد، السياسة fail-closed، الأدوات القراءة فقط، والمعرفة المصرح بها.
- **العوائق قبل الإنتاج:** تشغيل `AIGAS-ADVANCED-INTELLIGENCE-E2E-001` (مع وبدون `LIVE=1`)، إعادة typecheck/build، تحديث تصنيف المصادر المعلقة، وموافقة المالك على النشر/المعالجة.

**القرار النهائي:** CONDITIONAL GO محليًا (المصدر مكتمل ومتماسك) / NO-GO إنتاجيًا حتى إعادة تشغيل القبول النهائي واعتماد المالك.
