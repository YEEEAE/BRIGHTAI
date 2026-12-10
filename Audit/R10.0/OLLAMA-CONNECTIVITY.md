# R10.0 — اتصال Ollama بالبيئة المنشورة

**الحالة: BLOCKED / NOT APPROVED.** لا اتصال استدلال حي إلى النظام المنشور ثبت أو اختُبر.

## أدلة الحدود

- الإعداد المحلي المعتمد في التكليف هو `ollama`, `http://127.0.0.1:11434/v1`, `qwen3.5:4b` ضمن سياسة local synthetic فقط. `127.0.0.1` داخل Render هو loopback للحاوية وليس جهاز المالك.
- `render.yaml` يرفض `OLLAMA_API_KEY` باعتباره غير مصادقة، ويتطلب في الإنتاج endpoint خاصًا HTTPS وموافقتي enrollment/connectivity؛ لا public exposure لمنفذ Ollama.
- Render environment names التي فُحصت لخدمة Node لا تعرض مفاتيح Ollama ضمن keys الحالية. لا يُستنتج من ذلك أي قيمة أو فعالية مزود؛ لا يوجد enrollment/endpoint خاص مثبت.
- لا يوجد دليل على Ollama co-located أو private host أو شبكة خاصة/اعتماد service auth. لم نرسل أي prompt أو بيانات إلى مزود.
- local environment لا يحتوي `DATABASE_URL`, provider config, ولا مفاتيح Ollama ذات الصلة ضمن العملية المفحوصة؛ اختبار inference ليس ممكنًا من تلك البيئة دون إعداد مصرح.

## خيارات الاتصال

1. **Co-located** مع Node إذا كانت موارد Render تسمح وتشغيل النموذج واقعيًا؛ يحتاج قياس memory/CPU/concurrency وhealth checks.
2. **Dedicated private inference host** بشبكة داخلية أو endpoint private HTTPS، service authentication حقيقي، egress allowlist، TLS، limits/timeouts/circuit breaker، وعدم إتاحة الخدمة العامة.
3. لا تفتح Ollama على الإنترنت ولا تستخدم URL loopback في Render، ولا تتحول بصمت إلى Groq/مزود آخر.

قبل قرار المالك: تحديد تصنيف البيانات والمنطقة والمعالج والاحتفاظ وعدم التدريب، بيان processing envelope والموافقة؛ ثم إثبات connectivity غير حاملة لبيانات حساسة، واختبار timeout/rate limits ومخرجات schema.

**LOCAL:** سياسة synthetic موثقة بالمصدر فقط؛ inference حي NOT RUN. **STAGING/PRODUCTION:** NOT APPROVED/NOT VERIFIED.