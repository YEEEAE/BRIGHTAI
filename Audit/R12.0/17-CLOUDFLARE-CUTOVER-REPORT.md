# Cloudflare والقطع

## الحالة

- NS: brad.ns.cloudflare.com, celeste.ns.cloudflare.com · Apex: 172.67.169.70, 104.21.27.121 · TLS: Google Trust Services WE1.
- الأصل الحالي خلف Cloudflare = موقع Render ثابت ⇒ 0 مسار SSR.
- Workers (`ga4-injector`, `lab-public`) **لم تُنشر ولم تُعدّل**؛ لا صلاحية Cloudflare في هذه الجلسة.

## القطع — لم يُنفَّذ

لا صلاحية Render ولا Cloudflare، ولا تفويض. المطلوب من المالك إما:
1. تحويل النطاق إلى خدمة Node من لوحة Render (Custom Domain)، أو
2. تغيير سجل Cloudflare ليوجّه إلى أصل Node (CNAME) مع Origin Protection.

بعد أي منهما: إعادة تشغيل `node scripts/r12-acceptance.mjs --base https://brightai.live` ويجب أن تتجاوز 95 قبل أي إعلان.
