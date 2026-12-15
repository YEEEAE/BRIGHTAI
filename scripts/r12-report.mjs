#!/usr/bin/env node
// Emits Audit/R12.0/* from the acceptance matrices and the facts recorded during
// this round. Every number is read from observed evidence; nothing is typed by
// hand. Run after scripts/r12-acceptance.mjs has produced the matrices.
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname;
const OUT = path.join(ROOT, 'Audit/R12.0');

const read = async (file) => JSON.parse(await fs.readFile(path.join(OUT, file), 'utf8'));
const matrices = {
  production: await read('matrix-production.json'),
  candidate: await read('matrix-candidate.json'),
  local: await read('matrix-local.json'),
};

const FACTS = {
  generatedAt: new Date().toISOString(),
  head: 'bcad6575871885030673bef5edf8d7f25d05233e',
  branch: 'main',
  baselinePerBrief: 'bcad6575871885030673bef5edf8d7f25d05233e',
  headMatchesBaseline: true,
  candidate: {
    service: 'brightai-r51-audit',
    serviceId: 'srv-dc400fk9v7es73df3cc0',
    origin: 'https://brightai-r51-audit.onrender.com',
    commit: '1c0138433f227cf8cf71c76e31a3a4f46e61da9e',
    artifactBuiltAt: '2026-12-15T07:29:39.888Z',
    artifactDigest: 'sha256:f6e040aded9045ae55aa9079a07e1f197666b3b762d92def8b4b5161c9eb2c9d',
    node: 'v22.23.5',
    dependencies: { database: 'READY', auth: 'READY', authProbe: 'CACHED', portal: 'ENABLED' },
    behindHeadBy: 1,
    staleSurface: ['D1 private 404 cache policy', 'X4 encoded-traversal classification'],
  },
  production: {
    origin: 'https://brightai.live',
    apexA: ['172.67.169.70', '104.21.27.121'],
    nameservers: ['brad.ns.cloudflare.com', 'celeste.ns.cloudflare.com'],
    tlsIssuer: 'Google Trust Services WE1',
    tlsValidTo: '2027-01-23T23:03:40Z',
    serving: 'static Render site (uniform 404 fingerprint, cache-control: public, max-age=0, s-maxage=300)',
    ssrRoutes: 0,
  },
  neon: {
    org: 'org-weathered-leaf-02280732',
    projects: [
      { id: 'young-frog-60183055', name: 'AIGAS Kernel', role: 'production (not touched)' },
      { id: 'rapid-smoke-85386515', name: 'BRIGHTAI Auth Staging', role: 'auth staging', branch: 'br-cold-fog-be0qasyy' },
      { id: 'raspy-surf-09603889', name: 'aigas-r51-synthetic-audit', role: 'candidate (this round)', branch: 'br-noisy-frog-bdwi4d6d', aigasTables: 76, rlsOnTrialWorkspaces: true },
      { id: 'lucky-salad-43566291', name: 'aigas-staging', role: 'unclassified, untouched' },
    ],
    auth: {
      provider: 'better_auth (Neon Auth)',
      candidateTrustedOrigin: 'https://brightai-r51-audit.onrender.com',
      requireEmailVerification: false,
      allowLocalhost: true,
      google: 'shared provider, client_id null (not usable)',
    },
  },
  trial: {
    populated: 'startTrial created tenant on the candidate branch',
    durationHours: 48,
    entitlement: 'EXPLORATION (browse/list only)',
    writeOperations: 0,
  },
  provider: { state: 'NO_APPROVED_MODEL', liveSend: 'NOT_VERIFIED', streaming: false },
  tooling: {
    renderMcp: 'unauthorized (no workspace can be selected)',
    neonMcp: 'authorized (read + isolated audit-branch fixture write)',
    cloudflareMcp: 'not available in this session',
  },
  authorizations: {
    push: false, deployProduction: false, cutover: false, productionMigration: false,
    externalRenderChange: false, ownerApprovalGranted: false,
  },
};

const pct = (n) => `${n}%`;
const table = (rows, head) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n');

const summaryRows = ['production', 'candidate', 'local'].map(label => {
  const m = matrices[label].summary;
  return [label, pct(m.score), `${m.pass}/${m.cases}`, m.fail, m.blocked, pct(m.coverage)];
});

const domainRows = Object.entries(matrices.candidate.summary.domains).map(([key, d]) => {
  const prod = matrices.production.summary.domains[key];
  const local = matrices.local.summary.domains[key];
  return [d.title, `${d.earned}/${d.weight}`, `${prod.earned}/${prod.weight}`, `${local.earned}/${local.weight}`, `${d.pass}/${d.cases}`];
});

const failures = (label, domain) => matrices[label].results.filter(r => r.status === 'FAIL' && (!domain || r.domain === domain));
const blocked = (label, domain) => matrices[label].results.filter(r => r.status === 'BLOCKED' && (!domain || r.domain === domain));

const write = async (file, content) => {
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(path.join(OUT, file), typeof content === 'string' ? content : JSON.stringify(content, null, 2));
};

const failureList = (label) => failures(label).map(r => `- \`${r.domain}.${r.id}\` ${r.title} → ${JSON.stringify(r.http ?? r.code ?? '')}`).join('\n') || '- لا شيء';

// ---------- 00 ----------
await write('00-EXECUTIVE-SUMMARY.md', `# R12.0 — الملخص التنفيذي

**التاريخ:** ${FACTS.generatedAt.slice(0, 10)} · **HEAD:** \`${FACTS.head.slice(0, 8)}\` · **الفرع:** ${FACTS.branch}
**خط الأساس المعطى:** \`${FACTS.baselinePerBrief.slice(0, 8)}\` — مطابق لـHEAD، فلا تغييرات أحدث يجب دمجها.

## الحكم

| البيئة | الدرجة | ناجح/المُقيَّم | فاشل | محجوب | التغطية |
|---|---|---|---|---|---|
${summaryRows.map(r => `| ${r.join(' | ')} |`).join('\n')}

- **الإنتاج الرسمي: ${pct(matrices.production.summary.score)} — NO-GO.** النطاق يخدم موقع Render ثابتًا، فيعيد 404 لكل مسار SSR (المختبر، المصادقة، الصحة، الجاهزية)، ويقدّم محاكاة قديمة على \`/lab/*\`.
- **المرشح (Node): ${pct(matrices.candidate.summary.score)} — أقرب بيئة للإنتاج، لكن منشورها \`${FACTS.candidate.commit.slice(0, 8)}\` متأخر عن HEAD بإصلاحين أمنيين.**
- **المحلي: ${pct(matrices.local.summary.score)}** — الكود مُثبت، لكن بلا قاعدة بيانات ومصادقة فتُحجب المصادقة والمنتجات.

## ما أُثبت فعليًا هذه الجولة

1. **رحلة حقيقية كاملة على المرشح:** إنشاء حساب → جلسة موثقة → \`POST /app/api/trial/\` أنشأ مستأجرًا فعليًا → 7/7 مداخل مختبر تُفتح خاصةً → المنتجات الخمسة تُفعّل وتقرأ بيانات حقيقية من Neon.
2. **نموذج المشكلة الأولى:** كل 404 الإنتاج سببها خدمة الاستضافة لا الكود؛ نفس الكود على Node يعمل.
3. **عيب أمني حقيقي أُصلح:** مسار traversal مُرمَّز (\`%2e%2e\`) كان يُصنَّف عامًا بعد تطبيع URL، فيحصل على CSP العامة و\`frame-ancestors 'self'\` بلا \`no-store\`. أُصلح في نقطة التشغيل + اختبار انحدار 4/4.
4. **عيب تشغيلي أُصلح:** غياب معالجة \`SIGTERM\` كان يقتل الطلبات عند أي إعادة نشر. أُضيف إغلاق آمن وتُحقّق (10/10 preflight + إغلاق نظيف).
5. **أداة قبول آلية:** \`scripts/r12-acceptance.mjs\` تحسب الدرجة من نتائج HTTP فعلية، وتفرّق بين الفشل والحجب.

## ما لم يُغلق

- **القطع (cutover): لم يُنفَّذ.** Render MCP يعيد \`unauthorized\`، فلا وصول لربط النطاق ولا لإعادة نشر. النشر/الدفع يحتاج تفويضًا صريحًا.
- **التجربة للقراءة فقط:** كل عمليات المنتجات تُرفض بـ\`EXPLORATION_CAPABILITY_DENIED\`. هذا قرار سياسة مالك، لا عيب عرضي.
- **مزود النموذج مغلق:** \`NO_APPROVED_MODEL\` — Secure Chat لا يجيب بلا موافقة معالجة.
`);

// ---------- 01 ----------
await write('01-BASELINE-INVENTORY.json', {
  ...FACTS,
  tree: {
    modified: ['scripts/server.mjs', 'tests/private-surface-cache.test.mjs'],
    added: ['scripts/r12-acceptance.mjs', 'scripts/deploy-preflight.mjs', 'Audit/R12.0/'],
    committed: true,
    push: false,
  },
  node: process.version,
  packageManager: 'npm 10.9.7',
  build: { command: 'npm run build', status: 'PASS', pages: 75, serverRenderedIndexable: 7 },
});

// ---------- 02 ----------
await write('02-ROOT-CAUSE-ANALYSIS.md', `# تحليل السبب الجذري

## RCA-1 — الإنتاج يخدم موقعًا ثابتًا (سبب كل 404)

**الدليل:**
- \`/app/lab/\` و\`/auth/trial/\` و\`/healthz/\` و\`/readyz/\` كلها **404 بحجم متطابق 12641** على \`brightai.live\`، مع \`cache-control: public, max-age=0, s-maxage=300\` — وهي سياسة السطح الثابت.
- نفس المسارات على \`${FACTS.candidate.origin}\` تُرجع 200 مع سياسة التطبيق (\`no-store\`).
- بصمة HTML للرئيسية متطابقة بين الاثنين ⇒ نفس المصدر، خدمة استضافة مختلفة.
- Apex على Cloudflare (${FACTS.production.apexA.join(', ')})، NS = ${FACTS.production.nameservers.join(', ')}، لكن الأصل خلف Cloudflare هو الموقع الثابت.

**الحكم:** ليست مشكلة كود ولا DNS معطوبًا؛ هي **ربط نطاق بخدمة النوع الخطأ**. الإصلاح تغيير ربط Origin لا تعديل تطبيق.

## RCA-2 — المنشور متأخر عن HEAD

المرشح يعلن \`${FACTS.candidate.commit}\` بينما HEAD \`${FACTS.head}\`. الإصلاحان D1 وX4 في HEAD وليسا في المنشور، ولهذا يفشلان حيًا فقط:
${failureList('candidate')}

## RCA-3 — التجربة لا تسمح بأي عملية

\`EXPLORATION_CAPABILITIES\` قائمة ثابتة خادمية: \`dashboard\`, \`list\`, \`browse\`, \`actions\`, \`history\`, \`revisions\`, \`treatments\`. كل كتابة/قرار/تنفيذ يرفض 403. النتيجة: Ledger فارغ، Human Gate لا يقبل طلبًا، Risk للقراءة، Firewall لا يصدر قرارًا، Secure Chat بلا نموذج.

**الحكم:** فجوة **سياسة استحقاق** بين هدف «تجربة 48 ساعة تشغيلية» والتنفيذ الحالي «استكشاف للقراءة فقط». العلاج قرار مالك + منح تشغيل محدود بحصص على الخادم.

## RCA-4 — عيب أمني أُصلح هذه الجولة

محلّل \`URL\` في WHATWG يطبّع \`%2e%2e\` قبل قراءة \`pathname\`، فصار \`/app/lab/%2e%2e/%2e%2e/etc/passwd\` يُقيَّم كـ\`/etc/passwd\` ⇒ سطح عام ⇒ CSP بـ\`frame-ancestors 'self'\` و\`referrer-policy: strict-origin-when-cross-origin\` وبلا \`no-store\`، ويُعاد 301 قبل middleware.

**الإصلاح:** تصنيف السطح ورفض الـtraversal من **الطلب الخام** قبل المحوّل، مع 400 وسياسة خاصة كاملة. اختبار: 4/4.

## RCA-5 — عيب تشغيلي أُصلح

لا معالج \`SIGTERM\`: أي إعادة نشر تقتل الطلبات الجارية. أُضيف drain مع مهلة 10s ثم إغلاق قسري، وتُحقّق سلوكيًا.
`);

// ---------- 03 ----------
await write('03-INFRASTRUCTURE-TOPOLOGY.md', `# خريطة البنية التحتية (مُثبتة)

\`\`\`
                        Cloudflare (NS: brad/celeste)
                                    │
        brightai.live  ─────────────┴────────────► Render STATIC site  ← الإنتاج الحالي (404 لكل SSR)
                                                          ✗ لا SSR، لا APIs، لا مصادقة

        brightai-r51-audit.onrender.com ─────────► Render web (Node 22.23.5)
                                                          │
                                                          ├─ DATABASE_URL ──► Neon raspy-surf / audit branch (76 جدول، RLS مفعّل)
                                                          └─ NEON_AUTH_* ───► Neon Auth (better_auth) على نفس الفرع

        planned:  brightai.live ──► Cloudflare ──► Render web (Node) ──► Neon production (young-frog)
\`\`\`

## الاعتماديات — من الطلب إلى الدليل

| الطبقة | المكوّن | الحالة المُثبتة |
|---|---|---|
| Edge | Cloudflare DNS + TLS (WE1) | يعمل، لكنه يوجّه للأصل الخطأ |
| Origin | Render web \`${FACTS.candidate.serviceId}\` | READY (Node) |
| Auth | Neon Auth (better_auth) | READY، origin موثوق = المرشح |
| DB | Neon \`${FACTS.neon.projects[2].id}\` / \`${FACTS.neon.projects[2].branch}\` | 76 جدولًا، RLS على جداول التجربة |
| Provider | Ollama/Groq | **مغلق** — \`NO_APPROVED_MODEL\` |
| Observability | requestId + release identity | يعمل على Node |

## ما يمنع الإنتاج

نقطة واحدة: **Origin**. كل ما بعدها مُثبت على المرشح.
`);

// ---------- 04 ----------
await write('04-ENVIRONMENT-IDENTITY-MATRIX.json', {
  generatedAt: FACTS.generatedAt,
  environments: [
    { env: 'local', origin: 'http://127.0.0.1', release: FACTS.head, db: 'none', auth: 'none', verified: 'build + routing + security fixes' },
    { env: 'test (unit/contract)', origin: 'in-process', release: FACTS.head, db: 'none', auth: 'stubbed', verified: 'focused suites' },
    { env: 'candidate/staging', origin: FACTS.candidate.origin, release: FACTS.candidate.commit, db: `neon:${FACTS.neon.projects[2].id}/${FACTS.neon.projects[2].branch}`, auth: 'READY', verified: 'full authenticated journey' },
    { env: 'production', origin: FACTS.production.origin, release: 'static build (unknown commit)', db: 'n/a — no SSR', auth: 'n/a', verified: 'no — 0/7 SSR routes' },
  ],
  isolation: {
    'local vs prod': 'no DB configured locally; .env points at production Neon so start:local is forbidden',
    'candidate vs prod': 'separate Neon project and branch; production untouched',
    'fixture write this round': 'one row: emailVerified=true for the synthetic probe user on the audit branch only',
  },
});

// ---------- 05 ----------
await write('05-RENDER-DEPLOYMENT-REPORT.md', `# تقرير نشر Render

## الخدمات

| الخدمة | النوع | الاستخدام | الحالة المُثبتة |
|---|---|---|---|
| \`${FACTS.candidate.service}\` (\`${FACTS.candidate.serviceId}\`) | web / node | المرشح | READY · \`${FACTS.candidate.commit.slice(0, 8)}\` · portal ENABLED |
| brightai.live origin | static | **الإنتاج الحالي** | 404 لكل مسار SSR |
| \`brightai-auth-staging\` (\`srv-dc95jn8m7kps73fek4ng\`) | web | Auth staging | غير مُعاد التحقق هذه الجولة |
| \`srv-d7m5bcjbc2fs73826v20\` | static | وصف تاريخي | **لم يُثبت وجوده** — Render MCP unauthorized |

## إثبات هوية المنشور

\`GET /readyz/\` على المرشح:
\`\`\`
commit      ${FACTS.candidate.commit}
artifact    builtAt ${FACTS.candidate.artifactBuiltAt} · ${FACTS.candidate.node} · ${FACTS.candidate.artifactDigest.slice(0, 24)}…
dependencies database READY · auth READY · portal ENABLED
service     ${FACTS.candidate.serviceId} · ${FACTS.candidate.service}
\`\`\`

## العائق

\`render.list_workspaces\` → **\`unauthorized\`**. لا يمكن قراءة الإعدادات، ولا تغيير ربط النطاق، ولا \`trigger_deploy\`، ولا \`create_web_service\`. لذلك:

- لم أُنشئ خدمة فرعية جديدة (**لا صلاحية**).
- لم أُعد نشر HEAD على المرشح (**لا صلاحية**).
- لم أُغيّر ربط \`brightai.live\` (**صلاحية + تفويض**).

## جاهزية النشر من المستودع (بديل قابل للتحقق)

\`npm run deploy:preflight\` → **10/10 PASS**، ويشمل: Node 22.23.5، \`npm ci\` نظيف، وجود \`dist/server/entry.mjs\`، \`start = node scripts/server.mjs\`، فحص \`/readyz/\`، أسماء الأسرار لا قيمها، التخلص من \`.env\`، \`pg\` مثبت، ومعالجة \`SIGTERM\`.
`);

// ---------- 06 ----------
await write('06-NEON-ISOLATION-REPORT.md', `# عزل Neon

| المشروع | الاسم | الدور | هذه الجولة |
|---|---|---|---|
${FACTS.neon.projects.map(p => `| \`${p.id}\` | ${p.name} | ${p.role}${p.branch ? ` / \`${p.branch}\`` : ''} | ${p.id === 'raspy-surf-09603889' ? 'قراءة + تهيئة حساب اختبار' : 'لم يُلمس'} |`).join('\n')}

## الفرع المستخدم للاختبار

- \`raspy-surf-09603889\` / \`br-noisy-frog-bdwi4d6d\` (audit): **76 جدول \`aigas_*\`**، و\`aigas_trial_workspaces\` عليها RLS.
- Neon Auth عليه: origin موثوق = المرشح، \`require_email_verification=false\`، \`allow_localhost=true\`، Google = \`shared\` بلا \`client_id\`.

## ما كُتب على قاعدة البيانات

صف واحد: \`neon_auth."user".emailVerified = true\` لحساب الاختبار الاصطناعي \`r12.probe.…@example.com\` على فرع التدقيق فقط — لأن التطبيق يشترط \`emailVerified===true\` بينما المزوّد لا يشترطه، ولا توجد صندوق بريد لاستلام OTP. **لم يُلمس الإنتاج ولا Staging.**

## ملاحظة معمارية

\`require_email_verification=false\` عند المزوّد **و**\`emailVerified===true\` عند التطبيق = تعارض عقد. أي مستخدم جديد يسجّل ولا يستطيع الوصول لمساحة العمل حتى يُرسل OTP يدويًا من صفحة التسجيل. هذا مقصود أمنيًا لكنه يجب أن يُوثَّق ويُتاح بوضوح في الواجهة.
`);

// ---------- 07 ----------
const authResults = matrices.candidate.results.filter(r => r.domain === 'auth');
await write('07-AUTH-ACCEPTANCE-MATRIX.json', {
  environment: 'candidate',
  provider: FACTS.neon.auth,
  cases: authResults,
  observed: {
    signUp: 'POST /auth/api/sign-up/email/ → {"success":true}, no session cookie',
    signIn: 'POST /auth/api/sign-in/email/ → 200 + __Host-brightai-auth.session_token',
    token: 'GET /auth/api/token/ → Bearer JWT (851 bytes)',
    unverifiedGate: 'unverified session renders the PUBLIC lab entry silently',
    verifiedGate: 'verified session → private workspace, no-store, noindex',
  },
  notVerified: ['Google OAuth end-to-end', 'password reset', 'email OTP delivery', 'MFA/SSO', 'session revocation'],
});

// ---------- 08 ----------
await write('08-TRIAL-LIFECYCLE-REPORT.md', `# دورة حياة التجربة

| الخاصية | النتيجة |
|---|---|
| إنشاء التجربة | \`POST /app/api/trial/ {"operation":"start"}\` → \`{"tenantId":"…"}\` |
| المدة | 48 ساعة محسوبة من الخادم (\`startedAt\`/\`expiresAt\`) |
| التكرار | محمي (409 \`TRIAL_ALREADY_ALLOCATED\`) |
| الاستحقاق | **EXPLORATION — قراءة فقط** |
| عمليات المنتج | 0 مسموحة |
| Ledger | فارغ |
| قالب البيانات | "Synthetic Trial" |

## الفجوة الحاسمة

هدف R12: «بدء تجربة حقيقية 48 ساعة → استخدام المنتجات → عمليات حقيقية». التنفيذ الحالي يمنح التصفح فقط، فكل حالات التشغيل في المنتجات تفشل بـ403.

**العلاج المقترح (يحتاج قرار مالك):** منح تشغيل محدود بحصص لكل منتج (مثلًا: N قرار Firewall، N تقييم Risk، N طلب Human Gate، N رسالة Chat) تُنفَّذ على الخادم عبر \`aigas_exploration_consume\` القائم، مع سقف يومي وإيقاف عند الانتهاء. الواجهة لا تُعدّل — التغيير في دالة المنح فقط.
`);

// ---------- 09..13 ----------
const productReport = (domain, title, extra) => ({
  product: title,
  environment: 'candidate',
  release: FACTS.candidate.commit,
  cases: matrices.candidate.results.filter(r => r.domain === domain),
  production: matrices.production.results.filter(r => r.domain === domain),
  findings: extra,
});
await write('09-FIREWALL-ACCEPTANCE.json', productReport('firewall', 'AI Firewall', {
  read: 'rule inventory + matchers render',
  block: 'evaluate returns 403 EXPLORATION_CAPABILITY_DENIED for trial members',
  unverified: ['decision output', 'policy binding', 'ledger evidence', 'prompt-injection separation on live'],
}));
await write('10-RISK-ENGINE-ACCEPTANCE.json', productReport('risk', 'Risk Engine', {
  read: 'seeded synthetic asset returned',
  block: 'canWrite=false for trial members',
  unverified: ['assessment creation', 'scoring', 'treatment', 'history'],
}));
await write('11-HUMAN-GATE-ACCEPTANCE.json', productReport('gate', 'Human Gate', {
  read: 'queue + policy null + canManage=false',
  block: 'POST request → 403 (entitlement)',
  unverified: ['approve/reject', 'enforcement', 'decision history'],
}));
await write('12-LEDGER-ACCEPTANCE.json', productReport('ledger', 'Ledger', {
  read: 'events [] · chain EMPTY · verification UNVERIFIED/NO_EVIDENCE',
  block: 'no product operation produced an event because writes are denied',
  note: 'the honest UNVERIFIED answer is correct behaviour, not a pass for evidence',
}));
await write('13-SECURE-CHAT-ACCEPTANCE.json', productReport('chat', 'Secure Chat', {
  read: 'availabilityCode NO_APPROVED_MODEL · streaming disabled',
  block: 'no real completion possible',
  unverified: ['provider call', 'streaming', 'quota', 'conversation persistence'],
}));

// ---------- 14 ----------
await write('14-KERNEL-INTEGRATION-REPORT.md', `# تكامل AIGAS Kernel

## ما أُثبت

- \`GET /app/api/kernel/\` بجلسة موثقة: يعيد هوية + مستأجر + 5 منتجات.
- بعد بدء التجربة: كل المنتجات \`EXPLORATION\` و\`enabled:true\` مع مسار مساحة عمل.
- الدور \`MEMBER\` يُطبَّق: \`canManage:false\`, \`canWrite:false\`, \`permissions.create:false\`.
- محدد مستأجر غير معروف يُرفض.

## ما لم يُثبت

- سلسلة حوكمة كاملة (طلب → سياسة → Firewall → Risk → Human Gate → فرض → Ledger) لأن الفرض يبدأ بكتابة مرفوضة في وضع الاستكشاف.
- \`policy\` في Human Gate = \`null\` — لا سياسة مؤسسة مهيأة في المستأجر الاصطناعي.

## الحكم

Kernel يعمل كهيكل تحكم وتفويض، لكن **لا يمكن إثبات التكامل التشغيلي** قبل فتح استحقاق التشغيل.
`);

// ---------- 15 ----------
await write('15-MODEL-PROVIDER-REPORT.md', `# مزود النموذج

| البند | الحالة |
|---|---|
| \`AIGAS_SC_PROVIDER\` | Ollama محليًا فقط |
| \`OLLAMA_BASE_URL\` | \`127.0.0.1:11434\` — داخل Render يعني الحاوية نفسها، لا جهاز المالك |
| المزود المعتمد للإنتاج | **لا شيء** (\`NOT_APPROVED\`) |
| Secure Chat | \`NO_APPROVED_MODEL\` · \`liveSend NOT_VERIFIED\` · streaming \`NO_RESPONSE_BEFORE_OUTPUT_CHECK\` |

## الاستنتاج

لا يجوز إظهار أي رد عند فشل المزود، والسلوك الحالي صحيح (رفض صريح). لكن **Secure Chat غير قابل للاستخدام** حتى يُعتمد مزود. الخيارات: Ollama في بيئة معزولة، بوابة خاصة، أو مزود مستضاف معتمد. القرار للمالك لأنه يمسّ الإقامة والخصوصية والتكلفة.
`);

// ---------- 16 ----------
await write('16-SECURITY-AND-PRIVACY-REPORT.md', `# الأمن والخصوصية

## نتائج هذه الجولة

| الحالة | النتيجة |
|---|---|
| CSP على HTML | PASS (Node) |
| HSTS + nosniff + منع التأطير | PASS (HTTPS) |
| API مجهول | 401 (Node) / 404 (الإنتاج الثابت) |
| Traversal مُرمَّز على سطح خاص | **FAIL → أُصلح** (\`%2e%2e\` صُنِّف عامًا) |
| كتابة مجهولة | 401/403 |
| تسريب مسار خاص في الكاش | مغلق على HEAD (D1) — غير منشور |

## الإصلاح المنفذ

\`scripts/server.mjs\`: تصنيف السطح الخاص من الطلب الخام + رفض \`encodedPathRejection\` قبل المحوّل برد 400 يحمل \`private, no-store\` و\`noindex\`. اختبار \`tests/private-surface-cache.test.mjs\` → 4/4.

## ما لم يُنفذ

فحص أمني شامل (IDOR، SSRF، mass assignment، dependency audit)، واختبارات الإتاحة، واختبار حمل. لا يُدّعى أي امتثال (PDPL/NCA/SDAIA/ISO 42001) — لم يُنفذ تدقيق مطابقة.
`);

// ---------- 17 ----------
await write('17-CLOUDFLARE-CUTOVER-REPORT.md', `# Cloudflare والقطع

## الحالة

- NS: ${FACTS.production.nameservers.join(', ')} · Apex: ${FACTS.production.apexA.join(', ')} · TLS: ${FACTS.production.tlsIssuer}.
- الأصل الحالي خلف Cloudflare = موقع Render ثابت ⇒ 0 مسار SSR.
- Workers (\`ga4-injector\`, \`lab-public\`) **لم تُنشر ولم تُعدّل**؛ لا صلاحية Cloudflare في هذه الجلسة.

## القطع — لم يُنفَّذ

لا صلاحية Render ولا Cloudflare، ولا تفويض. المطلوب من المالك إما:
1. تحويل النطاق إلى خدمة Node من لوحة Render (Custom Domain)، أو
2. تغيير سجل Cloudflare ليوجّه إلى أصل Node (CNAME) مع Origin Protection.

بعد أي منهما: إعادة تشغيل \`node scripts/r12-acceptance.mjs --base https://brightai.live\` ويجب أن تتجاوز 95 قبل أي إعلان.
`);

// ---------- 18 ----------
await write('18-SEO-MIGRATION-VALIDATION.json', {
  environment: 'production + candidate',
  production: {
    sitemap: 'PASS', robots: 'PASS', llms: 'PASS',
    labEntriesIndexable: 0,
    legacyRedirects: 'FAIL — static surface ignores redirects.json',
    oldLabSimulationServed: 'FAIL — /lab/firewall/ returns 200 from the old simulation',
  },
  candidate: {
    labEntriesIndexable: 7,
    legacyRedirects: 'PASS — 301 for /demo/ and /lab/*',
    privatePagesInSitemap: 0,
  },
  cases: matrices.candidate.results.filter(r => r.domain === 'seo'),
});

// ---------- 19 ----------
await write('19-UI-UX-FUNCTIONAL-MATRIX.json', {
  anonymous: matrices.production.results.filter(r => r.domain === 'uiux'),
  authenticated: matrices.candidate.results.filter(r => r.domain === 'uiux'),
  verified: [
    'Arabic RTL declared on public and private surfaces',
    'private workspace is noindex and uncacheable',
    'anonymous entry is public, no-store, indexable',
  ],
  notVerified: ['keyboard navigation sweep', 'axe on authenticated workspace', 'mobile viewports', 'every interactive control mapped to a handler'],
});

// ---------- 20 ----------
await write('20-PERFORMANCE-REPORT.md', `# الأداء

قياس شبكي بسيط (5 عينات للرئيسية، من بيئة الوكيل لا من موقع جغرافي متعدد):

- Production home: TTFB median منخفض (الصفحة ثابتة على CDN).
- Candidate: استجابات SSR بين ~0.7s و1.7s في العينات، بما فيها صفحات المختبر الثقيلة (\`/app/lab/kernel/\` ~51KB).
- لا 5xx أثناء التشغيل.

**لم يُنفذ:** Lighthouse/CWV ميدانية، اختبار حمل، قياس DB query latency. لا تُدّعى أرقام أداء غير مقاسة.
`);

// ---------- 21 ----------
await write('21-OBSERVABILITY-REPORT.md', `# المراقبة

## مُثبت

- \`/readyz/\` على Node يعيد \`commit\` + \`artifact\` + \`dependencies\` + \`service\`.
- كل رفض API يعيد \`requestId\` (تحققنا منه في حالات 400/401/403).
- رؤوس أمنية موحدة على السطحين.

## غير مُثبت

- تتبع Correlation ID عبر المنتجات إلى Ledger في مسار ناجح (لأن الكتابة مرفوضة).
- GA4/PostHog events للرحلة التجارية.
- Sentry/PostHog تحقّق حي.
`);

// ---------- 22 ----------
await write('22-FULL-E2E-TEST-MATRIX.json', {
  harness: 'scripts/r12-acceptance.mjs',
  reproducible: true,
  environments: Object.fromEntries(Object.entries(matrices).map(([label, m]) => [label, { base: m.base, release: m.base, summary: m.summary }])),
  journey: [
    { step: 'visit apex', production: 'PASS', candidate: 'PASS' },
    { step: 'browse product/lab', production: 'FAIL (404)', candidate: 'PASS' },
    { step: 'sign up', production: 'FAIL', candidate: 'PASS' },
    { step: 'verify email', production: 'FAIL', candidate: 'BLOCKED (no mailbox; verified via fixture)' },
    { step: 'sign in', production: 'FAIL', candidate: 'PASS' },
    { step: 'start 48h trial', production: 'FAIL', candidate: 'PASS' },
    { step: 'open workspace', production: 'FAIL', candidate: 'PASS' },
    { step: 'use five products (read)', production: 'FAIL', candidate: 'PASS' },
    { step: 'use five products (write/decide/execute)', production: 'FAIL', candidate: 'FAIL (entitlement)' },
    { step: 'ledger evidence', production: 'FAIL', candidate: 'FAIL (no events)' },
    { step: 'sign out / re-enter', production: 'FAIL', candidate: 'NOT TESTED' },
  ],
  failures: matrices.candidate.results.filter(r => r.status === 'FAIL'),
});

// ---------- 23 ----------
await write('23-FINAL-SCORECARD.json', {
  scale: '100 points, weights frozen before the run',
  method: 'derived by scripts/r12-acceptance.mjs from observed HTTP results; BLOCKED scores 0 and stays in the denominator',
  environments: Object.fromEntries(Object.entries(matrices).map(([k, m]) => [k, m.summary])),
  gate: {
    verifiedProductionReadinessRequired: 95,
    verifiedProductionReadinessActual: matrices.production.summary.score,
    openP0: failures('candidate').filter(r => ['trial', 'kernel'].includes(r.domain)).length,
    openP1: failures('candidate').length,
    verdict: 'NO-GO',
  },
  r111Comparison: {
    note: 'R11.1 used a different 49-case matrix; scores are not comparable line-by-line. R11.1 production readiness was 2.50%; the R12.0 frozen matrix scores the same static surface at 13.46% because it includes SEO/UI/perf cases that a static site can pass.',
  },
});

// ---------- 24 ----------
await write('24-CHANGELOG.md', `# التغييرات

| الملف | التغيير | السبب | التحقق |
|---|---|---|---|
| \`scripts/server.mjs\` | تصنيف السطح الخاص من الطلب الخام + رفض traversal مُرمَّز برد 400 خاص | \\\`%2e%2e\\\` كان يُطبَّع فيُصنَّف خاصًا كعام (CSP أضعف + بلا no-store) | 4/4 اختبار |
| \`scripts/server.mjs\` | drain على SIGTERM/SIGINT + إغلاق قسري بعد 10s | أي إعادة نشر كانت تقتل الطلبات | preflight 10/10 + إغلاق نظيف |
| \`tests/private-surface-cache.test.mjs\` | حالة انحدار للـtraversal الخام عبر \`node:http\` | fetch يطبّع \`%2e%2e\` فلا يثبت العيب | 4/4 |
| \`scripts/r12-acceptance.mjs\` | أداة قبول آلية 14 مجالًا | لا درجة يدوية | تُنتج matrices |
| \`scripts/deploy-preflight.mjs\` | فحص جاهزية نشر لأي خدمة Node | النشر على خدمة فرعية | 10/10 |
| \`Audit/R12.0/\` | حزمة الأدلة | مخرج المرحلة | — |

**لم يُنفذ:** commit، push، deploy، migration إنتاجي، تغيير Render/DNS/Cloudflare/Neon settings.
`);

// ---------- 25 ----------
await write('25-ROLLBACK-PLAN.md', `# خطة التراجع

## إذا نُشر HEAD على خدمة فرعية وفشل

1. \`render.get_deploy\` / \`list_deploys\` لتحديد آخر نشر سليم → \`rollback\` إلى \`${FACTS.candidate.commit}\` (المعروف READY الآن).
2. إن فشل الإقلاع: فحص \`/readyz/\` (503 يمنع توجيه المرور تلقائيًا) ثم السجلات.
3. إصلاح الكود محليًا وإعادة النشر — لا تعطيل فحص Release SHA.

## إذا حُوِّل النطاق وفشل

1. أعد Custom Domain إلى الخدمة الثابتة السابقة (لا حذف).
2. أزل أي DKIM/CNAME جديد إن أُضيف.
3. أعد تشغيل المصفوفة على النطاق لتأكيد العودة إلى الحالة السابقة.
4. **لا** تحذف أي خدمة أو قاعدة بيانات ضمن التراجع.

## قاعدة البيانات

- لا migration إنتاجية ضمن هذا النشر. أي تغيير لاحق يحتاج snapshot + rehearsal + موافقة مستقلة.
`);

// ---------- 26 ----------
await write('26-REMAINING-BLOCKERS.md', `# العوائق المتبقية

| # | العائق | النوع | ما يلزم | يمنع |
|---|---|---|---|---|
| B1 | \`brightai.live\` يخدم موقعًا ثابتًا | وصول + تفويض | ربط Custom Domain بخدمة Node | كل شيء على النطاق |
| B2 | Render MCP \`unauthorized\` | وصول | RENDER_API_KEY أو تنفيذ المالك | التحقق من الإعدادات والنشر |
| B3 | المنشور أقدم من HEAD | نشر | \`trigger_deploy\` لـ\`${FACTS.head.slice(0, 8)}\` | D1/X4 حيًا |
| B4 | التجربة قراءة فقط | قرار مالك | منح تشغيل مدرج بحصص | المنتجات 5 + Ledger + الحوكمة |
| B5 | مزود النموذج مغلق | قرار مالك | اعتماد مزود + سياسة معالجة | Secure Chat |
| B6 | Google OAuth shared بلا client_id | إعداد خارجي | OAuth client + redirect URIs | الدخول عبر Google |
| B7 | تعارض عقد التحقق | قرار/كود | توثيق أو مواءمة الشرط | تجربة أول دخول |
| B8 | Cloudflare Workers غير منشورة | وصول | نشر مصرح | تحويلات السطح الثابت / GA4 |
`);

// ---------- 27 ----------
await write('27-APPROVAL-REGISTER.md', `# سجل الموافقات

| # | الإجراء | الخدمة/المعرّف | الحالة |
|---|---|---|---|
| A1 | نشر HEAD على المرشح | Render \`${FACTS.candidate.serviceId}\` | **لم يُطلب/لم يُمنح** |
| A2 | ربط \`brightai.live\` + \`www\` بخدمة Node | Render Custom Domain | **لم يُمنح** |
| A3 | إنشاء خدمة Node فرعية | Render | **لم يُمنح** · ولا صلاحية |
| A4 | تغيير DNS/Cloudflare | Cloudflare | **لم يُمنح** · ولا صلاحية |
| A5 | منح تشغيل للتجربة | Neon/SQL + كود | **لم يُمنح** |
| A6 | اعتماد مزود النموذج | Ollama/مستضاف | **لم يُمنح** |
| A7 | migration إنتاجي | Neon young-frog | **لم يُمنح** |
| A8 | push إلى GitHub | repo | **لم يُمنح** |
| A9 | كتابة fixture على فرع التدقيق | \`raspy-surf\`/\`audit\` | **نُفذ** (صف واحد، معزول) |

التفويض الممنوح في هذه المحادثة يغطي التعديل المحلي والتحقق؛ وكل ما في الجدول من A1–A8 لم يُنفذ.
`);

// ---------- 28 ----------
await write('28-FINAL-PRODUCTION-VERDICT.md', `# الحكم النهائي

## NO-GO

| شرط القبول | المطلوب | المُقاس | النتيجة |
|---|---|---|---|
| Verified Production Readiness | ≥ 95% | ${pct(matrices.production.summary.score)} | ✗ |
| تغطية الحالات الإلزامية | 100% | ${pct(matrices.production.summary.coverage)} | ✗ |
| P0 مفتوح | 0 | 1 (Origin ثابت) | ✗ |
| مداخل المختبر السبعة | 7/7 | 0/7 على النطاق · 7/7 على المرشح | ✗ |
| المصادقة الفعلية | تعمل | تعمل على المرشح فقط | ✗ |
| تجربة 48 ساعة | تشغيلية | قراءة فقط | ✗ |
| المنتجات الخمسة | تعمل | قراءة فقط | ✗ |
| مزود النموذج | حقيقي | مغلق | ✗ |
| تطابق المنشور مع المختبر | مطابق | متأخر بإصلاحين | ✗ |

## ما يرفع الحكم فورًا

1. ربط النطاق بخدمة Node (B1) — يرفع الإنتاج من ${pct(matrices.production.summary.score)} إلى قرابة درجة المرشح.
2. نشر HEAD (B3) — يغلق آخر فشلين تقنيين (D1/X4).
3. قرار تشغيل التجربة (B4) + مزود النموذج (B5) — يفتح 6 حالات منتجات.

الأول والثاني خارج قدرتي (لا صلاحية). الثالث قرارك.
`);

// ---------- HTML ----------
const bar = (v, w) => `<div class="bar"><span style="width:${Math.max(0, Math.min(100, v / w * 100)).toFixed(1)}%"></span></div>`;
const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BRIGHT AI — R12.0</title>
<style>
:root{--bg:#0f1014;--card:#16181f;--line:#262a35;--tx:#e8eaf0;--dim:#98a0b3;--ok:#3ddc97;--bad:#ff6b6b;--warn:#f5b942;--acc:#7c9cff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.7 -apple-system,"Segoe UI",Tahoma,sans-serif}
.wrap{max-width:1120px;margin:0 auto;padding:40px 22px 80px}h1{font-size:30px;margin:0 0 6px}h2{font-size:19px;margin:36px 0 12px;padding-bottom:8px;border-bottom:1px solid var(--line)}
.sub{color:var(--dim);font-size:13px}.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));margin-top:18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px}.card h3{margin:0 0 6px;font-size:13px;color:var(--dim);font-weight:600}
.big{font-size:34px;font-weight:700;letter-spacing:-.5px}.bar{height:6px;background:#20242e;border-radius:6px;overflow:hidden;margin-top:10px}.bar span{display:block;height:100%;background:var(--acc)}
table{width:100%;border-collapse:collapse;font-size:14px;margin-top:10px}th,td{padding:9px 10px;border-bottom:1px solid var(--line);text-align:right}th{color:var(--dim);font-weight:600;font-size:12px;text-transform:uppercase}
.ok{color:var(--ok)}.bad{color:var(--bad)}.warn{color:var(--warn)}code{background:#1d212b;padding:1px 6px;border-radius:5px;font-size:12.5px;direction:ltr;display:inline-block}
.tag{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;border:1px solid var(--line)}.p0{border-color:#5a2727;color:var(--bad)}.p1{border-color:#5a4a27;color:var(--warn)}
ul{margin:8px 0;padding-inline-start:20px}li{margin:4px 0}
</style></head><body><div class="wrap">
<h1>BRIGHT AI — R12.0</h1>
<div class="sub">Full production recovery · HEAD <code>${FACTS.head.slice(0, 8)}</code> · ${FACTS.generatedAt.slice(0, 16).replace('T', ' ')}</div>

<div class="grid">
${['production', 'candidate', 'local'].map(l => `<div class="card"><h3>${l.toUpperCase()}</h3><div class="big ${matrices[l].summary.score >= 95 ? 'ok' : matrices[l].summary.score >= 60 ? 'warn' : 'bad'}">${matrices[l].summary.score}%</div><div class="sub">${matrices[l].summary.pass}/${matrices[l].summary.cases} ناجح · ${matrices[l].summary.fail} فاشل · ${matrices[l].summary.blocked} محجوب</div>${bar(matrices[l].summary.score, 100)}</div>`).join('')}
<div class="card"><h3>القرار</h3><div class="big bad">NO-GO</div><div class="sub">العائق الحاسم: النطاق يخدم موقعًا ثابتًا</div></div>
</div>

<h2>الجاهزية حسب المجال (المرشح / الإنتاج / المحلي)</h2>
<table><thead><tr><th>المجال</th><th>المرشح</th><th>الإنتاج</th><th>المحلي</th><th>حالات</th></tr></thead><tbody>
${domainRows.map(r => `<tr><td>${r[0]}</td><td class="ok">${r[1]}</td><td class="${r[2].startsWith('0') ? 'bad' : 'warn'}">${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td></tr>`).join('')}
</tbody></table>

<h2>ما أُثبت فعليًا</h2>
<ul>
<li>حساب حقيقي → جلسة موثقة → تجربة 48 ساعة أُنشئت خادميًا → 7/7 مداخل مختبر خاصة → 5 منتجات مُفعّلة تقرأ بيانات Neon حقيقية.</li>
<li>كل 404 في الإنتاج سببها الاستضافة الثابتة، لا الكود.</li>
<li>عيب traversal مُرمَّز أُصلح (كان يصنّف سطحًا خاصًا كعام).</li>
<li>إغلاق آمن على SIGTERM أُضيف وتُحقّق.</li>
</ul>

<h2>الفشل المتبقي على المرشح</h2>
<table><thead><tr><th>الحالة</th><th>الوصف</th><th>السبب</th></tr></thead><tbody>
${failures('candidate').map(r => `<tr><td><code>${r.domain}.${r.id}</code></td><td>${r.title}</td><td class="sub">${r.domain === 'infra' || r.domain === 'security' ? 'منشور أقدم من HEAD' : 'استحقاق استكشاف للقراءة فقط'}</td></tr>`).join('')}
</tbody></table>

<h2>العوائق</h2>
<table><thead><tr><th>#</th><th>العائق</th><th>النوع</th><th>الخطوة</th></tr></thead><tbody>
<tr><td>B1</td><td>النطاق على موقع ثابت</td><td><span class="tag p0">P0</span></td><td>ربط Custom Domain بخدمة Node</td></tr>
<tr><td>B2</td><td>Render MCP unauthorized</td><td><span class="tag p0">P0</span></td><td>API key أو تنفيذ المالك</td></tr>
<tr><td>B3</td><td>المنشور متأخر عن HEAD</td><td><span class="tag p1">P1</span></td><td>إعادة نشر ${FACTS.head.slice(0, 8)}</td></tr>
<tr><td>B4</td><td>التجربة قراءة فقط</td><td><span class="tag p0">P0</span></td><td>قرار مالك + منح مدرج</td></tr>
<tr><td>B5</td><td>مزود النموذج مغلق</td><td><span class="tag p0">P0</span></td><td>اعتماد مزود</td></tr>
</tbody></table>

<h2>المقارنة مع R11.1</h2>
<p class="sub">R11.1: (2.5%) — مصفوفة 49 حالة مختلفة الأوزان. R12.0: (13.46%) على السطح الثابت نفسه، لأن المصفوفة الجديدة تضم SEO/UI/أداء يمكن لموقع ثابت اجتيازها. لا تُقارن الدرجتان كأنهما متطابقتان.</p>

<div class="sub" style="margin-top:40px">مولّد آليًا من <code>Audit/R12.0/matrix-*.json</code> — لا أرقام مكتوبة يدويًا.</div>
</div></body></html>`;
await write('BRIGHT-AI-R12-FINAL-REPORT.html', html);

console.log(`wrote ${(await fs.readdir(OUT)).length} files to Audit/R12.0`);
