# نتائج الاختبارات الجزئية

- Build: PASS، `npm run build`؛ السجل في `evidence/build.log`.
- Typecheck: FAIL، 364 خطأ؛ الأساس 373 بنفس الأداة.
- Trial workspace unit: PASS، 25/25.
- اختبارات الخصوصية والبوابة وSecure Chat المركزة: PASS، 25/25.
- Trial HTTP E2E: FAIL، `TRIAL_CONSENT_REQUIRED` بعد تحديث توقع توجيه صفحة التجربة.
- Authentication E2E: FAIL عند انتظار حالة انتهاء الجلسة بعد اجتياز تفاعل الدرج.
- بقية الاختبارات الشاملة والاستدلال الفعلي والمقارنة البصرية والأداء: NOT RUN أو غير مكتملة، وليست PASS.

## إعادة تحقق نطاق الاستدلال المحلي

- Scoped policy + privacy + provider gate + local intelligence + Secure Chat: PASS، 31/31؛ تتضمن رفض تغير النص والعملية والبيئة والنموذج والوجهة والانتهاء والإلغاء، ورفض الاتصال قبل `fetch` لنص غير معتمد.
- استدعاء Ollama حقيقي عبر `runLocalAdvisory` لمثال Secure Chat الثابت: PASS؛ النموذج المقدم `qwen3.5:4b`. ليس E2E من واجهة المنتج.
- Build على الحالة النهائية البرمجية: PASS. Typecheck: FAIL، 364 خطأ.
- لم يُعد تشغيل E2E للمصادقة أو دورة التجربة، ولم تكتمل اختبارات الواجهات الخمس أو المقارنة البصرية والأداء والإتاحة في هذه الجولة.

## متابعة الرسائل المتعددة

- Build PASS؛ typecheck FAIL 361 خطأ. اختبارات السياق وOllama والبوابة المركزة 30/30، ووحدات التجربة 25/25.
- Ollama الحقيقي على مسار الاستدلال المشترك: محاولة لرسالتين اصطناعيتين نجحت وأخرى فشلت بـ`INVALID_STRUCTURED_OUTPUT`؛ الواجهة والاعتمادية غير مثبتتين.
- تشغيل `node --test --test-concurrency=2 tests/*.test.mjs` أعطى 946 PASS و5 FAIL و26 SKIP. تغير ملف السياسة خلال التشغيل؛ النتيجة تشخيصية وليست دليلًا نهائيًا. إخفاقات access-journey وci-workflow-contract وgroq-gateway وidentity وsecure-chat-db؛ الأخير لم يجد قاعدة الاختبار.
