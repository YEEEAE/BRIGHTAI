# R10.0 — قبول المتصفح الحي

**الحالة: BLOCKED / NOT ACCEPTED.** لا جلسة browser تفاعلية ولا مستخدم اختبار مصرح متاحان ضمن الأدلة الحالية. اتصال local browser غير متاح. الـHTTP observations السابقة أدلة route/status محدودة وليست browser acceptance.

## الأدلة التي يمكن اعتمادها

- HTTP status observations على `brightai.live` محفوظة في `evidence/live-route-observations.json`; الصفحة الرئيسية و`/demo/governance/` أجابتا 200؛ صفحات/واجهات SSR أجابت 404 على static origin.
- Node URL فُحص سابقًا: `/healthz/` 200 و`/readyz/` 503، مع conflicting stale fetch في تاريخ/commit مختلف. لا تستخدم نتيجة `/readyz` القديمة لإعلان READY.
- QA محلي: build، typecheck، link tests، وtrial workspace unit PASS كما في `evidence/local-verification.json`.
- لا screenshot ولا browser trace ولا authenticated session متاحة؛ لم يتم قبول RTL/responsive/keyboard/screen-reader أو analytics consent.

## قائمة القبول المطلوبة — لم تُجر

| البيئة/المسار | شرط قبول | النتيجة |
|---|---|---|
| Production `/` و`/demo/governance/` | المحتوى الصحيح وSEO/canonical وcookie banner/consent | PARTIAL HTTP 200 فقط; browser acceptance NOT RUN |
| `/demo/{five products}/` | مستخدم مصرح، auth gate، returnTo آمن، workspace بعد الدخول | 404 حالي؛ NOT ACCEPTED |
| `/auth/sign-in/`, `/auth/trial/`, `/auth/google/*` | forms, errors, CSRF/cookies, real provider callback | 404/current routing; NOT RUN |
| `/app/trial/workspace/`, profile/settings | isolation, unauthorized, session expiry, responsive, keyboard | 404/current routing; NOT RUN |
| APIs | correct method/status/schema, cache/no-store, rate limiting | browser/API E2E NOT RUN |
| All 5 products | UI → backend → approved inference/decision → UI + immutable evidence | NOT RUN; see `FIVE-PRODUCT-E2E.json` |

لا ينبغي تكرار QA الإنتاجي الحالي قبل حل root cause. بعد موافقة المالك وخطوات الخطة: شغل manual browser acceptance على origin staging مع حساب اختبار، ثم public production بعد cutover؛ احتفظ screenshot/trace خالية من بيانات حساسة. المستخدم النهائي لا يعتمد من `npm build` وحده.