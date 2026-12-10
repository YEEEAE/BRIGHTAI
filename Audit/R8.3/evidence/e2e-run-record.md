# R8.3 — E2E Run Record

> تشغيلان كاملان ناجحان لـ`tests/trial-workspace.e2e.mjs` على قاعدة تحقق محلية مؤقتة.
> التاريخ: 2026-12-09. PostgreSQL 18 على `127.0.0.1:56379`.

## الأمر

```bash
DB=r83_final_$(date +%s)
createdb -h 127.0.0.1 -p 56379 -U postgres "$DB"
TRIAL_E2E_DATABASE_URL="postgres://postgres@127.0.0.1:56379/$DB" \
TRIAL_E2E_SCREENSHOT_DIR="$PWD/Audit/R8.3/evidence/screens" \
  node tests/trial-workspace.e2e.mjs
```

## التشغيل النهائي — الحالة النهائية للكود (EXIT 0)

القاعدة: `r83_final_1796899458`.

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

إثبات من قاعدة التشغيل بعد الجولة (صف قرار الواجهة وحدث السجل):

```json
{
  "title": "اعتماد ملخص دوائي للاستخدام الداخلي",
  "status": "APPROVED",
  "decision": "APPROVE",
  "reason": "مراجعة بشرية عبر لوحة المفاتيح على طلب اصطناعي عالي الخطر.",
  "seeded": true
}
```

```
approval.decided | APPROVE
```

## تشغيل سابق — نفس ملف الاختبار (EXIT 0)

القاعدة: `r83_e2e_1796776381` — الإخراج مطابق لكن الأداء أبطأ تحت حِمل الجهاز:
median 95ms / max 118ms. صف الاعتماد والحدث `approval.decided` مطابقان.

اكتُفي بهذين التشغيلين؛ جرت محاولات أخرى أثناء حِمل نظامي عالٍ (load 13–42 من 8 أنوية مع swap مستخدم ≈4.2GB) ففشلت داخل Playwright في انتظار actionability لعناصر في مراحل سابقة غير متعلقة بـHuman Gate (`TimeoutError` فقط، دون فشل Assertion)، وبعد تنظيف قواعد التحقق القديمة مرّ التشغيل الكامل مرة أخرى كما هو موثّق أعلاه.

## ملاحظة

- قرار الرفض مُتحقق بشكل مستقل عبر المحرك الحقيقي على قاعدة `r83_e2e_1796776381`: `evidence/direct-reject.json`.
- كل قواعد التحقق مؤقتة على `127.0.0.1`؛ لا اتصال بخدمة خارجية.
