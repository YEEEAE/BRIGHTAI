# CHANGED-FILES — SEO-30

> كل التغييرات محلية في working tree. لا commit ولا push ولا merge ولا deploy ولا إرسال IndexNow ولا طلب فهرسة Google ولا تعديل Blogger.

## ملفات الموقع والاختبارات المعدلة
| الملف | النوع | السبب | الحالة |
|---|---|---|---|
| `src/pages/resources/ai-risk-calculator.astro` | صفحة مورد | ربط حقلي المخاطر المتبقية بالنموذج (`form="risk-form"`)، وتصحيح نص منهجية التصعيد | VERIFIED_LOCALLY |
| `src/pages/resources/ai-governance-readiness.astro` | صفحة مورد | تصحيح رابطين لنص «مولد سياسة استخدام الذكاء الاصطناعي» | VERIFIED_LOCALLY |
| `src/styles/resources.css` | تنسيق | قاعدة `.resource-library .risk-matrix` لإصلاح تجاوز العرض على الجوال | VERIFIED_LOCALLY |
| `tests/resources-functional.test.mjs` | اختبار | حالات حدود/أسبقية التصعيد وروابط مولّد السياسة | PASS (ضمن 11/11) |
| `tests/risk-residual-browser.test.mjs` | اختبار (جديد) | تحقق Chromium من المخاطر المتبقية والجدول عند 320/390/1440 | PASS |
| `tests/resources-browser.test.mjs` | اختبار (جديد) | تحقق Chromium من Checklist وRACI | PASS |
| `package.json` | إعداد | `test:resources:browser` يشغّل اختباري المتصفح | PASS |
| `.agents/mind/01-mind-latest.md` | ذاكرة مشروع | تحديث حالة SEO-30 | محدّث |

## مخرجات SEO-30
كل المخرجات المطلوبة (59 ملفًا) والملفات المساندة تحت `Audit/SEO-MASTER/SEO-30/`، مع سجل أدلة وبصمات في `EVIDENCE-INDEX.json` وحالة تنفيذ في `EXECUTION-STATE.json`.

## ما لم يُعدّل
`robots.txt`، `redirects.json`، `.env*`، `.github/workflows/`، مسارات `/app/` و`/auth/` و`/api/`، صفحات المعرفة المحمية، مدونة Blogger، Cloudflare، Render، Neon.
