# نتائج الاختبارات والأدلة — R8.10

## PASS

- `npm run build` — exit 0 بعد تعديلات المصدر/الاختبارات المحلية.
- `npm run test:trial:workspace:unit` — exit 0، دون DB/live service.
- `node --test tests/migration-order.test.mjs tests/node-readiness.test.mjs tests/observability.test.mjs tests/seo-redirects.test.mjs tests/ga4-attribution.test.mjs` — 61 tests، 61 pass، 0 fail.
- مجموعة focused سابقة بالدورة/العقود/الحوكمة والاستدلال/الأمن: 25 + 90 PASS حسب حالة الجلسة الموروثة؛ لم أعد تشغيل المجموعة الـ90 كاملة في نهاية R8.10.

## BLOCKED / FAIL

- محاولة sweep أوسع لاختبارات `*.test.mjs`: لم تكتمل؛ نظام التنفيذ منع ربط `127.0.0.1` بـ`EPERM` في `tests/sitemap-regression.test.mjs`. لا تصنيفها كعيب تطبيق.
- `tests/privacy-envelope.test.mjs`: FAIL بسبب تغيّر محلي أثناء المهمة في ملف sign-off؛ assertion يتطلب `غير موقّع` بينما الملف المتغير غير متسق/يحوي حقول اعتماد غير مكتملة. التغيير محفوظ، والبوابة البرمجية ما زالت NOT_APPROVED.
- `tsc --noEmit --project tsconfig.json` عبر TypeScript global 7.0.2: 243 errors / 36 files؛ أداة غير مثبتة في المشروع ولا baseline للمقارنة.

## أدلة بيئية منفصلة

- Git baseline SHA: `5edb26589839672aca621ccafa99f818aa8dc838`.
- Build baseline changes since requested commit: 10 commits / 496 changed files حسب الفحص الأولي الموروث.
- مراجع HTML السبعة موجودة وبصماتها في `REFERENCE-HASHES.json`.
- Ollama: لم يكن متاحًا في الجلسة؛ لا inference مباشر جديد.
- قواعد البيانات: لا فحص متصل صالح لـR8.10؛ لم تنفذ migrations.
- Cloudflare/Render/Neon: قراءة فقط وفق ملخص الجلسة؛ لا تغيير خارجي.

لا تساوي PASS المحلية قبولًا شاملًا أو جاهزية إنتاج.