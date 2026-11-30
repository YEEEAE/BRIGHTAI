# P20 — ذاكرة الوكلاء وعزل السياق (DB-05 / KE-03 / SE-05)

- التاريخ: 2026-11-30
- النطاق: محلي فقط. لا كتابة على Neon staging/production، ولا نشر.
- الحالة: PARTIAL — التنفيذ والتحقق المحلي PASS، البيئة المستهدفة NOT VERIFIED.

## ما نُفذ

| الطبقة | التغيير |
|---|---|
| الترحيل | `migrations/0054_aigas_agent_memory_acl.sql`: أعمدة ACL/role/TTL/source/digest/embedding، قيود، فهرس إصدارات، جدول `aigas_memory_deletions` immutable، سياسة RLS بديلة، ودالة `aigas_memory_expire` (SECURITY DEFINER، manager-only، TTL فقط). |
| المجال | `src/server/agents/memory.mjs`: فصل short-term عن persistent، sanitize قبل التخزين (أسرار مرفوضة، hidden reasoning مرفوض، PII منقّح، tool instructions محايدة)، versioning، TTL، consent، revocation، export/delete/verify، cache tenant-scoped يُبطل عند الكتابة/الحذف/تغيير الدور، وembeddings فقط من مزود معتمد وبميزانية. |
| التخزين | `src/server/agents/repository.mjs`: واجهة ذاكرة كاملة في pgStore وmemory adapter مع predicates للمؤسسة/المستخدم/الوكيل/التشغيل/الجلسة. |
| Runtime | `src/server/agents/runtime.mjs`: `remember/recall/searchMemory/exportMemory/forget/revokeMemory/expireMemory` مع دليل Ledger metadata-only. |
| الأدوات | `src/server/agents/tool-executor.mjs`: تعقيم نتيجة الأداة قبل عرضها/إعادة استخدامها. |
| الواجهة | `src/server/secure-chat/service.mjs`: `memory: false` صريح و`memory.status = NOT_CONFIGURED`؛ لا ادعاء ذاكرة دائمة. |

## التحقق

- `node --test tests/agent-memory.test.mjs`: 13/13 PASS.
- `KERNEL_AGENT_MEMORY_TEST_DATABASE_URL=... node --test tests/agent-memory-db.test.mjs`: 1/1 PASS على PostgreSQL 18.6 محلي (RLS، مؤسستان، role change، receipt، purge).
- agent regression: `agent-runtime`, `secure-chat-agent`, `ledger-agent`, `firewall-agent`, `risk-agent`, `human-gate-agent`, `migration-order`: 61/61 PASS.
- `npm run build`: PASS، 67 صفحة.
- الحزمة الكاملة: 558 PASS / 3 FAIL قديمة غير متعلقة (ga4-attribution، ga4-edge-worker، secure-chat-db لغياب DSN محلي) / 16 SKIP.

## حدود

- لم يُطبّق 0054 على staging/production.
- لا مزود embeddings حي؛ الربط محصور في مزود يمرره الخادم بعد الاعتماد والميزانية، ولا يوجد أي نداء شبكي.
- لا توجد بعد واجهة مستخدم معتمدة للتصدير/الحذف؛ العقود الخلفية جاهزة.
- `PASS ≠ RELEASED`.
