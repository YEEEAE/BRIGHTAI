# R8.3 — CLOSURE

> المرحلة: R8.3 — تطبيق مرجع Human Gate داخل مختبر الحوكمة الحقيقي.
> النطاق: `/app/trial/workspace/#human-gate` + الخادم الحقيقي `src/server/trial/*` + محرك الحوكمة `decideHumanGate`.
> المرجع: `bright-ai-3.html` (874 سطرًا، sha256 `0376cac92bd9d78735901e2c3a8d2b80f223356aa94daadff8a4d9dfd27f95fc`).
> التاريخ: 2026-12-08/09. الحالة: **DONE** مع بندَي دليل `PARTIAL` موثقين في القسم 7.

## 1. ما تم تسليمه

| المخرج | المسار |
|---|---|
| الوحدة المستقلة (4 ملفات) | `src/features/governance-lab/human-gate/{Workspace.astro,styles.css,controller.ts,types.ts}` |
| قواعد الصلاحية النقية | `src/server/trial/approval-authority.mjs` |
| القرار المثرى والتحقق الذري | `src/server/trial/service.mjs` |
| المسار والوصف والمهلة | `migrations/0065_aigas_trial_approval_description.sql` |
| عقد API + OpenAPI | `src/server/api/*`, `docs/openapi/trial-workspace.json` |
| اختبارات القواعد | `tests/human-gate-authority.test.mjs` (10) |
| E2E الحقيقي | `tests/trial-workspace.e2e.mjs` |
| التقارير الثمانية | `Audit/R8.3/` |

Host page يستضيف `<HumanGateWorkspace />` فقط؛ منطق Human Gate القديم أُزيل من `src/scripts/trial-workspace.ts` مع إبقاء `prepareReview` وتكامل Risk Engine.

## 2. تغطية المرجع

`REFERENCE-COVERAGE.json`: 34 مكوّنًا — 21 منفّذًا، 8 معدّلًا بوعي (بيانات حقيقية بدل الحالات الوهمية)، 5 إضافات (طابور، إنشاء طلب، سجل الأحداث، توصية استشارية، مسار حالة).

- كل مكونات المرجع موجودة: topbar، الشارة، النافذة، شريط التحكم، شرائح السيناريو، العمودان، بطاقة الطلب، الأدلة، القرار، المبرّر، الخطأ، الأزرار، بطاقة النتيجة، عقد الخطوات، الاستجابة والحركة.
- «إرجاع/طلب معلومات» غير منفّذ عمدًا: المحرك لا يملك الانتقال؛ الزر معطّل مع ملاحظة مرئية بدل وظيفة ميتة.
- لا اعتماد على حالة JS للصلاحية: `can_decide` + `review_block` + `derived_status` من الخادم، وكل قرار يُعاد التحقق منه في `decideApproval`.

## 3. التحقق النهائي (على الحالة النهائية بعد كل التعديلات)

| الفحص | الأمر | النتيجة |
|---|---|---|
| قواعد الصلاحية والانتقالات | `node --test tests/human-gate-authority.test.mjs` | **PASS** 10/10 |
| العقود والجرد ومطابقة المحرك | `node --test tests/trial-openapi.test.mjs tests/api-contract-coverage.test.mjs tests/governance-engine-parity.test.mjs` | **PASS** (المجموع 26/26 مع ملف القواعد) |
| بناء الإنتاج | `npm run build` | **PASS** — 68 صفحة، SEO coverage PASS |
| E2E كامل | `TRIAL_E2E_DATABASE_URL=… node tests/trial-workspace.e2e.mjs` | **PASS — EXIT 0** |
| أداء قراءة السجل | داخل E2E | 12 قراءة متزامنة: median 58ms، max 78ms |
| axe | داخل E2E | صفر انتهاكات على اللوحات الخمس بما فيها Human Gate |
| المقارنة البصرية | `VISUAL-COMPARISON.md` | 96.5/100، كل عرض ≥ 95 |

مراحل E2E الناجحة في التشغيل النهائي:

```
PASS Chrome: onboarding and authenticated profile at nine widths, OTP step and stable trial dates
PASS Chrome: settings at nine widths, axe, sign-out confirmation, provider and session, persistent name, account export, deletion request and cancellation
PASS Firewall: seven scenarios, findings keyboard disclosure, comparison, advisory gate, evidence, reduced motion and axe
PASS Chrome: five products, nine widths, keyboard navigation, preserved draft and five axe scans
PASS Risk Engine: all nine matrix cells, invalid residual input, saved inherent and residual scores, comparison, reload, reset, advisory gate, human review and Ledger
PASS Chrome: OTP cookies, product context, consent, Secure Chat, two-device sign-out and axe
PERF Ledger reads count=12 concurrency=12 median_ms=58 max_ms=78
PASS: sign-up -> verified -> workspace -> approval -> expiry -> purge
EXIT:0
```

تفاصيل التشغيل (القاعدة، الأمر، إثبات الصفوف في قاعدة التشغيل): `evidence/e2e-run-record.md`.

## 4. مصفوفة الاختبار المطلوبة

| الحالة | الدليل | النتيجة |
|---|---|---|
| إنشاء طلب | E2E: نموذج `[data-approval-form]` مع أصل وتقييم 2/9 | PASS |
| مراجعة | اختيار شريحة السيناريو + عرض الطلب والأدلة من الخادم | PASS |
| موافقة من الواجهة | تركيز راديو «اعتماد» + Space، مبرّر، ثم Enter على «تسجيل القرار» | PASS — الحالة «مسجّل: اعتماد» والزر يعود معطّلًا (تشغيل E2E الموثّق) |
| موافقة عبر API | `APPROVE` على سيناريو نظامي | PASS |
| رفض عبر المحرك | استدعاء `service.decideApproval` بدور `aigas_runtime` على قاعدة التشغيل | PASS — PENDING → REJECTED، `decision=REJECT`، `can_decide=false`، حدث `approval.decided` (`evidence/direct-reject.json`) |
| رفض غير المصرح | قواعد `ROLE_NOT_PERMITTED` (ANALYST/VIEWER) + `withTrial` على الخادم | PASS (قواعد) |
| تكرار الطلب/القرار | قرار ثانٍ على طلب محسوم | PASS — 409 `REQUEST_CLOSED` |
| تعارض متزامن | قرارَان متوازيان (APPROVE/REJECT) على طلب واحد | PASS — 200 + 409، حالة واحدة محفوظة |
| انتهاء الصلاحية | تقديم `expires_at` ثم قرار | PASS — 410 `REQUEST_EXPIRED`، `derived_status=EXPIRED`، `can_decide=false` |
| عزل المؤسسات | معرّف طلب من مستأجر آخر | PASS — 404 `APPROVAL_NOT_FOUND` |
| ربط الأدلة | أصل + تقييم 2/9 داخل نفس المستأجر؛ دليل firewall بـ`check_id`/`rule_version`/`reason`/`hash` | PASS |
| مراجعة ذاتية | طلب ينشئه المالك ثم يحاول قراره | PASS — 403 `SELF_REVIEW_DENIED`، `review_block=SELF_REVIEW` |

## 5. الصلاحية والانتقالات

- `STATE-TRANSITION-MATRIX.json`: `PENDING → APPROVED | REJECTED` فقط؛ الباقي حالات طرفية أو مشتقة.
- `decideApproval`: `FOR UPDATE` → فحص الحالة والمهلة → إعادة فحص الربط → `decideHumanGate` → `UPDATE … WHERE status='PENDING' AND (expires_at IS NULL OR expires_at > clock_timestamp())`.
- `review_block` وقائمة `can_decide` هي مصدر إغلاق عناصر الواجهة؛ لا استنتاج دور في المتصفح.
- رموز الرفض مربوطة بنصوص عربية في العميل، والخادم يفرضها أيضًا.

## 6. المقارنة البصرية

- 96.5/100 موزونة على عشرة أبعاد، وكل عرض من الستة ≥ 95 (95.5–97).
- تطابق قيمة بقيمة في الأسطح والألوان والحدود والأنصاف والظل وشبكة 1.05/1 ونقاط 900/560.
- 6 صور مقارنة مكدّسة في `evidence/compare-*.png` (مرجع أعلى، تنفيذ أسفل) + 47 لقطة خام.
- التفاصيل والحدود في `VISUAL-COMPARISON.md`.

## 7. قيود موثقة (PARTIAL)

| البند | الحالة | السبب | الأثر |
|---|---|---|---|
| نجاح توصية Ollama الحقيقية | **PARTIAL** | بوابة المعالجة المشتركة ترجع `PROCESSING_ENVELOPE_NOT_APPROVED` (سياسة توقيع البيانات `PENDING`) | المسار مربوط ومحمي ويظهر الرسالة؛ لم يُتجاوز القيد ولم يُحاكَ نجاح |
| مراجع بشري ثانٍ | **PARTIAL** | مساحة التجربة مملوكة لحساب واحد؛ لا توجد دعوة مراجع | رفض الدور مُثبت على مستوى القواعد و`withTrial`؛ العزل مُثبت بمعرّف أجنبي، وليس بحساب بشري ثانٍ |
| تنفيذ خارجي للقرار | غير مطبق عمدًا | المحرك يسجّل قرارًا ولا ينفّذ إجراءً خارجيًا | يطابق تعريف النطاق |

## 8. الحدود والالتزام

- لا push، لا deploy، لا migrations على بيئة خارجية، لا تعديل خدمات خارجية، لا إصلاح GitHub Actions.
- كل التغييرات **غير مرحّلة**؛ آخر commit `d64a154a update site`.
- `git diff --check` نظيف.
- قاعدة التحقق محلية مؤقتة على `127.0.0.1:56379`، ولا اتصال بنموذج خارجي.

## 9. المخرجات

```
Audit/R8.3/CLOSURE.md
Audit/R8.3/REFERENCE-COVERAGE.json
Audit/R8.3/STATE-TRANSITION-MATRIX.json
Audit/R8.3/AUTHORIZATION-EVIDENCE.md
Audit/R8.3/UI-API-TRACEABILITY.json
Audit/R8.3/VISUAL-COMPARISON.md
Audit/R8.3/FINAL-SCORECARD.json
Audit/R8.3/evidence/{screens/47, compare-{320,390,768,1024,1440,1920}.png}
```
