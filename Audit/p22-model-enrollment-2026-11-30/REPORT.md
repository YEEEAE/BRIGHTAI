# P22 — Enrollment النموذج/المزود، توحيد الاعتماد، وعقود الأدوات والمالية

**التاريخ:** 2026-11-30
**HEAD:** `96a837ff7676ec9e4bca5e836e98fdddff04dead`
**الحالة:** BLOCKED للتحقق الحي / PARTIAL للمصدر والاختبارات
**المعايير:** SC-02 SC-04 SC-05 FW-02 FW-03
**الموانع:** F03 F10 F11 F12

> هذا التقرير لا يدّعي `PASS_VERIFIED` ولا `PASS` حيًا. كل نتائج النموذج/الأداة/التكلفة أدناه
> إما فحص اعتماد مجاني (`GET /models`) أو دليل **MOCK** محلي. لم يُنفّذ أي `chat/completions`.

## 1. الفحص الحقيقي للحساب والنموذج

- الفحص المجاني الوحيد المنفّذ: `GET https://api.groq.com/openai/v1/models` لكل اسم اعتماد موجود.
- النتيجة: **401** لكل من `GROQ_API_KEY` و`AIGAS_SC_GROQ_API_KEY`؛ القيمتان متطابقتان (لا تعارض)،
  ولا يوجد `PUBLIC_*`.
- لذلك: `qwen/qwen3.8-27b` **UNVERIFIED** — لا يمكن إثبات وجوده أو غيابه، ولم يُستبدل بأي نموذج آخر.
- لم يُجرَ أي استدعاء inference: الميزانية المعلنة **0 USD**، والاستدعاء ليس مضمون المجانية.
- الأثر: `SC-02` و`FW-02` يبقيان `FAIL_VERIFIED` (السجل فارغ عمدًا)، و`FW-03` الحي `BLOCKED`.
- المخرجات الخام (بلا أسرار): `probe.json`.

## 2. لماذا لم يُسجّل approval؟

سجل `APPROVED_MODELS` و`approvedProviders` فارغ لأنه لا يوجد مرجع موافقة مالك حقيقي، ولا نموذج
مُتحقق على الحساب. إضافة مدخل «تجريبي» كانت ستحوّل غياب الدليل إلى ادعاء، وهو ممنوع. لذلك:

- `src/server/secure-chat/models.mjs`: أُضيف `modelEnrollment()` و`enrolledTools()` و
  `CHAT_TOOL_CAPABILITIES`؛ أي نموذج بلا `approval.providerReference` أو
  `approval.toolCapabilities{ tools, reference }` يظهر في `gaps` ولا يحصل على أدوات.
- `src/server/firewall/provider.mjs`: `providerEnrollment()` يشترط approval/provider/model/region/
  dataResidency/retention/toolCapabilities/noTraining/external/adapter؛ `valid()` يستخدمه.
- `src/server/agents/secure-chat-agent.mjs`: بوابة الأداة صارت `enrolledTools(model)` بدل فحص
  حقل قديم منفرد.

## 3. توحيد الاعتماد (SC-04)

- الاسم القانوني الوحيد: `GROQ_API_KEY`.
- `resolveProviderSecret` ما زال يقبل alias للترحيل فقط، ويرفض التعارض و`PUBLIC_GROQ*`.
- أُضيف `providerCredentialStatus()`: يعيد `{configured, source, conflict, publicLeak}` فقط،
  **بلا قيمة أو طول أو جزء من السر**.
- `.env.example`: حُذف `AIGAS_SC_GROQ_API_KEY` وأُضيف تحذير صريح.
- `render.yaml`: سجل `GROQ_API_KEY` فقط، وأُضيفت متغيرات الميزانية/السجل `sync: false`.
- `.env` المحلي لم يُعدّل (ملف أسرار)؛ يحتوي alias بقيمة مطابقة. إزالته إجراء مالك.

## 4. العقود المنفّذة (MOCK محلي)

| الملف | التغطية | النتيجة |
|---|---|---|
| `tests/agent-contract-matrix.test.mjs` | لكل وكيل من الخمسة: schema، tool call، result، denial بلا تنفيذ، cancellation، نتيجة مشوهة | 5/5 PASS |
| `tests/ai-gateway-contract.test.mjs` | tool_calls، قياس tokens/cost، تسوية الحجز، سجل مشترك بين نسختين، deny/disabled/conflict/expired/abort بلا egress، readiness | 5/5 PASS |
| `tests/model-enrollment.test.mjs` | gaps الـenrollment، allowlist الأدوات، منع أداة غير مصرح بها، شروط مزود Firewall | 4/4 PASS |

**دليل MOCK الوحيد** (`mock-evidence.json`): `model=synthetic-model`, `tool=policy-check`,
`tokens=1900/100/2000`, `costUsd=0.00021`, `ledger.active=0`, `providerCalls=1`, latency محلي
~21ms. هذه أرقام stub وليست زمن مزود أو SLA.

### صفر نداءات عند الحظر

- pre-policy deny → `POLICY_DENIED`, `providerCalls=0`, السجل بلا تغيير.
- disabled / secret conflict / approval منتهٍ / signal ملغى → `providerCalls=0`.
- اختبارات multi-worker القائمة (`tests/groq-gateway.test.mjs`) ما زالت PASS: حجز/تسوية مشتركة
  عبر عمليتين، ورفض التجاوز المتزامن.

## 5. مصفوفة المعايير

| المعيار | الحالة | الدليل |
|---|---|---|
| SC-02 registry غير فارغ | FAIL_VERIFIED | لا موافقة/اعتماد صالح؛ السجل فارغ عمدًا |
| SC-04 توحيد اسم السر | PASS محلي (source/config) | اسم واحد في gateway/blueprint/.env.example؛ الحي NOT VERIFIED |
| SC-05 shared key + usage + budgets | PARTIAL | usage/حجز/تسوية متعددة العمال PASS (mock/عمليات)؛ اتصال حقيقي NOT VERIFIED (401) |
| FW-02 provider registry غير فارغ | FAIL_VERIFIED | `approvedProviders=[]`؛ لا مرجع موافقة |
| FW-03 tool loop حي | BLOCKED | tool loop عبر الخمسة PASS كـMOCK فقط؛ الحي NOT VERIFIED |

## 6. ما يحتاجه المالك لإغلاق P22

1. اعتماد مالك موثّق: مرجع approval، مزود البيانات، الإقامة، الاحتفاظ، وtool capabilities.
2. اعتماد Groq صالح في `GROQ_API_KEY` (الحالي 401)، ثم تشغيل `scripts/ai-model-probe.mjs`
   للتأكد من `qwen/qwen3.8-27b` قبل أي استبدال.
3. ميزانية/سجل مشترك فعلي (`AIGAS_GROQ_BUDGET_FILE`) وقيم daily/monthly معتمدة.
4. بعدها فقط: استدعاء synthetic محدود لكل وكيل عبر gateway، وتسجيل model/latency/tokens/cost
   الحقيقية. لا يُنقل أي رقم من هذا التقرير إلى ادعاء حي.
