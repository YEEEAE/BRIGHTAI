# R8.3 — Authorization Evidence

> النطاق: Human Gate داخل مساحة التجربة الحقيقية (`/app/trial/workspace/#human-gate`).
> التاريخ: 2026-12-08. الحالة النهائية للتحقق موثقة في `CLOSURE.md` و`FINAL-SCORECARD.json`.

## 1. قاعدة السلطة

- الواجهة لا تقرر الصلاحية. كل عنصر قرار يعتمد على حقول الخادم: `can_decide`, `review_block`, `derived_status`.
- المصدر النقي للقواعد: `src/server/trial/approval-authority.mjs`.
- مصدر القرار الفعلي: `src/engines/governance/index.mjs#decideHumanGate` داخل معاملة `decideApproval`.
- الحفظ: `UPDATE public.aigas_trial_approvals ... WHERE status='PENDING'` مع تحقق المهلة داخل نفس الجملة.
- أي محاولة قرار تتجاوز الحقول أعلاه تُرفض على الخادم بـ403/409/410، ولا تُخفى في الواجهة فقط.

## 2. سلسلة قرار الخادم (بالترتيب)

1. `withTrial(identity, tenant, 'decide')` يحل مساحة مالك الحساب، يثبّت `aigas.tenant_id`، ويتحقق من الدور ومن نافذة الكتابة.
2. `can(role, 'decide')`: فقط `ADMIN` و`APPROVER`؛ `ANALYST` و`VIEWER` مرفوضان.
3. قفل صف الطلب `SELECT ... FOR UPDATE`.
4. `status === 'PENDING'` وإلا `REQUEST_CLOSED` (409).
5. `expires_at > now` وإلا `REQUEST_EXPIRED` (410).
6. إعادة التحقق من ربط الأصل/التقييم داخل نفس المستأجر؛ عدم التطابق `BINDING_INVALID` (409).
7. `decideHumanGate` يتحقق من القرار والمبرّر ومن فصل المهام لمقدم الطلب غير النظامي.
8. `transitionAllowed(PENDING, target)`.
9. `UPDATE` شرطي ذري؛ إن لم يُحدَّث صف → `STATE_CONFLICT` (409).
10. إلحاق حدث `approval.decided` في Ledger، ثم محاكاة Secure Chat فقط للسيناريو النظامي المعتمد.

## 3. فصل المهام

- الطلبات النظامية الثلاثة (`seeded=true`, `requested_by=NULL`) يقبلها الحساب المالك لأنها ليست طلبه.
- الطلب الذي ينشئه المستخدم عبر النموذج يُحفظ بـ`requested_by = identity.userId`، فيُعاد `can_decide=false` مع `review_block=SELF_REVIEW`.
- `decideApproval` يمرّر `requested_by` الفعلي (لا يخفيه) إلى محرك الحوكمة، فيرفض `SELF_REVIEW_DENIED` (403).
- الواجهة تعرض نص فصل المهام وتغلق عناصر القرار بدل إظهار أزرار تفشل.

## 4. المهلة ونافذة الكتابة

- `approvalExpiresAt` يستخدم `approval.expires_at` ثم `lifecycle.expires_at`.
- `approvalExpired` يعيد `true` عند تجاوز المهلة أو إغلاق `can_write`.
- `derivedApprovalStatus` يحوّل `PENDING` المنتهي إلى `EXPIRED` للعرض والقرار، دون كتابة حالة جديدة.
- `explainTrialApproval` يعيد فحص الحالة والمهلة والربط **بعد** استدعاء النموذج وقبل إلحاق الدليل.

## 5. عزل المؤسسات وربط الأدلة

- كل استعلامات `approval`/`asset`/`assessment` مقيّدة بـ`tenant_id` من مساحة المالك، وRLS يفرض `aigas_tenant_scope`.
- `approvalAccess` و`bindingIsValid` يرفضان أي أصل أو تقييم غير موجود أو لأصل مختلف.
- دليل Firewall يُقرأ من حدث `firewall.checked` المرتبط بنفس `correlation_id` ويحمل `check_id`, `rule_version`, `reason`, `evidence_hash`, `evidence_event` — لا مطابقة تقريبية.
- التوصية الاستشارية تُلحق حدثًا في Ledger بـ`authority: 'ADVISORY_ONLY'` ولا تغيّر الحالة.

## 6. التوصية الاستشارية

- المسار: `POST /app/api/trial/workspace/approvals/{approvalId}/advisory`.
- تمر عبر بوابة المعالجة المشتركة `runLocalAdvisory` وتتحقق من مخرجات النموذج بـ`inspectChatText`/`scanAll`.
- عند غياب اعتماد سياسة البيانات تُرجع `PROCESSING_ENVELOPE_NOT_APPROVED` (403). هذا قيد حقيقي موثق، ولم يُتجاوز أو يُحاكى كنجاح.

## 7. ما لا تفعله الواجهة

- لا تحدد الدور محليًا.
- لا تختار القرار مسبقًا.
- لا تفعّل «إرجاع» أو «طلب معلومات» لأن المحرك لا يملك الانتقال؛ الزر معطّل مع توضيح السبب.
- لا ترسل قرارًا بلا مبرّر أو بلا اختيار صريح.
- لا تعرض أدلة أصل/تقييم غير مرتبطة بالطلب.

## 8. أدلة التحقق

| الدليل | الأمر/الملف | النتيجة |
|---|---|---|
| قواعد الصلاحية والانتقالات | `node --test tests/human-gate-authority.test.mjs` | PASS (10 اختبارات) |
| توقيع العقود والجرد ومطابقة المحرك | `node --test tests/trial-openapi.test.mjs tests/api-contract-coverage.test.mjs tests/governance-engine-parity.test.mjs` | PASS (ضمن 26/26 للمجموعة الكاملة) |
| قرار اعتماد من الواجهة بلوحة المفاتيح (تركيز + Space + مبرّر + Enter) | `tests/trial-workspace.e2e.mjs` | PASS (تشغيل E2E الموثّق) |
| قرار رفض عبر المحرك الحقيقي | `service.decideApproval` بدور `aigas_runtime` على قاعدة التشغيل | PASS — `REJECTED` + حدث `approval.decided` |
| رفض القرار الثاني على طلب محسوم | `tests/trial-workspace.e2e.mjs` | PASS (409 `REQUEST_CLOSED`) |
| رفض المراجعة الذاتية | `tests/trial-workspace.e2e.mjs` | PASS (403 `SELF_REVIEW_DENIED`) |
| قراران متزامنان على طلب واحد | `tests/trial-workspace.e2e.mjs` | PASS (200 + 409، حالة واحدة) |
| انتهاء صلاحية الطلب | `tests/trial-workspace.e2e.mjs` | PASS (410 `REQUEST_EXPIRED`، `derived_status=EXPIRED`) |
| عزل المؤسسات على معرّف طلب أجنبي | `tests/trial-workspace.e2e.mjs` | PASS (404 `APPROVAL_NOT_FOUND`) |
| بناء الإنتاج | `npm run build` | PASS (68 صفحة) |

## 9. قيود معروفة

- مساحة التجربة مملوكة لحساب واحد؛ لا توجد دعوة مراجع ثانٍ. لذلك رفض «دور غير مصرح» يُثبت على مستوى القواعد النقية (`ROLE_NOT_PERMITTED`) وعلى مستوى `withTrial`، بينما العزل بين الحسابات يُثبت بـ`TRIAL_NOT_STARTED`/404 لحساب لا يملك المساحة.
- لا يوجد تنفيذ خارجي للقرار؛ الحالة النهائية هي سجل قرار فقط.
