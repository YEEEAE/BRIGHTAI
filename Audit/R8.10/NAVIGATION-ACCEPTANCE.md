# قبول التنقل وSidebar — R8.10

**الحالة: PARTIAL — NOT ACCEPTED.** مصدر R8.9 يذكر شريطًا مشتركًا مع collapse وقائمة متجاوبة، ويذكر اختبارًا سابقًا على تسعة عروض؛ لكنه لا يثبت كل الحالات المطلوبة أدناه في هذه الجولة، ولا يقبل اختيار درج التنقل تحت 1600px قبولًا تصميميًا مستقلًا.

## مصفوفة التحقق المطلوبة

المقاسات: `320 / 375 / 390 / 430 / 768 / 1024 / 1280 / 1440 / 1920 px`.

| العرض | Sidebar موسع | Sidebar مطوي | Mobile Drawer | لوحة مفاتيح/تركيز | R8.10 |
|---:|---|---|---|---|---|
| 320 | NOT RUN | NOT RUN | NOT RUN | NOT RUN | BLOCKED |
| 375 | NOT RUN | NOT RUN | NOT RUN | NOT RUN | BLOCKED |
| 390 | NOT RUN | NOT RUN | NOT RUN | NOT RUN | BLOCKED |
| 430 | NOT RUN | NOT RUN | NOT RUN | NOT RUN | BLOCKED |
| 768 | NOT RUN | NOT RUN | NOT RUN | NOT RUN | BLOCKED |
| 1024 | NOT RUN | NOT RUN | NOT RUN | NOT RUN | BLOCKED |
| 1280 | NOT RUN | NOT RUN | NOT RUN | NOT RUN | BLOCKED |
| 1440 | NOT RUN | NOT RUN | NOT RUN | NOT RUN | BLOCKED |
| 1920 | NOT RUN | NOT RUN | NOT RUN | NOT RUN | BLOCKED |

لم تُلتقط لقطات أو قياسات DOM نهائية في Chrome ضمن هذه المهمة؛ لا تُستنتج السلامة من CSS أو من تقرير سابق فقط. يلزم إعادة E2E بصري مستقل بعد استقرار بيئة الاختبار، وتوثيق فتح/إغلاق الدرج، حبس واستعادة التركيز، تغيير الدور، التنقل والعودة.