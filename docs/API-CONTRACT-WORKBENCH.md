# Developer Workbench — توليد العقد والتحقق منه

> المصدر الوحيد للحقيقة: `src/server/api/routes.mjs`, `src/server/api/request-schemas.mjs`, `src/server/api/response-schemas.mjs`, `src/server/api/boundary.mjs`.
> الصفحة: `/demo/developer-workbench/` (noindex). الملخص: `/docs/api-contract/`.

## 1. القاعدة

- عملية واحدة لكل زوج `METHOD path` في `routes.mjs`، مع استثناء `HEAD` لأنه يُضاف آليًا لكل `GET`.
- لا يُنشأ أي مسار من الصفحة. لا وجود لأي endpoint حوكمة مخترع ولا لأي endpoint تجريبي غير مسجّل.
- كل مثال مربوط بعقد طلب/استجابة فعلي. الأمثلة التي لا تُنفَّذ من الصفحة العامة موسومة **محاكاة**، وليست ادعاء تشغيل حي.

## 2. التوليد

`src/server/api/contract-catalog.mjs` يبني `contractCatalog`:

1. يقرأ `routes` من `routes.mjs`.
2. يشتق مخطط الطلب من `requestSchemaFor(path, method)` (ومخططات `observability`/`csp-report` الخاصة).
3. يشتق مخطط الاستجابة من `responseSchemas[`${method} ${path}`]`.
4. يحوّل المخططين إلى JSON Schema عبر `z.toJSONSchema()`.
5. يولّد مثال طلب اصطناعيًا بالحقول المطلوبة فقط، ثم يتحقق منه ذاتيًا في الاختبار.
6. يضيف بيانات التفويض والنطاق والحدود والأخطاء والإصدار من قواعد معلنة في نفس الملف.

## 3. قواعد البيانات الوصفية

| الحقل | القاعدة |
|---|---|
| `auth` | `/healthz` و`/readyz` عام؛ `/api/*` عام محدود؛ `/auth/api/*` جلسة/عام حسب العملية؛ `/app/api/operator/*` مشغّل؛ بقية `/app/api/*` مساحة عمل. |
| `scope` | لا يُقبل `tenantId` أو `role` من الجسم؛ يُشتق من الجلسة والصلاحية المخزّنة. |
| `bodyLimit` | من حدود `readJsonObject` الفعلية: Kernel 4096، Auth/Risk/Human Gate/Ledger 8192، Firewall 18000، Secure Chat 131072، الاستفسار 9000، Observability 256، CSP 8192. |
| `rateLimit` | كتابات Kernel: 60/دقيقة لكل مستخدم وعملية (حارس إساءة، ليس حصة). |
| `idempotency` | `Idempotency-Key` فقط على مسارات الإنشاء المعلنة في `boundary.mjs`؛ وإلا يُشار إلى مفتاح العقد الداخلي أو غياب عقد إعادة عام. |
| `errors` | شريحة من `aigas-error-v2` حسب العائلة والطريقة؛ ليست قائمة حصرية لكل حالة منتج. |
| `version` | `API_CONTRACT_VERSION`؛ تُرفع مع تغيير موثق فقط. |

## 4. التحقق

```sh
npm run build
node --test tests/api-contract-catalog.test.mjs
node --test tests/api-contract.test.mjs
node tests/governance-demo-browser.e2e.mjs
```

الاختبار يثبت:

- كل زوج `METHOD path` في `routes.mjs` يظهر مرة واحدة في الكتالوج (بلا `HEAD`).
- لكل عملية `auth` و`scope` و`success` و`errors` و`limits` و`version` ومخطط ومثال.
- كل مثال طلب يمر عبر مخطط الطلب الفعلي.
- لا يوجد `/api/governance/evaluate` في الكتالوج أو الأمثلة.
- لا يوجد bearer token حقيقي؛ الاستخدام الوحيد `<workspace-session>` أو `<session-cookie>`.
- صفحة Workbench و`/docs/api-contract/` تُرجعان 200 محليًا (HTTP probe).

## 5. حدود

- لا تُنفّذ الصفحة أي طلب شبكي. زر «محاكاة محلية» يعرض جسمًا اصطناعيًا من مخطط الاستجابة فقط.
- التنفيذ الحقيقي يتم من عميل موثّق عبر `apiBoundary` و`authenticate` والصلاحية والحصة المخزّنة.
- العمليات المعطّلة صراحةً (مثل `POST /api/public-demo/groq-sandbox`) تظهر كـ`503` ولا تُقدَّم كنجاح.
- `HEAD` مدرج في السجل التشغيلي لكنه ليس عملية مستقلة في هذا الفهرس.

## 6. ملاحظة العدد

سجل الإطلاق السابق ذكر **108 صفوف طريقة/مسار** تاريخيًا. العدد الحالي مشتق من المصدر، ويشمل الإضافات اللاحقة (الوكلاء، etc.). لا يُعاد استخدام 108 كمقام ثابت؛ يُقرأ العدد من `contractCatalog.counts.operations`.
