# المراقبة

## مُثبت

- `/readyz/` على Node يعيد `commit` + `artifact` + `dependencies` + `service`.
- كل رفض API يعيد `requestId` (تحققنا منه في حالات 400/401/403).
- رؤوس أمنية موحدة على السطحين.

## غير مُثبت

- تتبع Correlation ID عبر المنتجات إلى Ledger في مسار ناجح (لأن الكتابة مرفوضة).
- GA4/PostHog events للرحلة التجارية.
- Sentry/PostHog تحقّق حي.
