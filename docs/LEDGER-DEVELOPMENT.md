# AIGAS Ledger — local implementation contract

> **تحديث 2026-12-01 — keyring وتثبيت تشغيلي:** `AIGAS_LEDGER_KEYRING` يقبل مفاتيح متعددة بأدوار `EVENT`/`ANCHOR` وحالات `ACTIVE`/`RETIRED`/`REVOKED` ونوافذ `not_before/not_after`، مع بقاء المتغيرين المفردين كتوافق خلفي. التوقيع يستخدم مفتاح EVENT واحدًا ACTIVE، والتحقق يحل مفتاح الإيصال نفسه فيبقى التاريخ صالحًا بعد التدوير ويفشل عند الإلغاء. `0057` تضيف `aigas_ld_anchors` (append-only/RLS/FK) وتُدار عبر `scripts/ledger-anchor.mjs` (dry-run افتراضيًا و`--apply` صريحًا) بمفتاح ANCHOR منفصل. الحزمة تصدّر التثبيتات، والفاحص المستقل يتحقق منها ويربطها بـ`sequence/head` مع `externalAnchor:false` و`scope:OPERATOR_LOCAL`. لا تُعرض بادئة ذات مفتاح ملغى أو تثبيت غير متحقق كموثوقة، ويفشل التصدير بـ`LEDGER_ANCHOR_UNVERIFIED`. ما بقي خارج النطاق: custody/سجل وصول فعلي، مرساة خارجية (RFC 3161/سجل عام)، إثبات اكتمال الذيل، dump/restore حقيقي، وتطبيق `0057` على بيئة مستهدفة.

> **تحديث 2026-11-26 — التصدير المنقّح والمزوّد:** `?redacted=1` يصدر روابط وتوقيعات البادئة فقط بعد التحقق والصلاحية؛ الفاحص لا يستطيع إعادة حساب تجزئة المحتوى المحجوب، وروابطه مثبتة بإقرار موقّع من مُصدّر الحزمة. يحتفظ التصدير بمعرّفات المؤسسة والحدث والتجزئات؛ ليس إخفاء هوية شاملًا. يتطلب التصدير `AIGAS_LEDGER_RETENTION_POLICY_REF` ويضع المرجع في الحزمة وسجل التدقيق؛ وجود المرجع لا يثبت اعتماده ولا ينفذ الحذف أو الاحتفاظ. يسجّل Firewall agent محاولة Groq ونتيجتها وأعداد الاستخدام المتحققة، ويمنع البدء عند فشل دليل البداية؛ لم يُختبر مزود حي. migration `0051` لازمة محليًا لهذا العقد. قرارات Human Gate الجديدة تتطلب تسجيل دليل Ledger للقبول أو الرفض؛ التحقق من التكامل التشغيلي والأنواع الأخرى وتدوير المفاتيح واعتماد السياسة والبيئة المستهدفة مفتوحة.

> **تحديث لاحق 2026-11-26 — توقيع الإلحاق:** migration `0050` تضيف إيصال Ed25519 لكل حدث جديد داخل معاملة الإلحاق، وترفض إعادة المحاولة أو الإلحاق عند غياب مفتاح التوقيع أو توقيع الذيل. الفاحص المستقل يفحص كل توقيع بالمعرّف والمفتاح الموثوق. لا تُعاد كتابة الأحداث القديمة؛ الذيل غير الموقّع يحجب الإلحاق ويحتاج خطة انتقال معتمدة. يدعم التنفيذ الحالي مفتاحًا واحدًا فقط؛ تدوير المفاتيح والاحتفاظ التاريخي بالمفاتيح غير منفذين. (تاريخي: تحديث 2026-12-01 يضيف keyring/تدوير/إلغاء؛ هذا السطر يصف حالة 2026-11-26 فقط.) سياسة الاحتفاظ والتصدير المنقّح وربط استخدام المزوّد والبيئة المستهدفة لا تزال غير مكتملة.

> **تحديث 2026-11-26 — توقيع التصدير:** تصدير API الآن غلاف Ed25519 موقع ويتطلب إعداد `AIGAS_LEDGER_SIGNING_KEY_ID` و`AIGAS_LEDGER_SIGNING_PRIVATE_KEY` عبر آلية أسرار معتمدة؛ لا قيمة افتراضية. يتطلب الفحص المستقل تنزيل `aigas-ledger-signed-verifier.mjs` و`aigas-ledger-verifier.mjs` معًا، ومفتاحًا عامًا ومعرّفًا موثوقين من قناة مستقلة: `node aigas-ledger-signed-verifier.mjs bundle.json trusted-public-key.pem EXPECTED_KEY_ID`. فشل التهيئة أو السلسلة يمنع التصدير. التوقيع يثبت سلامة لقطة التصدير بعد توقيعها فقط ولا يثبت توقيع الحدث عند الإلحاق أو اكتمال الذيل؛ التحقق الخادمي للأحداث غير الموقعة يرجع `UNVERIFIED` و`INDETERMINATE` مع `prefix_result` مستقل. يتطلب ربط الوكيل migration `0049` وتوفر استحقاق Ledger؛ لم تُطبَّق على بيئة مستهدفة. ما يلي وصف تاريخي لعقد التصدير القديم حيث يتعارض مع هذا التحديث.

Status 2026-11-01: **IMPLEMENTED_NOT_VERIFIED / PARTIAL operationally**. This revision was implemented without running tests, build, lint, typecheck, HTTP smoke checks or browsers, as requested. Earlier foundation evidence is historical and does not verify this revision. No deployment or remote mutation occurred.

## Database and access

Neon MCP read-only inspection on 2026-11-01 found only the default `production` branch (`br-young-bird-b43proeb`) in `young-frog-60183055`, database `neondb`. The four public tables are Kernel's tenants, memberships, product access and basic audit. Ledger tables do not exist. There is no approved dedicated development target; **0003 has not been applied**.

`migrations/0003_aigas_ledger.sql` is a fresh-install migration requiring 0001. The application also uses 0006's administrative product grants. Apply ordered migrations only to an explicitly approved development target; never during build/startup or against production by inference. An installation with an older 0003 needs a separately reviewed upgrade preserving original hashes; this file is not an in-place upgrade.

The existing server database connection and Neon Auth are reused; no new provider, secret, Auth setting or dependency. Every route resolves identity and tenant membership on the server. An active Ledger grant and ENABLED access record are required. OWNER/ADMIN may create synthetic events and export; MEMBER may list, inspect and verify. Review runtime roles: SELECT/INSERT on events, SELECT only on evidence requirements, and the existing Kernel audit privileges. RLS and PUBLIC revocation remain; no browser/Data API grants are added. Row mutation and TRUNCATE triggers reject ordinary changes, while a database owner can still disable them.

## Existing API routes

| Route | Method | Behavior |
|---|---|---|
| `/app/api/ledger/events/` | GET | Tenant-scoped list, 25/page, up to 100 pages; `source`, `type`, `classification=synthetic/operational`, `period=all/1/7/30`, `q` up to 80 chars over event/operation UUID references |
| `/app/api/ledger/events/` | POST | OWNER/ADMIN synthetic lab only: `{event_type,scenario,idempotency_key}`; key is UUID and reused for retries |
| `/app/api/ledger/events/{eventId}/` | GET | Scoped details, individual hash result and chain-prefix result |
| `/app/api/ledger/events/{eventId}/verify/` | POST | Recompute event/chain; optional candidate compares against the stored digest with the stored tenant |
| `/app/api/ledger/events/{eventId}/export/` | GET | OWNER/ADMIN JSON attachment, after Kernel audit commits; audit action includes target UUID |

Responses stay private/no-store and noindex. JSON POSTs require same origin and an 8KB body cap. No public ingestion endpoint accepts source, actor, tenant or mandatory-evidence flags from a client. The proposed full `/v1/ledger/` contract remains a future target.

## Internal event integration

`recordProductEvent` runs inside the originating product transaction, after product permission checks. `appendEvent` repeats the membership check. Source and actor come from the trusted service call; time is generated by the database server. Metadata uses source-specific scalar allowlists; names, descriptions, reasons, prompts, conversations and full asset snapshots are not copied. Evidence is not sent to AI or Analytics or used for training.

| Source | Recorded operations | Classification |
|---|---|---|
| `firewall` | Persisted evaluation/enforcement-path decision with rule/version reference | Synthetic: current Firewall accepts only synthetic input; decision is not provider delivery |
| `human-gate` | Request, independent decision, demo-note completion | Synthetic: current scope is `INTERNAL_DEMO_NOTE` |
| `risk-engine` | Asset creation/revision and assessment, UUID/version and level only | Application operation; does not attest to truth of supplied asset data |
| `kernel` | `workspace.created` and `kernel.*` audit operations | Application operation; references independent Kernel audit UUID |
| `ledger.synthetic-lab` | Explicit lab event creation | Synthetic |

Idempotency is scoped by tenant/source and the persisted operation UUID/version. A repeated key returns the existing event only if actor, type, policy and minimized metadata match; conflicting reuse fails. No historical rows are backfilled or fabricated.

Without a Ledger grant, optional projection is skipped and basic Kernel audit remains mandatory and independent. With Ledger enabled, an event that matches an approved requirement commits or fails with the originating operation. Without a matching requirement, Ledger is an optional dependency: a corrupt tail, an insert failure or a privilege denial prevents the append, is returned as a classified dependency state (`BLOCKED` for integrity, `temporarily unavailable` otherwise), and does **not** roll back the product operation. Caller-contract errors (`INVALID_EVENT`, `UNTRUSTED_EVENT`, reference mismatch, conflicting idempotency key) always fail the operation. `aigas_ld_evidence_requirements` is initially empty and has no client management endpoint. Only an authorized operator may configure it from an approved policy. A matching requirement with unavailable Ledger blocks that operation: there is **no approved encrypted fallback** in this release. The requirement's policy version is included in hashed metadata. Do not seed requirements or commercial grants without owner authorization.

## Chain and portable export

New events use `aigas-ledger-sha256-chain-v2`. Appends serialize per tenant with a transaction advisory lock, increment a bigint sequence and include the previous hash. Database uniqueness, same-tenant previous-hash FK and append-only triggers support the application path. The same constant is exported as `chain_version` in the bundle manifest, so an offline reader does not infer the chain contract from the digest alone. The legacy v1 SHA-256 calculation is retained for explicitly versioned historical data; no historical hash is recomputed or upgraded.

The hash is lowercase hexadecimal SHA-256 of UTF-8 JSON.stringify of:

```text
[hash_profile, tenant_id, event_id, source, event_type, policy_version,
 metadata_json_with_sorted_keys, created_at_UTC_ISO_milliseconds,
 created_by, sequence_as_decimal_string, previous_hash_or_null, idempotency_key]
```

List/detail/export verify the unfiltered prefix from sequence 1 through the selected event. Export includes all prefix events, canonical hash input strings, versioned manifest, chain version and hash references. Server-facing verification has exactly three states: `VERIFIED` only when the event hash and the supplied prefix both match, `UNVERIFIED` when the evidence is insufficient or absent, and `BLOCKED` when a mismatch is observed or a technical/structural condition (prefix limit, unsupported hash profile, unsupported bundle, manifest inconsistency, invalid event) prevents a decision. `mismatch` is returned separately so an observed contradiction stays distinguishable from an evidence gap. The technical safety bound is 10000 events per verification/export, not a commercial quota; larger prefixes yield INDETERMINATE and export 413 rather than a truncated bundle. A prefix that mixes hash profiles is not exported; export returns `LEDGER_EXPORT_UNSUPPORTED_PROFILE` instead of a bundle the pinned verifier cannot check. A structurally valid but inconsistent chain may be exported for investigation with an explicit non-positive state.

The standalone `public/downloads/aigas-ledger-verifier.mjs` (version `2.2.0`) has no project dependencies, network or credentials. Download it and the JSON from the UI, then invoke `node aigas-ledger-verifier.mjs ledger-EVENT_ID.json` offline using Node 22. It recomputes inputs, hashes, sequence and predecessor links and checks the manifest; it does not trust the server's `verification` label. The command was not executed in this implementation task.

A successful offline result is `VERIFIED_WITHIN_SCOPE`: it proves consistency of the supplied prefix only and maps to server state `VERIFIED`. `TAMPERED` reports an observed mismatch and maps to server state `BLOCKED` with `mismatch:true`; `UNVERIFIED` maps to `UNVERIFIED`. A server-side `BLOCKED` can also come from a declared limit or an unsupported structure, which is why the two vocabularies are mapped explicitly in the bundle's `verification_spec.state_mapping`. None of these establish source or clock truth, independently anchored completeness, omitted tail detection, decision correctness, legal admissibility or resistance to an administrator rewriting the entire chain and hashes. No external signature, key lifecycle, retention policy, Legal Hold or permanent archive is implemented. LD-02/LD-03/LD-05/LD-06 remain limited by these stated boundaries and operational approval.
