# T-09 — نقطة قياس حالة التحليلات

- **التاريخ:** 2026-12-02
- **HEAD:** `a9b722174f418dc2f746c52b4cc1e1d0b5ddff92`
- **الحالة:** PARTIAL — مصدرًا DONE، حيًا BLOCKED (T-01)

## القياس الحي (2026-12-01T22:23Z)

| المسار | الحالة |
|---|---|
| `https://brightai.live/api/measurement-status` | 404 HTML |
| `https://brightai.live/api/measurement-status/` | 404 HTML |
| `https://brightai.live/healthz/` | 404 HTML |
| `https://brightai.live/measurement-control.json` | 200 JSON |

رؤوس الاستجابة على المنشأ العام: `server: cloudflare` + `rndr-id`، و`x-content-type-options: nosniff` فقط، و`cache-control: public, max-age=0, s-maxage=300`، أي منشأ ساكن. المنشأ الساكن لا يشغّل `scripts/server.mjs`، ولهذا يفشل كل مسار ديناميكي بما فيه `/healthz/`.

## التشخيص

- المعالج موجود ويعمل على خدمة Node المحلية: `/api/measurement-status/` كان 200 `{"enabled":true}`، وبلا شرطة مائلة 301 — أي أن 404 الحي ليس عطلًا في المعالج ولا في مفاتيح `AIGAS_*`.
- السبب الفعلي: `brightai.live` ما زال مربوطًا بأصل ساكن (`Render Static Site`)، وT-01 (ربط النطاق بخدمة Node + نشر مصرح) BLOCKED. الوكيل لا ينشر.
- عيب داخل النطاق: صيغة `curl` في المهمة بلا شرطة مائلة كانت ترد 301 فارغة، فلا تحقق العقد حتى بعد ربط الخدمة.

## التغيير

- `src/server/observability/measurement-status.mjs`: مصدر واحد للعقد `{status, enabled, property, checkedAt}`؛ `property` معرّف GA4 العام، و`checkedAt` وقت الخادم UTC، والقتل عبر `AIGAS_MONITORING_KILL_SWITCH`/`AIGAS_GA4_KILL_SWITCH` يعطي `status: "paused"`.
- `scripts/server.mjs`: المسار بلا شرطة مائلة وبها يردان 200 من نفس المعالج داخل `apiBoundary` (request id، no-store، مظروف الخطأ) بدل تحويل الـadapter.
- `src/pages/api/measurement-status.ts` و`response-schemas.mjs`: المخطط الصارم الجديد مع رفض تناقض `status` و`enabled`.
- `public/measurement.mjs`: يقرأ الحالة فقط من العقد؛ عند 404 لا يقبل الملف الثابت إلا بعقد `measurement-control-v1`، وإلا يحذف `window.__brightaiMeasurementStatus` ويبقي أحداث التفاعل متوقفة (الرجوع المطلوب: إخفاء الحالة لا عرض حالة كاذبة). وافق `public/measurement-control.json` بعقد صريح.
- الوثائق: `docs/API-CONTRACT.md`, `docs/MEASUREMENT-SPEC.md`, `docs/EDGE-CUTOVER-RUNBOOK.md`, وسطر الخصوصية في `src/pages/privacy.astro`.

## التحقق

- `npm run build` → exit 0، 67 صفحة، `version.json: a9b722174f41`.
- `node --test tests/measurement-status-contract.test.mjs tests/measurement.test.mjs tests/privacy-measurement.test.mjs tests/ga4-attribution.test.mjs` → 40 PASS، 1 SKIP (الحي)، 0 FAIL.
- `node --test tests/api-contract.test.mjs tests/api-contract-status.test.mjs` → 210/210 PASS (يشمل تكافؤ المسار بشرطة وبلا شرطة وHEAD).
- محليًا على المنشأ المبني: `curl -s http://127.0.0.1:4791/api/measurement-status` → 200 `{"status":"enabled","enabled":true,"property":"G-9LMB4PGTWJ","checkedAt":"2026-12-01T22:22:15.829Z"}`.
- `MEASUREMENT_STATUS_LIVE_URL=https://brightai.live/api/measurement-status npm run test:measurement` → FAIL 404 (متوقع حتى T-01، وهو الدليل المطلوب على أن الاختبار يفشل عند 404).
- `git diff --check` → 0.

## شرط القبول

- **200 JSON على النطاق:** NOT VERIFIED — ينتظر تفويض نشر من SHA مصرح وربط `brightai.live` بخدمة Node (T-01)، ثم تشغيل الاختبار مع `MEASUREMENT_STATUS_LIVE_URL`.
- **الواجهة بلا خطأ في الكونسول:** مصدرًا لا يفشل القارئ عند غياب الحالة (يحذف الحالة ولا يرمي)، لكن خطأ الشبكة 404 نفسه يبقى في كونسول الحي حتى النشر. لا واجهة تعرض حالة كاذبة.
