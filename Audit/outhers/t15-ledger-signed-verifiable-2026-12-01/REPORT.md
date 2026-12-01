# T15 — Ledger موقع وقابل للتحقق المستقل (محلي)

**التاريخ:** 2026-12-01  
**HEAD:** `1c78860efdab27043535d423efd10869942d8c35` (main، شجرة نظيفة قبل التنفيذ)  
**النطاق:** `src/server/ledger/*`, `public/downloads/aigas-ledger-*-verifier.mjs`, `migrations/0057`, `scripts/ledger-anchor.mjs`, `tests/ledger*`.  
**غير منفذ:** push/merge/deploy، أي كتابة على Neon/Cloudflare/DNS، أي route جديد (المقام بقي 71/118/90).

## ما نُفذ

- **Keyring متعدد المفاتيح:** `AIGAS_LEDGER_KEYRING` يدعم `role` (EVENT/ANCHOR) و`status` (ACTIVE/RETIRED/REVOKED) ونافذة صلاحية `not_before/not_after`. التوقيع يستخدم مفتاح EVENT واحد ACTIVE؛ التحقق يحل مفتاح الإيصال نفسه، فيبقى التاريخ صالحًا بعد التدوير ويفشل عند الإلغاء.
- **التوافق الخلفي:** `AIGAS_LEDGER_SIGNING_KEY_ID` + `PRIVATE_KEY` ما زالا مدعومين كمفتاح واحد غير مدوَّر.
- **تثبيت مستقل تشغيليًا:** جدول `aigas_ld_anchors` (append-only + RLS + FK للحدث) و`createAnchor`/`signAnchor`/`verifyAnchorBindings` بمفتاح ANCHOR منفصل. التثبيت لا يحدث داخل مسار الإلحاق ولا عبر HTTP؛ السكربت `scripts/ledger-anchor.mjs` dry-run افتراضيًا و`--apply` صريحًا.
- **الفاحص المستقل:** يقبل PEM واحدًا (توافق خلفي) أو keyring عامًا متعدد المفاتيح؛يتحقق من توقيعات الأحداث والتثبيتات، ومن ربط `sequence/head`، ويفشل (`INDETERMINATE`/`MISMATCH`) عند غياب جذر الثقة أو إلغائه. لا يدّعي مرساة خارجية: `externalAnchor:false` و`scope:'OPERATOR_LOCAL'`.
- **الوكيل:** لا ينشئ توقيعًا؛ يعيد فقط ما أثبته الخدمة، ويخفض `SIGNED_EVENTS` إلى `UNVERIFIED` عند تعارض `chain.signed_events`، مع `signature_authority:false`.
- **Metadata:** لا تغيير على allowlists؛ لا prompts/conversation تُخزَّن، ويُختبر الرفض.

## التحقق (exit codes)

| الأمر | النتيجة |
|---|---|
| `node --test tests/ledger-signing-keys.test.mjs` | exit 0 — 7/7 PASS |
| `node --test tests/ledger.test.mjs tests/ledger-signed-export.test.mjs tests/ledger-agent.test.mjs tests/ledger-signing-keys.test.mjs tests/agent-kernel-t08.test.mjs tests/agent-contract-matrix.test.mjs tests/migration-order.test.mjs tests/api-contract.test.mjs` | exit 0 — 236/236 PASS (تشمل API 200/200 وmigration-order 8/8) |
| `LEDGER_TEST_DATABASE_URL=postgresql://127.0.0.1:55432/ledger_final node --test tests/ledger-db.test.mjs` | exit 0 — 1/1 PASS (PostgreSQL 18.6 محلي مؤقت) |
| `LEDGER_ANCHOR_TEST_DATABASE_URL=postgresql://127.0.0.1:55432/anchor_final node --test tests/ledger-anchor-db.test.mjs` | exit 0 — 1/1 PASS (تثبيت، replay، append-only، تدوير، إلغاء، فاحص مستقل) |
| `node --test tests/migration-order.test.mjs` | exit 0 — 8/8 PASS؛ `0057` في DELTA_ORDER والترتيب متسق |
| `LEDGER_RESTORE_SOURCE_DATABASE_URL=... LEDGER_RESTORE_TARGET_DATABASE_URL=... LEDGER_PG_BIN=<pg18/bin> node --test tests/ledger-anchor-restore.test.mjs` | exit 0 — 1/1 PASS (dump/restore حقيقي؛ الحدث والتوقيع والتثبيت تحققا بعد الاستعادة) |
| `node --test tests/api-contract.test.mjs` | exit 0 — 200/200 PASS؛ المقام بلا تغيير |
| `npm run build` | exit 0 — 67 صفحة |
| `git diff --check` | exit 0 |

قاعدة PG18.6 كانت مؤقتة محليًا (initdb في مجلد temp وport 55432) وأُوقفت بعد الاختبار؛ لم تُلمس أي قاعدة بعيدة.

## ما بقي غير متحقق

- `AC-LD-12` (key lifecycle بصلاحية وصول وسجل وصول فعلي)، `AC-LD-33` (إتاحة المفاتيح التاريخية للعامة ضمن سياسة) تحتاج custody/تشغيل فعلي.
- التثبيت الحالي **محلي المشغّل**؛ لا مرساة خارجية (RFC 3161/سجل عام) ولا إثبات اكتمال الذيل بعد آخر تثبيت.
- لم يُجرَّب dump/restore على staging/Neon؛ محليًا PASS عبر `tests/ledger-anchor-restore.test.mjs` (حدث+توقيع+تثبيت بعد `pg_restore`).
- `0057` غير مطبق على staging/production؛ أي تثبيت هناك يتطلب تشغيلًا معتمدًا ومفتاح ANCHOR منفصلًا.
- الفاحص `VERIFIER_VERSION=2.2.0` بقي كما هو لأن إضافة التثبيت اختيارية ومتوافقة؛ الحزم القديمة بلا `anchors` تظل مقبولة.

## التراجع

1. لا يُحذف أي حدث أو توقيع أو تثبيت (`append-only`).
2. عند تدوير لازم: أضف المفتاح الجديد ACTIVE وغيّر القديم إلى RETIRED في `AIGAS_LEDGER_KEYRING`؛ التحقق التاريخي يستمر.
3. عند شك في مفتاح: `REVOKED` يوقف اعتماد البادئة والتصدير حتى تصدر مراجعة/custody جديدة؛ لا حذف تاريخ.
4. عند عيب في 0057: أوقف `scripts/ledger-anchor.mjs`، أبقِ الجدول (لا تحذفه) وعامل السلسلة كـ`ANCHOR_TABLE_UNAVAILABLE` حتى ترحيل تصحيحي معتمد.
5. استعادة نسخة Ledger: أعِد قاعدة/لقطة الحدث والتوقيع، ثم أعد التحقق من التثبيتات قبل أي تصدير؛ لا تُعد توقيع الأحداث التاريخية.

## الملفات

- `src/server/ledger/signing.mjs` (keyring + تحقق تفصيلي)
- `src/server/ledger/anchor.mjs` (جديد)
- `src/server/ledger/service.mjs`, `writer.mjs`, `ledger-agent.mjs`, `redacted-export.mjs`
- `src/server/agents/product-tools.mjs`
- `public/downloads/aigas-ledger-verifier.mjs`, `public/downloads/aigas-ledger-signed-verifier.mjs`
- `migrations/0057_aigas_ledger_anchors.sql`
- `scripts/ledger-anchor.mjs`
- `tests/ledger-signing-keys.test.mjs`, `tests/ledger-anchor-db.test.mjs`, `tests/ledger-anchor-restore.test.mjs`
