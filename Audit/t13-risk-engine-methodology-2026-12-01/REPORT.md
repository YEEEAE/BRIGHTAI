# T13 — Risk Engine: منهج معتمد وAgent متعدد الأدوات

- **التاريخ:** 2026-12-01
- **الفرع:** `main`
- **HEAD:** `33427629b18ae153642c07ae0227ae583a65dea6`
- **البيئة:** محلية — macOS، Node `v22.23.5`، npm `10.9.9`
- **الأدلة:** `E71-08`, `E71-09`
- **المعايير:** `R7-08-01`, `R7-08-02`, `R7-08-03`, `RE-01`, `RE-02`, `RE-03`, `RE-04`
- **الحالة العامة:** `PARTIAL` — الآلية والاختبارات المحلية PASS؛ اعتماد المالك الفعلي غير مقدم، ومخزن الأدلة المأذونة وDB/staging غير موصولين.

## ما تغير

1. **منهج versioned مع بوابة اعتماد صريحة** في `core.mjs`:
   - `draft-likelihood-impact-v1` يبقى `DRAFT_NOT_APPROVED` و`operational:false`.
   - `calibrated-likelihood-impact-v2` معلن لكنه `AWAITING_OWNER_APPROVAL` وغير تشغيلي.
   - `methodologyApprovalDecision` يشترط OWNER، هوية الموافق، مرجع دليل، تعليلًا، عينة معايرة ≥20، ثقة 0.9–0.99، ومراجعة مستقبلية. أي نقص يعيد إلى المسودة.
   - `resolveMethodology` لا يفعّل المعاير إلا بقرار مكتمل؛ لا مسار تفعيل ذاتي.
2. **تعريفات صريحة**:
   - `thresholds`: 1–2 LOW، 3–4 MEDIUM، 6–9 HIGH، و`controls_adjustment:'NONE'`.
   - `DATA_CLASS_RULES` للأربعة تصنيفات مع حد احتمال إرشادي لا يُطبّق تلقائيًا.
   - `RESIDUAL_DOCUMENTATION`: الصيغة `residual_likelihood × residual_impact`، المحوران معًا، ولا تخفيض بعدد الضوابط.
   - `REVIEW_RULES`: مراجعة القبول مطلوبة ومستقبلية بتوقيت الرياض؛ HIGH يتطلب مراجعًا بشريًا وOWNER مستقلًا.
3. **دليل قبول بشري** `acceptanceEvidence`: digest SHA-256 حتمي فوق القرار المسجل، مع `deployment_authorized:false` و`policy_override:false`.
4. **Rollback** `methodologyRollbackImpact`: يحدد `requires_reassessment` و`invalidates.reviews` و`invalidates.acceptance_grants` دون إعادة كتابة التاريخ. `recordState` أضاف `METHODOLOGY_REVIEW_REQUIRED`، و`save-treatment` يرفض `ACCEPTED` على منهج غير نشط.
5. **Risk Agent** `risk-agent.mjs`: ست أدوات ثابتة بالترتيب `read_asset, read_policy, read_evidence, search_evidence, assess, propose_treatment`. `search_evidence` يبحث في فهرس tenant-authorized metadata فقط ويعيد IDs دون نص. `json_advisory` يحمل المعادلة كما هي، `controls_adjustment:'NONE'`, `human_acceptance_required:true`, `acceptance_authority:false`.
6. **Benchmark** `evaluation.mjs`: Wilson 95% CI للنسب، `denominators` للمصنّف والسيناريوهات، `confidence`, `fairness_limits` (`NOT_EVALUATED`, حد أدنى 20، فجوة قصوى 0.25). لا ادعاء تكافؤ أو قياس حي.
7. **ربط الأدوات**: `product-tools.mjs` يعرض `methodology_state`, `controls_adjustment`, `evidence_matches`, `evidence_content_returned:false`.

## الملفات المعدلة/المضافة

- `src/server/risk-engine/core.mjs`
- `src/server/risk-engine/service.mjs`
- `src/server/risk-engine/review.mjs`
- `src/server/risk-engine/assist.mjs`
- `src/server/risk-engine/risk-agent.mjs`
- `src/server/risk-engine/evaluation.mjs`
- `src/server/agents/product-tools.mjs`
- `tests/risk-agent.test.mjs`
- `tests/risk-assist.test.mjs`
- `tests/risk-evaluation.test.mjs`
- `tests/risk-engine-db.test.mjs`
- `tests/risk-methodology.test.mjs` (جديد)
- `Audit/t13-risk-engine-methodology-2026-12-01/REPORT.md` (هذا الملف)

## أوامر التحقق وexit codes

```text
node --check ...                         exit 0
node --test tests/risk*.mjs              exit 0  — 35 tests: 33 pass, 0 fail, 2 skip (DB غير مهيأ)
node --test tests/api-contract*.test.mjs exit 0  — 228/228 pass
node --test tests/agent-*.test.mjs       exit 0  — 77 tests: 75 pass, 0 fail, 2 skip
node --test tests/governance*.test.mjs   exit 0  — 34 tests: 32 pass, 0 fail, 2 skip
npm run build                            exit 0  — 67 public pages
git diff --check                         exit 0
```

## حالة القبول (بدون تغيير المقام)

| المعيار/الشرط | الحالة | الدليل/الحد |
|---|---|---|
| Fixtures لكل درجة وedge | PASS محلي | 9 خلايا + 3 درجات + مدخلات 0/4/1.5/string/null؛ `tests/risk-methodology.test.mjs` |
| Residual calculation documented | PASS محلي | `RESIDUAL_DOCUMENTATION` + اختبار عدم التخفيض بعدد الضوابط |
| Benchmark بمقامات وثقة وحدود fairness | PASS محلي | Wilson 95% + denominators + fairness_limits؛ `risk-evaluation.test.mjs` |
| Draft غير تشغيلي عند غياب اعتماد | PASS محلي | `operational:false` في `evaluate`/`METHOD`/`json_advisory` |
| Rollback invalidation | PASS محلي | `methodologyRollbackImpact` + `METHODOLOGY_REVIEW_REQUIRED` + رفض القبول |
| Risk Agent متعدد الأدوات + JSON advisory | PARTIAL | 6 أدوات وadvisory؛ فهرس الأدلة الافتراضي فارغ لعدم وجود مخزن أدلة مؤسسي موصول |
| Human acceptance evidence | PARTIAL | digest حتمي واختبار اصطناعي؛ لا سجل قبول حي في DB |
| Owner-approved methodology | BLOCKED | لا يوجد قرار اعتماد مالك فعلي في رسالة المالك أو المستودع؛ المقدم في الاختبارات اصطناعي فقط |
| DB/staging/production | NOT VERIFIED | اختبارا DB skipped لغياب `RISK_ENGINE_TEST_DATABASE_URL`/`RISK_ENGINE_RESIDUAL_TEST_DATABASE_URL`؛ لا كتابة خارجية |

**المقام:** لم يتغير. لم يُضف route أو method؛ العقد بقي `71/118/90` كما هو. لم يُعدّل `openapi` أو catalog.

## خطة التراجع

1. **كود:** إرجاع الملفات المعدلة إلى HEAD الحالي (`git restore -- <files>`) وحذف `tests/risk-methodology.test.mjs` وهذا التقرير. لا commit ولا push، لذا لا حاجة لإعادة كتابة تاريخ.
2. **منهج:** إعادة الحقن إلى `METHOD` (المسودة) في أي wiring مستقبلي؛ `methodologyRollbackImpact` يحدد المراجعات والاعتمادات المتأثرة، و`METHODOLOGY_REVIEW_REQUIRED` يمنع قبولًا جديدًا.
3. **مراجعات/منح:** لا حذف؛ تُعلَّم للمراجعة عبر `rollback_impact` وتُرفض أي محاولة قبول جديدة حتى إعادة التقييم.
4. **بيانات:** لا تغيير DB في هذه المهمة؛ لا rollback بيانات مطلوب.

## حدود وادعاءات

- لا ادعاء اعتماد مالك أو معايرة إحصائية أو امتثال ISO/سدايا.
- لا ادعاء أن `calibrated-likelihood-impact-v2` تشغيلي؛ هو معلن فقط حتى قرار مالك مكتمل.
- لا أسرار ولا بيانات عملاء في التعديلات أو المخرجات.
