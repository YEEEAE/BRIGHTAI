# التصدير الآمن لملفات TryJuice

## القاعدة

لا يُعاد ملف Juice الخام (`juice.html`) كما نزل من التصدير إلى Git أبدًا. كل تصدير يمر بفحص وتنظيف محليين قبل `git add`، ثم فحص قبل `git commit` وقبل `git push`.

## الفحص والتنظيف

من جذر المشروع:

```sh
# فحص كل ملفات التصميم (لا يطبع القيم الحساسة)
npm run design:check

# تنظيف تصدير Juice محدد
npm run design:sanitize -- Design/R12.6-D02/juice.html

# فحص كل صادرات Juice الافتراضية تحت Design/
npm run design:sanitize

# فحص كل الـ Commits غير المنشورة
npm run design:unpushed

# اختبارات أداة الحماية
npm run test:tryjuice
```

`design:sanitize` يستبدل أي قيمة تشبه سرًّا بقيمة تجريبية آمنة بنفس الطول (`DEMO_REDACTED_…`)، ويزيل سكربتات JavaScript الخارجية ووسوم metadata الخاصة بتصدير أو جلسة Juice. لا يغيّر بنية HTML أو CSS أو السلوك التفاعلي أو الخطوط أو المقاسات.

## ما تفحصه الأداة

- مفاتيح Stripe الحية والاختبارية والمقيدة وwebhook، وصيغ العرض المختصرة المحجوبة جزئيًا.
- مفاتيح Groq وOpenAI وGitHub وGoogle OAuth وRender وNeon وCloudflare.
- JWT وBearer Tokens وPrivate Keys وConnection Strings وقيم الاعتماد المدمجة.
- بيانات جلسة Juice وإعدادات الدفع الحساسة، وبيانات metadata داخل الصور الثنائية (كنصوص قابلة للطباعة).
- القيم التجريبية الآمنة الصريحة مثل `sk-demo-…` و`DEMO_REDACTED_…` لا تُعتبر مخالفات.

## قبل الـ Commit

```sh
git config core.hooksPath .githooks   # مرة واحدة لكل نسخة محلية
git add <files-selectively>           # لا تستخدم git add . بشكل أعمى
git diff --cached --stat
git commit -m "..."
```

خطاف `pre-commit` يفحص الملفات المضافة للمنطقة المرحلية تحت `Design/` أو أي ملف يحمل اسم `juice`. خطاف `pre-push` يفحص كل الـ Commits غير المنشورة ضد `@{upstream}` أو `origin/main`.

## عند رفض GitHub Push Protection

1. لا تعطل GitHub Push Protection ولا تستخدم force push.
2. نفّذ `npm run design:sanitize -- <path>` ثم `npm run design:check`.
3. إذا كان السر داخل Commit محلي **غير منشور** فقط، أعد كتابة ذلك الـ Commit بـ`git commit --amend --no-edit` بعد إضافة الملف المنظف انتقائيًا.
4. إذا كان السر في Commit منشور مسبقًا، لا تعد كتابة التاريخ المنشور؛ أبلغ المالك وأزل السر في Commit جديد بعد تدوير المفتاح إن كان حقيقيًا.
5. لا تعدل `.env` ولا تضع أي مفاتيح حقيقية في التصاميم أو الاختبارات أو الوثائق.

## ملاحظات

- إذا ظهرت بيانات حساسة في لقطة شاشة، أعد التقاط اللقطة بعد التنظيف وتأكد بصريًا من عدم وجود فرق تصميمي.
- قبل الدفع راجع `git log --oneline origin/main..HEAD` وتأكد أن كل الـ Commits غير المنشورة نظيفة.
- التصدير الآمن يعني: تصدير → تنظيف → فحص → مقارنة بصرية → commit انتقائي.
