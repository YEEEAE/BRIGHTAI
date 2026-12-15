# R10.4 · 2026-12-15 · PARTIAL / NO-GO

طابق main المحلي والبعيد 59245d29dd9ab16d80b085c6c9901cfc7589e26e. الأدلة تشمل تعديلات محلية غير منشورة. اختُبرت نسخة من ناتج البناء نُسخت فورًا إلى مجلد مؤقت لعزلها عن تكرار مجلدات dist أثناء الاختبار. فُحصت ملفات HTML الثابتة وSSR عبر Node.

نجحت 85 حالة تحويل في LEGACY-REDIRECT-MATRIX.json بقفزة واحدة. تتضمن /demo/governance/ إلى المدخل العام وDeveloper Workbench إلى /docs/api-contract/. طابق 75 رابطًا في كل من XML وllms السجل. زحف الروابط الثابتة شمل 72 صفحة و267 هدفًا دون كسر. انظر checks.txt وcheck.mjs.

| القديم | الرسمي | HTTP / قفزات | Canonical | فهرسة الزائر | XML | llms | الزائر | جلسة اختبار | الكاش | النتيجة والدليل |
|---|---|---|---|---|---|---|---|---|---|---|
| /demo/ و /lab/ | /app/lab/ | 301 → 200 / 1 | https://brightai.live/app/lab/ | نعم | نعم | نعم | SSR | واجهة خاصة | no-store | PASS محليًا، صف 1 في LAB وSEO |
| /demo/kernel/ و /lab/kernel/ | /app/lab/kernel/ | 301 → 200 / 1 | https://brightai.live/app/lab/kernel/ | نعم | نعم | نعم | SSR | واجهة خاصة | no-store | PASS محليًا، صف 2 في LAB وSEO |
| /demo/firewall/ و /lab/firewall/ | /app/lab/firewall/ | 301 → 200 / 1 | https://brightai.live/app/lab/firewall/ | نعم | نعم | نعم | SSR | واجهة خاصة | no-store | PASS محليًا، صف 3 في LAB وSEO |
| /demo/risk-engine/ و /lab/risk-engine/ | /app/lab/risk-engine/ | 301 → 200 / 1 | https://brightai.live/app/lab/risk-engine/ | نعم | نعم | نعم | SSR | واجهة خاصة | no-store | PASS محليًا، صف 4 في LAB وSEO |
| /demo/human-gate/ و /lab/human-gate/ | /app/lab/human-gate/ | 301 → 200 / 1 | https://brightai.live/app/lab/human-gate/ | نعم | نعم | نعم | SSR | واجهة خاصة | no-store | PASS محليًا، صف 5 في LAB وSEO |
| /demo/ledger/ و /lab/ledger/ | /app/lab/ledger/ | 301 → 200 / 1 | https://brightai.live/app/lab/ledger/ | نعم | نعم | نعم | SSR | واجهة خاصة | no-store | PASS محليًا، صف 6 في LAB وSEO |
| /demo/secure-chat/ و /lab/secure-chat/ | /app/lab/secure-chat/ | 301 → 200 / 1 | https://brightai.live/app/lab/secure-chat/ | نعم | نعم | نعم | SSR | واجهة خاصة | no-store | PASS محليًا، صف 7 في LAB وSEO |

الجدول يصف النتيجة المحلية. يعرض LAB-ROUTE-MATRIX.json حالات الجلسة وSEO-INDEXABILITY-MATRIX.json نصوص الوسوم. تؤكد live.json أن الموقع المنشور أعاد 404 للسبعة و/demo/، و200 لصفحة /lab/ القديمة. لا إثبات لفهرسة Google أو نشر هذه النسخة.
