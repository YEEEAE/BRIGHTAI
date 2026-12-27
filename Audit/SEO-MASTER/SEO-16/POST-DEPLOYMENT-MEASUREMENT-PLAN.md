# SEO-16 — Post-deployment Measurement Plan

> لا تدّعِ أن أي تغير في هذه المقاييس سببه E-E-A-T وحده. هذه خطة قياس بعد النشر المصرح به فقط. النشر لم يُنفذ في SEO-16.

## نوافذ القياس
7 / 14 / 28 / 60 / 90 يومًا من تاريخ النشر، بنوافذ متكافئة (GSC searchType=web، dataState=final، SA وبقية الدول مفصولة).

## المؤشرات
| المؤشر | المصدر | الطريقة | الملاحظة |
|---|---|---|---|
| Branded search impressions | GSC (استعلامات العلامة) | نافذة 28/90 مقارنة بخط الأساس | اسم العلامة BRIGHT AI / BRIGHTAI / برايت |
| Branded clicks / CTR | GSC | نفس النافذة | لا تُسند CTR إلى Schema |
| Official domain visibility | GSC | حجم بطاقة العلامة | منفصل عن AI |
| Brand SERP accuracy | Firecrawl / GSC | عيّنة دورية | موثقة بـ query/rank/date/country |
| Product entity recognition | Google SERP | استعلامات المنتجات الخمسة | مقارنة قبل/بعد |
| Author page discovery | GSC | `/authors/` + legacy | لا مؤلف شخصي |
| Independent mentions | SEO-17/18 | سجل خارجي | ليست مدونة مملوكة |
| AI entity recognition | ChatGPT/Gemini/Perplexity/Copilot | prompts محفوظة | SEO-21/22 |
| Citation accuracy | AIs | مقارنة الجواب بالحقائق | |
| Entity confusion | SERP / AI | BRIGHTAI / BrightAI / AIGAS | |
| Trust page engagement | GA4 (إن فعّال) | `/trust/` | |
| Qualified leads | GA4 / contact | استفسارات | |

## حدود
- GSC يتأخر 2–3 أيام؛ الأيادي الناقصة = UNKNOWN لا صفر.
- لا تُستنتج العلاقة السببية.
- لا تُنفذ هذه المرحلة أي نشر أو إعادة زحف.
