# R10.0 — Security regression

**الحالة:** PARTIAL؛ لا تدقيق أمني شامل ولا قبول production. لا تغييرات في سياسات auth أو الحوكمة.

## نتائج مؤكدة

| الشدة | النتيجة | الدليل/الأثر | الإجراء |
|---|---|---|---|
| P1 — availability | دومين الإنتاج يوجّه إلى Static Site مع أن مسارات auth/app/API تتطلب SSR؛ 404 موثق | Cloudflare DNS + Render publish path + Astro SSR config + smoke observations | خطة التحويل في `DEPLOYMENT-PLAN.md`؛ لا cutover قبل جاهزية Node |
| P1 — deploy integrity | build commit `69e872c…` فشل لأن `AIGAS_RELEASE_SHA` المعلن `7205090…` | Render build logs; release guard مصدره safeguards | صحح release pin فقط بعد موافقة وخلي provenance guard يعمل |
| P1 — readiness | direct-origin `/readyz/` أعاد 503 في فحص سابق؛ نتيجة fetch لاحقة قديمة متضاربة | endpoint results/date/commit mismatch | أعد فحص non-cached على origin وحقق dependencies قبل التحويل |
| P2 — cache policy | قاعدة bypass للـprivate `/auth/*`, `/app/*`, `/api/*` لا تشمل `/demo/*`; middleware يضع no-store للبوابات الخاصة، لكن لا تحقق live بعد SSR cutover | Cloudflare cache settings + `src/middleware.ts`; الحالية `/demo` 404 static | قبل cutover تحقق `Cache-Control`, `CF-Cache-Status`, Set-Cookie؛ أضف demo to bypass فقط بموافقة |
| P2 — transport policy | Cloudflare: `always_use_https=off`, min TLS 1.0, HSTS off حسب settings snapshot | Cloudflare Zone Settings | تغييرات أمان مهمة لكن مستقلة؛ قدّم rollout منفصل وتحقق clients/redirects |
| P2 — dependency signal | Render سجل 5 moderate vulnerabilities عند build (package manager summary) | build output؛ تفاصيل advisory/version غير متاحة ضمن evidence | شغل `npm audit --omit=dev`/triage على commit فعلي وفق policy؛ لا تحديثات عشوائية |

## اختبارات محلية

- `npm run build`: PASS.
- `npm run typecheck`: PASS، 0 errors، 13 hints.
- `npm run test:links`: PASS، 9/9 suites؛ 73 صفحات و298 targets فريدة و132 server routes.
- `npm run test:trial:workspace:unit`: PASS، 25/25.
- `npm run test:healthz`: BLOCKED بسبب `listen EPERM` على loopback؛ التقرير يتضمن 3 تكاملات بيئية fail وskip واحد.
- `npm run test:security:smoke`: BLOCKED بسبب `listen EPERM`.

هذه الاختبارات لا تثبت CSRF/cookies/RLS/OAuth/headers الحية. لا أرقام عن Security Score أو WCAG أو production acceptance.

## حدود التغطية

لم يُنفذ dynamic scan، dependency advisory triage، penetration testing، secrets audit كامل، OAuth، account isolation، RLS verification، session fixation، SSRF أو CSP test على runtime منشور. لا تكشف ملفات أو قيم secrets. لا تعطيل للمصادقة أو الحوكمة أو release guard.
