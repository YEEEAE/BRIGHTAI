# T-01 — تحقق عقد المنشأ قبل ربط النطاق

- **الالتزام المحلي / main على GitHub:** `60acfe1d1f116b55a1cc6c60d1fcca81a7731104`
- **الخدمة المرشحة:** `brightai-r51-audit` (`srv-dc400fk9v7es73df3cc0`، ohio، free) — هي الخدمة الوحيدة المسماة في `render.yaml`
- **النطاق:** `brightai.live` / `www.brightai.live`
- **وقت القياس:** 2026-12-01T19:11Z (ملف `STAMP.txt`)
- **الحكم:** `ORIGIN_CONTRACT: BIND_BLOCKED COMMIT_MISMATCH`

## 1. ناتج `npm run verify:origin`

الأمر كما ورد في البرومبت (`-- --url <origin>`) لا يكفي: السكربت يقرأ العنوان كوسيط موضعي ويشترط
`--dns-target` (وإلا `exit=2`). الناتج محفوظ في `verify-candidate-usage.txt`:

```
verify-origin-contract: at least one --dns-target is required; a bind without the intended CNAME target is not verifiable
exit=2
```

الصيغة الفعلية المستخدمة (`verify-candidate.txt`):

| الفحص | النتيجة | السبب |
|---|---|---|
| expected_commit | PASS | — |
| canonical_service | PASS | خدمة Node واحدة في `render.yaml` |
| origin.host | PASS | host = المنشأ القانوني |
| healthz.get | **FAIL** | `COMMIT_MISMATCH` — يعيد `a9f19598…` |
| healthz.head | PASS | — |
| readyz.get | **FAIL** | `COMMIT_MISMATCH` — يعيد `a9f19598…` |
| readyz.head | PASS | — |
| readyz.release_consistent | PASS | `consistent=true` (داخل الخدمة فقط) |
| readyz.service_identity | PASS | `name=brightai-r51-audit` |
| app.get | PASS | 503 وليس 404 |
| app.head | PASS | 503 وليس 404 |
| dns.target[0] | PASS | CNAME مطابق للمنشأ القانوني |

## 2. الحالة الحية للمرشح

`GET https://brightai-r51-audit.onrender.com/readyz/` → 200

```json
{"schema":1,"version":"2.0.0","commit":"a9f19598c3e99087525bb84f3ce463decf250ede",
 "status":"ready","state":"ready",
 "dependencies":{"database":"READY","auth":"READY","authProbe":"ACTIVE","portal":"DISABLED"},
 "release":{"commit":"a9f19598…","consistent":true,
   "artifact":{"present":true,"commit":"a9f19598…","builtAt":"2026-11-30T14:15:10.838Z","node":"v22.23.5"},
   "deploy":{"id":null,"imageDigest":null,"claimedCommit":"a9f19598…"}},
 "service":{"id":"srv-dc400fk9v7es73df3cc0","name":"brightai-r51-audit","type":"web"},"error":null}
```

- `/healthz/` → 200 `{"status":"ok","version":"2.0.0","commit":"a9f19598…"}`
- `/app/` → 503 HTML (بوابة معطّلة، ليست 404) — العقد سليم على المنشأ نفسه.
- `a9f19598c3e99087525bb84f3ce463decf250ede` **غير موجود في هذا المستودع** (`git cat-file` يفشل)، وليس سلفًا لـ`main`.
  آخر بناء للأثر هو `2026-11-30T14:15:10Z`، أي أن الخدمة لم تُعد نشرها بعد ذلك.

## 3. الحالة الحية للنطاق (قبل أي تغيير)

`npm run verify:origin -- https://brightai.live …` (`verify-domain.txt`):

```
FAIL origin.host            [ORIGIN_HOST_NOT_CANONICAL]
FAIL healthz.get/.head      [SURFACE_404]
FAIL readyz.get/.head       [SURFACE_404]
FAIL readyz.*               [RELEASE_INCONSISTENT, ORIGIN_SERVICE_MISMATCH]
FAIL app.get/.head          [APP_SURFACE_404]
ORIGIN_CONTRACT: BIND_BLOCKED ORIGIN_HOST_NOT_CANONICAL,SURFACE_404,RELEASE_INCONSISTENT,ORIGIN_SERVICE_MISMATCH,APP_SURFACE_404
```

`dig brightai.live` يعيد عناوين Cloudflare فقط (A)، لا CNAME ظاهرًا. الاستجابات الثلاث محفوظة
بايتًا في `domain/*.body` (كلها صفحة HTML ساكنة بحجم 12706 بايت).

## 4. التحقق المحلي (الخطوة 2)

`npm run build` → `version.json: 60acfe1d1f11` ثم `PORT=4321 HOST=127.0.0.1 npm start`:

| المسار | الحالة | الملاحظة |
|---|---|---|
| `/healthz` و`/healthz/` | 200 JSON | `{"status":"ok","version":"2.0.0","commit":"60acfe1d…"}` |
| `/readyz` و`/readyz/` | 503 JSON | **ليس** عقد الجاهزية الكامل — انظر الملاحظة أدناه |
| `/app/` | 503 HTML | «البوابة غير متاحة مؤقتًا» وليس 404 |

**ملاحظة عقدية (لم يُعدّل كود):** عند فشل الجاهزية محليًا يعيد المسار مظروف خطأ API
(`{"code":"SERVICE_UNAVAILABLE",…,"requestId":…}`) بدل المخطط الثابت الذي يعلنه
`src/server/kernel/health-endpoint.mjs` (`schema/status/state/dependencies/release/service`).
السبب أن `apiBoundary` في `scripts/server.mjs` يعيد تغليف أي استجابة `>=400`. على المرشح الحالي
الأمر غير ظاهر لأن الجاهزية 200. هذا انحراف في مسار الفشل يستحق بندًا مستقلًا.

## 5. لماذا لم يُنفَّذ الربط (الخطوة 3)

سببان مستقلان، كل واحد يكفي:

1. **العقد مرفوض:** `/readyz/` يعيد `ready` لكن commit الخدمة `a9f19598…` لا يساوي `main`
   `60acfe1d…`. شرط البرومبت نص على «`ready` وSHA متوقعًا»، وهو غير متحقق.
2. **لا صلاحية لوحة/API:** أداة Render MCP أعادت `unauthorized` عند `list_workspaces`، ولا توجد
   أصلًا أداة لإدارة النطاقات المخصصة في المجموعة المتاحة. الربط من «لوحة Render» خارج قدرة الوكيل.

لم يُنشأ أي خدمة ثالثة، ولم يُلمس `render.yaml`، ولم يُعدّل كود المنتج، ولم تُلمس قاعدة البيانات.

## 6. الرجوع

لم يُنفَّذ أي تغيير على النطاق أو الخدمة، فلا شيء يُرجَع. الحالة الحالية للنطاق (المنشأ الساكن)
محفوظة كما هي عند 2026-12-01T19:11Z في `domain/`، وهي المرجع للمقارنة بعد أي ربط لاحق.

## 7. المفتوح

- إعادة نشر `brightai-r51-audit` من `main` (`60acfe1d`) — حينها يتغيّر `commit` في `/readyz/` إلى SHA مطابق.
- معالجة انحراف مسار فشل `/readyz/` (مظروف API يحجب العقد) في برومبت مستقل.
- تفويض حساب Render للوكيل، أو تنفيذ الربط يدويًا من اللوحة بعد نجاح `BIND_ALLOWED`.
