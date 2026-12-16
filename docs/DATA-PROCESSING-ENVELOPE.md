# سجل المعالجة والبيانات — T20

> **الحالة العامة:** `NOT_APPROVED` لمعالجة بيانات العملاء. يقتصر استثناء R12.7 على فئة `SYNTHETIC_REMOTE_INFERENCE` للسيناريوهات الاصطناعية المسجلة ضمن فترة القرار، مع بقاء توقيع مختص النقل غير مسجل. هذا السجل يوثّق التدفق والحدود، **ولا** يمثل اعتمادًا قانونيًا، ولا شهادة ISO/IEC 42001، ولا إثبات امتثال PDPL/NCA، ولا ادعاء إقامة بيانات سعودية.
> **الإصدار:** `aigas-processing-envelope-v1` | **تاريخ الإنشاء:** 2026-12-01 | **مالك الاعتماد:** غير معيَّن بعد (`OWNER_DECISION_REF = null`) | **التوقيع المختص:** منفصل وغير موقّع (`docs/DATA-ENVELOPE-SIGNOFF.md`).
> **السجل التنفيذي:** `src/server/governance/data-envelope.mjs` (مصدر الحقيقة للبوابة والصفحات والاختبارات).
> **مراجع:** `docs/DATA-PRIVACY-AND-SECURITY.md`, `docs/PRODUCT-TRUST-CONTRACT-RUNBOOK.md`, `docs/SOURCE-TO-CLAIM-MAP.md`.

---

## 1. كيف يُقرأ هذا السجل

| الحالة | المعنى |
|---|---|
| `NOT_APPROVED` | لا موافقة مالك ولا توقيع مختص؛ المعالجة موقوفة عبر `assertProcessingAllowed`. |
| `APPROVED` | قرار مالك + مرجع توقيع مختص + مراجعة غير منتهية + مستندات النقل/عدم التدريب/حضانة المفتاح حسب الفئة. |
| `REVOKED` / منتهي | يُعامل كغير معتمد؛ لا يمنحه الإصدار السابق. |
| `NOT_VERIFIED` | لا دليل تشغيلي مستقل (اختبار، سجل بيئة، عقد). |

قاعدة ثابتة: وجود مزوّد أو مفتاح أو منطقة في الإعداد **لا يرقّي** أي حالة. لا يوجد "warn"؛ البوابة إمّا سماح أو منع.

---

## 2. مصفوفة التدفق (فئة بيانات ← مزوّد ← منطقة ← احتفاظ ← حذف ← تصدير)

| # | فئة البيانات | الغرض | المزوّد / المعالج | المنطقة المرصودة | المعالجون الفرعيون | الاحتفاظ | الحذف | التصدير (DSR) | منع التدريب | الاعتماد |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `SITE_INQUIRY` | الرد على استفسار عام | قناة مشغّل يحددها الفريق | `NOT_VERIFIED` | `NOT_VERIFIED` | غير معتمد | غير معتمد | مدعوم | غير مطلوب | `NOT_APPROVED` |
| 2 | `ANALYTICS_EVENTS` | قياس الصفحات العامة | Google Analytics | `NOT_VERIFIED` | `NOT_VERIFIED` | غير معتمد | غير معتمد | مدعوم | غير مثبت | `NOT_APPROVED` |
| 3 | `OBSERVABILITY_SIGNALS` | رصد أخطاء بلا محتوى | Sentry/PostHog (معطّلان افتراضيًا) | `NOT_VERIFIED` | `NOT_VERIFIED` | غير معتمد | غير معتمد | مدعوم | غير مثبت | `NOT_APPROVED` |
| 4 | `ACCOUNT_IDENTITY` | مصادقة وعضوية | Neon Auth | `ohio (aws-us-east-2)` | `NOT_VERIFIED` | غير معتمد | غير معتمد | مدعوم | غير مثبت | `NOT_APPROVED` |
| 5 | `TENANT_OPERATIONAL_METADATA` | تشغيل الوكلاء والخطوات | Neon Postgres | `ohio (aws-us-east-2)` | `NOT_VERIFIED` | غير معتمد | غير معتمد | مدعوم | غير مثبت | `NOT_APPROVED` |
| 6 | `AGENT_MEMORY` | سياق دائم منقح | Neon Postgres | `ohio (aws-us-east-2)` | `NOT_VERIFIED` | غير معتمد | غير معتمد | مدعوم | غير مثبت | `NOT_APPROVED` |
| 7 | `LEDGER_METADATA` | سلسلة أدلة | Neon Postgres | `ohio (aws-us-east-2)` | `NOT_VERIFIED` | غير معتمد | غير معتمد | مدعوم | غير مثبت | `NOT_APPROVED` |
| 8 | `SECURE_CHAT_TRANSIENT` | معالجة رسالة دون حفظ | داخل العملية | `process-memory` | `NOT_APPLICABLE` | 0 (ذاكرة العملية) | عند انتهاء العملية | مدعوم (لا صفوف) | غير مثبت | `NOT_APPROVED` |
| 9 | `PROVIDER_PROMPT_PAYLOAD` | إرسال محتوى منقح لمزوّد | Groq / Ollama (تشغيل معتمد) | `NOT_VERIFIED` | `NOT_VERIFIED` | غير معتمد | غير معتمد | مدعوم | **مطلوب** | `NOT_APPROVED` |
| 10 | `BACKUP_SNAPSHOT` | استعادة الكوارث | نسخ Neon | `NOT_VERIFIED` | `NOT_VERIFIED` | غير معتمد | **لا آلية** | **غير مدعوم** | غير مثبت | `NOT_APPROVED` |

الاستضافة (`render.yaml`) مثبتة على `region: ohio`. `docs/DATA-PRIVACY-AND-SECURITY.md` §8.1 يسجل مشروع Neon على `aws-us-east-2`. كلاهما **دليل إعداد مصدر**، وليس دليل معالجة أو نسخ احتياطي أو معالج فرعي.

---

## 3. المقارنة: Ohio المرصودة مقابل افتراض السعودية

| البند | الافتراض المعلن للمشروع | المرصود فعليًا | الفجوة |
|---|---|---|---|
| المنطقة | معالجة داخل المملكة افتراضًا (`KSA_IN_KINGDOM_DEFAULT`) | Ohio (`render.yaml` + `aws-us-east-2` في لقطة Neon) | **لا إقامة سعودية مثبتة.** |
| النقل خارج الافتراض | يحتاج قرار مختصًا ومرجع نقل معتمد (`transfer.approvalRef`) | لا مرجع | `TRANSFER_APPROVAL_MISSING` لكل فئة خارجية. |
| المعالجون الفرعيون | يجب جردهم واعتمادهم | `NOT_VERIFIED` للجميع | لا سجل subprocessors معتمد. |
| النسخ الاحتياطية | مدة ومكان وحذف معتمد | غير معروف | لا ادعاء محو. |
| عدم التدريب | شرط تعاقدي وتشغيلي لفئة المحتوى | لا مستند لكل مزوّد | ادعاء الصفحة يبقى «غير مثبت». |

لا يعني هذا الجدول أن النقل ممنوع أو مسموح قانونًا؛ يعني أن القرار غير موجود. لا يجوز وصف المنصة بالاستضافة السعودية، ولا نشر بيانات عميل، قبل تحديث السجل بقرار مالك وتوقيع مختص منفصل.

---

## 4. بوابات التنفيذ المفروضة

1. **بوابة المعالجة:** `assertProcessingAllowed({ dataClass, operation })` يرفض بـ`PROCESSING_ENVELOPE_NOT_APPROVED` ما لم يكن: قرار مالك + توقيع مختص + مراجعة سارية + احتفاظ معتمد + (نقل معتمد عند الخروج) + (دليل عدم تدريب لفئة المحتوى) + (حضانة مفتاح `KMS_OR_HSM` لفئة حمولة المزوّد).
2. **التقليل:** `minimizeRecord(dataClass, record)` يقبل حقول القائمة فقط ويُسقط غيرها ويبلّغ عنها؛ لا تمرير كائن مزوّد كامل.
3. **الاحتفاظ:** `retentionState()` يعيد `NO_APPROVED_RETENTION` عند غياب مدة معتمدة، و`LEGAL_HOLD` يوقف الحذف. لا تُكتب مدة في واجهة قبل اعتمادها.
4. **ادعاءات الإقامة/عدم التدريب:** `residencyDecision()` و`noTrainingDecision()` تعيدان `publicClaim:null` بلا مستند. صفحات `privacy` و`trust` تقرأ `publicEnvelopeClaims()` ولا تحمل نصًا يدويًا بديلًا.
5. **إعداد التشغيل:** `validateRuntimeConfig` يرفض `AIGAS_RESIDENCY_CLAIM=true` بلا منطقة `sa-*` وبلا مرجعي السجل والتوقيع، ويرفض `AIGAS_NO_TRAINING_CLAIM=true` بلا `AIGAS_NO_TRAINING_EVIDENCE_REF`.
6. **حضانة المفاتيح:** فئة حمولة المزوّد تتطلب `BYOK` أو `KMS` أو `HSM` مع مرجع دليل؛ مفتاح في متغير بيئة عادي لا يستوفي الشرط.

### 4.1 الضابط عند نقطة بناء الحمولة

`assertProcessingAllowed` لم يبقَ تعريفًا فقط: كل نداء مزوّد يمر عبر `requireProviderProcessing()` في `src/server/governance/provider-gate.mjs` **قبل** بناء جسم الطلب وقبل أي `fetch`:

| النقطة | الملف | الموضع الدقيق |
|---|---|---|
| Groq (`chat/completions` و`models`) | `src/server/ai/groq-gateway.mjs` | أول سطر داخل دالة الطلب، قبل فحص النموذج وحجز الميزانية و`JSON.stringify`. |
| Ollama (`localCompletion`) | `src/server/secure-chat/ollama.mjs` | أول سطر قبل `withSlot` والتحقق من الجاهزية وبناء `request`. |
| Ollama (`localStructured`) | `src/server/secure-chat/ollama.mjs` | أول سطر قبل التحقق من المخطط وبناء `request`. |

السلوك الافتراضي: رفض `403 PROCESSING_ENVELOPE_NOT_APPROVED` برسالة صريحة «لم يُبنَ الطلب ولم يُرسل». لا توجد نقطة `fetch` تصل إلى الشبكة دون هذا الفحص؛ اختبار `tests/provider-processing-gate.test.mjs` يثبت أن `fetch` لا يُستدعى عند غياب الموافقة حتى لو كان النموذج أو المخطط غير صالحين. الحقن الوحيد للضابط موجود في اختبارات النقل ببيانات اصطناعية (`tests/helpers/synthetic-processing.mjs`) ولا تستورده أي شيفرة إنتاج.

### 4.2 مصدر كل حقل يُرسل إلى المزود

#### Groq — `POST https://api.groq.com/openai/v1/chat/completions`

| حقل الحمولة | المصدر | مالك القيمة | ملاحظة |
|---|---|---|---|
| `model` | `model.providerModel` من `APPROVED_MODELS` في الخادم | الخادم/السجل | لا يأتي من جسم الطلب؛ كائن غير مطابق يُرفض. |
| `messages` | رسالة المستخدم + سجل المحادثة بعد `validateMessages` و`protectText`/`protectContext` | العميل ثم نصف‑الخادم | المحتوى منقّح ومفحوص قبل الخروج ويُعاد فحصه فورًا قبل الإرسال. |
| `max_tokens` | `model.maxOutputTokens` | الخادم/السجل | يمثل `maxOutputTokens` في قائمة الحقول المسموحة. |
| `reasoning_effort` | ثابت `'none'` | الخادم | لا يُشتق من الإدخال. |
| `temperature` | ثابت `0.7` | الخادم | — |
| `top_p` | ثابت `0.80` | الخادم | — |
| `stream` | ثابت `false` | الخادم | لا بث قبل فحص المخرجات. |
| `n` | ثابت `1` | الخادم | — |
| `tools` | `prepareTools(tools)` من أدوات مسجّلة (`enrolledTools`) | الخادم | أسماء ووصف ومخططات JSON صارمة؛ لا نص مستخدم. |
| `reasoning_format` | ثابت `'hidden'` عند الاستشارة الداخلية فقط | الخادم | لا يُرسل في المسار العادي. |
| ترويسة `Authorization` | `resolveProviderSecret('GROQ_API_KEY')` | الخادم/البيئة | ليست جزءًا من الحمولة ولا تُسجل. |

`correlationId` ليس حقلًا على السلك؛ يظهر في أدلة الإكمال `completionEvidence` فقط.

#### Ollama — `POST {endpoint}/chat/completions`

| حقل الحمولة | المصدر | مالك القيمة | ملاحظة |
|---|---|---|---|
| `model` | `localModel.id` (`qwen3.5:4b`) | الخادم | محلي/loopback فقط في التطوير الاصطناعي. |
| `messages` | بعد `validateMessages` وسياسة `policy.pre` | العميل ثم نصف‑الخادم | في `localStructured` تُضاف رسالة نظام مملوكة للخادم (تعليمات + JSON Schema). |
| `tools` | `prepareTools(tools)` من الأدوات المسجّلة | الخادم | لا نص مستخدم. |
| `stream` | ثابت `false` | الخادم | — |
| `max_tokens` | `settings.outputTokens` من متغيرات Ollama المحدودة | الخادم/البيئة | يمثل `maxOutputTokens`. |
| `reasoning_effort` | ثابت `'none'` للنص، و`undefined` لطلب الأدوات | الخادم | — |
| `response_format` | مخطط JSON مملوك للخادم عند تفعيل `AIGAS_SC_OLLAMA_STRUCTURED=json_schema` | الخادم/البيئة | لا يُشتق من الإدخال. |

لا يرسل أي من المزوّدين `tenantId` أو `userId` أو `sessionId` أو `requestId` أو محتوى الذاكرة الدائمة. قائمة `allowedFields` لفئة `PROVIDER_PROMPT_PAYLOAD` تغطي الحقول الحاملة للمحتوى (`messages`, `model`, `maxOutputTokens`, `correlationId`)؛ الحقول الثابتة والأدوات مملوكة للخادم وموثقة هنا بدل تمرير كائن مزوّد كامل.


---

## 5. دورة طلبات أصحاب البيانات (DSR)

| الخطوة | التنفيذ | القيد |
|---|---|---|
| التحقق من الهوية | `verification = { method:'VERIFIED_IDENTITY', evidenceRef }` | بلا تحقق → `DSR_VERIFICATION_REQUIRED`. |
| التصدير | `exportSubject({ tenantId, subjectRef, verification })` | يعيد `complete=false` و`gaps` عند وجود فئة غير قابلة للتصدير (النسخ الاحتياطية). |
| الحذف | `eraseSubject(...)` | يحذف الفئات القابلة فقط، ويعيد `retained` بأسبابها؛ `legalHold:true` يرفض كامل الطلب. |
| الإيصال | `digest` + `receiptId` حتميان | `verifyReceipt` يعيد الحساب؛ أي تعديل يُفسد التحقق. |
| العزل | قراءة/حذف بمفتاح `(tenantId, subjectRef)` | مرجع الموضوع وحده لا يعبر مؤسسة. |
| التعافي | إعادة التصدير بعد الحذف | تعود فارغة للفئات المحذوفة؛ النسخ تبقى فجوة معلنة. |

الحذف المثبت لا يشمل النسخ الاحتياطية ولا السجلات لدى مزوّد خارجي؛ لا يجوز وعد عميل بمحو فوري. الحجز القانوني سلطة معتمدة منفصلة، وليس تجاوزًا تقنيًا.

---

## 6. الأدلة المطلوبة للاعتماد (فارغة الآن)

| الحقل | الشرط | الحالة |
|---|---|---|
| `ownerDecisionRef` | قرار مالك محدد النطاق والتاريخ | `null` |
| `specialistSignoffRef` | توقيع قانوني/خصوصية منفصل | `null` — انظر `docs/DATA-ENVELOPE-SIGNOFF.md` |
| `reviewDue` | مراجعة دورية غير منتهية | `null` |
| `retention.periodDays` + `basis` + `deletion` | سياسة احتفاظ منفذة | `PENDING_APPROVAL` |
| `transfer.approvalRef` | قرار نقل ومعالجون فرعيون | `null` |
| `noTraining.evidenceRef` | عقد/ملحق لكل مزوّد محتوى | `null` |
| `custody.evidenceRef` | `BYOK/KMS/HSM` مع دليل | `null` |

---

## 7. ما لا يقوله هذا السجل

- لا شهادة ISO/IEC 42001، ولا اعتماد NCA، ولا امتثال PDPL كامل، ولا نتيجة اختبار اختراق.
- لا ادعاء إقامة سعودية، ولا «zero retention»، ولا محو نسخ احتياطية.
- لا اعتماد لمزوّد ذكاء اصطناعي، ولا إذن بإرسال بيانات عميل.
- لا SLA ولا التزام تعاقدي؛ أي اتفاق مستقبلي يحتاج بند معالجة معتمدًا.

---

## 8. التراجع

1. أي اعتماد يُلغى عبر `REVOKED` أو انتهاء `reviewDue`؛ البوابة تعود للمنع فورًا ولا تعتمد على ذاكرة تشغيل.
2. لا ترحيل بيانات أو تغيير منطقة بموجب هذا السجل؛ أي ترحيل يحتاج خطة معتمدة منفصلة وتوقيعًا مختصًا.
3. إيقاف ادعاء عام = إزالة المرجع؛ الصفحات تعود تلقائيًا إلى «غير مثبت» لأنها تقرأ السجل.
4. للتراجع الكامل: أعد ملفات T20 من `git` (الوحدة، المكوّن، الصفحات الأربع، `env.mjs`، هذا السجل، سجل التوقيع، الاختبار)؛ لا يمس ذلك بيانات مشغّل.
