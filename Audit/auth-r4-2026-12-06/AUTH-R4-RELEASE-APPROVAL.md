# AUTH R4 — حزمة اعتماد الإنتاج (طلب واحد)

**المرشّح:** `f3aed4f472da24a24bac3c986536668020d3da33` (منشور على Staging).
**تغيير عمل غير ملتزم:** إصلاح P3 لنموذج كلمة المرور (list-accounts + منقٍّ) — متحقق محليًا، يحتاج commit/push ونشر Staging قبل ضمه للحزمة.

## 0. المطلوب من المالك أولًا (فك العوائق)

| # | العائق | الإجراء | الرابط/الطريقة |
|---|---|---|---|
| B1 | **فُكّ**: Render API مستخدم؛ Staging ينشر المرشّح | — | `dep-dcaodmm7bikc73d79opg` live، هوية متطابقة |
| B2 | GitHub Actions مقفل بالفوترة | تسوية الفوترة | https://github.com/settings/billing |
| B3 | لا وصول Cloudflare | تزويد رمز API بصلاحيات Zone:DNS/Workers/Cache/SSL (قراءة أولًا) | Cloudflare Dashboard → My Profile → API Tokens |
| B4 | إكمال مصادقة حقيقية | تسجيل دخول Google بحساب اختبار + صندوق بريد OTP | Staging URL (5 دقائق) |

بدون B2 لا يمكن إثبات CI على المرشّح. بدون B3 لا يمكن التحقق من الحافة ولا تنفيذ التحويل. بدون B4 لا تُثبت رحلة العميل الكاملة.

## A. Neon (Production)

| العنصر | القيمة |
|---|---|
| Organization / Project | `brightai` / `AIGAS Kernel` (`young-frog-60183055`) |
| Branch | `production` (`br-young-bird-b43proeb`) |
| Database | `neondb` — PostgreSQL 18.7، 31 جدولًا، 9.9 MB |
| الحالة | بلا ledger، بلا `aigas_runtime`، بلا جداول التجربة/الإبطال/الحذف |
| المخطط المطلوب | `DELTA_ORDER` كاملًا (`0013…0062`) عبر `apply-migrations --mode delta --confirm-live-baseline` |
| الأدوار المطلوبة | `aigas_runtime`, `aigas_app_login` (0047)، `aigas_trial_lifecycle` (0061) |
| الترتيب | ترحيل أولًا، ثم نشر Node المتوافق، ثم التحقق، ثم فتح المرور |
| بديل آمن | بناء فرع `r4-prod-dryrun` من `production` وتشغيل الخطة عليه قبل لمس الأصل |
| نقطة استعادة | snapshot إلزامي قبل التنفيذ (الخطة الحالية free_v3؛ قد تحتاج حد snapshots أو استخدام فرع) |
| النافذة | 6 ساعات PITR على مشروع Staging؛ يجب قراءة `history_retention_seconds` للإنتاج قبل الاعتماد (لم يُقرأ في هذه الجولة) |

**قبول Neon:** 58 إيصالًا APPLIED على فرع الاختبار، head 0062، 0 FAILED، ثم مقارنة كتالوج مع المرجع المحلي.

## B. Render (Node Production)

| العنصر | القيمة |
|---|---|
| الخدمة المرشحة | `brightai-r51-audit` (`srv-dc400fk9v7es73df3cc0`) — لا يمكن فحصها حيًا (B1) |
| SHA المنشور | `72050901a30c4d89fd87a53e1cf1f59deb36adb6` |
| المطلوب | Build: `npm ci && npm run build`، Start: `npm start`، Health: `/readyz/`، Node 22.23.5 |
| متغيرات يجب إثباتها | `DATABASE_URL` (إنتاج)، `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `AIGAS_API_ORIGINS`, `AIGAS_APP_ENABLED`, `AIGAS_DB_RUNTIME_ROLE=aigas_runtime`, `AIGAS_REQUIRE_RLS`, `AIGAS_REQUIRE_PINNED_RELEASE`, `AIGAS_RELEASE_SHA=f3aed4f4…`, `AIGAS_TRIAL_AUTH_SECRET`, `AIGAS_TRIAL_IP_HASH_SECRET`, `AIGAS_GOOGLE_OAUTH_ENABLED` |
| الأسرار | إن غاب `AIGAS_TRIAL_AUTH_SECRET`/`AIGAS_TRIAL_IP_HASH_SECRET`: توليد CSPRNG وحفظهما في Render Env مباشرةً، دون طبعهما في أي سجل. **لا** تُعاد توليد أسرار موجودة. |
| Auto Deploy | يبقى **معطلًا**؛ النشر يدوي بعد بوابة CI والترحيل |
| الرجوع | إبقاء `BRIGHTAI` (Static) كما هو حتى اجتياز فترة التحقق |

**قبول Render:** `GitHub SHA = Deployed SHA = AIGAS_RELEASE_SHA`، `/readyz/` يعيد `release.consistent: true`، `database: READY`، `authProbe: LIVE` (لا `CACHED`)، وسجلات بلا أخطاء مصادقة متكررة.

## C. Cloudflare

| العنصر | الحالي | المقترح |
|---|---|---|
| `brightai.live` | CNAME → `brightai-4x39.onrender.com` (proxied) | تغيير الهدف إلى خدمة Node المعتمدة، مع Custom Domain + TLS |
| `www` | نفس الهدف | نفس التغيير |
| Worker `brightai-ga4-edge` | مسارات `brightai.live/*` و`www/*` | إبقاء تحليلات دون إرسال أي معرّف/كود/جلسة إلى GA4 |
| Cache | تجاوز لـ`/auth`, `/app`, `/api`, `/healthz`, `/readyz` (مرصود في R3) | إعادة إثبات بعد التحويل + `Vary` صحيح + `no-store` لردود المصادقة |
| SSL | `full`، TLS 1.0، Always Use HTTPS off (R3) | رفع TLS إلى 1.2+، تفعيل Always Use HTTPS، ثم `strict` بعد ثبوت الشهادة |

**قبول Cloudflare:** فحص رؤوس CSP/HSTS/Referrer-Policy على 12 مسارًا، و0 تسريب OAuth parameters إلى GA4.

## D. الاحتفاظ والجدولة

- سياسة الوقت: 48 ساعة نشاط + 6 ساعات انتهاء + 7 أيام قراءة/تصدير — **تحتاج اعتماد المالك** (نفس أرقام الكود).
- الدالة: `public.aigas_run_trial_retention(boolean)`، الدور `aigas_trial_lifecycle`.
- Cron: `render-staging-retention-candidate.yaml` (كل 15 دقيقة) — يبقى **preview** حتى اعتماد المدة.
- التنبيهات: مطلوبة عند فشل التشغيل.

## E. المخاطر والرجوع

| الخطر | الأثر | التخفيف |
|---|---|---|
| ترقية قاعدة الإنتاج على بيئة حيّة | تعطل قصير | نسخة/فرع استعادة + نافذة معلنة + ترحيل قبل النشر |
| إصدار Node غير متوافق مع المخطط | 5xx/مصادقة معطلة | بوابة `readyz` + `AIGAS_REQUIRE_RLS` + منع النشر عند فشل الفحص |
| فقدان جلسات | إعادة تسجيل دخول | لا تُغيَّر أسرار موجودة؛ تغيير `AIGAS_TRIAL_AUTH_SECRET` يُبطل تحديات OTP |
| تحويل DNS خاطئ | انقطاع عام | الرجوع الفوري إلى `brightai-4x39.onrender.com` (TTL منخفض) |
| Static Site محذوف | فقدان مسار الرجوع | لا يُحذف قبل فترة تحقق معتمدة |

## F. ما لا تشمله الحزمة

- لا حذف أي خدمة أو قاعدة أو سجل DNS.
- لا تغيير خطة مالية.
- لا ترحيل إنتاج قبل إذن صريح.
- لا اعتماد «جاهز للإنتاج» — القرار للمالك بعد الأدلة.
