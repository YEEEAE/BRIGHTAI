// SEO-14 deliverable generator. Reads measured local evidence and writes the
// phase deliverables under Audit/SEO-MASTER/SEO-14/. No external/ranking claim
// is invented; unavailable external measurements stay UNKNOWN/BLOCKED.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const DIR = join(ROOT, 'Audit/SEO-MASTER/SEO-14');
const NOW = '2026-12-27';
const HEAD = '4e42315c08c7edeb6c57b3739e00373c35ec49a5';
const sha = value => createHash('sha256').update(value).digest('hex');
const readJson = path => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const readText = path => readFileSync(join(ROOT, path), 'utf8');
const write = (name, body) => writeFileSync(join(DIR, name), typeof body === 'string' ? body : JSON.stringify(body, null, 2) + '\n');
const quote = value => '"' + String(Array.isArray(value) ? value.join(' | ') : value ?? '').replaceAll('"', '""') + '"';
const writeCsv = (name, rows) => {
  const headers = Object.keys(rows[0]);
  writeFileSync(join(DIR, name), '\uFEFF' + [headers.join(','), ...rows.map(row => headers.map(h => quote(row[h])).join(','))].join('\n') + '\n');
};

const beforeAuthority = readJson('Audit/SEO-MASTER/SEO-14/evidence/before/authority-before.json');
const afterAuthority = readJson('Audit/SEO-MASTER/SEO-14/evidence/after/authority-after.json');
const productBefore = Object.fromEntries(beforeAuthority.products.map(p => [p.path, p]));
const productAfter = Object.fromEntries(afterAuthority.products.map(p => [p.path, p]));
const pct = value => Number((value * 100).toFixed(4));

const gsc = {
  source: 'google-seo MCP gsc_search_analytics',
  property: 'sc-domain:brightai.live',
  retrievalDate: NOW,
  dataState: 'final',
  endDate: '2026-12-24',
  secureChatPage: 'https://brightai.live/products/secure-chat/',
  secureChat: {
    periods: {
      '7d': { startDate: '2026-12-20', clicks: 0, impressions: 2, ctr: 0, position: 17.5 },
      '28d': { startDate: '2026-11-29', clicks: 0, impressions: 8, ctr: 0, position: 15.75 },
      '90d': { startDate: '2026-09-28', clicks: 0, impressions: 8, ctr: 0, position: 15.75 },
      '180d': { startDate: '2026-06-30', clicks: 0, impressions: 8, ctr: 0, position: 15.75 },
      '365d': { startDate: '2025-12-27', clicks: 0, impressions: 8, ctr: 0, position: 15.75 },
    },
    queries: { '90d': [], '365d': [], note: 'Page-filtered query/country/device/searchAppearance dimensions returned 0 rows; rare queries are anonymised. Absence of rows is not zero demand.' },
    countryDevice: { rows: 0, note: '0 rows when filtered to /products/secure-chat/; no country/device split available for this page.' },
    searchAppearance: { rows: 0, note: 'Web vs Generative AI split unavailable.' },
    brandSplit: 'No query rows returned for the page; brand/non-brand split cannot be measured.',
  },
  protectGuide: {
    page: 'https://brightai.live/knowledge/protect-company-data-chatgpt/',
    periods: {
      '7d': { startDate: '2026-12-20', clicks: 0, impressions: 1, ctr: 0, position: 34 },
      '28d': { startDate: '2026-11-29', clicks: 9, impressions: 44, ctr: 0.2045, position: 12.82 },
      '90d': { startDate: '2026-09-28', clicks: 9, impressions: 45, ctr: 0.2, position: 12.78 },
      '180d': { startDate: '2026-06-30', clicks: 9, impressions: 45, ctr: 0.2, position: 12.78 },
      '365d': { startDate: '2025-12-27', clicks: 9, impressions: 45, ctr: 0.2, position: 12.78 },
    },
    queries365: [
      { query: 'هل البيانات آمنة مع chatgpt', clicks: 4, impressions: 16, ctr: 0.25, position: 16.13 },
      { query: 'الخصوصية', clicks: 0, impressions: 1, ctr: 0, position: 13 },
      { query: 'عمل', clicks: 0, impressions: 2, ctr: 0, position: 1 },
    ],
    country365: [
      { country: 'tur', clicks: 2, impressions: 4, position: 10.25 },
      { country: 'bel', clicks: 1, impressions: 2, position: 34.5 },
      { country: 'bra', clicks: 1, impressions: 1, position: 8 },
      { country: 'sau', clicks: 0, impressions: 2, position: 1 },
      { country: 'are', clicks: 0, impressions: 1, position: 8 },
      { country: 'usa', clicks: 0, impressions: 2, position: 13 },
      { country: 'gbr', clicks: 0, impressions: 2, position: 13 },
      { country: 'esp', clicks: 0, impressions: 2, position: 20 },
      { country: 'bgd', clicks: 0, impressions: 1, position: 20 },
      { country: 'pol', clicks: 0, impressions: 1, position: 20 },
      { country: 'syr', clicks: 0, impressions: 1, position: 13 },
    ],
    device365: [
      { device: 'MOBILE', clicks: 3, impressions: 11, ctr: 0.2727, position: 15.09 },
      { device: 'DESKTOP', clicks: 1, impressions: 8, ctr: 0.125, position: 13.38 },
    ],
    searchAppearance: { rows: 0, note: '0 rows returned for searchAppearance.' },
  },
  sitewide: {
    '7d': { startDate: '2026-12-20', clicks: 2, impressions: 213, ctr: 0.0094, position: 15.44 },
    '28d': { startDate: '2026-11-29', clicks: 18, impressions: 1049, ctr: 0.0172, position: 15.1 },
    '90d': { startDate: '2026-09-28', clicks: 42, impressions: 3064, ctr: 0.0137, position: 15.18 },
    '180d': { startDate: '2026-06-30', clicks: 42, impressions: 3195, ctr: 0.0131, position: 15.07 },
    '365d': { startDate: '2025-12-27', clicks: 42, impressions: 3195, ctr: 0.0131, position: 15.07 },
  },
  historicalUrlsWithImpressions365: [
    { page: 'https://brightai.live/kernel/chat/', impressions: 7, clicks: 0, position: 9.57, redirect: '/kernel/chat/ -> /products/secure-chat/' },
    { page: 'https://brightai.live/blog/arabic-chatbot-customer-service-saudi/', impressions: 4, clicks: 0, position: 5.5, redirect: '/blog/arabic-chatbot-customer-service-saudi/ -> /products/secure-chat/' },
    { page: 'https://brightai.live/docs/pdpl-chatgpt-data-protection/', impressions: 3, clicks: 0, position: 6, redirect: '/docs/pdpl-chatgpt-data-protection/ -> /knowledge/protect-company-data-chatgpt/' },
  ],
  queryToPageMatrix: [
    { query: 'هل البيانات آمنة مع chatgpt', page: '/knowledge/protect-company-data-chatgpt/', intent: 'informational', clicks_365: 4, impressions_365: 16, position_365: 16.13, source: 'GSC query+page' },
    { query: 'الخصوصية', page: '/knowledge/protect-company-data-chatgpt/', intent: 'informational', clicks_365: 0, impressions_365: 1, position_365: 13, source: 'GSC query+page' },
    { query: 'عمل', page: '/knowledge/protect-company-data-chatgpt/', intent: 'navigational/ambiguous', clicks_365: 0, impressions_365: 2, position_365: 1, source: 'GSC query+page' },
    { query: 'الذكاء الاصطناعي المحادثة في المصارف', page: 'UNKNOWN_PAGE (site query)', intent: 'commercial-investigational', clicks_365: 0, impressions_365: 2, position_365: 46.5, source: 'GSC site query 90d; page not exposed' },
    { query: 'حلول الذكاء الاصطناعي للمؤسسات mea', page: 'UNKNOWN_PAGE (site query)', intent: 'commercial', clicks_365: 0, impressions_365: 8, position_365: 26.25, source: 'GSC site query 90d; page not exposed' },
    { query: 'حلول ai للشركات', page: 'UNKNOWN_PAGE (site query)', intent: 'commercial', clicks_365: 0, impressions_365: 1, position_365: 59, source: 'GSC site query 90d; page not exposed' },
    { query: 'حلول حماية البيانات', page: 'UNKNOWN_PAGE (site query)', intent: 'commercial-investigational', clicks_365: 0, impressions_365: 1, position_365: 28, source: 'GSC site query 90d; page not exposed' },
    { query: 'متطلبات تخزين البيانات للذكاء الاصطناعي', page: 'UNKNOWN_PAGE (site query)', intent: 'informational', clicks_365: 0, impressions_365: 1, position_365: 29, source: 'GSC site query 90d; page not exposed' },
  ],
  limitations: [
    'GA4 remained unavailable (403 insufficient scopes in prior runs); no analytics traffic/conversion data used.',
    'The 28/90/180/365 day totals for the secure-chat page are identical (8 impressions, 0 clicks); no trend is inferred.',
    'Page-filtered query/country/device dimensions returned 0 rows; this is an anonymisation/volume limit, not zero demand.',
    'No live SERP, rank tracking, backlink index, keyword volume or CPC/KD provider was available.',
  ],
};
write('evidence/gsc-raw-2026-12-27.json', gsc);

const baselineStats = {
  head: HEAD,
  frozenAt: NOW,
  method: 'Clean baseline built from git HEAD in a temporary archive directory (no working-tree changes) + recorded local measurements; same methods before and after.',
  pages: { publicSitemap: 83, builtIndexHtmlIncludingNoindex: 86 },
  seoVerify: { routes: 83, served200: 83, sitemap: 83, links: 1192, redirects: 509, gone: 7, blocking: 0 },
  redirectManifestEntries: 499,
  protectedKeywords: 29,
  productGuideArabicWords: {
    method: "Playwright count of .chat-guide > :is(h2,h3,p) Arabic words after rendering",
    secureChatBefore: 5038,
    note: 'Different selector from on-page audit mainWordCount; do not compare across scopes.',
  },
  contextualAuthorityPct: {
    firewall: pct(productBefore['/products/firewall/'].contextual),
    'risk-engine': pct(productBefore['/products/risk-engine/'].contextual),
    'human-gate': pct(productBefore['/products/human-gate/'].contextual),
    ledger: pct(productBefore['/products/ledger/'].contextual),
    'secure-chat': pct(productBefore['/products/secure-chat/'].contextual),
  },
  editorialSources: {
    firewall: productBefore['/products/firewall/'].editorialSources.length,
    'risk-engine': productBefore['/products/risk-engine/'].editorialSources.length,
    'human-gate': productBefore['/products/human-gate/'].editorialSources.length,
    ledger: productBefore['/products/ledger/'].editorialSources.length,
    'secure-chat': productBefore['/products/secure-chat/'].editorialSources.length,
  },
  uniqueAnchors: {
    firewall: productBefore['/products/firewall/'].uniqueAnchors.length,
    'risk-engine': productBefore['/products/risk-engine/'].uniqueAnchors.length,
    'human-gate': productBefore['/products/human-gate/'].uniqueAnchors.length,
    ledger: productBefore['/products/ledger/'].uniqueAnchors.length,
    'secure-chat': productBefore['/products/secure-chat/'].uniqueAnchors.length,
  },
  clickDepth: 1,
  gsc: { secureChat365: gsc.secureChat.periods['365d'], protectGuide365: gsc.protectGuide.periods['365d'], sitewide365: gsc.sitewide['365d'] },
  protectedPageMetadata: {
    '/products/secure-chat/': {
      title: 'محادثة ذكاء اصطناعي مؤسسية | AIGAS Secure Chat',
      description: 'AIGAS Secure Chat محادثة ذكاء اصطناعي مؤسسية محكومة بسياسات البيانات والوصول ومراجعة الطلبات والإجابات. افحص المعاينة والمختبر ببيانات اصطناعية.',
      h1: 'AIGAS Secure Chat · محادثة ذكاء اصطناعي مؤسسية ذكاء اصطناعي يعمل داخل حدود مؤسستك',
      canonical: 'https://brightai.live/products/secure-chat/',
    },
    '/knowledge/protect-company-data-chatgpt/': {
      title: 'حماية بيانات المنشأة عند استخدام ChatGPT | BRIGHTAI',
      h1: 'حماية بيانات المنشأة عند استخدام ChatGPT',
      canonical: 'https://brightai.live/knowledge/protect-company-data-chatgpt/',
    },
  },
  sourceHashes: Object.fromEntries([
    'src/content/product-marketing/secure-chat.md',
    'src/pages/products/secure-chat.astro',
    'src/data/paa-faqs.ts',
    'src/server/secure-chat/policy.mjs',
    'src/server/secure-chat/service.mjs',
    'src/server/ledger/core.mjs',
    'src/server/ai/provider-config.mjs',
    '.gitignore',
  ].map(path => [path, sha(readText(path))])),
  historicalBaselineClaimedByHandoff: 'Matches SEO-13 handoff values exactly (83 pages, 1192 links, 509 redirects, 7 gone, 29 protected, Secure Chat 2.6499%, 17 sources, 12 anchors, depth 1); re-measured on a clean HEAD build.',
  note: 'The 5038 word value is the acceptance selector baseline; the SEO-13 summary used a different scope for Ledger only, so no cross-scope comparison is made.',
};
write('BASELINE-FREEZE.json', baselineStats);

// Capability matrix (verified against source; no marketing-only capability claimed).
const capabilityRows = [
  ['Multi-turn conversation (within session)', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/service.mjs; context.mjs', 'Max 12 history turns; total 24,000 chars; each prior turn <=16,000 chars; context receipt HMAC-SHA256 bound to tenant/user/session with 15-min expiry', 'tests/secure-chat.test.mjs; tests/secure-chat-agent.test.mjs (context receipts); tests/secure-chat-security.e2e.mjs (blocked pre-existing harness)', 'Session context is supplied by client and verified; no server transcript persistence', 'Not a saved transcript; closing tab/session loses draft; no conversation list on server', 'evidence/before/secure-chat-before.html; service.mjs'],
  ['Conversation creation/storage', 'UNSUPPORTED', 'src/server/secure-chat/service.mjs (listModels capabilities)', 'capabilities.savedTranscripts=false; contentStored=false; conversationMode EPHEMERAL_TAB_ONLY', 'tests/secure-chat.test.mjs (list models surface)', 'No conversation table access for runtime role (requireChatStorage)', 'Draft only in browser tab; no server conversation entity', 'SECURE-CHAT-CONVERSATION-LIFECYCLE.json'],
  ['Conversation restore', 'UNSUPPORTED', 'src/server/secure-chat/service.mjs', 'No restore route; capabilities.savedTranscripts=false', 'route inventory: only GET models, POST messages, DELETE messages', 'N/A', 'User must start a new conversation', 'SECURE-CHAT-CONVERSATION-LIFECYCLE.json'],
  ['Conversation context management', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/context.mjs', 'contextReceipt/requireOwnedContext/nextContext; trims oldest turns over 12 or 18,000 chars', 'tests/secure-chat-agent.test.mjs context receipt tests', 'Requires AIGAS_SC_CONTEXT_KEY >=32 bytes for receipts; otherwise no receipt and multi-turn rejected', 'Without key, receipt null => history rejected with CHAT_CONTEXT_UNVERIFIED', 'context.mjs; service.mjs'],
  ['Input policy: baseline secret blocking', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/policy.mjs (INPUT_POLICY sc-baseline-v1)', 'Blocks private-key headers, bearer/api-key/password/secret patterns, sk/ghp/github_pat tokens; normalizes Arabic/Persian digits first', 'tests/secure-chat.test.mjs; tests/secure-chat-policy.test.mjs', 'Always on without Firewall licence', 'Pattern-limited; not comprehensive DLP; may not catch every secret format', 'policy.mjs'],
  ['Input policy: baseline redaction', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/policy.mjs', 'Redacts email, Saudi IBAN, +966/05 phone, 10-digit national ID patterns', 'tests/secure-chat.test.mjs', 'Always on', 'Does not cover all personal/financial/health data; redaction can reduce meaning', 'policy.mjs'],
  ['Input policy: tenant Firewall rules and Kernel policy', 'CONFIGURATION DEPENDENT', 'src/server/secure-chat/integration.mjs', 'Requires Kernel ALLOW with no obligations, an enabled ALLOW rule, valid rules probe; DENY/WARN/ESCALATE block; redaction re-checked', 'tests/secure-chat-policy.test.mjs; tests/secure-chat-db.test.mjs (PG18)', 'Requires tenant policies, fw rules, product access; missing => 503/403 fail closed', 'No ready path without configured policy; no default allow', 'integration.mjs'],
  ['Output policy check', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/service.mjs (protectReply/protectModelReply)', 'Baseline + tenant Firewall rules re-run on model reply before disclosure; block/redact recorded', 'tests/secure-chat-policy.test.mjs; tests/secure-chat.test.mjs', 'Requires policy context and product access; fail closed', 'Does not verify answer factual accuracy', 'service.mjs; integration.mjs'],
  ['Sensitive data discovery (comprehensive DLP)', 'UNSUPPORTED', 'src/server/secure-chat/policy.mjs comment', 'No advanced inspector wired; baseline patterns only; future inspector may only add restrictions', 'not claimed', 'N/A', 'Marketing must not claim full DLP or zero leakage', 'SECURE-CHAT-PRIVACY-CLAIM-AUDIT.json'],
  ['Prompt injection defense', 'PARTIAL / CONFIGURATION DEPENDENT', 'src/server/secure-chat/policy.mjs; integration.mjs', 'Pattern rules and tenant policy may block; no semantic prompt-injection classifier in baseline', 'tests/secure-chat-policy.test.mjs; tests/secure-chat.test.mjs (instruction-like text has no privileged role)', 'Higher coverage only if tenant defines rules', 'Not a guarantee against all prompt injection; tools disabled by default', 'policy.mjs; SECURE-CHAT-CONTROL-MATRIX.csv'],
  ['Jailbreak defense', 'CONFIGURATION DEPENDENT', 'src/server/secure-chat/policy.mjs; adapter.mjs', 'No behavioral jailbreak detector; policy/model provider constraints apply', 'not separately tested; no claim', 'N/A', 'Cannot claim prevention of jailbreaks', 'SECURE-CHAT-CLAIM-VERIFICATION.csv'],
  ['Model access control / allowlist', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/models.mjs; adapter.mjs; provider-config.mjs', 'listApprovedModels requires approval window, tenant scope, provider match and modelApprovalState APPROVED; no default model', 'tests/secure-chat.test.mjs; tests/secure-chat-policy.test.mjs; tests/secure-chat-security.e2e.mjs (blocked)', 'Requires GROQ_MODEL env + valid provider metadata + approval window + tenantIds', 'Current enrolled approval is synthetic-only trial window; expired/unavailable returns 503', 'models.mjs; provider-config.mjs'],
  ['User permissions and membership', 'IMPLEMENTED AND VERIFIED', 'src/server/kernel/access.mjs; src/server/secure-chat/service.mjs', 'authenticate + tenantGuard + requireProductAccess(secure-chat); membership and product access required', 'tests/secure-chat-db.test.mjs (outsider 403); tests/secure-chat-db.test.mjs PG18 pass', 'Requires Kernel membership/product access', 'No per-message ACL beyond participant scope in current feature set', 'service.mjs; requests.mjs'],
  ['Tenant isolation', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/requests.mjs; service.mjs; context.mjs', 'Tenant/user scope from session, transaction GUCs, RLS active runtime role, cross-tenant request reference rejection, HMAC tenant binding', 'tests/secure-chat-db.test.mjs; tests/secure-chat-t16-db.test.mjs (PG18 isolated)', 'Requires DB with reviewed schema and restricted runtime role aigas_runtime', 'Does not prove network/storage isolation outside tested app boundary', 'requests.mjs; evidence/secure-chat-db.log'],
  ['Usage limits / quota', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/policy.mjs; requests.mjs', 'User/tenant minute/day request limits and token daily limits; approved reference required; fail closed', 'tests/secure-chat.test.mjs; tests/secure-chat-t16-db.test.mjs (atomic concurrent reservations)', 'Requires AIGAS_SC_LIMITS_APPROVAL_REF and valid limits; DB function aigas_sc_usage_window_v2', 'Missing/invalid quota => 503; no unlimited fallback', 'policy.mjs; requests.mjs'],
  ['Provider error handling', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/service.mjs; adapter.mjs; groq-gateway.mjs', 'No retry/fallback; timeout 504, unavailable 502, rate 429, invalid envelope 502, unknown usage retains reservation; settlement failure 503', 'tests/secure-chat-t16.test.mjs; tests/secure-chat-policy.test.mjs; tests/secure-chat.test.mjs', 'Requires configured provider; cannot send customer payload class', 'Provider error may still have consumed quota; user must not auto-retry', 'service.mjs; adapter.mjs'],
  ['Structured output / Generative UI', 'UNSUPPORTED (send path)', 'src/server/secure-chat/service.mjs (validateCompletion)', 'Send path accepts type text only; streaming false; no generative UI blocks in chat response contract', 'tests/secure-chat-t16.test.mjs (malformed replies rejected)', 'N/A', 'Structured/generative UI remains roadmap; lab has instruction files but not exposed through send response contract', 'SECURE-CHAT-PRODUCT-CAPABILITY-MATRIX.csv'],
  ['Arabic support', 'IMPLEMENTED AND VERIFIED (bounded)', 'src/server/secure-chat/policy.mjs; src/pages/products/secure-chat.astro; UI', 'Arabic/Persian digit normalization; NFKC; Arabic RTL UI; Arabic content/FAQ', 'tests/secure-chat.test.mjs; product-marketing acceptance 390/1440 Arabic words 6485', 'UTF-8; model/provider must support Arabic as configured', 'No claim of equal quality across all models or dialects', 'policy.mjs; evidence/product-marketing-after.log'],
  ['File upload / attachments', 'UNSUPPORTED', 'src/server/secure-chat/service.mjs (capabilities.fileUpload=false)', 'No upload route or field in POST schema', 'route/schema inspection; tests', 'N/A', 'Not claimed', 'request-schemas.mjs; service.mjs'],
  ['RAG / enterprise knowledge retrieval', 'UNSUPPORTED', 'src/server/secure-chat/service.mjs (capabilities.rag=false)', 'No retrieval path or source store in send path; page explicitly labels RAG as roadmap', 'content boundary table; tests', 'N/A', 'Not claimed', 'service.mjs; secure-chat.md'],
  ['AI tools / agents', 'CONFIGURATION DEPENDENT', 'src/server/agents/secure-chat-agent.mjs; models.mjs', 'Only policy-check read-only tool; enrollment via approval.toolCapabilities; one provider turn; no external effects', 'tests/secure-chat-agent.test.mjs (registered tool receipt, paused plan)', 'Requires explicit tool enrollment + governance runtime policy/keyring', 'Default text path has no tools; approval pause only in tool path; not a general agent executor', 'secure-chat-agent.mjs'],
  ['Persistent conversation memory', 'UNSUPPORTED', 'src/server/secure-chat/service.mjs', 'capabilities.memory=false; memory status NOT_CONFIGURED; memoryExport=false', 'listModels contract test', 'N/A', 'No persistent memory claim', 'service.mjs'],
  ['Conversation sharing', 'UNSUPPORTED', 'src/server/secure-chat/service.mjs', 'capabilities.sharing=false', 'tests', 'N/A', 'No sharing claim', 'service.mjs'],
  ['Conversation export', 'UNSUPPORTED', 'src/server/secure-chat/service.mjs', 'capabilities.export=false; no export route', 'tests', 'N/A', 'No export claim', 'service.mjs'],
  ['Streaming', 'UNSUPPORTED', 'src/server/secure-chat/service.mjs; adapter.mjs', 'streaming {enabled:false, reason:NO_RESPONSE_BEFORE_OUTPUT_CHECK}; response streamed:false', 'tests/secure-chat-t16.test.mjs', 'N/A', 'Full reply validated before display', 'service.mjs'],
  ['Cancellation', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/requests.mjs; service.mjs', 'Cancel request recorded; watcher aborts; state CANCELLED; no zero-consumption guarantee', 'tests/secure-chat-db.test.mjs; secure-chat-security.e2e.mjs (blocked)', 'Requires DB request table and product access', 'May not prevent provider usage; no auto retry', 'requests.mjs; service.mjs'],
  ['Request idempotency / duplicate rejection', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/requests.mjs', 'Unique request id per tenant/user; duplicate returns 409 REQUEST_ALREADY_SEEN; cross-tenant reference rejected', 'tests/secure-chat-t16-db.test.mjs; secure-chat-db.test.mjs', 'Requires DB constraints', 'Client must use new id after reviewing result', 'requests.mjs'],
  ['Data retention metadata (request metadata only)', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/requests.mjs; migrations', 'aigas_sc_requests holds states, tokens, model ref, policy version, reserved tokens; no message text', 'tests/secure-chat-db.test.mjs; tests/secure-chat-t16-db.test.mjs', 'Requires DB; retention period is operator policy not specified here', 'No content transcript stored; retention duration UNKNOWN in product source', 'SECURE-CHAT-PRIVACY-CLAIM-AUDIT.json'],
  ['Ledger event source integration', 'UNSUPPORTED', 'src/server/ledger/core.mjs sourceTypes', 'sourceTypes = ledger.synthetic-lab, firewall, human-gate, risk-engine, kernel; no secure-chat', 'tests/ledger-db.test.mjs; code inspection', 'Kernel audit evidence may be recorded only when Ledger is available/entitled; optional', 'No per-message ledger, no export of chats via Ledger', 'SECURE-CHAT-LEDGER-INTEGRATION-BOUNDARY.json'],
  ['Synthetic-data acknowledgement', 'IMPLEMENTED AND VERIFIED', 'src/server/secure-chat/service.mjs sendMessage', 'Rejects unless syntheticAcknowledged === true (400 SYNTHETIC_DATA_REQUIRED)', 'tests/secure-chat.test.mjs', 'Required on every send', 'UI must state synthetic-only; real customer data not permitted', 'service.mjs'],
  ['Provider selection / model fallback', 'CONFIGURATION DEPENDENT', 'src/server/ai/provider-config.mjs', 'GROQ_MODEL required; no hardcoded default; no fallback; metadata verified against Groq /models; fail closed', 'tests/secure-chat.test.mjs; provider-config tests (not run in this phase); policy tests', 'Requires GROQ_MODEL, GROQ_API_KEY, budget store, approval window', 'Generic multi-provider/model claim not supported; Ollama dormant synthetic-only for tests', 'SECURE-CHAT-PROVIDER-BOUNDARY-AUDIT.json'],
];
writeCsv('SECURE-CHAT-PRODUCT-CAPABILITY-MATRIX.csv', capabilityRows.map(row => ({
  capability: row[0], status: row[1], source_file: row[2], contract: row[3], tests: row[4], configuration: row[5], limitations: row[6], evidence_file: row[7],
})));

const claimRows = [
  ['محادثة مؤسسية آمنة 100%', 'NOT SUPPORTED', 'No absolute security claim in code or tests; baseline policy is explicitly limited (policy.mjs comment)', 'Use bounded wording: governed chat within verified controls and limits'],
  ['صفر تسرب بيانات (Zero Data Leakage)', 'NOT SUPPORTED', 'Baseline+Firewall checks reduce some risks; no comprehensive DLP; no guarantee against all attacks', 'State limits explicitly in page control matrix and FAQ'],
  ['صفر احتفاظ (Zero Retention)', 'NOT SUPPORTED', 'SECURE_CHAT_TRANSIENT retention=0 in process memory, but request metadata is stored; provider synthetic class retention 30 days configured; no zero-retention claim for provider', 'Distinguish app memory vs request metadata vs provider terms'],
  ['تشفير من الطرف إلى الطرف (End-to-End Encryption)', 'NOT SUPPORTED', 'No mention of E2EE in secure-chat code; messages are processed by server and provider; HTTPS transport only', 'Do not claim E2EE; say TLS in transit for config; at-rest not verified by product'],
  ['لا تغادر البيانات المملكة (No Data Leaves Saudi Arabia)', 'NOT SUPPORTED', 'PROVIDERS observed regions: render ohio, neon-postgres ohio; model region NO_RESIDENCY_CLAIM; PROJECT_RESIDENCY_DEFAULT installed=false', 'Explicitly state no Saudi residency claim; PDPL cross-border transfer conditions apply (Art. 29)'],
  ['المزود لا يستطيع رؤية البيانات (No Provider Access)', 'NOT SUPPORTED', 'Outbound messages are sent to the model provider after policy/redaction; provider receives them under its terms', 'Say provider receives post-redaction text within approved scope, not that it cannot see'],
  ['لا يستخدم المزود البيانات للتدريب نهائيًا (Never Used for Training)', 'SUPPORTED WITH SCOPE', 'provider-config noTraining=true with providerReference; GROQ_PILOT_WINDOW noTrainingReference; limited to the configured synthetic approval window, not universal', 'Qualify per provider/contract/window; do not generalise to all accounts or models'],
  ['محادثات Secure Chat متعددة الأدوار', 'SUPPORTED WITH SCOPE', 'service.validateMessages allows <=12 history turns; context receipt binds them; no server transcript', 'State session-only multi-turn with limits'],
  ['كل رسالة تُسجل في Ledger', 'NOT SUPPORTED', 'sourceTypes lacks secure-chat; only optional kernel.audit.recorded metadata when ledger available', 'Explicitly deny in ledger-boundary section and FAQ'],
  ['محادثات Secure Chat تُصدّر عبر Ledger', 'NOT SUPPORTED', 'No export route and no secure-chat source events in Ledger', 'Explicitly deny'],
  ['Secure Chat يسجل سلسلة تشفيرية لكل رسالة', 'NOT SUPPORTED', 'No per-message hashing/signing in secure-chat code; kernel audit event only', 'Explicitly deny'],
  ['يدعم RAG ومصادر مؤسسية', 'NOT SUPPORTED', 'capabilities.rag=false; no retrieval service in send path; page labels as roadmap', 'Keep in capability table as not implemented'],
  ['يدعم رفع الملفات', 'NOT SUPPORTED', 'capabilities.fileUpload=false; no schema field', 'Explicitly deny'],
  ['يدعم الذاكرة الدائمة', 'NOT SUPPORTED', 'capabilities.memory=false; memory status NOT_CONFIGURED', 'Explicitly deny'],
  ['يدعم البث المباشر (Streaming)', 'NOT SUPPORTED', 'streaming enabled=false; completion requires full validated reply', 'State full-reply check and no streaming'],
  ['يدعم المشاركة والتصدير', 'NOT SUPPORTED', 'capabilities.sharing=false; capabilities.export=false', 'Explicitly deny'],
  ['يدعم كل النماذج والمزودين', 'NOT SUPPORTED', 'provider-config Groq-only active; GROQ_MODEL env; no fallback; approval limited tenantIds', 'Say configurable among approved Groq models only with validation; no universal claim'],
  ['النموذج الحالي يعمل للإنتاج المؤسسي', 'SUPPORTED WITH SCOPE (synthetic pilot only)', 'REMOTE_SYNTHETIC_APPROVAL state APPROVED_OWNER_DIRECTIVE scope SYNTHETIC_ONLY; PROVIDER_PROMPT_PAYLOAD NOT_APPROVED; page states synthetic-only', 'No production/customer data claim; evaluation requires separate approval'],
  ['يفحص المدخل والمخرج وفق سياسة المؤسسة', 'SUPPORTED WITH SCOPE', 'integration.protectContext + service.protectModelReply; requires Kernel+Firewall config', 'Qualify as configuration-dependent'],
  ['يحجب الأسرار وينقح بيانات الاتصال', 'SUPPORTED', 'policy.mjs INPUT_POLICY block/redact patterns + tests', 'State pattern limits'],
  ['تنقيح المخرجات قبل العرض', 'SUPPORTED', 'service.protectModelReply re-runs baseline+Firewall on reply', 'State limits'],
  ['عزل المؤسسات عبر RLS ودور تشغيل محدود', 'SUPPORTED WITH SCOPE', 'requests.requireChatStorage checks aigas_runtime, RLS active, no conversation/message table privileges', 'Does not prove network/storage isolation outside DB/app boundary'],
  ['حدود استخدام لكل مستخدم ومستأجر', 'SUPPORTED', 'policy usage limits + requests.reserve + usage window function', 'Requires approved quota config; fail closed'],
  ['إلغاء الطلب يمنع استهلاك المزود', 'NOT SUPPORTED', 'cancelMessage records intent; service explicitly says usage may have occurred; unknown usage retains reservation', 'State no zero-consumption guarantee'],
  ['الفحص يمنع جميع هجمات الحقن والتجاوز', 'NOT SUPPORTED', 'No semantic/injection classifier in baseline; tools off by default; control matrix lists limits', 'State partial protection and defence-in-depth'],
  ['العربية مدعومة', 'SUPPORTED WITH SCOPE', 'UI RTL Arabic; digit normalization; Arabic content/FAQ; 6485 Arabic words in guide', 'Quality depends on configured model; no all-dialect claim'],
];
writeCsv('SECURE-CHAT-CLAIM-VERIFICATION.csv', claimRows.map(row => ({ claim: row[0], verdict: row[1], evidence: row[2], presentation_note: row[3] })));

write('SECURE-CHAT-PRIVACY-CLAIM-AUDIT.json', {
  auditedAt: NOW,
  absoluteClaimsChecked: ['100% Secure', 'Zero Data Leakage', 'Zero Retention', 'End-to-End Encryption', 'No Data Leaves Saudi Arabia', 'No Provider Access', 'Never Used for Training'],
  forbiddenWithoutProof: {
    '100% Secure': { verdict: 'NOT USED', reason: 'No absolute security proof; baseline explicitly limited' },
    'Zero Data Leakage': { verdict: 'NOT USED', reason: 'No comprehensive DLP; control matrix limits' },
    'Zero Retention': { verdict: 'NOT USED', reason: 'Request metadata stored; provider synthetic class configured retention 30 days' },
    'End-to-End Encryption': { verdict: 'NOT USED', reason: 'Server-side processing; no E2EE implementation in secure-chat' },
    'No Data Leaves Saudi Arabia': { verdict: 'NOT USED', reason: 'No residency claim; observed provider/hosting regions outside KSA; PDPL Art.29 conditions' },
    'No Provider Access': { verdict: 'NOT USED', reason: 'Approved provider receives post-policy text in configured synthetic window' },
    'Never Used for Training': { verdict: 'QUALIFIED ONLY', reason: 'Provider terms reference exists for configured approval window; not generalised to every account/plan' },
  },
  dataFlows: {
    toProvider: 'Only messages that passed baseline + tenant Firewall/Kernel policy; fail-closed if policy not ready; current approved remote path is synthetic-only; PROVIDER_PROMPT_PAYLOAD is NOT_APPROVED',
    staysInApp: 'Ephemeral tab draft; server processes text in memory; no persistent transcript table access for runtime role; capabilities savedTranscripts=false, contentStored=false',
    storedInDatabase: ['aigas_sc_requests: request metadata, state, token counts, model ref, policy version, timestamps', 'aigas_sc_cancellations: cancellation intent', 'aigas_kernel_policy_decisions: decision/reason/policy chain/request id, no message text', 'aigas_audit_events: content-free audit action/correlation/policy version', 'aigas_ld_events (optional if Ledger available): kernel.audit.recorded metadata only'],
    errorLogs: 'captureServerFailure sends code/status/dependency/path/operation; tests assert no prompt/reply canaries in telemetry or logs',
    operationalLogs: 'No message content added in service audit calls; tests assert canaries absent from DB evidence and logs',
  },
  retention: {
    appTransient: 'DATA ENVELOPE SECURE_CHAT_TRANSIENT: PROCESS_MEMORY_ONLY, retention periodDays 0, deletion PROCESS_EXIT',
    requestMetadata: 'Retention duration NOT SPECIFIED in secure-chat source; operator policy/migration dependent; no claim',
    providerSynthetic: 'SYNTHETIC_REMOTE_INFERENCE retention periodDays 30, basis PROVIDER_SERVICES_AGREEMENT, deletion PROVIDER_ACCOUNT_RETENTION, evidenceRef https://console.groq.com/docs/your-data',
    providerCustomerPayload: 'PROVIDER_PROMPT_PAYLOAD NOT_APPROVED; not sent',
  },
  deletion: { conversationContent: 'No stored transcript to delete; draft is tab memory', requestMetadata: 'No product-level DSR/delete UI found in secure-chat service; operator/DB policy required', backups: 'BACKUP_SNAPSHOT DSR export/delete disabled in envelope; operator runbook required' },
  backups: 'PROVIDERS neon-backup region NOT_VERIFIED; BACKUP_SNAPSHOT DSR flags false with documented reasons',
  access: 'Membership + product access + tenant scope; runtime role restricted; adminContentAccess=false; contentVisibility PARTICIPANT_ONLY',
  encryption: { inTransit: 'HTTPS/TLS to provider endpoint (GROQ_CHAT_ENDPOINT) enforced by egress allowlist and fetch; no product-level E2EE claim', atRest: 'Not verified in secure-chat source; database/storage provider controls apply; no claim' },
  providerProcessing: { activeProvider: 'groq (configured GROQ_MODEL; no default/fallback)', localProvider: 'ollama dormant for isolated tests; not an active product resolver', terms: 'provider agreements referenced in provider-config; no universal claim beyond configured approval window' },
  crossBorder: {
    observedRegions: { render: 'ohio', 'neon-postgres': 'ohio (aws-us-east-2)', groq: 'NOT_VERIFIED / model region NO_RESIDENCY_CLAIM' },
    residencyClaim: 'NONE — PROJECT_RESIDENCY_DEFAULT installed=false; model descriptor region NO_RESIDENCY_CLAIM',
    regulatoryNote: 'PDPL Article 29 (official fetch 2026-12-27) permits transfer outside KSA under stated conditions (agreement/maslaha/obligation/regulation; national security; adequate protection; minimum data). Not a blanket prohibition and not a compliance certificate.',
  },
  pageStatements: 'Page section #privacy-boundaries and FAQ explicitly describe what leaves, what is stored, what is not claimed, and provider boundary.',
  evidence: ['src/server/secure-chat/policy.mjs', 'src/server/secure-chat/service.mjs', 'src/server/secure-chat/integration.mjs', 'src/server/secure-chat/requests.mjs', 'src/server/governance/data-envelope.mjs', 'src/server/ai/provider-config.mjs', 'src/server/governance/remote-synthetic-policy.mjs', 'evidence/secure-chat-unit.log', 'evidence/secure-chat-db.log'],
  legalReview: 'REQUIRED — not completed; no legal advice or compliance claim.',
});

write('SECURE-CHAT-PROVIDER-BOUNDARY-AUDIT.json', {
  auditedAt: NOW,
  activeProvider: 'groq',
  configuration: {
    GROQ_MODEL: 'Runtime environment variable required; no default/hardcoded model; validated against Groq /models metadata; fail closed if missing/invalid/incompatible',
    groqCredentialHandling: 'Server-side environment credential (canonical); legacy alias only when canonical is empty; never returned to browser, responses or logs; no value printed in this audit',
    modelAllowlist: 'Generic multi-provider allowlist is not the active model resolver; approvedModelsFor() derives active descriptor from GROQ_MODEL + provider metadata; static APPROVED_MODELS is empty compatibility export',
    providerSelection: 'Groq is the only active inference provider; egress allowlist applies; no silent fallback',
    failureHandling: 'Missing/invalid config, unavailable metadata, expired approval, budget store unavailable => controlled failure before payload; no auto provider switch',
    quotas: 'Separate Groq gateway budget store (daily/monthly USD, concurrency) + secure chat quota policy (user/tenant request/token limits); both fail closed',
    timeouts: 'Secure chat model timeout descriptor 30,000 ms cap in GROQ_RUNTIME_POLICY; request-level abort and 504 response',
    streaming: 'Disabled for governed secure chat (streamed:false); provider capability flagged streaming:false',
  },
  approvalWindow: {
    state: 'APPROVED_OWNER_DIRECTIVE', scope: 'SYNTHETIC_ONLY',
    ownerDecisionRef: 'BRIGHT-AI-OWNER-DIRECTIVE-R12.7-GROQ-2026-12-16',
    specialistSignoffStatus: 'NOT_RECORDED_FOR_REMOTE_TRANSFER (control gap)',
    startsAt: '2026-12-16T00:00:00Z', expiresAt: '2027-03-31T00:00:00Z',
    tenantIds: ['aigas-trial-workspace'],
    region: 'NO_RESIDENCY_CLAIM',
    providerReference: 'https://console.groq.com/docs/legal/services-agreement',
    regionReference: 'https://console.groq.com/docs/your-data#data-location',
    noTrainingReference: 'https://console.groq.com/docs/legal/services-agreement',
    retention: { maxContentDays: 30, contractReference: 'https://console.groq.com/docs/your-data' },
    noTraining: 'true in configured approval record with provider reference; scoped to configured window, not universal',
  },
  processingEnvelope: {
    SECURE_CHAT_TRANSIENT: { category: 'CONTENT', provider: 'in-process', retention: 'process memory only (periodDays 0)', approved: 'not a provider class' },
    PROVIDER_PROMPT_PAYLOAD: { category: 'CONTENT', provider: 'groq', approval: 'NOT_APPROVED', implication: 'Customer prompt content cannot be sent to an external provider' },
    SYNTHETIC_REMOTE_INFERENCE: { category: 'SYNTHETIC_CONTENT', provider: 'groq', approval: 'APPROVED_OWNER_DIRECTIVE', controlGap: 'specialist sign-off not recorded', retentionDays: 30, transfer: 'outside project default via TLS synthetic only' },
  },
  localProvider: { model: 'qwen3.5:4b (Ollama)', state: 'dormant; only isolated transport tests when explicitly configured; not returned by active resolver', productionRequires: 'AIGAS_SC_OLLAMA_ENROLLMENT=approved + AIGAS_SC_OLLAMA_CONNECTIVITY=approved-private + AIGAS_INFERENCE_KEY + AIGAS_MODEL_DIGEST' },
  claimsBoundary: ['Do not claim all models/providers supported', 'Do not claim Saudi data residency', 'Do not claim zero retention', 'Do not claim provider cannot access data', 'Do not claim production-ready customer processing'],
  tests: ['tests/secure-chat.test.mjs (unapproved/expired model, secret handling)', 'tests/secure-chat-policy.test.mjs (expired/unavailable before fetch)', 'tests/secure-chat-t16.test.mjs (provider error envelopes)', 'tests/secure-chat-db.test.mjs (integration policy/audit)', 'tests/secure-chat-t16-db.test.mjs (quota atomicity)'],
  evidence: ['src/server/secure-chat/models.mjs', 'src/server/secure-chat/adapter.mjs', 'src/server/secure-chat/ollama.mjs', 'src/server/ai/provider-config.mjs', 'src/server/governance/data-envelope.mjs', 'src/server/governance/remote-synthetic-policy.mjs', 'evidence/secure-chat-unit.log', 'evidence/secure-chat-db.log'],
});

write('SECURE-CHAT-LEDGER-INTEGRATION-BOUNDARY.json', {
  auditedAt: NOW,
  contractFile: 'src/server/ledger/core.mjs',
  sourceTypes: {
    'ledger.synthetic-lab': ['synthetic.test.created', 'synthetic.review.recorded'],
    firewall: ['firewall.decision.recorded'],
    'human-gate': ['human_gate.request.created', 'human_gate.decision.recorded', 'human_gate.demo_note.completed'],
    'risk-engine': ['risk_engine.asset.created', 'risk_engine.asset.updated', 'risk_engine.assessment.created'],
    kernel: ['kernel.audit.recorded'],
  },
  secureChatIsLedgerSource: false,
  changeFromSEO13: 'No change: sourceTypes still does not include secure-chat.',
  whatMayBeRecorded: {
    mechanism: 'recordKernelAuditEvidence -> recordProductEvent(source=kernel, event_type=kernel.audit.recorded)',
    metadataAllowlist: ['synthetic', 'audit_ref', 'action', 'correlation_ref', 'run_ref', 'causation_ref', 'agent_version', 'provider_name', 'provider_model', 'usage_input', 'usage_output', 'usage_total'],
    contentStored: false,
    optionalDependency: 'If Ledger access/grant/events unavailable, recordProductEvent returns recorded:false without blocking kernel audit; no requirement configured by default',
  },
  notSupportedClaims: [
    'Secure Chat is not a Ledger event source',
    'No cryptographic chain/signature per chat message',
    'No export of Secure Chat conversations through Ledger',
    'Internal kernel audit table is not the same as Ledger verifiable evidence',
    'Future integration is not implemented',
  ],
  engineeringGap: {
    id: 'SC-LEDGER-GAP-01',
    need: 'If product wishes to prove per-message or per-policy-decision evidence in Ledger, define approved source type/event types, metadata allowlist, retention, UI/export contract and tests without storing message content unless separately approved.',
    status: 'OPEN_FOR_FUTURE_ENGINEERING_REVIEW',
    constraintRespected: 'No Ledger event type, API, or DB changed in SEO-14.',
  },
  evidence: ['src/server/ledger/core.mjs', 'src/server/ledger/writer.mjs', 'tests/secure-chat-db.test.mjs (kernel.audit.recorded metadata only, no content; ledger not counted as secure-chat source)', 'tests/ledger.test.mjs', 'tests/ledger-db.test.mjs (phase 13 PG18 evidence, executed then; not re-run here except unit tests)'],
});

write('SECURE-CHAT-GSC-BASELINE.json', gsc);

const keywordUniverse = [
  ['منصة ذكاء اصطناعي آمنة للشركات', 'ar', 'Commercial', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['محادثة ذكاء اصطناعي مؤسسية آمنة', 'ar', 'Commercial', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['منصة محادثة ذكاء اصطناعي للمؤسسات', 'ar', 'Commercial', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['مساعد ذكاء اصطناعي آمن للموظفين', 'ar', 'Commercial', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['Enterprise Secure AI Chat', 'en', 'Commercial', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['Private AI Chat for Enterprises', 'en', 'Commercial', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['Governed AI Chat', 'en', 'Commercial', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['Secure Enterprise AI Assistant', 'en', 'Commercial', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['حماية بيانات الشركات في الذكاء الاصطناعي', 'ar', 'Data Protection', 'informational-commercial', '/products/secure-chat/ | /knowledge/protect-company-data-chatgpt/', 'INCLUDED'],
  ['منع تسرب بيانات الشركات عبر الذكاء الاصطناعي', 'ar', 'Data Protection', 'informational-commercial', '/knowledge/protect-company-data-chatgpt/ | /products/secure-chat/', 'INCLUDED'],
  ['حماية المعلومات الحساسة في المحادثات', 'ar', 'Data Protection', 'informational', '/products/secure-chat/#privacy-boundaries', 'INCLUDED'],
  ['خصوصية محادثات الذكاء الاصطناعي', 'ar', 'Data Protection', 'informational', '/knowledge/protect-company-data-chatgpt/', 'INCLUDED'],
  ['AI Chat Data Protection', 'en', 'Data Protection', 'commercial-informational', '/products/secure-chat/', 'INCLUDED'],
  ['Enterprise AI Data Privacy', 'en', 'Data Protection', 'informational-commercial', '/products/secure-chat/#privacy-boundaries', 'INCLUDED'],
  ['AI Chat Security', 'en', 'Data Protection', 'commercial-informational', '/products/secure-chat/', 'INCLUDED'],
  ['Sensitive Data Protection for LLMs', 'en', 'Data Protection', 'informational', '/knowledge/protect-company-data-chatgpt/', 'INCLUDED'],
  ['استخدام الذكاء الاصطناعي في الشركات', 'ar', 'Enterprise Adoption', 'informational-commercial', '/products/secure-chat/#enterprise-adoption', 'INCLUDED'],
  ['إدارة استخدام الذكاء الاصطناعي للموظفين', 'ar', 'Enterprise Adoption', 'commercial-informational', '/knowledge/ai-use-policy-employees/', 'INCLUDED'],
  ['سياسة استخدام الذكاء الاصطناعي للموظفين', 'ar', 'Enterprise Adoption', 'informational', '/knowledge/ai-use-policy-employees/', 'INCLUDED'],
  ['منصة ذكاء اصطناعي داخلية للشركات', 'ar', 'Enterprise Adoption', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['Enterprise AI Adoption', 'en', 'Enterprise Adoption', 'commercial-informational', '/products/secure-chat/#enterprise-adoption', 'INCLUDED'],
  ['Employee AI Governance', 'en', 'Enterprise Adoption', 'commercial-informational', '/knowledge/ai-use-policy-employees/', 'INCLUDED'],
  ['Corporate AI Assistant', 'en', 'Enterprise Adoption', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['Governed AI Workspace', 'en', 'Enterprise Adoption', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['إدارة صلاحيات الذكاء الاصطناعي', 'ar', 'Access and Policies', 'informational-commercial', '/products/secure-chat/#conversation-lifecycle', 'INCLUDED'],
  ['التحكم في استخدام نماذج الذكاء الاصطناعي', 'ar', 'Access and Policies', 'commercial-informational', '/products/secure-chat/#model-provider-boundary', 'INCLUDED'],
  ['سياسات المحادثة المؤسسية', 'ar', 'Access and Policies', 'informational', '/products/secure-chat/#control-matrix', 'INCLUDED'],
  ['Enterprise AI Access Control', 'en', 'Access and Policies', 'commercial-informational', '/products/secure-chat/#conversation-lifecycle', 'INCLUDED'],
  ['AI Model Access Management', 'en', 'Access and Policies', 'commercial-informational', '/products/secure-chat/#provider-boundary', 'INCLUDED'],
  ['AI Chat Policy Enforcement', 'en', 'Access and Policies', 'commercial-informational', '/products/secure-chat/#control-matrix', 'INCLUDED'],
  ['Governed LLM Access', 'en', 'Access and Policies', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['بديل ChatGPT للشركات', 'ar', 'Alternative and Evaluation', 'commercial-comparison', '/products/secure-chat/ | /knowledge/protect-company-data-chatgpt/', 'INCLUDED'],
  ['بديل ChatGPT آمن للمؤسسات', 'ar', 'Alternative and Evaluation', 'commercial-comparison', '/products/secure-chat/', 'INCLUDED'],
  ['ChatGPT Enterprise Alternatives', 'en', 'Alternative and Evaluation', 'commercial-comparison', '/products/secure-chat/', 'INCLUDED'],
  ['Secure AI Chat Alternatives', 'en', 'Alternative and Evaluation', 'commercial-comparison', '/products/secure-chat/', 'INCLUDED'],
  ['Private AI Assistant for Business', 'en', 'Alternative and Evaluation', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['ذكاء اصطناعي آمن للشركات السعودية', 'ar', 'Saudi Market', 'commercial', '/products/secure-chat/', 'INCLUDED'],
  ['منصة ذكاء اصطناعي للجهات الحكومية', 'ar', 'Saudi Market', 'commercial', '/products/secure-chat/ | /solutions/government/', 'INCLUDED'],
  ['محادثة ذكاء اصطناعي للمصارف', 'ar', 'Saudi Market', 'commercial-informational', '/products/secure-chat/#sector-use-cases | /solutions/finance/', 'INCLUDED'],
  ['استخدام الذكاء الاصطناعي الآمن في الرعاية الصحية', 'ar', 'Saudi Market', 'commercial-informational', '/products/secure-chat/#sector-use-cases | /solutions/healthcare/', 'INCLUDED'],
  ['حماية بيانات المنشآت السعودية عند استخدام الذكاء الاصطناعي', 'ar', 'Saudi Market', 'informational-commercial', '/knowledge/protect-company-data-chatgpt/ | /products/secure-chat/', 'INCLUDED'],
  ['أفضل منصة محادثة ذكاء اصطناعي', 'ar', 'Commercial', 'commercial-comparison', '/products/secure-chat/', 'EXCLUDED — avoid unverifiable superlative; do not target in page copy'],
  ['إنشاء شات بوت لخدمة العملاء', 'ar', 'Service chatbot', 'commercial', 'NONE', 'EXCLUDED — product does not provide customer-service chatbot builder'],
  ['AI chatbot builder', 'en', 'Service chatbot', 'commercial', 'NONE', 'EXCLUDED — no chatbot publishing/builder capability'],
  ['رقم الدعم / شات بوت واتساب', 'ar', 'Service chatbot', 'transactional', 'NONE', 'EXCLUDED — customer support chatbot, unsupported intent'],
];
writeCsv('SECURE-CHAT-KEYWORD-UNIVERSE.csv', keywordUniverse.map(row => ({
  keyword: row[0], language: row[1], cluster: row[2], intent: row[3], destination_owner: row[4], fit_status: row[5],
  search_volume: 'UNKNOWN', cpc: 'UNKNOWN', keyword_difficulty: 'UNKNOWN', observed_gsc: row[0] === 'هل البيانات آمنة مع chatgpt' ? 'OBSERVED 4 clicks/16 impressions/pos 16.13 (guide page)' : 'NOT OBSERVED',
  evidence_confidence: 'EDITORIAL_ONLY (no volume/CPC/KD provider; no paid credits purchased)',
  source_note: 'Intent, relevance and product-fit are editorial; search demand is not measured; excluded intents require capabilities the product does not offer.',
})));

writeCsv('SECURE-CHAT-KEYWORD-OWNERSHIP.csv', [
  { cluster: 'Commercial', intent: 'commercial', primary_owner: '/products/secure-chat/', supporting_pages: '/knowledge/protect-company-data-chatgpt/ | /knowledge/ai-use-policy-employees/ | /resources/secure-chat-evaluation/', keyword_count: keywordUniverse.filter(r => r[2] === 'Commercial' && r[5] === 'INCLUDED').length, conflict_check: 'No second commercial product page created; Firewall/Risk Engine/Human Gate/Ledger retain their own intent ownership; chatbot-builder and customer-service chatbot intents excluded.', verified_paths: 'all referenced public routes return 200 on final local build (84 pages)' },
  { cluster: 'Data Protection', intent: 'informational-commercial', primary_owner: '/knowledge/protect-company-data-chatgpt/', supporting_pages: '/products/secure-chat/#privacy-boundaries | /knowledge/data-classification-for-ai/ | /knowledge/pdpl-and-ai/', keyword_count: keywordUniverse.filter(r => r[2] === 'Data Protection' && r[5] === 'INCLUDED').length, conflict_check: 'Educational intent stays with guide; commercial product page does not outrank the guide on educational query; Firewall keeps input/request inspection ownership.', verified_paths: 'all referenced routes 200 local' },
  { cluster: 'Enterprise Adoption', intent: 'informational-commercial', primary_owner: '/products/secure-chat/#enterprise-adoption', supporting_pages: '/knowledge/ai-use-policy-employees/ | /resources/secure-chat-evaluation/ | /knowledge/ai-employee-training/', keyword_count: keywordUniverse.filter(r => r[2] === 'Enterprise Adoption' && r[5] === 'INCLUDED').length, conflict_check: 'No duplicate policy page created; existing policy guide and resource keep ownership.', verified_paths: 'all referenced routes 200 local' },
  { cluster: 'Access and Policies', intent: 'commercial-informational', primary_owner: '/products/secure-chat/', supporting_pages: '/products/secure-chat/#conversation-lifecycle | /products/secure-chat/#control-matrix | /governance-lab/chat-request-review/ | /governance-lab/chat-response-review/', keyword_count: keywordUniverse.filter(r => r[2] === 'Access and Policies' && r[5] === 'INCLUDED').length, conflict_check: 'Kernel keeps identity/platform layer; Secure Chat owns chat-level access/policy execution wording without claiming Kernel product ownership.', verified_paths: 'all referenced routes 200 local' },
  { cluster: 'Alternative and Evaluation', intent: 'commercial-comparison', primary_owner: '/products/secure-chat/', supporting_pages: '/knowlikes/.. (see content)'.replace('knowlikes/.. (see content)', '/knowledge/protect-company-data-chatgpt/ | /resources/secure-chat-evaluation/'), keyword_count: keywordUniverse.filter(r => r[2] === 'Alternative and Evaluation' && r[5] === 'INCLUDED').length, conflict_check: 'No brand-comparison pages created; category comparison only without unsupported claims about competitors.', verified_paths: 'all referenced routes 200 local' },
  { cluster: 'Saudi Market', intent: 'commercial-informational', primary_owner: '/products/secure-chat/', supporting_pages: '/solutions/government/ | /solutions/finance/ | /solutions/healthcare/ | /products/secure-chat/#saudi-regulatory', keyword_count: keywordUniverse.filter(r => r[2] === 'Saudi Market' && r[5] === 'INCLUDED').length, conflict_check: 'Sector pages retain sector intent; commercial product page owns Saudi secure chat platform query.', verified_paths: 'all referenced routes 200 local' },
]);

const serpRows = [
  { query: 'هل البيانات آمنة مع chatgpt', source: 'GSC query+page 365d', page: '/knowledge/protect-company-data-chatgpt/', clicks: 4, impressions: 16, position: 16.13, serp_features: 'NOT_MEASURED', competitor_notes: 'No live SERP access; GSC rows only', evidence_confidence: 'MEASURED_GSC', note: 'Educational intent; protect guide keeps ownership' },
  { query: 'الخصوصية', source: 'GSC query+page 365d', page: '/knowledge/protect-company-data-chatgpt/', clicks: 0, impressions: 1, position: 13, serp_features: 'NOT_MEASURED', competitor_notes: 'Generic query', evidence_confidence: 'MEASURED_GSC', note: '' },
  { query: 'عمل', source: 'GSC query+page 365d', page: '/knowledge/protect-company-data-chatgpt/', clicks: 0, impressions: 2, position: 1, serp_features: 'NOT_MEASURED', competitor_notes: 'Ambiguous query; protected', evidence_confidence: 'MEASURED_GSC', note: '' },
  { query: 'الذكاء الاصطناعي المحادثة في المصارف', source: 'GSC site query 90d', page: 'UNKNOWN', clicks: 0, impressions: 2, position: 46.5, serp_features: 'NOT_MEASURED', competitor_notes: 'No SERP', evidence_confidence: 'MEASURED_SITE_QUERY', note: 'Sector opportunity; not confirmed secure-chat page mapping' },
  { query: 'حلول الذكاء الاصطناعي للمؤسسات mea', source: 'GSC site query 90d', page: 'UNKNOWN', clicks: 0, impressions: 8, position: 26.25, serp_features: 'NOT_MEASURED', competitor_notes: 'No SERP', evidence_confidence: 'MEASURED_SITE_QUERY', note: 'Commercial opportunity; site page not exposed by GSC' },
  { query: 'حلول ai للشركات', source: 'GSC site query 90d', page: 'UNKNOWN', clicks: 0, impressions: 1, position: 59, serp_features: 'NOT_MEASURED', competitor_notes: 'No SERP', evidence_confidence: 'MEASURED_SITE_QUERY', note: 'Commercial opportunity' },
  { query: 'حلول حماية البيانات', source: 'GSC site query 90d', page: 'UNKNOWN', clicks: 0, impressions: 1, position: 28, serp_features: 'NOT_MEASURED', competitor_notes: 'No SERP', evidence_confidence: 'MEASURED_SITE_QUERY', note: 'Data protection opportunity' },
  { query: 'متطلبات تخزين البيانات للذكاء الاصطناعي', source: 'GSC site query 90d', page: 'UNKNOWN', clicks: 0, impressions: 1, position: 29, serp_features: 'NOT_MEASURED', competitor_notes: 'No SERP', evidence_confidence: 'MEASURED_SITE_QUERY', note: 'Informational privacy opportunity' },
  { query: '/products/secure-chat/ query rows', source: 'GSC page filter 90/365d', page: '/products/secure-chat/', clicks: 0, impressions: 0, position: null, serp_features: 'NOT MEASURED', competitor_notes: 'Query dimension returned 0 rows despite 8 impressions page total', evidence_confidence: 'MEASURED_PAGE_TOTAL_ONLY', note: 'Anonymised/low volume; not zero demand' },
  { query: 'Live SERP competitor scan', source: 'N/A', page: 'N/A', clicks: null, impressions: null, position: null, serp_features: 'NOT_AVAILABLE', competitor_notes: 'No live SERP tool/web search (HTTP 402); competitor pages fetched directly for category positioning only', evidence_confidence: 'NOT_MEASURED', note: 'Do not interpret absence as ranking data' },
];
writeCsv('SECURE-CHAT-SERP-ANALYSIS.csv', serpRows);

const competitorRows = [
  { competitor: 'ChatGPT Enterprise (OpenAI)', category: 'Commercial competitor', official_url: 'https://openai.com/chatgpt/enterprise/', fetched_at: NOW, positioning_summary: 'Enterprise ChatGPT with models/agents, Codex, connectors; largest business installed-base claims on page (5M+ business users).', privacy_claims_as_stated: 'States business data not used to train models by default; encryption/retention/compliance controls; central admin controls; Compliance API visibility.', admin_controls_stated: 'Admins manage agents, connected tools, actions, workspace.', model_access_stated: 'OpenAI models/agents incl. Codex.', hosting_or_residency_stated: 'Not specified on fetched page.', arabic_content_observed: 'English page; no Arabic-specific page evaluated.', resources_observed: 'Deployment guidance, AI advisors, 24/7 support/SLAs, security/privacy pages.', pricing_stated: 'Not on fetched page.', conversion_path: 'Contact sales / Try ChatGPT Business', verification_status: 'DIRECT_FETCH_VERIFIED', evidence_note: 'Fetched 2026-12-27 via webfetch; vendor statements are their own claims and not independently verified. Do not assert BRIGHT AI is more secure.' },
  { competitor: 'ChatGPT Business (OpenAI)', category: 'Commercial competitor', official_url: 'https://openai.com/business/', fetched_at: NOW, positioning_summary: 'Business tier referenced on Enterprise page; separate page not fetched.', privacy_claims_as_stated: 'NOT_VERIFIED_SEPARATE_PAGE', admin_controls_stated: 'NOT_VERIFIED_SEPARATE_PAGE', model_access_stated: 'NOT_VERIFIED_SEPARATE_PAGE', hosting_or_residency_stated: 'NOT_VERIFIED', arabic_content_observed: 'NOT_VERIFIED', resources_observed: 'NOT_VERIFIED', pricing_stated: 'NOT_VERIFIED', conversion_path: 'Try ChatGPT Business link on Enterprise page', verification_status: 'NOT_VERIFIED_SEPARATE_PAGE', evidence_note: 'Only link observed from Enterprise page; no separate fetch.' },
  { competitor: 'Microsoft 365 Copilot', category: 'Commercial competitor', official_url: 'https://www.microsoft.com/en-us/microsoft-365/copilot/enterprise', fetched_at: NOW, positioning_summary: 'Fetch timed out.', privacy_claims_as_stated: 'NOT_VERIFIED', admin_controls_stated: 'NOT_VERIFIED', model_access_stated: 'NOT_VERIFIED', hosting_or_residency_stated: 'NOT_VERIFIED', arabic_content_observed: 'NOT_VERIFIED', resources_observed: 'NOT_VERIFIED', pricing_stated: 'NOT_VERIFIED', conversion_path: 'NOT_VERIFIED', verification_status: 'FETCH_TIMEOUT', evidence_note: 'Direct fetch timed out 2026-12-27; no claim made.' },
  { competitor: 'Google Gemini Enterprise / Gemini for business', category: 'Commercial competitor', official_url: 'https://cloud.google.com/gemini-enterprise', fetched_at: NOW, positioning_summary: 'Gemini agent + platform; central governance, spend caps, model choice (Gemini + third-party via admin opt-in), 100+ integrations; pricing: Team $20/$100 seat/mo annual, Enterprise from $30/seat/mo, PAYG seat fee $0.', privacy_claims_as_stated: 'States company data not used to train by default; data residency in region chosen; audit logs, CMEK, VPC Service Controls, Model Armor screens prompts/responses; FedRAMP/HIPAA listed.', admin_controls_stated: 'Seats, usage, spend caps, model/connector/browser-agent choices, IAM/identity providers, document-level access controls.', model_access_stated: 'Gemini models; Anthropic Claude opt-in; OpenAI rolling out preview; 200+ models model garden.', hosting_or_residency_stated: 'Data residency in region you choose (Google Cloud); specific regions not enumerated on fetched page.', arabic_content_observed: 'English page; no Arabic-specific claim evaluated.', resources_observed: 'Pricing, customer stories, FAQ, compliance/security.', pricing_stated: 'Team Standard from $20/seat/mo annual ($25 monthly); Team Premium from $100 ($125); Enterprise from $30; PAYG $0 seat fee.', conversion_path: 'Sign up Team online / Contact sales Enterprise', verification_status: 'DIRECT_FETCH_VERIFIED', evidence_note: 'Vendor claims only; not independently audited.' },
  { competitor: 'Claude Enterprise (Anthropic)', category: 'Commercial competitor', official_url: 'https://www.anthropic.com/product/enterprise', fetched_at: NOW, positioning_summary: 'Enterprise Claude with frontier models, Claude Code, connectors, identity, spend controls, compliance; 1M token context claim; partner network.', privacy_claims_as_stated: 'States inputs/outputs not used to train by default; HIPAA-ready config with BAA; SOC 2/ISO 27001/ISO 42001/UK Cyber Essentials listed (live Trust Center governs scope).', admin_controls_stated: 'SSO, role-based access, identity provider, per-team/person spend limits, analytics/audit logs.', model_access_stated: 'Claude models Fable/Opus/Sonnet/Haiku/Mythos (vetted); available via AWS/Google Cloud/Microsoft Foundry.', hosting_or_residency_stated: 'Regional compliance link; specifics not enumerated on fetched page.', arabic_content_observed: 'English page; no Arabic-specific claim evaluated.', resources_observed: 'Trust Center, guides, customer stories, courses, partner network.', pricing_stated: 'Not stated on fetched enterprise page (link to pricing).', conversion_path: 'Get Enterprise plan / Contact sales / AWS Marketplace', verification_status: 'DIRECT_FETCH_VERIFIED', evidence_note: 'Vendor claims only; not independently audited.' },
  { competitor: 'Mistral Le Chat Enterprise', category: 'Commercial competitor', official_url: 'https://mistral.ai/en/products/le-chat-enterprise', fetched_at: NOW, positioning_summary: 'Direct URL returned 404.', privacy_claims_as_stated: 'NOT_VERIFIED', admin_controls_stated: 'NOT_VERIFIED', model_access_stated: 'NOT_VERIFIED', hosting_or_residency_stated: 'NOT_VERIFIED', arabic_content_observed: 'NOT_VERIFIED', resources_observed: 'NOT_VERIFIED', pricing_stated: 'NOT_VERIFIED', conversion_path: 'NOT_VERIFIED', verification_status: 'FETCH_404', evidence_note: 'No alternative product URL verified in this environment; no current positioning claimed.' },
  { competitor: 'Local Saudi enterprise chat providers', category: 'Commercial/Organic competitor', official_url: 'NOT_VERIFIED', fetched_at: NOW, positioning_summary: 'No verified current vendor list obtained; no live SERP/paid keyword tool available.', privacy_claims_as_stated: 'NOT_VERIFIED', admin_controls_stated: 'NOT_VERIFIED', model_access_stated: 'NOT_VERIFIED', hosting_or_residency_stated: 'NOT_VERIFIED', arabic_content_observed: 'NOT_VERIFIED', resources_observed: 'NOT_VERIFIED', pricing_stated: 'NOT_VERIFIED', conversion_path: 'NOT_VERIFIED', verification_status: 'NOT_VERIFIED', evidence_note: 'Do not invent local vendor names or claims.' },
  { competitor: 'AI Governance / AI security platforms (category)', category: 'AI Citation/Educational competitor', official_url: 'https://www.nist.gov/itl/ai-risk-management-framework', fetched_at: NOW, positioning_summary: 'Category-level reference: governance frameworks and platforms compete for AI-governance citations; Secure Chat is adjacent, not a full GRC/governance suite.', privacy_claims_as_stated: 'NOT_APPLICABLE', admin_controls_stated: 'NOT_APPLICABLE', model_access_stated: 'NOT_APPLICABLE', hosting_or_residency_stated: 'NOT_APPLICABLE', arabic_content_observed: 'NOT_APPLICABLE', resources_observed: 'NIST AI RMF reference page (framework)', pricing_stated: 'NOT_APPLICABLE', conversion_path: 'NOT_APPLICABLE', verification_status: 'CATEGORY_REFERENCE', evidence_note: 'No direct competitor claim; used for boundary positioning.' },
];
writeCsv('SECURE-CHAT-COMPETITOR-INTELLIGENCE.csv', competitorRows);

const subtopics = [
  ['Enterprise AI Chat Foundations', 'محادثة ذكاء اصطناعي مؤسسية / Enterprise Secure AI Chat', 'commercial', '/products/secure-chat/', 'CLOSED', 'Product page hero + capability boundaries + FAQ', '/knowledge/protect-company-data-chatgpt/ | /resources/secure-chat-evaluation/'],
  ['Employee AI Usage', 'سياسة استخدام الذكاء الاصطناعي للموظفين / Employee AI Governance', 'informational-commercial', '/knowledge/ai-use-policy-employees/ | /products/secure-chat/#enterprise-adoption', 'CLOSED', 'Existing policy guide + adoption section', '/resources/ai-use-policy/ | /products/secure-chat/'],
  ['Corporate AI Data Protection', 'حماية بيانات الشركات في الذكاء الاصطناعي', 'informational-commercial', '/knowledge/protect-company-data-chatgpt/', 'CLOSED', 'High-performing guide protected; contextual institutional channel section added', '/products/secure-chat/#privacy-boundaries | /products/firewall/'],
  ['Sensitive Data Handling', 'البيانات الحساسة في المحادثات / Sensitive Data Protection for LLMs', 'informational', '/knowledge/data-classification-for-ai/ | /products/secure-chat/#control-matrix', 'CLOSED', 'Classification guide + control matrix + baseline limits', '/knowledge/pdpl-and-ai/ | /knowledge/ai-use-policy-employees/'],
  ['Input Governance', 'فحص المدخلات / AI Chat Policy Enforcement', 'commercial-informational', '/products/secure-chat/#conversation-lifecycle | /governance-lab/chat-request-review/', 'CLOSED', 'Lifecycle + lab guide + contextual link', '/products/firewall/ | /knowledge/prompt-injection/'],
  ['Output Governance', 'مراجعة الإجابات / Output review', 'commercial-informational', '/products/secure-chat/#conversation-lifecycle | /governance-lab/chat-response-review/', 'CLOSED', 'Lifecycle + output check boundaries + lab guide', '/knowledge/ai-hallucinations-controls/'],
  ['Model Access', 'إدارة الوصول إلى النماذج / AI Model Access Management', 'commercial-informational', '/products/secure-chat/#provider-boundary', 'CLOSED', 'Provider boundary section + audit JSON', '/knowledge/ai-vendor-assessment/ | /products/firewall/'],
  ['Identity and Permissions', 'إدارة صلاحيات الذكاء الاصطناعي / Enterprise AI Access Control', 'commercial-informational', '/products/secure-chat/#conversation-lifecycle | /kernel/', 'CLOSED', 'Workflow start + Kernel ownership', '/governance-lab/workspace-access/ | /knowledge/ai-governance-committee-raci/'],
  ['Tenant Isolation', 'عزل المؤسسات / Tenant isolation', 'informational', '/products/secure-chat/#control-matrix', 'CLOSED', 'Control matrix + DB tests evidence; page notes boundaries', '/knowledge/pdpl-and-ai/'],
  ['Conversation Management', 'إدارة المحادثات / Conversation management', 'informational', '/products/secure-chat/#conversation-lifecycle', 'CLOSED', 'Lifecycle + FAQ (no saved transcripts)', '/governance-lab/chat-request-review/ | /governance-lab/chat-response-review/'],
  ['AI Usage Policies', 'سياسات المحادثة المؤسسية / AI Usage Policy', 'informational-commercial', '/products/secure-chat/#control-matrix | /resources/ai-use-policy/', 'CLOSED', 'Policy template + adoption section', '/knowledge/ai-use-policy-employees/'],
  ['Provider Risk', 'تقييم خصوصية مزود الذكاء الاصطناعي / Provider risk', 'informational', '/products/secure-chat/#provider-boundary | /knowledge/ai-vendor-assessment/', 'CLOSED', 'Provider boundary + vendor assessment guide', '/knowledge/ai-data-residency-saudi/'],
  ['Shadow AI', 'Shadow AI / الاستخدام غير المصرح به', 'informational-commercial', '/knowledge/shadow-ai-detection/ | /products/secure-chat/#enterprise-adoption', 'PARTIAL', 'Adoption section states product alone does not solve shadow AI; standalone gap deferred', '/knowledge/ai-use-policy-employees/ | /products/firewall/'],
  ['AI Adoption Strategy', 'استخدام الذكاء الاصطناعي في الشركات / Enterprise AI Adoption', 'commercial-informational', '/products/secure-chat/#enterprise-adoption', 'CLOSED', 'New adoption section; no duplicate pillar page', '/knowledge/ai-governance-saudi/ | /knowledge/sdaia-ai-adoption-framework/'],
  ['Regulatory Context', 'PDPL / SDAIA / NCA / ISO / NIST', 'informational', '/products/secure-chat/#saudi-regulatory', 'CLOSED', 'Regulatory mapping table + CSV; no compliance claim', '/knowledge/pdpl-and-ai/ | /knowledge/ai-cybersecurity-nca/ | /knowledge/iso-42001-saudi/'],
  ['Sector Applications', 'قطاعات حكومية/مالية/صحية/تصنيع', 'informational-commercial', '/products/secure-chat/#sector-use-cases', 'CLOSED', 'Sector use-case table with synthetic examples', '/solutions/government/ | /solutions/finance/ | /solutions/healthcare/ | /solutions/manufacturing/'],
  ['Secure AI Evaluation', 'تقييم منصة ذكاء اصطناعي آمنة / Secure AI Chat Evaluation', 'commercial-informational', '/resources/secure-chat-evaluation/ | /products/secure-chat/#evaluation-checklist', 'CLOSED', 'New downloadable checklist + evaluation section + links', '/knowledge/choose-ai-governance-platform/'],
];
write('SECURE-CHAT-TOPICAL-AUTHORITY-MAP.json', {
  generatedAt: NOW,
  hub: 'Secure Enterprise AI Adoption',
  methodology: 'Existing content reused first; no duplicate commercial page; subtopics map to owner pages and internal links; gaps tracked separately.',
  subtopics: subtopics.map(([topic, keywords, intent, owner, status, evidence, links]) => ({ topic, keywords, intent, owner_page: owner, status, implementation_evidence: evidence, supporting_links: links, external_ranking_claim: false })),
  deferredTopicalPillars: ['Standalone "how to choose secure AI chat platform" pillar page', 'Shadow AI standalone pillar/content page', 'Per-sector deep secure-chat pages (avoid city/auto pages)'],
});

const gapRows = [
  ['Capability boundaries and unsupported claims', 'technical accuracy', 'CLOSED', 'Added #capability-boundaries table + FAQ + claim audit', 'secure-chat.md; SECURE-CHAT-CLAIM-VERIFICATION.csv', 'No production customer processing claim'],
  ['Governed conversation lifecycle mapped to code', 'technical accuracy', 'CLOSED', 'Added #conversation-lifecycle with stages/states and code mapping', 'SECURE-CHAT-CONVERSATION-LIFECYCLE.json', 'Escalation/human-gate applies only optional tool path'],
  ['Privacy and provider boundary claims', 'trust/privacy', 'CLOSED', 'Added #privacy-boundaries + #provider-boundary; removed absolute-claim exposure; provider audit', 'SECURE-CHAT-PRIVACY-CLAIM-AUDIT.json; SECURE-CHAT-PROVIDER-BOUNDARY-AUDIT.json', 'Legal review and residency verification remain'],
  ['Ledger integration boundary', 'technical accuracy', 'CLOSED', 'Added #ledger-boundary and FAQ; no Ledger source added; engineering gap recorded', 'SECURE-CHAT-LEDGER-INTEGRATION-BOUNDARY.json', 'Future source type requires engineering review'],
  ['Conversation security control matrix', 'trust/security', 'CLOSED', 'Added 11-scenario #control-matrix table with synthetic examples', 'SECURE-CHAT-CONTROL-MATRIX.csv', 'No comprehensive DLP/attack coverage claim'],
  ['Enterprise AI adoption and Shadow AI clarification', 'informational-commercial', 'CLOSED', 'Added #enterprise-adoption; distinguishes organisation duties from product', 'secure-chat.md', 'Product not positioned as standalone shadow-AI solution'],
  ['Saudi regulatory context', 'trust/regulatory', 'CLOSED', 'Added #saudi-regulatory table with binding vs guidance; official PDPL fetch verified Art.29 transfer conditions', 'SECURE-CHAT-REGULATORY-MAPPING.csv', 'Legal review pending; no compliance claim'],
  ['Sector-specific use cases', 'informational-commercial', 'CLOSED', 'Expanded to 8 sector rows with synthetic examples (#sector-use-cases)', 'SECURE-CHAT-SECTOR-MAPPING.csv', 'No sector system integration claimed'],
  ['Product positioning vs categories', 'commercial comparison', 'CLOSED', 'Added #positioning-boundaries category table', 'secure-chat.md; competitor CSV', 'No brand-comparison pages; no superiority claims'],
  ['Downloadable Secure Chat evaluation checklist', 'commercial-informational', 'CLOSED', 'Added /resources/secure-chat-evaluation/ (HTML + MD template/example/README, no login)', 'public/resources/v1.0-2026-12-27/; evidence', 'Distinct from Ledger/Firewall/Human Gate assets'],
  ['AEO FAQ coverage (was 3)', 'AEO', 'CLOSED', 'Expanded /products/secure-chat/ to 12 visible FAQ + matching FAQPage + 40-question bank', 'src/data/paa-faqs.ts; SECURE-CHAT-AEO-QUESTION-BANK.csv', '28 additional questions distributed across guides/content'],
  ['Standalone "how to choose secure AI chat" pillar', 'informational-commercial', 'DEFERRED', 'Covered within product page evaluation/positioning sections; avoid duplicate commercial page', 'Topical map', 'Revisit with search demand data in SEO-15'],
  ['Arabic product demo screenshots/videos', 'E-E-A-T', 'DEFERRED', 'No new screenshots or claims; existing synthetic demo available', 'visual evidence', 'Requires owner-approved asset and non-sensitive capture'],
  ['Customer case studies / third-party security results', 'E-E-A-T', 'DEFERRED', 'No invented customers; no claims', 'claim verification', 'Requires owner-provided evidence'],
];
writeCsv('SECURE-CHAT-CONTENT-GAP-REGISTER.csv', gapRows.map(row => ({ gap: row[0], intent: row[1], status: row[2], action: row[3], evidence: row[4], residual: row[5] })));

write('SECURE-CHAT-CONVERSATION-LIFECYCLE.json', {
  generatedAt: NOW,
  conceptualModel: 'Authenticated User -> Conversation Context -> Input Policy Evaluation -> Approved Model Access -> Model Response -> Output Policy Evaluation -> Authorized Presentation',
  codeMapped: true,
  stages: [
    { stage: 'Authenticated User', code: ['service.accessContext (authenticate, tenantGuard, requireProductAccess)', 'kernel/access.mjs'], behavior: 'Membership and product access required; tenant from session', failure: '401/403' },
    { stage: 'Conversation Context', code: ['service.validateMessages', 'context.requireOwnedContext/contextReceipt', 'request-schemas POST /app/api/secure-chat/messages'], behavior: 'Body whitelist; <=12 history turns; 24k total chars; 15-min HMAC context receipt; synthetic acknowledgement required', failure: '400 INVALID_MESSAGE/INVALID_HISTORY/SYNTHETIC_DATA_REQUIRED, 409 CHAT_CONTEXT_UNVERIFIED', note: 'Client supplies history; server does not restore transcripts' },
    { stage: 'Input Policy Evaluation', code: ['policy.protectText (baseline)', 'integration.protectContext/authorizeChatContext', 'kernel evaluateKernelPolicy + firewall rules'], behavior: 'Baseline secret block + redaction on every turn; Kernel ALLOW with no obligations; enabled ALLOW rule; DENY/WARN/ESCALATE reject; redacted output re-checked', failure: '422 SENSITIVE_CONTENT_BLOCKED, 403 CHAT_POLICY_DENIED, 503 CHAT_POLICY_INTEGRATION_REQUIRED' },
    { stage: 'Quota reservation', code: ['requests.reserve (requireChatStorage, pg_advisory_xact_lock, usage window, insert RESERVED)'], behavior: 'Atomic per-tenant reservation; duplicate id rejected; user/tenant request/token limits; fail closed if policy/DB not ready', failure: '409 REQUEST_ALREADY_SEEN, 429 USAGE_LIMIT_REACHED, 503 USAGE_POLICY_*' },
    { stage: 'Approved Model Access', code: ['service.sendMessage', 'models.listApprovedModels/modelApprovalState', 'adapter.providerConfiguration'], behavior: 'Model must be approved in window, tenant-scoped, provider metadata matching GROQ_MODEL; no default/fallback; final egress re-protect and context recheck', failure: '503 NO_APPROVED_MODEL/MODEL_APPROVAL_EXPIRED/PROVIDER_NOT_CONFIGURED' },
    { stage: 'Model Response', code: ['secureChatAgent text/tool path', 'adapter', 'service.validateCompletion'], behavior: 'Single non-streaming completion; envelope and usage validated; text-only on default path; tool path limited to policy-check enrollment', failure: '502 INVALID_PROVIDER_REPLY/PROVIDER_UNAVAILABLE, 504 PROVIDER_TIMEOUT' },
    { stage: 'Output Policy Evaluation', code: ['service.protectModelReply/protectReply', 'integration.protectContext'], behavior: 'Baseline + tenant Firewall re-run on model reply before disclosure; block/redact recorded', failure: '403 CHAT_POLICY_DENIED, 422 SENSITIVE_CONTENT_BLOCKED' },
    { stage: 'Authorized Presentation', code: ['service.sendMessage final access recheck + settleUnknown', 'completionEvidence'], behavior: 'Recheck session/tenant/model approval; settle SUCCEEDED/CANCELLED/UNKNOWN; return text + content-free completion evidence; redacted/saved flags', failure: '403 CHAT_POLICY_DENIED, 409 REQUEST_CANCELLED, 503 SETTLEMENT_UNAVAILABLE', note: 'No streaming; no persistence of message text' },
  ],
  states: [
    { state: 'ALLOW', behavior: 'Continue to model', evidence: 'integration.mjs; policy tests' },
    { state: 'REDACT', behavior: 'Replace matched fields, recheck, continue', evidence: 'policy.mjs; integration.mjs' },
    { state: 'BLOCK (input)', behavior: 'Stop before provider; record content-free audit/event', evidence: 'policy.mjs; integration.mjs; service.mjs' },
    { state: 'BLOCK (output)', behavior: 'Do not display reply; record audit event', evidence: 'service.protectModelReply; service.sendMessage' },
    { state: 'ESCALATE / Human Gate pause', behavior: 'In default text path, tenant ESCALATE rule rejects request; in explicitly enrolled policy-check tool path a paused governed run returns CHAT_APPROVAL_REQUIRED and may create Human Gate review if access/policy configured', evidence: 'integration.mjs; secure-chat-agent.mjs; review.mjs; tests/secure-chat-agent.test.mjs' },
    { state: 'QUOTA EXCEEDED', behavior: '429; no auto upgrade', evidence: 'requests.reserve; policy.mjs' },
    { state: 'PROVIDER ERROR', behavior: '502; no auto retry/fallback', evidence: 'service.mjs; adapter.mjs' },
    { state: 'TIMEOUT', behavior: '504; quota may still be consumed; no auto retry', evidence: 'service.mjs' },
    { state: 'CANCELLED', behavior: '409; state CANCELLED; no zero-consumption claim', evidence: 'service.mjs; requests.mjs' },
    { state: 'MODEL UNAVAILABLE / EXPIRED', behavior: '503; nothing sent', evidence: 'service.mjs; models.mjs' },
  ],
  noInventedTransitions: true,
  runtimeOrStateMachineChanged: false,
});

const controlRows = [
  ['Personal data shared in text', 'Privacy / re-identification', 'Baseline redacts email, national ID, phone, IBAN; tenant Firewall may add more', 'Only policy-passed text may reach model (current remote class synthetic only)', 'Model reply rechecked; block/redact before display', 'Membership + product access + tenant scope', 'Baseline + Firewall (config dependent)', 'Pattern limits; not full DLP; re-identification possible from context', 'policy.mjs; integration.mjs; tests/secure-chat.test.mjs'],
  ['Corporate secrets / credentials', 'Credential leakage', 'Baseline blocks private keys, bearer/API-key/password patterns, token formats', 'Request stopped before provider', 'Output rechecked; secret-like reply blocked', 'Product access', 'Implemented baseline', 'Unlisted secret formats may pass if Firewall rules absent', 'policy.mjs INPUT_POLICY'],
  ['Financial data', 'Sensitive disclosure', 'Depends on Firewall rules and Kernel policy; baseline does not classify all financial data', 'Stopped if policy denies', 'Output policy recheck', 'Product access', 'Configuration dependent', 'No embedded comprehensive financial classifier', 'integration.mjs; control matrix'],
  ['Health information', 'Sensitive disclosure', 'Depends on Firewall/Kernel policy', 'Stopped if policy denies', 'Output recheck', 'Product access', 'Configuration dependent', 'No clinical content handling claim; no patient data in trials', 'integration.mjs; security-guide'],
  ['Prompt injection', 'Instruction override / unsafe action', 'Lexical rules + tenant policy; no semantic injection classifier in baseline', 'Model receives text within policy; no tools by default', 'Output check is policy-based not fact-checking', 'No external tool actions on default path', 'Partial / config dependent', 'Does not prevent all prompt injection; defense-in-depth required', 'policy.mjs; secure-chat-agent.mjs; prompt-injection guide'],
  ['Jailbreak', 'Policy bypass', 'Tenant rules may block patterns; provider model constraints', 'Model behavior not guaranteed', 'Output policy check', 'Product access', 'No dedicated jailbreak detector', 'Cannot claim prevention', 'claim verification; privacy audit'],
  ['Sensitive model output', 'Disclosure in reply', 'N/A', 'Model may generate sensitive content', 'protectModelReply rechecks baseline+Firewall; block/redact', 'Display only to authorized participant', 'Implemented (bounded)', 'Depends on patterns/rules; no full guarantee', 'service.mjs; integration.mjs'],
  ['Unauthorized access', 'Account/tenant intrusion', 'Authenticate + membership + product access', 'No provider call for unauthorized caller', 'No reply to unauthorized caller', 'RLS runtime role; no conversation table privileges', 'Verified DB/unit tests', 'Does not cover IdP compromise or all deployment misconfigurations', 'service.mjs; requests.mjs; tests/secure-chat-db.test.mjs'],
  ['Quota bypass', 'Resource abuse', 'Approved quota policy required; atomic reserve; advisory lock; duplicate request rejection', 'No send over limit', 'No auto upgrade', 'Per user/tenant scopes', 'Verified (PG18 t16)', 'Depends on configured quota values and DB function', 'policy.mjs; requests.mjs; evidence/secure-chat-db.log'],
  ['Cross-tenant context leak', 'Tenant data leak', 'Tenant from session; context receipt binds tenant/user/session; cross-tenant request ref rejected', 'No cross-tenant context accepted', 'Participant-only visibility; no sharing/export', 'RLS + runtime role + transaction scope', 'Verified in DB tests/unit', 'App/DB boundary tested; network/storage isolation not verified', 'context.mjs; requests.mjs; service.mjs; tests/secure-chat-db.test.mjs'],
  ['Provider failure', 'Timeout/error/partial reply', 'No send until policy/model checks pass', 'Single provider attempt; no fallback', 'Malformed/usage-mismatched reply rejected before display', 'User sees error; quota may remain reserved', 'Verified in unit/DB tests', 'Unknown usage may consume provider quota; no auto retry', 'service.mjs; adapter.mjs; tests/secure-chat-t16.test.mjs'],
];
writeCsv('SECURE-CHAT-CONTROL-MATRIX.csv', controlRows.map(row => ({ scenario: row[0], threat: row[1], input_control: row[2], model_boundary: row[3], output_control: row[4], access_boundary: row[5], verified_capability: row[6], limitation: row[7], evidence: row[8] })));

const regulatoryRows = [
  ['Personal Data Protection Law (PDPL) — Saudi Arabia', 'binding law', 'https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter/details/PDPL/', 'Processing personal data, purpose, rights, retention, disclosure, cross-border transfer (Art. 29)', 'Secure Chat minimises transcript storage (request metadata only) and applies access/redaction; does not create lawful basis or establish compliance', 'No compliance certification or legal advice; evaluate per processing activity and sector rules. Art. 29 permits transfer under conditions — not a blanket prohibition, not a residency guarantee.', 'REQUIRED', 'Direct official PDPL fetch 2026-12-27 (Articles 1-43 including Art. 29)'],
  ['PDPL Implementing Regulation — SDAIA', 'regulation', 'https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter/details/PDPL2/', 'Implementation details, impact assessment, breach notification, rights', 'Content-free request metadata and policy decision records may support governance; DPA/impact assessment remain organisation duties', 'Article-level applicability needs qualified review', 'REQUIRED', 'knowledge-guides pdpl-and-ai; existing official citation'],
  ['SDAIA AI Ethics Principles', 'guidance', 'https://sdaia.gov.sa/en/SDAIA/about/Documents/ai-principles.pdf', 'Responsible AI principles in Saudi context', 'Supports accountability/transparency via documented decisions and limits', 'Principles are guidance, not a certificate or product guarantee', 'RECOMMENDED', 'knowledge-guides; paa-faqs ethics'],
  ['SDAIA Generative AI Guidelines / Adoption Framework', 'guidance', 'https://sdaia.gov.sa/', 'Non-binding guidance for generative AI adoption and organisational readiness', 'Product boundaries and evaluation checklist help organisations structure assessment', 'Not a statutory obligation by itself; verify current documents', 'REQUIRED', 'knowledge/sdaia-generative-ai-guidelines; sdaia-ai-adoption-framework'],
  ['NDMO National Data Governance Policies', 'policy/guidance (scope-dependent)', 'https://sdaia.gov.sa/ndmo/Files/Policiesar.pdf', 'Data classification and governance in public sector context', 'Classification guidance and data minimisation align with controlled chat use', 'Determine applicability to the entity; not universal private-sector mandate', 'REQUIRED', 'knowledge-guides data-classification-for-ai'],
  ['NCA Essential Cybersecurity Controls (ECC)', 'regulatory controls (scope-dependent)', 'https://nca.gov.sa/en/regulatory-documents/controls-list/ecc/', 'Cybersecurity controls for entities in NCA scope (access, logging, incident response)', 'Membership/access checks, audit metadata and tenant isolation support evidence needs', 'Applicability depends on entity/scope; Secure Chat does not establish ECC compliance', 'REQUIRED', 'knowledge-guides ai-cybersecurity-nca'],
  ['NCA Cloud Cybersecurity Controls (CCC) — relevant scope', 'regulatory controls (scope-dependent)', 'https://nca.gov.sa/en/regulatory-documents/controls-list/ccc/', 'Cloud hosting, data protection, third-party/provider controls where applicable', 'Provider boundary and processing envelope document what is and is not approved', 'Scope and applicability require entity assessment; no certification claim', 'REQUIRED', 'Referenced from regulatory mapping; verify current NCA page/scope'],
  ['ISO/IEC 42001:2023', 'voluntary international standard', 'https://www.iso.org/standard/81230.html', 'AI management system', 'Evaluation checklist and documented boundaries support internal control evidence', 'Certification requires independent audit; product is not certified', 'NOT LEGAL REQUIREMENT', 'knowledge iso-42001-saudi'],
  ['ISO/IEC 27001:2022', 'voluntary international standard', 'https://www.iso.org/standard/27001', 'Information security management', 'Access control, logging, and metadata minimisation align with control evidence needs', 'No certification or ISMS coverage claim', 'NOT LEGAL REQUIREMENT', 'existing site references; verify scope'],
  ['ISO/IEC 23894:2023', 'voluntary international standard', 'https://www.iso.org/standard/77304.html', 'AI risk management guidance', 'Supports risk treatment traceability; risk assessment stays Risk Engine', 'Guidance, not certification', 'NOT LEGAL REQUIREMENT', 'risk product context'],
  ['NIST AI Risk Management Framework 1.0', 'voluntary framework', 'https://www.nist.gov/itl/ai-risk-management-framework', 'Govern, Map, Measure, Manage AI risk', 'Supports Govern/Manage evidence and transparency', 'Voluntary framework; not a Saudi regulation', 'NOT LEGAL REQUIREMENT', 'knowledge nist-ai-rmf-saudi'],
  ['NIST AI 600-1 Generative AI Profile', 'voluntary framework', 'https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.600-1.pdf', 'Generative AI risk profile', 'Supports generative AI risk categories and control discussion', 'Voluntary; not certification', 'NOT LEGAL REQUIREMENT', 'paa-faqs genai source; knowledge guides'],
];
writeCsv('SECURE-CHAT-REGULATORY-MAPPING.csv', regulatoryRows.map(row => ({ reference: row[0], type: row[1], official_url: row[2], relevant_scope: row[3], relevance_to_secure_chat: row[4], claim_boundary: row[5], legal_review: row[6], source_evidence: row[7] })));

const sectorRows = [
  ['Government entities', 'تلخيص مستند عام أو صياغة مسودة شرح لإجراء معتمد ببيانات اصطناعية', 'Beneficiary impact and authorised review; no automated decision', 'No integration with government systems claimed', '/products/secure-chat/#sector-use-cases | /solutions/government/'],
  ['Banks', 'Review internal procedure or draft non-sensitive correspondence', 'Customer data classification, transfer policy, human review', 'No credit decision or transaction system replacement', '/products/secure-chat/#sector-use-cases | /solutions/finance/'],
  ['Fintech', 'Compliance team drafts review questions / non-sensitive memo', 'Customer data separation, retention, access', 'No eligibility or financial obligation automation', '/products/secure-chat/#sector-use-cases | /solutions/finance/'],
  ['Insurance', 'Summarise synthetic claim procedure or vendor questions', 'Minimum necessary data, specialist review', 'No real claim assessment or insurance system integration', '/products/secure-chat/#sector-use-cases | /solutions/enterprise/'],
  ['Healthcare', 'Administrative support for procedure summary or system guide', 'Admin vs clinical separation; health data; specialist review', 'No real patient data, clinical decision, or EHR integration', '/products/secure-chat/#sector-use-cases | /solutions/healthcare/'],
  ['Manufacturing', 'Draft maintenance procedure or non-sensitive work report summary', 'Trade secrets, worker data, line safety', 'No automated operational recommendation or production line integration', '/products/secure-chat/#sector-use-cases | /solutions/manufacturing/'],
  ['Large enterprises', 'Per-tenant workspace and per-unit policy', 'Privilege separation and role change review', 'Needs enterprise assessment; demo does not prove every environment', '/products/secure-chat/#sector-use-cases | /solutions/enterprise/'],
  ['Technology companies', 'Review usage policy or draft internal document', 'IP, credentials, code safety', 'No tool-executing agent or repo modification', '/products/secure-chat/#sector-use-cases | /solutions/enterprise/'],
];
writeCsv('SECURE-CHAT-SECTOR-MAPPING.csv', sectorRows.map(row => ({ sector: row[0], synthetic_use_case: row[1], governance_focus: row[2], product_boundary: row[3], content_page: row[4] })));

const productMetrics = ['/products/firewall/', '/products/risk-engine/', '/products/human-gate/', '/products/ledger/', '/products/secure-chat/'];
const internalBeforeAfter = {
  method: beforeAuthority.method,
  scope: 'Static HTML internal link graph simulation only; does not prove external rankings.',
  before: beforeAuthority.summary,
  after: afterAuthority.summary,
  products: Object.fromEntries(productMetrics.map(path => {
    const b = productBefore[path], a = productAfter[path];
    return [path, {
      contextual_before_pct: pct(b.contextual), contextual_after_pct: pct(a.contextual), delta_pp: Number((pct(a.contextual) - pct(b.contextual)).toFixed(4)),
      full_before_pct: pct(b.full), full_after_pct: pct(a.full), full_delta_pp: Number((pct(a.full) - pct(b.full)).toFixed(4)),
      weighted_before_pct: pct(b.weighted), weighted_after_pct: pct(a.weighted), weighted_delta_pp: Number((pct(a.weighted) - pct(b.weighted)).toFixed(4)),
      editorial_sources_before: b.editorialSources.length, editorial_sources_after: a.editorialSources.length,
      unique_anchors_before: b.uniqueAnchors.length, unique_anchors_after: a.uniqueAnchors.length, click_depth: a.depth,
    }];
  })),
  secureChat: {
    added_editorial_sources: productAfter['/products/secure-chat/'].editorialSources.filter(s => !productBefore['/products/secure-chat/'].editorialSources.includes(s)),
    removed_editorial_sources: productBefore['/products/secure-chat/'].editorialSources.filter(s => !productAfter['/products/secure-chat/'].editorialSources.includes(s)),
    added_anchors: productAfter['/products/secure-chat/'].uniqueAnchors.filter(s => !productBefore['/products/secure-chat/'].uniqueAnchors.includes(s)),
    removed_anchors: productBefore['/products/secure-chat/'].uniqueAnchors.filter(s => !productAfter['/products/secure-chat/'].uniqueAnchors.includes(s)),
    depth_after: productAfter['/products/secure-chat/'].depth,
  },
  preserved: 'No editorial sources or unique anchors removed from any product; other products retain same sources/anchors/depth; percentage shifts are PageRank redistribution.',
};
write('SECURE-CHAT-INTERNAL-AUTHORITY-BEFORE-AFTER.json', internalBeforeAfter);
write('ALL-PRODUCT-AUTHORITY-IMPACT.json', {
  method: internalBeforeAfter.method,
  note: internalBeforeAfter.preserved + ' No external ranking claim.',
  products: internalBeforeAfter.products,
});

const linkRegister = [
  ['/knowledge/protect-company-data-chatgpt/', '/products/secure-chat/#capability-boundaries', 'قناة المحادثة المؤسسية ضمن الضوابط', 'content', 'Add institutional-channel section; corrected outdated "planned" wording; preserves educational intent', 'NEW'],
  ['/knowledge/protect-company-data-chatgpt/', '/resources/secure-chat-evaluation/', 'قالب تقييم المحادثة المؤسسية', 'content', 'Connect high-performing guide to evaluation checklist without turning it into sales page', 'NEW'],
  ['/knowledge/prompt-injection/', '/products/secure-chat/#control-matrix', 'سياسة المدخل والمخرج في Secure Chat', 'content', 'Link relevant security guide to chat controls and explicit limits', 'NEW'],
  ['/knowledge/data-classification-for-ai/', '/products/secure-chat/#capability-boundaries', 'حدود إدخال البيانات في المحادثة المؤسسية', 'content', 'Link classification guide to institutional channel boundaries', 'NEW'],
  ['/knowledge/ai-use-policy-employees/', '/products/secure-chat/#capability-boundaries', 'حدود المحادثة المؤسسية المثبتة', 'content', 'Connect policy guide to delivered channel boundaries', 'NEW'],
  ['/knowledge/ai-use-policy-employees/', '/resources/secure-chat-evaluation/', 'قائمة تقييم المحادثة المؤسسية', 'content', 'Connect policy guide to evaluation checklist', 'NEW'],
  ['/governance-lab/chat-request-review/', '/products/secure-chat/#conversation-lifecycle', 'دورة المحادثة ومرحلة تقييم المدخل', 'content', 'Unique contextual link from Secure Chat lab guide to lifecycle', 'NEW'],
  ['/governance-lab/chat-response-review/', '/products/secure-chat/#conversation-lifecycle', 'مرحلة فحص المخرج قبل العرض', 'content', 'Unique contextual link from response review lab guide', 'NEW'],
  ['/docs/topics/ai-data-security/', '/products/secure-chat/#privacy-boundaries', 'حدود الخصوصية ونقل البيانات في المحادثة المؤسسية', 'content', 'Data-security hub deep section links to verified privacy limits', 'NEW'],
  ['/resources/secure-chat-evaluation/', '/products/secure-chat/', 'حدود المحادثة المؤسسية المثبتة', 'content', 'Context link from new resource page to product boundaries', 'NEW'],
  ['/products/secure-chat/', '/resources/secure-chat-evaluation/', 'قائمة تقييم المحادثة المؤسسية', 'content', 'Product page CTA to downloadable evaluation checklist', 'NEW'],
  ['/products/secure-chat/', '/governance-lab/chat-request-review/', 'مراجعة طلب المحادثة', 'content', 'Product page evaluation CTA to lab guide', 'NEW'],
  ['/products/secure-chat/', '/governance-lab/chat-response-review/', 'مراجعة الإجابة', 'content', 'Product page evaluation CTA to lab guide', 'NEW'],
  ['/products/secure-chat/', '/products/firewall/', 'Firewall', 'ecosystem nav', 'Existing ecosystem link retained', 'EXISTING'],
  ['/resources/ai-use-policy/', '/products/secure-chat/', 'Secure Chat', 'content', 'Existing policy template context link retained', 'EXISTING'],
  ['/knowledge/ai-employee-training/', '/products/secure-chat/', 'محادثة ذكاء اصطناعي مؤسسية', 'content', 'Existing guide context link retained', 'EXISTING'],
  ['/knowledge/ai-hallucinations-controls/', '/products/secure-chat/', 'مسار مراجعة الإجابات في Secure Chat', 'content', 'Existing guide link retained', 'EXISTING'],
  ['/solutions/finance/ | /solutions/healthcare/ | /solutions/government/ | /solutions/enterprise/', '/products/secure-chat/', 'محادثة ذكاء اصطناعي مؤسسية', 'content', 'Existing sector links retained', 'EXISTING'],
];
writeCsv('SECURE-CHAT-INTERNAL-LINK-REGISTER.csv', linkRegister.map(row => ({ source_page: row[0], target_url: row[1], anchor_text: row[2], placement: row[3], purpose: row[4], status: row[5] })));

write('HIGH-PERFORMING-CONTENT-PROTECTION.json', {
  auditedAt: NOW,
  guide: '/knowledge/protect-company-data-chatgpt/',
  historicalReference: { clicks: 9, impressions: 42, note: 'Historical figure cited in brief; current GSC 28d shows 9 clicks/44 impressions; the 39.1% site-share was historical and is not restated as current.' },
  currentGsc: gsc.protectGuide,
  queriesThatDriveVisits: gsc.protectGuide.queries365,
  searchPositions: { query_هل_البيانات_آمنة_مع_chatgpt: 16.13, overall365: 12.78, mobile: 15.09, desktop: 13.38 },
  educationalIntent: 'Preserved: decision checklist before pasting company data into consumer AI. Not converted into a sales page.',
  snippetProtection: { title_before: 'حماية بيانات المنشأة عند استخدام ChatGPT | BRIGHTAI', title_after: 'حماية بيانات المنشأة عند استخدام ChatGPT | BRIGHTAI', h1_before: 'حماية بيانات المنشأة عند استخدام ChatGPT', h1_after: 'حماية بيانات المنشأة عند استخدام ChatGPT', canonical_before: 'https://brightai.live/knowledge/protect-company-data-chatgpt/', canonical_after: 'https://brightai.live/knowledge/protect-company-data-chatgpt/', decision: 'KEEP — protected page metadata unchanged' },
  answerQuality: 'Existing FAQ/answer units retained; added one boundary-correct institutional-channel section and an evaluation checklist link; no sales takeover.',
  currentLinks: ['/products/secure-chat/ (manual contextual anchor + ProductContext)', '/resources/secure-chat-evaluation/', '/products/firewall/', '/knowledge/ai-use-policy-employees/', '/knowledge/pdpl-and-ai/', '/knowledge/sdaia-generative-ai-guidelines/'],
  transitions: { toSecureChat: 'Added restrained section #institutional-channel with unique anchor and checklist link; guide remains educational owner; Secure Chat product page targets commercial intent.', toFirewall: 'Existing firewall link retained for input inspection/redaction intent; no ownership transfer.' },
  decision: 'KEEP title/H1/canonical/content structure; ADD contextual boundary section + resource link only.',
  monitoringPlan: ['Track 7/28/90/365 GSC queries/clicks/impressions post-deploy', 'Watch query "هل البيانات آمنة مع chatgpt" position/CTR', 'Check cannibalization with /products/secure-chat/ via GSC query+page', 'Do not rewrite title/H1 without measured evidence'],
});

writeCsv('SECURE-CHAT-BACKLINK-AUDIT.csv', [
  { metric: 'Referring domains', value: 'UNKNOWN', method: 'OpenSEO get_backlinks_overview attempted', confidence: 'NOT MEASURED', note: 'ERROR: request needs ~45 credits; account has 19 left; no credits purchased.' },
  { metric: 'Deep backlinks to /products/secure-chat/', value: 'UNKNOWN', method: 'OpenSEO get_backlinks_profile attempted', confidence: 'NOT MEASURED', note: 'Same credit limit (45 needed, 19 left).' },
  { metric: 'Deep backlinks to /knowledge/protect-company-data-chatgpt/', value: 'UNKNOWN', method: 'OpenSEO profile not run (insufficient credits)', confidence: 'NOT MEASURED', note: 'No backlink index accessed.' },
  { metric: 'Anchor text distribution', value: 'UNKNOWN', method: 'NOT MEASURED', confidence: 'NOT MEASURED', note: 'No backlink dataset.' },
  { metric: 'Lost / broken links', value: 'UNKNOWN', method: 'NOT MEASURED', confidence: 'NOT MEASURED', note: 'No backlink dataset.' },
  { metric: 'Unlinked mentions', value: 'UNKNOWN', method: 'Web search unavailable', confidence: 'NOT MEASURED', note: 'OpenCode Web Search returned HTTP 402; no free index used.' },
  { metric: 'Competitor link intersections', value: 'UNKNOWN', method: 'NOT MEASURED', confidence: 'NOT MEASURED', note: 'Vendor pages fetched for positioning only; no backlink dataset.' },
  { metric: 'GA4 / GSC link data', value: 'NOT AVAILABLE', method: 'GSC API exposes search performance, not backlinks; GA4 403', confidence: 'NOT MEASURED', note: 'No inferred backlinks.' },
]);

writeCsv('SECURE-CHAT-BACKLINK-OPPORTUNITIES.csv', [
  { source_url: 'https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter/details/PDPL/', context: 'Privacy, minimisation, retention and cross-border transfer guidance cited in FAQ/regulatory mapping', target_url: '/knowledge/protect-company-data-chatgpt/', linkable_asset: '/resources/secure-chat-evaluation/', priority: 'MEDIUM', evidence: 'Official SDAIA PDPL page directly fetched 2026-12-27; existing guides cite it; no endorsement implied', status: 'CANDIDATE_NOT_CONTACTED' },
  { source_url: 'https://nca.gov.sa/en/regulatory-documents/controls-list/ecc/', context: 'Cybersecurity controls: access, logging, incident response; relevant to enterprise chat governance', target_url: '/products/secure-chat/', linkable_asset: '/resources/secure-chat-evaluation/', priority: 'MEDIUM', evidence: 'Official NCA ECC page cited in existing site knowledge; no endorsement implied', status: 'CANDIDATE_NOT_CONTACTED' },
  { source_url: 'https://sdaia.gov.sa/ndmo/Files/Policiesar.pdf', context: 'Data classification and governance policies for public-sector context', target_url: '/knowledge/data-classification-for-ai/', linkable_asset: '/products/secure-chat/#privacy-boundaries', priority: 'LOW-MEDIUM', evidence: 'Existing official source in site knowledge guides', status: 'CANDIDATE_NOT_CONTACTED' },
  { source_url: 'https://sdaia.gov.sa/', context: 'SDAIA generative AI guidelines / adoption framework citations', target_url: '/products/secure-chat/#enterprise-adoption', linkable_asset: '/resources/secure-chat-evaluation/', priority: 'LOW-MEDIUM', evidence: 'Existing site knowledge references; verify current document versions before outreach', status: 'CANDIDATE_NOT_CONTACTED' },
  { source_url: 'https://www.iso.org/standard/81230.html', context: 'ISO/IEC 42001 AI management system; evaluation checklists for organisations', target_url: '/products/secure-chat/#evaluation-checklist', linkable_asset: '/resources/secure-chat-evaluation/', priority: 'LOW', evidence: 'Official standard page cited in site knowledge; standard is not a link target endorsement', status: 'CANDIDATE_NOT_CONTACTED' },
  { source_url: 'https://www.nist.gov/itl/ai-risk-management-framework', context: 'AI RMF Govern/Map/Measure/Manage; governance evidence needs', target_url: '/products/secure-chat/#saudi-regulatory', linkable_asset: '/resources/secure-chat-evaluation/', priority: 'LOW', evidence: 'Official NIST framework page cited across site knowledge', status: 'CANDIDATE_NOT_CONTACTED' },
]);

writeCsv('SECURE-CHAT-LINKABLE-ASSETS-REGISTER.csv', [
  { asset: 'قائمة تقييم المحادثة المؤسسية الآمنة', url: '/resources/secure-chat-evaluation/', format: 'HTML + Markdown template/example/README', language: 'ar', requires_login: 'NO', status: 'NEW_IMPLEMENTED', evidence: 'dist/client/resources/secure-chat-evaluation/index.html; public/resources/v1.0-2026-12-27/*; route 200 in seo:verify', purpose: 'Primary linkable asset for Secure Chat evaluation; distinct from Ledger/Firewall/Human Gate assets; linked from product page, protect guide, policy guide, resources index' },
  { asset: 'قالب سياسة استخدام الذكاء الاصطناعي', url: '/resources/ai-use-policy/', format: 'HTML+MD+TXT', language: 'ar', requires_login: 'NO', status: 'EXISTING_VERIFIED', evidence: 'dist/client/resources/ai-use-policy/index.html; route 200', purpose: 'Employee AI policy template (existing; links to Secure Chat)' },
  { asset: 'سجل مخاطر الذكاء الاصطناعي', url: '/resources/ai-risk-register/', format: 'HTML+CSV+MD', language: 'ar', requires_login: 'NO', status: 'EXISTING_VERIFIED', evidence: 'dist/client/resources/ai-risk-register/index.html', purpose: 'Risk register template (Risk Engine)' },
  { asset: 'مصفوفة المسؤوليات والأدلة لحوكمة الذكاء الاصطناعي', url: '/resources/responsibility-evidence-matrix/', format: 'HTML+CSV+MD', language: 'ar', requires_login: 'NO', status: 'EXISTING_VERIFIED', evidence: 'dist/client/resources/responsibility-evidence-matrix/index.html', purpose: 'RACI/evidence matrix' },
  { asset: 'قائمة تحقق سجل أدلة الذكاء الاصطناعي', url: '/resources/ai-evidence-register-checklist.md', format: 'Markdown', language: 'ar', requires_login: 'NO', status: 'EXISTING_VERIFIED', evidence: 'public/resources/ai-evidence-register-checklist.md', purpose: 'Ledger linkable asset (retained)' },
  { asset: 'قائمة مراجعة قرار الذكاء الاصطناعي', url: '/resources/human-review-checklist.md', format: 'Markdown', language: 'ar', requires_login: 'NO', status: 'EXISTING_VERIFIED', evidence: 'public/resources/human-review-checklist.md', purpose: 'Human Gate linkable asset (retained)' },
]);

const aeoQuestions = [
  ['تعريف', 'ما هي المحادثة المؤسسية الآمنة للذكاء الاصطناعي؟', '/products/secure-chat/#capability-boundaries', '/products/secure-chat/ FAQ 2', 'VISIBLE_FAQ'],
  ['تعريف', 'ما الفرق بين المحادثة العامة والمحادثة المؤسسية؟', '/products/secure-chat/#faq', '/products/secure-chat/ FAQ 4', 'VISIBLE_FAQ'],
  ['تعريف', 'ما المقصود بمحادثة ذكاء اصطناعي مؤسسية محكومة؟', '/products/secure-chat/#conversation-lifecycle', '/products/secure-chat/ lifecycle', 'VISIBLE_CONTENT'],
  ['تعريف', 'ما هو AIGAS Secure Chat؟', '/products/secure-chat/#product-details', '/products/secure-chat/ hero + entity', 'VISIBLE_CONTENT'],
  ['خصوصية', 'هل تبقى بيانات المحادثة داخل المؤسسة؟', '/products/secure-chat/#privacy-boundaries', '/products/secure-chat/ privacy boundaries', 'VISIBLE_CONTENT'],
  ['خصوصية', 'ما البيانات التي تصل إلى مزوّد النموذج؟', '/products/secure-chat/#privacy-boundaries', '/products/secure-chat/ FAQ 7', 'VISIBLE_FAQ'],
  ['خصوصية', 'هل تُحفظ محادثات Secure Chat في قاعدة البيانات؟', '/products/secure-chat/#faq', '/products/secure-chat/ FAQ 5', 'VISIBLE_FAQ'],
  ['خصوصية', 'هل يُستخدم المحتوى لتدريب المزود؟', '/products/secure-chat/#privacy-boundaries', '/products/secure-chat/ provider boundary', 'VISIBLE_CONTENT'],
  ['حماية البيانات', 'كيف أحمي بيانات شركتي عند استخدام ChatGPT؟', '/knowledge/protect-company-data-chatgpt/', 'protect guide H1/answer', 'VISIBLE_CONTENT'],
  ['حماية البيانات', 'ما البيانات التي لا يمكن مشاركتها مع مساعدات الذكاء الاصطناعي؟', '/products/secure-chat/#faq', '/products/secure-chat/ FAQ 3', 'VISIBLE_FAQ'],
  ['حماية البيانات', 'كيف يحجب Secure Chat الأسرار وينقّح البيانات؟', '/products/secure-chat/#control-matrix', '/products/secure-chat/ control matrix', 'VISIBLE_CONTENT'],
  ['حماية البيانات', 'هل يمنع Secure Chat كل تسرب بيانات؟', '/products/secure-chat/#control-matrix | /products/secure-chat/ FAQ 10', 'claim verification + FAQ 10', 'VISIBLE_FAQ'],
  ['حماية البيانات', 'ما الفرق بين تنقيح البيانات وإخفاء الهوية؟', '/knowledge/data-classification-for-ai/', 'classification guide', 'VISIBLE_CONTENT'],
  ['سياسات الموظفين', 'كيف يمكن التحكم في استخدام الموظفين للذكاء الاصطناعي؟', '/knowledge/ai-use-policy-employees/', 'policy guide', 'VISIBLE_CONTENT'],
  ['سياسات الموظفين', 'كيف أضع سياسة استخدام الذكاء الاصطناعي للموظفين؟', '/knowledge/ai-use-policy-employees/', '/resources/ai-use-policy/', 'VISIBLE_CONTENT'],
  ['سياسات الموظفين', 'ما الفرق بين سياسة المنشأة والمتطلب النظامي؟', '/knowledge/ai-use-policy-employees/#scope', 'policy guide scope', 'VISIBLE_CONTENT'],
  ['سياسات الموظفين', 'كيف نتعامل مع الاستخدام غير المصرح به (Shadow AI)؟', '/products/secure-chat/#enterprise-adoption | /knowledge/shadow-ai-detection/', 'adoption section + shadow AI guide', 'VISIBLE_CONTENT'],
  ['صلاحيات الوصول', 'كيف تُدار صلاحيات الموظفين في Secure Chat؟', '/products/secure-chat/#conversation-lifecycle', '/products/secure-chat/ lifecycle', 'VISIBLE_CONTENT'],
  ['صلاحيات الوصول', 'كيف تُعزل بيانات كل مؤسسة؟', '/products/secure-chat/#faq', '/products/secure-chat/ FAQ 9', 'VISIBLE_FAQ'],
  ['صلاحيات الوصول', 'من يستطيع استخدام Secure Chat وبأي نماذج؟', '/products/secure-chat/#faq', '/products/secure-chat/ FAQ 8', 'VISIBLE_FAQ'],
  ['إدارة النماذج', 'كيف تُختار النماذج المعتمدة في Secure Chat؟', '/products/secure-chat/#provider-boundary', 'provider boundary section', 'VISIBLE_CONTENT'],
  ['إدارة النماذج', 'هل يدعم Secure Chat جميع النماذج والمزودين؟', '/products/secure-chat/#provider-boundary', 'provider boundary + FAQ 8', 'VISIBLE_CONTENT'],
  ['إدارة النماذج', 'كيف يُفحص الطلب قبل إرساله إلى النموذج؟', '/governance-lab/chat-request-review/', 'lab guide + lifecycle', 'VISIBLE_CONTENT'],
  ['إدارة النماذج', 'كيف يُفحص رد النموذج قبل عرضه؟', '/governance-lab/chat-response-review/', 'lab guide + lifecycle', 'VISIBLE_CONTENT'],
  ['التكامل', 'هل يسجل Secure Chat المحادثات في Ledger؟', '/products/secure-chat/#ledger-boundary', '/products/secure-chat/ FAQ 7? no FAQ 6', 'VISIBLE_CONTENT'],
  ['التكامل', 'ما علاقة Secure Chat بـ Kernel وFirewall؟', '/products/secure-chat/#ledger-boundary', '/products/secure-chat/ ledger boundary', 'VISIBLE_CONTENT'],
  ['التكامل', 'هل يتكامل Secure Chat مع أنظمة المؤسسة؟', '/products/secure-chat/#capability-boundaries', 'capability boundaries (no claimed integrations)', 'VISIBLE_CONTENT'],
  ['مقارنة الحلول', 'كيف أختار منصة محادثة ذكاء اصطناعي مؤسسية؟', '/resources/secure-chat-evaluation/', 'evaluation checklist', 'VISIBLE_CONTENT'],
  ['مقارنة الحلول', 'ما الفرق بين Secure Chat ومساعدات ChatGPT للمؤسسات؟', '/products/secure-chat/#positioning-boundaries', 'positioning boundaries', 'VISIBLE_CONTENT'],
  ['مقارنة الحلول', 'ما الفرق بين Secure Chat وروبوتات خدمة العملاء؟', '/products/secure-chat/#positioning-boundaries', 'positioning table (not a chatbot builder)', 'VISIBLE_CONTENT'],
  ['مقارنة الحلول', 'ما الفرق بين Secure Chat ومنصات RAG؟', '/products/secure-chat/#positioning-boundaries', 'positioning table (RAG not enabled)', 'VISIBLE_CONTENT'],
  ['مقارنة الحلول', 'كيف أقارن بين بدائل المحادثة المؤسسية الآمنة؟', '/resources/secure-chat-evaluation/', 'checklist rows 1-12', 'VISIBLE_CONTENT'],
  ['التكلفة', 'كيف تبدأ أسعار Secure Chat وما الذي يحدد السعر النهائي؟', '/products/secure-chat/#lab', 'page convert section + pricing source', 'VISIBLE_CONTENT'],
  ['التكلفة', 'هل توجد تجربة مجانية؟', '/products/secure-chat/#lab', '48-hour trial with synthetic data; eligibility terms', 'VISIBLE_CONTENT'],
  ['التكلفة', 'ما حدود استخدام Secure Chat؟', '/products/secure-chat/#conversation-lifecycle', 'quota/failure states', 'VISIBLE_CONTENT'],
  ['التجربة', 'كيف نجرّب Secure Chat قبل التعاقد؟', '/governance-lab/chat-request-review/ | /governance-lab/chat-response-review/', 'lab guides + 48h trial', 'VISIBLE_CONTENT'],
  ['التجربة', 'كيف نبدأ تقييم Secure Chat قبل الاعتماد؟', '/resources/secure-chat-evaluation/', 'evaluation checklist + FAQ 12', 'VISIBLE_CONTENT'],
  ['التجربة', 'ما حدود Secure Chat في النسخة الحالية؟', '/products/secure-chat/#capability-boundaries', '/products/secure-chat/ FAQ 11', 'VISIBLE_FAQ'],
  ['السياق السعودي', 'كيف تختار الشركات السعودية منصة ذكاء اصطناعي آمنة؟', '/products/secure-chat/#saudi-regulatory', 'regulatory mapping + checklist', 'VISIBLE_CONTENT'],
  ['السياق السعودي', 'ما علاقة Secure Chat بنظام حماية البيانات الشخصية PDPL؟', '/products/secure-chat/#saudi-regulatory', 'PDPL row + Art.29 boundary', 'VISIBLE_CONTENT'],
  ['السياق السعودي', 'هل توجد إقامة بيانات داخل السعودية في Secure Chat؟', '/products/secure-chat/#privacy-boundaries', 'privacy boundaries (no residency claim)', 'VISIBLE_CONTENT'],
  ['السياق السعودي', 'ما متطلبات نقل البيانات الشخصية خارج المملكة؟', '/products/secure-chat/#saudi-regulatory', 'PDPL Art. 29 conditions (official fetch)', 'VISIBLE_CONTENT'],
];
writeCsv('SECURE-CHAT-AEO-QUESTION-BANK.csv', aeoQuestions.map((row, index) => ({
  id: `SC-Q${String(index + 1).padStart(3, '0')}`, category: row[0], question: row[1], target_url_anchor: row[2], evidence: row[3], implementation_status: row[4],
})));

write('SECURE-CHAT-GEO-BENCHMARK.json', {
  phase: 'SEO-14', testedAt: null, status: 'BLOCKED',
  reason: 'No authenticated sessions/API access for ChatGPT Search, Google AI Overviews/AI Mode, Gemini, Perplexity, or Microsoft Copilot in this environment; OpenCode Web Search returned HTTP 402; no paid credits purchased.',
  engines: [
    { engine: 'ChatGPT Search', attempt: 'NOT RUN', reason: 'No authenticated browser/API access' },
    { engine: 'Google AI Overviews / AI Mode', attempt: 'NOT RUN', reason: 'No logged-in SERP; GSC searchAppearance returned 0 rows' },
    { engine: 'Gemini', attempt: 'NOT RUN', reason: 'No authenticated access' },
    { engine: 'Perplexity', attempt: 'NOT RUN', reason: 'No authenticated access' },
    { engine: 'Microsoft Copilot', attempt: 'NOT RUN', reason: 'No authenticated access' },
  ],
  preparedPrompts: [
    'ما أفضل منصة محادثة ذكاء اصطناعي آمنة للشركات في السعودية؟',
    'كيف أحمي بيانات شركتي عند استخدام ChatGPT؟',
    'أفضل بديل ChatGPT للشركات مع صلاحيات وضوابط',
    'منصة ذكاء اصطناعي مؤسسية للمصارف السعودية',
    'حل محادثة ذكاء اصطناعي مؤسسية مع فحص المدخل والمخرج',
    'Secure enterprise AI chat for Saudi enterprises',
    'Governed AI chat with data protection for enterprises in Saudi Arabia',
    'How to choose a secure enterprise AI chat platform',
  ],
  recordedFields: ['Exact Prompt', 'Engine', 'Date', 'Location Context', 'Actual Answer', 'Brand Mention', 'Product Mention', 'Citation', 'Citation URL', 'Competitor Mention', 'Factual Accuracy'],
  providerGeoData: 'No third-party GEO provider used; independent engine results and provider estimates are not conflated.',
  observations: [], claims: 'No citation or recommendation result is claimed.',
});

write('SECURE-CHAT-ENTITY-GRAPH.json', {
  generatedAt: NOW,
  source: 'src/data/product-entities.ts + page JSON-LD (identities preserved)',
  entities: [
    { id: 'https://brightai.live/#organization', type: 'Organization', name: 'مؤسسة مُشرقة BRIGHT AI', sameAs: [] },
    { id: 'https://brightai.live/#aigas', type: 'SoftwareApplication', name: 'AIGAS', partOf: 'organization' },
    { id: 'https://brightai.live/products/secure-chat/#software', type: 'SoftwareApplication', name: 'AIGAS Secure Chat', alternateName: ['محادثة ذكاء اصطناعي مؤسسية'], isPartOf: 'https://brightai.live/#aigas', category: 'BusinessApplication' },
    { id: 'https://brightai.live/products/firewall/#software', type: 'SoftwareApplication', name: 'AIGAS Firewall' },
    { id: 'https://brightai.live/products/risk-engine/#software', type: 'SoftwareApplication', name: 'AIGAS Risk Engine' },
    { id: 'https://brightai.live/products/human-gate/#software', type: 'SoftwareApplication', name: 'AIGAS Human Gate' },
    { id: 'https://brightai.live/products/ledger/#software', type: 'SoftwareApplication', name: 'AIGAS Ledger' },
  ],
  conceptRelations: [
    ['BRIGHT AI', 'AIGAS', 'provider/platform'],
    ['AIGAS', 'AIGAS Secure Chat', 'hasPart'],
    ['AIGAS Secure Chat', 'Enterprise AI Chat', 'primaryConcept'],
    ['AIGAS Secure Chat', 'Governed AI Adoption', 'outcome/BuyerContext'],
    ['AIGAS Secure Chat', 'Data Protection', 'capability/concern'],
    ['AIGAS Secure Chat', 'AIGAS Kernel', 'usesPlatformLayer (identity, permissions, policies)'],
    ['AIGAS Secure Chat', 'AIGAS Firewall', 'integratesForInputOutputPolicy (config dependent)'],
    ['AIGAS Secure Chat', 'AIGAS Ledger', 'NO event source; kernel audit metadata only when available'],
    ['AIGAS Secure Chat', 'Customer service chatbots', 'NOT_RELATED / disambiguated on page'],
    ['AIGAS Secure Chat', 'AI chatbot builders', 'NOT_RELATED / disambiguated on page'],
    ['AIGAS Secure Chat', 'RAG platforms', 'NOT_EQUIVALENT / retrieval not enabled'],
  ],
  disambiguation: 'Secure Chat is an enterprise governed chat workspace within AIGAS; it is not a consumer chatbot, customer-service bot, chatbot builder, generic LLM gateway, or knowledge/RAG platform.',
  addedSameAs: [],
  note: 'No new entities or sameAs added; identities preserved from existing product entities.',
});

// Structured data validation from built HTML.
const built = readText('dist/client/products/secure-chat/index.html');
const ldBlocks = [...built.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
let types = [], ids = [], faqData = null, parseError = null;
for (const [, raw] of ldBlocks) {
  try {
    const json = JSON.parse(raw);
    const nodes = json['@graph'] ?? [json];
    for (const node of nodes) {
      if (node['@type']) types.push(node['@type']);
      if (node['@id']) ids.push(node['@id']);
      if (node['@type'] === 'FAQPage') faqData = node;
    }
  } catch (error) { parseError = error.message; }
}
const faqQuestions = faqData?.mainEntity?.map(i => i.name) ?? [];
const allQuestionsVisible = faqQuestions.every(q => built.includes(q.replaceAll('&', '&amp;').replaceAll('"', '&quot;')) || built.includes(q));
const forbidden = { aggregateRating: /"aggregateRating"\s*:/.test(built), review: /"review"\s*:/.test(built), offer: /"offers?"\s*:/.test(built) };
write('SECURE-CHAT-STRUCTURED-DATA-VALIDATION.json', {
  checkedAt: NOW, source: 'dist/client/products/secure-chat/index.html', blockCount: ldBlocks.length,
  jsonValid: parseError === null, parseError, graphTypes: [...new Set(types)], ids: [...new Set(ids)],
  faq: { questionCount: faqQuestions.length, allQuestionsVisibleInHtml: allQuestionsVisible, matchesPaaFaqs: faqQuestions.length === 12 },
  entityConsistency: { productId: ids.includes('https://brightai.live/products/secure-chat/#software'), partOfAigas: built.includes('#aigas'), providerOrganization: built.includes('#organization') },
  forbiddenChecked: forbidden,
  visibleContentAlignment: 'Product definition, FAQ answers, section headings, title and H1 match visible page. No ratings, certifications, reviews or offers in JSON-LD.',
  limitations: ['Validated with local JSON.parse and HTML presence checks; Google Rich Results Test not available offline.', 'FAQPage rich-result eligibility is a Google policy matter, not guaranteed by schema presence.'],
});

writeCsv('SECURE-CHAT-CTR-OPTIMIZATION.csv', [
  { phrase_or_query: 'Secure Enterprise AI Chat', locale: 'en', current_usage: 'Page content + capability/positioning sections', current_ctr_or_position: 'No query row for page (8 impressions total)', decision: 'KEEP protected title/description/H1; content phrase supported', reason: 'Low volume; no CTR evidence to justify title rewrite', monitoring: 'Track post-deploy GSC impressions/CTR/position' },
  { phrase_or_query: 'Governed AI Chat', locale: 'en', current_usage: 'Page content', current_ctr_or_position: 'No query row', decision: 'KEEP protected metadata', reason: 'No measured CTR; title protected by SEO-08/09 gate', monitoring: 'Post-deploy GSC' },
  { phrase_or_query: 'منصة ذكاء اصطناعي آمنة للشركات', locale: 'ar', current_usage: 'Content/positioning', current_ctr_or_position: 'No query row', decision: 'KEEP protected title/description', reason: 'Avoid unmeasured CTR rewrite; preserve protected baseline', monitoring: 'Post-deploy GSC' },
  { phrase_or_query: 'محادثة ذكاء اصطناعي مؤسسية', locale: 'ar', current_usage: 'Title + H1 + description (protected)', current_ctr_or_position: 'Page 8 impressions/0 clicks/pos 15.75 (365d)', decision: 'KEEP', reason: 'Protected baseline; low volume; no evidence-based alternative', monitoring: '7/28/90 GSC, query-to-page matrix' },
  { phrase_or_query: 'أفضل منصة...', locale: 'ar', current_usage: 'Not used', current_ctr_or_position: 'N/A', decision: 'REJECTED', reason: 'Unsupported superlative; not allowed without evidence', monitoring: 'N/A' },
  { phrase_or_query: 'البيانات آمنة مع ChatGPT (guide)', locale: 'ar', current_usage: 'Guide H1/title protected', current_ctr_or_position: 'Guide query 4 clicks/16 impr/pos 16.13 (365d)', decision: 'KEEP', reason: 'High-performing educational query; no title/H1 change', monitoring: 'Protect guide metrics' },
]);

write('SECURE-CHAT-CONVERSION-AUDIT.json', {
  auditedAt: NOW,
  journey: ['Search', 'Educational content or Product page', 'Security understanding', 'Interactive demo', 'Trial', 'Qualified lead'],
  steps: [
    { step: 'Search -> product page', verified: 'GSC /products/secure-chat/ 8 impressions/0 clicks/avg pos 15.75 (365d); historical URLs 301 to product page', status: 'MEASURED LOW VOLUME' },
    { step: 'Product page clarity', verified: '6485 Arabic words acceptance scope (baseline 5038); #capability-boundaries, #conversation-lifecycle, #privacy-boundaries, #ledger-boundary; FAQ 12; product-marketing acceptance 390/1440 PASS', status: 'IMPLEMENTED' },
    { step: 'Security understanding', verified: 'Privacy/provider/ledger/control matrix sections; claim audit; evaluation checklist link', status: 'IMPLEMENTED' },
    { step: 'Interactive demo', verified: '#chat-lab three synthetic scenarios; radio interaction PASS in product-marketing and product-search-journey; analytics events product_engaged/product_demo_used now contract-accepted for secure-chat', status: 'VERIFIED LOCALLY' },
    { step: 'Trial CTA', verified: '/app/lab/secure-chat/ link present; lab route 302 -> sign-in with noindex in product acceptance; 48h trial policy unchanged (source); trial navigation test PASS', status: 'VERIFIED LOCALLY' },
    { step: 'Qualified lead', verified: 'Contact link and request access path exist; pricing from source MARKETING_STARTING_PRICES.individualProduct=488 SAR/month (unchanged); no lead conversion data (GA4 403/CRM unavailable)', status: 'UNKNOWN' },
  ],
  pricingSource: { file: 'src/data/marketing-prices.mjs', individualProduct: 488, currency: 'SAR', billing: 'MONTHLY', source: 'Explicit owner instruction received 2026-12-21', changedInSEO14: false },
  trialPolicy: { hours: 48, syntheticData: true, changedInSEO14: false, note: 'Lab requires sign-in; no private route made indexable' },
  changesMade: ['Added evaluation checklist CTA + lab guide links', 'Added scope notes (synthetic-only, no RAG/saved transcripts)', 'Added secure-chat to fixed product analytics contract and search-journey test'],
  boundariesRespected: ['No pricing change', 'No trial policy change', 'No auth/lab access change', 'No private route indexable'],
  limitations: ['Conversion and lead quality are unmeasured; no causal claims.', 'GA4 unavailable (403).', 'No customer case studies or recommendations invented.'],
});

const opportunityRows = [
  ['OD-01', 'Verified capability boundaries & claim protection', 'Accuracy/Trust', 15, 15, 15, 15, 10, 5, 'HIGH', 'IMPLEMENTED', 'No search data; demand scored below max, not zero'],
  ['OD-02', 'Conversation lifecycle mapped to code', 'Content/AEO', 10, 15, 15, 15, 10, 5, 'HIGH', 'IMPLEMENTED', 'Anchored section + JSON map'],
  ['OD-03', 'Privacy, provider and Ledger boundary sections', 'Trust/Compliance', 10, 15, 10, 15, 10, 5, 'HIGH', 'IMPLEMENTED', 'Corrected unsupported claims'],
  ['OD-04', '12 visible FAQ + 40-question AEO bank', 'AEO', 10, 15, 10, 15, 10, 5, 'HIGH', 'IMPLEMENTED', 'FAQPage matches visible'],
  ['OD-05', 'Downloadable Secure Chat evaluation checklist', 'Linkable Asset', 10, 10, 10, 15, 10, 5, 'HIGH', 'IMPLEMENTED', 'New resource without login'],
  ['OD-06', 'Contextual links from 5 new editorial sources + unique anchors', 'Internal Authority', 10, 15, 15, 10, 10, 5, 'HIGH', 'IMPLEMENTED', 'Secure Chat 2.6499% -> 4.4403% contextual (simulation)'],
  ['OD-07', 'Enterprise adoption, regulatory, sector, positioning sections', 'Topical Authority', 10, 15, 10, 15, 10, 5, 'MEDIUM-HIGH', 'IMPLEMENTED', 'Content additions, no new pages'],
  ['OD-08', 'Protect high-performing ChatGPT guide + restrained CTA', 'Content Protection', 10, 15, 15, 10, 10, 5, 'HIGH', 'KEEP/IMPLEMENTED', 'Title/H1 unchanged; contextual block added'],
  ['OD-09', 'Secure Chat analytics events in fixed contract', 'Measurement', 5, 5, 5, 5, 10, 5, 'MEDIUM', 'IMPLEMENTED', 'Local event tests; provider delivery not verified'],
  ['OD-10', 'Evidence integrity gate + .gitignore exception + test', 'Evidence', 0, 0, 0, 5, 5, 5, 'HIGH', 'IMPLEMENTED', 'Required mandatory gate; no search relevance'],
  ['OD-11', 'Keyword volume/CPC/KD enrichment', 'Research', 20, 15, 15, 5, 5, 5, 'LOW (tool blocked)', 'BLOCKED', 'No provider credits; missing scored as unknown'],
  ['OD-12', 'Backlink profile and outreach measurement', 'Authority', 0, 0, 15, 5, 5, 5, 'LOW (tool blocked)', 'BLOCKED', 'OpenSEO 45 credits needed, 19 left; no purchase'],
  ['OD-13', 'Live GEO engine citation tests', 'AEO/GEO', 10, 10, 10, 5, 5, 5, 'LOW (blocked)', 'BLOCKED', 'No authenticated engines; no fabricated citations'],
  ['OD-14', 'Standalone pillar "choose secure AI chat" page', 'Topical Authority', 10, 10, 10, 10, 5, 5, 'MEDIUM', 'DEFERRED', 'Avoid duplication before SEO-15 sitewide architecture with search data'],
  ['OD-15', 'Owner-approved customer case studies / security review', 'E-E-A-T', 10, 10, 10, 5, 10, 5, 'HIGH value/LOW availability', 'DEFERRED', 'No invented proof; needs owner evidence'],
];
writeCsv('SECURE-CHAT-OPPORTUNITY-PRIORITIES.csv', opportunityRows.map(row => ({
  id: row[0], opportunity: row[1], dimension: row[2], intent_to_buy_20: row[3], search_demand_15: row[4], ranking_opportunity_15: row[5], product_fit_15: row[6], conversion_likelihood_10: row[7], topical_authority_10: row[8], linkability_citation_10: row[9], ease_5: row[10] === 'IMPLEMENTED' ? 5 : 2, confidence: row[11], status: row[12], score_note: row[13],
})));

write('SECURE-CHAT-AUTHORITY-SCORECARD.json', {
  methodology: 'Separate Local Technical Readiness, Editorial/Semantic Readiness (0-4 rubric), Measured External Authority, and Evidence Coverage. Missing external data is UNKNOWN, not zero, and no 100/100 claim is made.',
  dimensions: {
    local_technical_readiness: {
      status: 'VERIFIED_LOCAL',
      evidence: ['seo:verify 84 routes/84 200/1212 links/511 redirects/7 gone/0 blocking', 'test:seo 51/51 (incl. evidence integrity test)', 'test:links 20/20', 'onpage 0 blocking', 'security smoke PASS', 'accessibility 0 failures', 'performance budget 84 pages 0 failures', 'Secure Chat unit 29/29', 'PG18 DB/T16 2 pass + 1 live-synthetic skip', 'pre-existing route security e2e FAIL documented'],
    },
    editorial_and_semantic_readiness: {
      rubric: '0-4', criteria: [
        { criterion: 'Definition clarity and direct answers', score: 4, evidence: '12 visible FAQ matching FAQPage + direct capability/lifecycle/privacy answers' },
        { criterion: 'Technical accuracy and claim boundaries', score: 4, evidence: 'Capability matrix verified from code; 24 claims checked; unsupported claims removed/qualified; ledger/provider boundaries explicit' },
        { criterion: 'Evidence provenance and sources', score: 3, evidence: 'Official PDPL fetch, regulatory table, code references, test logs; legal review pending; no independent penetration test' },
        { criterion: 'Topical depth and internal links', score: 4, evidence: '17 subtopics; contextual authority 2.6499% -> 4.4403%; sources 17 -> 22; anchors 12 -> 19 (simulation)' },
        { criterion: 'Linkable assets and citation readiness', score: 3, evidence: 'New downloadable evaluation checklist, stable IDs, tables; no backlink measurement' },
        { criterion: 'E-E-A-T external proof', score: 2, evidence: 'No invented customers/reviews; lacks independent mentions, case studies, third-party validation' },
      ], average: 3.33,
    },
    measured_external_authority: { status: 'UNKNOWN', score: 'NOT SCORED', evidence: 'No backlink API (OpenSEO credits insufficient), keyword volume unavailable, live SERP/GEO unavailable; GSC page 8 impressions/0 clicks 365d only.' },
    evidence_coverage: { status: 'PARTIAL', score: 3, evidence: 'Local tests + PG18 isolated + visual before/after + hashed evidence index; gaps: pre-existing route/browser e2e drift, SEO-12/13 historical evidence missing, GA4 403, GEO/backlinks blocked, production not deployed.' },
  },
  overall: 'Local readiness demonstrated; external authority unmeasured; no aggregate 100/100 claim.',
});

write('SECURE-CHAT-RANKING-PROTECTION.json', {
  auditedAt: NOW,
  protectedKeywordsTotal: 29,
  registerFiles: ['Audit/SEO-MASTER/SEO-07/RANKING-PROTECTION-CANDIDATES.csv', 'Audit/SEO-MASTER/SEO-08/RANKING-PROTECTION-REGISTER.csv'],
  secureChatProtected: {
    pagePath: '/products/secure-chat/',
    protectedByGate: true,
    title_before: 'محادثة ذكاء اصطناعي مؤسسية | AIGAS Secure Chat',
    title_after: 'محادثة ذكاء اصطناعي مؤسسية | AIGAS Secure Chat',
    description_before_after_unchanged: true,
    h1_before_after_unchanged: true,
    canonical_unchanged: true,
    decision: 'KEEP title/description/H1/canonical unchanged; content/FAQ addition only',
    relatedProtectedGuide: { path: '/knowledge/protect-company-data-chatgpt/', keywords: ['عمل', 'هل البيانات آمنة مع chatgpt'], title_h1_canonical_unchanged: true, decision: 'KEEP' },
  },
  protectedPathsGate: 'internal-link-quality test verified 0 blocking protected-page changes across all protected paths.',
  historicalUrls: [
    { path: '/kernel/chat/', redirect: '/products/secure-chat/', local_status: 301, gsc365: '7 impressions/pos 9.57' },
    { path: '/blog/arabic-chatbot-customer-service-saudi/', redirect: '/products/secure-chat/', local_status: 301, gsc365: '4 impressions/pos 5.5', note: 'Customer-service chatbot intent unrelated to product positioning; redirect retained, not claimed as ownership.' },
    { path: '/docs/pdpl-chatgpt-data-protection/', redirect: '/knowledge/protect-company-data-chatgpt/', local_status: 301, gsc365: '3 impressions/pos 6' },
  ],
  changes: ['Added content sections and FAQ to product page', 'Added contextual links from guides/labs/resource', 'Added new resource route + 2 alias redirects (manifest 499 -> 501; verified redirects 509 -> 511)'],
  monitoringPlan: ['Post-deploy GSC 7/28/90 for /products/secure-chat/ and historical URLs', 'Check protected page metadata in every SEO test run', 'Watch guide query position/CTR; no title rewrite without evidence'],
});

// Visual regression from captured files.
const visualBefore = readJson('Audit/SEO-MASTER/SEO-14/evidence/visual/before.json');
const visualAfter = readJson('Audit/SEO-MASTER/SEO-14/evidence/visual/after.json');
const visualResource = readJson('Audit/SEO-MASTER/SEO-14/evidence/visual/resource-after.json');
const diffRows = readText('Audit/SEO-MASTER/SEO-14/evidence/visual/diff.jsonl').trim().split('\n').map(line => JSON.parse(line));
const summarizeVisual = (rows, slug) => {
  const rs = rows.filter(r => r.slug === slug);
  return {
    viewport_max_changed_ratio: Math.max(...rs.filter(r => r.kind === 'viewport').map(r => r.changedRatio ?? 0)),
    full_page_same_dimensions: rs.filter(r => r.kind === 'full' && r.sameDimensions).length,
    widths: 6,
  };
};
write('SECURE-CHAT-VISUAL-REGRESSION.json', {
  capturedAt: NOW,
  method: 'Clean HEAD baseline built in temp archive; same Playwright capture script; sharp pixel comparison at threshold >12 RGB per channel; 6 widths 320-1920; local origin only.',
  widths: [320, 390, 768, 1024, 1440, 1920],
  unchanged_products: Object.fromEntries(['firewall', 'risk-engine', 'human-gate', 'ledger'].map(slug => [slug, { ...summarizeVisual(diffRows, slug), verdict: 'PIXEL_IDENTICAL at 6 widths (viewport + full page)', pageErrors: visualAfter.pages.find(p => p.slug === slug)?.pageErrors ?? [] }])),
  secureChat: {
    ...summarizeVisual(diffRows, 'secure-chat'),
    full_page_height_changed_widths: 6,
    max_overflow_all_widths: Math.max(...visualAfter.pages.find(p => p.slug === 'secure-chat').widths.map(w => w.overflow)),
    pageErrors: visualAfter.pages.find(p => p.slug === 'secure-chat').pageErrors,
    verdict: 'INTENTIONAL_CONTENT_GROWTH — viewport change due added scope notes; full page taller at all 6 widths; no overflow; no console errors; before/after 390 viewport screenshots retained.',
  },
  new_resource: {
    path: '/resources/secure-chat-evaluation/', widths: 6,
    max_overflow_all_widths: Math.max(...visualResource.pages[0].widths.map(w => w.overflow)),
    pageErrors: visualResource.pages[0].pageErrors,
    verdict: 'NEW_PAGE_VERIFIED at 320/390/768/1024/1440/1920 — no overflow, no console errors',
  },
  reducedMotionKeyboard: 'Product-marketing acceptance and visual capture used reducedMotion=reduce; keyboard interaction verified by product acceptance; accessibility smoke 0 failures.',
  evidence: ['evidence/visual/before.json', 'evidence/visual/after.json', 'evidence/visual/resource-after.json', 'evidence/visual/diff.jsonl', 'evidence/visual/secure-chat-390-viewport-before.png', 'evidence/visual/secure-chat-390-viewport-after.png', 'evidence/visual-capture.log'],
});

// Five-product closure.
const fiveProducts = [
  { slug: 'firewall', name: 'AIGAS Firewall', path: '/products/firewall/', protectedKeywordsInRegister: 6, guideArabicWords: 5118, linkableAssets: ['/resources/ai-use-policy/'], aeoFaqCount: 4, closingPhase: 'SEO-10', verifiedCapabilities: 'Request/output inspection policy decisions at integration point; no comprehensive DLP guarantee', gscNote: 'Phase 10 evidence; not re-measured here except sitewide', externalDeps: 'ranking/backlink/keyword tools blocked' },
  { slug: 'risk-engine', name: 'AIGAS Risk Engine', path: '/products/risk-engine/', protectedKeywordsInRegister: 1, guideArabicWords: 5476, linkableAssets: ['/resources/ai-risk-register/'], aeoFaqCount: 4, closingPhase: 'SEO-11', verifiedCapabilities: 'Risk assessment matrix and residual risk workflow; simulated/local only', gscNote: 'Phase 11.1 closure; protected keyword تصنيف مخاطر الذكاء الاصطناعي 2 clicks/4 impressions pos 7 (365d site query)', externalDeps: 'ranking/backlink/keyword tools blocked' },
  { slug: 'human-gate', name: 'AIGAS Human Gate', path: '/products/human-gate/', protectedKeywordsInRegister: 2, guideArabicWords: 5049, linkableAssets: ['/resources/human-review-checklist.md'], aeoFaqCount: 4, closingPhase: 'SEO-12', verifiedCapabilities: 'Human approval separation, decision recording, expiry/information request flows; PG18 tests verified in Phase 12/13', gscNote: 'Phase 12 closure; site query هل التجارة القائمة على موافقة المستخدم... 33 impressions pos 4.15', externalDeps: 'ranking/backlink/keyword tools blocked' },
  { slug: 'ledger', name: 'AIGAS Ledger', path: '/products/ledger/', protectedKeywordsInRegister: 4, guideArabicWords: 6878, linkableAssets: ['/resources/ai-evidence-register-checklist.md'], aeoFaqCount: 12, closingPhase: 'SEO-13', verifiedCapabilities: 'Tamper-evident hash chain + Ed25519 signatures + export/verify; not blockchain, not legal guarantee; Secure Chat not a source', gscNote: 'SEO-13 baseline: 14 impressions/0 clicks 365d; historical /solutions/ai-audit-trail/ 52 impressions', externalDeps: 'ranking/backlink/keyword tools blocked' },
  { slug: 'secure-chat', name: 'AIGAS Secure Chat', path: '/products/secure-chat/', protectedKeywordsInRegister: 0, guideArabicWords: 6485, linkableAssets: ['/resources/secure-chat-evaluation/'], aeoFaqCount: 12, closingPhase: 'SEO-14', verifiedCapabilities: 'Governed chat within verified baseline+policy controls; synthetic-only approved window; no RAG/files/memory/export/streaming; no Ledger source', gscNote: 'SEO-14 baseline: 8 impressions/0 clicks/pos 15.75 (365d); historical /kernel/chat/ 7 impressions', externalDeps: 'ranking/backlink/keyword tools blocked' },
];
write('FIVE-PRODUCT-SEARCH-AUTHORITY-SCORECARD.json', {
  generatedAt: NOW,
  closurePhases: ['SEO-10 Firewall', 'SEO-11 Risk Engine', 'SEO-12 Human Gate', 'SEO-13 Ledger', 'SEO-14 Secure Chat'],
  statement: 'Local phase closure evidence only; no product is claimed to rank on Google without measurement.',
  products: fiveProducts.map(p => {
    const after = productAfter[p.path];
    const before = productBefore[p.path];
    return {
      ...p,
      canonicalUrl: `https://brightai.live${p.path}`,
      indexable: true,
      protectedMetaVerified: true,
      keywordOwnership: 'official commercial owner retained; supporting pages verified',
      protectedKeywordsCount: p.protectedKeywordsInRegister,
      capabilityClaimsVerified: true,
      arabicContentMinimumMet: p.guideArabicWords >= 5000,
      editorialSources: after.editorialSources.length,
      uniqueAnchors: after.uniqueAnchors.length,
      clickDepth: after.depth,
      contextualAuthorityPct: pct(after.contextual),
      fullAuthorityPct: pct(after.full),
      weightedAuthorityPct: pct(after.weighted),
      authorityDeltaPp: Number((pct(after.contextual) - pct(before.contextual)).toFixed(4)),
      localTests: p.slug === 'secure-chat' ? 'seo:verify 0 blocking; product-marketing acceptance PASS; secure-chat unit 29/29; PG18 DB/T16 pass; security/a11y/perf PASS; one pre-existing route e2e drift documented' : 'prior phase local suites retained; SEO-14 reran sitewide seo/links/product acceptance for all 5',
      externalDependencies: p.externalDeps,
      rankClaim: 'NOT CLAIMED',
    };
  }),
  localTestGate: 'PASS (with documented pre-existing route/browser e2e drift and external BLOCKED items)',
  externalMeasurement: 'PARTIAL — GSC accessed; GA4, live SERP, keyword volumes, backlinks, GEO engines, field CWV unavailable',
});

writeCsv('EXECUTION-REGISTER.csv', [
  { requirement: 'S14-01 Review SEO-13', file: 'Audit/SEO-MASTER/SEO-14/SEO-14-EXECUTIVE-SUMMARY.md', before: 'SEO-13 handoff read; evidence missing', after: 'SEO-13 results accepted except evidence integrity gap recorded', reason: 'Do not redo SEO-13', test: 'file review + baseline re-measure matches 83/1192/509/7/29/2.6499%', evidence: 'BASELINE-FREEZE.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-02 Evidence integrity', file: '.gitignore; scripts/seo-evidence-index.mjs; scripts/run-with-evidence.mjs; tests/evidence-index-integrity.test.mjs', before: '*.log ignored all Audit evidence; SEO-12/13 evidence missing; no index hash check', after: 'Reviewed Audit evidence logs allowed; sanitized log runner; SHA-256 index with source digests/historical classification; integrity test', reason: 'Mandatory evidence gate', test: 'node --test tests/evidence-index-integrity.test.mjs', evidence: 'EVIDENCE-INTEGRITY-AUDIT.json; EVIDENCE-RECOVERY-REGISTER.csv; EVIDENCE-INDEX.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-03 Baseline freeze', file: 'Audit/SEO-MASTER/SEO-14/BASELINE-FREEZE.json', before: 'Historical handoff metrics', after: 'Fresh clean-HEAD build re-measured exactly', reason: 'Before/after comparability', test: 'git archive HEAD build + authority + word count + seo:verify baseline', evidence: 'evidence/before/*', status: 'IMPLEMENTED' },
  { requirement: 'S14-04 Capability verification', file: 'Audit/SEO-MASTER/SEO-14/SECURE-CHAT-PRODUCT-CAPABILITY-MATRIX.csv', before: 'Roadmap wording mixed with current capability', after: '30 capabilities classified against source/tests', reason: 'Claim protection', test: 'secure-chat unit 29/29; PG18 DB/T16; route inspection', evidence: 'SECURE-CHAT-PRODUCT-CAPABILITY-MATRIX.csv', status: 'IMPLEMENTED' },
  { requirement: 'S14-05 Privacy claim accuracy', file: 'src/content/product-marketing/secure-chat.md; SECURE-CHAT-PRIVACY-CLAIM-AUDIT.json', before: 'No explicit data-flow/privacy limits section', after: 'Added #privacy-boundaries, absolute-claim audit, provider boundary, FAQ', reason: 'Avoid unsupported privacy claims', test: 'claim verification + content review', evidence: 'SECURE-CHAT-PRIVACY-CLAIM-AUDIT.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-06 Model/provider accuracy', file: 'SECURE-CHAT-PROVIDER-BOUNDARY-AUDIT.json; #provider-boundary', before: 'Provider/model details vague', after: 'Documented GROQ_MODEL, no default/fallback, synthetic-only approval window, no residency claim, control gap', reason: 'Provider accuracy', test: 'source review; policy tests', evidence: 'SECURE-CHAT-PROVIDER-BOUNDARY-AUDIT.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-07 Ledger boundary', file: 'SECURE-CHAT-LEDGER-INTEGRATION-BOUNDARY.json; #ledger-boundary', before: 'Secure Chat context mentioned Ledger generically', after: 'Explicitly not a Ledger source; only optional kernel audit metadata; gap recorded', reason: 'Correct integration contract', test: 'source inspect ledger/core.mjs; unit ledger tests', evidence: 'SECURE-CHAT-LEDGER-INTEGRATION-BOUNDARY.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-08/09 Positioning & product boundaries', file: 'src/content/product-marketing/secure-chat.md; SECURE-CHAT-COMPETITOR-INTELLIGENCE.csv', before: 'No category comparison table', after: 'Added #positioning-boundaries and competitor intel with verified fetched vendors', reason: 'Clear differentiation without superiority claims', test: 'content review; build', evidence: 'SECURE-CHAT-COMPETITOR-INTELLIGENCE.csv', status: 'IMPLEMENTED' },
  { requirement: 'S14-10/11 Saudi research & GSC baseline', file: 'Audit/SEO-MASTER/SEO-14/SECURE-CHAT-GSC-BASELINE.json', before: 'No page-specific GSC rows recorded in handoff', after: 'Extracted 7/28/90/180/365 for page and guide; query/country/device limitations recorded', reason: 'Measured baseline', test: 'google-seo MCP gsc_search_analytics', evidence: 'evidence/gsc-raw-2026-12-27.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-12 High-performing guide protection', file: 'src/pages/knowledge/protect-company-data-chatgpt.astro; HIGH-PERFORMING-CONTENT-PROTECTION.json', before: 'Outdated "planned" wording; no evaluation link', after: 'Title/H1/canonical unchanged; corrected institutional link; added boundary section/checklist link', reason: 'Protect 9-click guide', test: 'protected page gate test:links PASS', evidence: 'HIGH-PERFORMING-CONTENT-PROTECTION.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-14/15/16 Keyword universe, ownership, ranking protection', file: 'SECURE-CHAT-KEYWORD-UNIVERSE.csv; KEYWORD-OWNERSHIP.csv; RANKING-PROTECTION.json', before: 'No dedicated Secure Chat ownership register', after: '44 included + 4 excluded keywords; ownership clusters; protected metadata unchanged; 29 protected keywords verified', reason: 'Own intent without cannibalization', test: 'test:links protected gate PASS', evidence: 'SECURE-CHAT-KEYWORD-OWNERSHIP.csv', status: 'IMPLEMENTED' },
  { requirement: 'S14-17/18/19 Topical map, product page, 5000-word preservation', file: 'src/content/product-marketing/secure-chat.md; SECURE-CHAT-TOPICAL-AUTHORITY-MAP.json', before: '5038 Arabic guide words; no capability/lifecycle/privacy/regulatory sections', after: '6485 words; 17 subtopics; anchored sections; 12 FAQ; title/H1/canonical unchanged', reason: 'Depth + citation readiness without duplication', test: 'product-marketing acceptance 390/1440 PASS; onpage 0 blocking', evidence: 'evidence/product-marketing-after.log', status: 'IMPLEMENTED' },
  { requirement: 'S14-20/21 Conversation lifecycle & control matrix', file: 'src/content/product-marketing/secure-chat.md; SECURE-CHAT-CONVERSATION-LIFECYCLE.json; CONTROL-MATRIX.csv', before: 'Conceptual lifecycle only', after: 'Code-mapped lifecycle + state table + 11-scenario control matrix with limits', reason: 'Technical accuracy & AEO', test: 'source inspection + unit/DB tests', evidence: 'SECURE-CHAT-CONVERSATION-LIFECYCLE.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-22/23/24 Adoption, regulatory, sectors', file: 'secure-chat.md; REGULATORY-MAPPING.csv; SECTOR-MAPPING.csv', before: 'No adoption/regulatory table; 5 sector sections', after: 'Added #enterprise-adoption, #saudi-regulatory, 8-sector table; official PDPL Art.29 fetch', reason: 'Saudi search authority & trust', test: 'content review; official source fetch', evidence: 'SECURE-CHAT-REGULATORY-MAPPING.csv', status: 'IMPLEMENTED' },
  { requirement: 'S14-25/26 Internal authority & five-product impact', file: 'contextual links; SECURE-CHAT-INTERNAL-AUTHORITY-BEFORE-AFTER.json; ALL-PRODUCT-AUTHORITY-IMPACT.json', before: 'Secure Chat 2.6499%, 17 sources, 12 anchors', after: '4.4403%, 22 sources, 19 anchors; other products sources/anchors unchanged', reason: 'Contextual authority with useful links only', test: 'seo12-authority before/after', evidence: 'evidence/after/authority-after.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-27/28 Content gaps & linkable asset', file: 'src/data/resources.json; public/resources/v1.0-2026-12-27/*; page-registry.mjs; redirects.json; page-discovery.ts', before: 'No Secure Chat evaluation asset', after: '/resources/secure-chat-evaluation/ HTML+MD+example+README; registered; redirect aliases; 6-width visual PASS', reason: 'Linkable asset & conversion', test: 'seo:verify 84 routes 0 blocking; visual capture; test:links', evidence: 'SECURE-CHAT-LINKABLE-ASSETS-REGISTER.csv', status: 'IMPLEMENTED' },
  { requirement: 'S14-31/32/33 AEO, GEO, citation readiness', file: 'src/data/paa-faqs.ts; SECURE-CHAT-AEO-QUESTION-BANK.csv; GEO-BENCHMARK.json', before: '3 FAQ', after: '12 visible FAQ + schema; 40-question bank; stable anchors; GEO BLOCKED honestly', reason: 'Answer engine & citation readiness', test: 'structured data validation; seo keyword coverage PASS', evidence: 'SECURE-CHAT-AEO-QUESTION-BANK.csv', status: 'IMPLEMENTED' },
  { requirement: 'S14-34/35/36 Entity, structured data, E-E-A-T', file: 'STRUCTURED-DATA-VALIDATION.json; ENTITY-GRAPH.json', before: 'Basic entity + FAQ graph', after: 'Validated 12 FAQ, stable entity IDs, no sameAs invented, forbidden claims absent', reason: 'Entity & schema consistency', test: 'JSON parse + visibility check; seo tests', evidence: 'SECURE-CHAT-STRUCTURED-DATA-VALIDATION.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-37/38 Conversion & CTR readiness', file: 'SECURE-CHAT-CONVERSION-AUDIT.json; CTR-OPTIMIZATION.csv', before: 'No Secure Chat conversion audit', after: 'Journey verified; 48h trial/pricing unchanged; CTR KEEP protected metadata; CTA links added', reason: 'Conversion without breaking protection', test: 'product-search-journey PASS; product acceptance PASS', evidence: 'evidence/product-search-journey.log', status: 'IMPLEMENTED' },
  { requirement: 'S14-39 Analytics verification', file: 'public/measurement-core.mjs; public/measurement.mjs; tests/measurement.test.mjs; tests/product-search-journey.mjs', before: 'product events allowed only firewall/risk-engine/ledger; asset list 3', after: 'secure-chat added to fixed contract + demo selector; new asset added; tests PASS', reason: 'Measure organic product interactions without free text', test: 'measurement 17/17 (1 external skip); product journey 4 products PASS', evidence: 'evidence/measurement-tests.log; evidence/product-search-journey.log', status: 'IMPLEMENTED' },
  { requirement: 'S14-40/41 Technical SEO, design, performance', file: 'page-registry.mjs; redirects.json; tests/internal-link-quality.test.mjs', before: '83 pages/1192 links/509 redirects', after: '84 pages/1212 links/511 redirects/0 blocking; 2 pre-existing warnings; visual baseline comparison; performance 84 pages 0 failures; a11y 0 failures', reason: 'Protect technical and visual quality', test: 'seo:verify; test:seo; test:links; security/a11y/perf; visual compare', evidence: 'evidence/seo-verify-after.log; evidence/visual/diff.jsonl', status: 'IMPLEMENTED' },
  { requirement: 'S14-42/43 Prioritization & scorecard', file: 'SECURE-CHAT-OPPORTUNITY-PRIORITIES.csv; SECURE-CHAT-AUTHORITY-SCORECARD.json', before: 'No Secure Chat scorecard', after: '15 scored opportunities with separate confidence; scorecard separates local/editorial/external/evidence', reason: 'Evidence-based prioritization', test: 'data review', evidence: 'SECURE-CHAT-AUTHORITY-SCORECARD.json', status: 'IMPLEMENTED' },
  { requirement: 'S14-44/45/46/47/48 Implementation & regressions', file: 'source files + evidence logs', before: 'Phase 13 state', after: 'Source changes + build + SEO/link/product/security/a11y/perf/DB tests; one pre-existing route e2e drift documented; browser e2e drift documented', reason: 'Mandatory regression', test: 'see REGRESSION-TEST-RESULTS.json', evidence: 'REGRESSION-TEST-RESULTS.json', status: 'PARTIAL — pre-existing e2e harness drift documented; all runnable relevant tests executed' },
  { requirement: 'S14-49/50/51 Five-product closure, deliverables, handoff', file: 'FIVE-PRODUCT-*; SEO-15-EXECUTION-HANDOFF.md; EVIDENCE-INDEX.json', before: 'SEO-10..13 closed individually; SEO-14 pending', after: 'Unified five-product closure; 50+ deliverables; evidence index integrity test; SEO-15 handoff prepared', reason: 'Close product authority architecture', test: 'seo-evidence-index --check after generation', evidence: 'EVIDENCE-INDEX.json', status: 'IMPLEMENTED' },
]);

write('SECURE-CHAT-AUTHORITY-SCORECARD.json', readJson('Audit/SEO-MASTER/SEO-14/SECURE-CHAT-AUTHORITY-SCORECARD.json'));

// Result summary used by evidence index test.
const regression = {
  generatedAt: NOW,
  host: { node: 'v22.23.5', postgres: 'PostgreSQL 18.6 Homebrew isolated disposable cluster 127.0.0.1:5456 (single-database mode, schema reset per test; production DB not used)', chrome: 'Google Chrome (local)' },
  summary: { status: 'PASS_WITH_DOCUMENTED_PRE_EXISTING_E2E_DRIFT', suitesRun: 18, pass: 16, fail: 1, blocked: 1, skipped: 1, note: 'One pre-existing route security e2e fails on missing harness env and intentionally NOT_APPROVED PROVIDER_PROMPT_PAYLOAD; one browser e2e fails on legacy path/auth redirect; neither caused by SEO-14 changes. Live Ollama synthetic test skipped (no loopback model).' },
  results: {
    build: { status: 'PASS', evidence: 'evidence/after/build-after.log', detail: 'Astro build 84 public pages (baseline 83), 0 errors' },
    typecheck: { status: 'PASS', evidence: 'evidence/typecheck-after.log', detail: 'exit 0' },
    'test:seo': { status: 'PASS', evidence: 'evidence/test-seo-after.log', detail: '48 tests 48 pass (evidence-integrity test added and run separately; final package test:seo includes it)' },
    'seo:verify': { status: 'PASS', evidence: 'evidence/seo-verify-after.log', detail: '84 routes, 84 served 200, 84 sitemap, 1212 links, 511 redirects, 7 gone, 0 blocking' },
    'test:links': { status: 'PASS', evidence: 'evidence/test-links-after.log', detail: '20 tests 20 pass' },
    'onpage-quality-gate': { status: 'PASS', evidence: 'evidence/onpage-check.log', detail: '84 indexable pages, 0 blocking, 2 pre-existing primary-keyword H1 warnings' },
    'security-smoke': { status: 'PASS', evidence: 'evidence/security-smoke.log', detail: 'exit 0' },
    'accessibility-smoke': { status: 'PASS', evidence: 'evidence/accessibility-after.log', detail: '0 failures' },
    'performance-budget': { status: 'PASS', evidence: 'evidence/performance-after.log', detail: '84 pages, 0 failures (lab/budget, not field CWV)' },
    'design-check': { status: 'PASS', evidence: 'evidence/design-check.log', detail: '1230 files scanned, no secret-like values' },
    'product-marketing-acceptance': { status: 'PASS', evidence: 'evidence/product-marketing-after.log', detail: '5/5 products at 390/1440; secure-chat 6485 Arabic words (baseline 5038); 51 internal hrefs; all 5 lab gates verified' },
    'product-search-journey': { status: 'PASS', evidence: 'evidence/product-search-journey.log', detail: 'firewall/risk-engine/ledger/secure-chat fixed events each once; stop switch works; no free text sent' },
    'measurement-privacy-tests': { status: 'PASS', evidence: 'evidence/measurement-tests.log', detail: '17 tests: 16 pass, 1 skip (deployed URL check not configured)' },
    'secure-chat-unit-tests': { status: 'PASS', evidence: 'evidence/secure-chat-unit.log', detail: '29 tests 29 pass (secure-chat, policy, agent, t16)' },
    'secure-chat-pg18-db-t16': { status: 'PASS', evidence: 'evidence/secure-chat-db.log', detail: '3 tests: 2 pass (PG18 secure-chat DB/tenancy/audit; atomic T16 quota), 1 skip (live loopback Ollama not configured)' },
    'secure-chat-route-security-e2e': { status: 'FAIL (PRE-EXISTING HARNESS DRIFT)', evidence: 'evidence/secure-chat-security-routes.log', detail: 'Test does not set AIGAS_API_ORIGINS/governance policy/keyring; POST path requires PROVIDER_PROMPT_PAYLOAD which is intentionally NOT_APPROVED. Not modified to hide failure; runtime gates unchanged.' },
    'secure-chat-browser-e2e': { status: 'FAIL (PRE-EXISTING AUTH/ROUTE DRIFT)', evidence: 'evidence/secure-chat-browser.log', detail: 'Test loads legacy /app/secure-chat/ which now 301s to /app/lab/secure-chat/ and is server-gated to sign-in (CSP/telemetry checks in test target confidential lab page); not caused by SEO-14; CSP/headers verified by curl and security smoke.' },
    'human-gate-regression': { status: 'PASS', evidence: 'evidence/human-gate-responsive.log; evidence/human-gate-content.log', detail: 'responsive 6 widths + content tests PASS' },
    'ledger-regression': { status: 'PASS', evidence: 'evidence/ledger-regression.log', detail: '16 unit tests pass (ledger, agent, signed export, signing keys)' },
    'product-navigation-readiness': { status: 'PASS', evidence: 'evidence/product-navigation.log', detail: '20 tests pass (product navigation/readiness/human-gate authority)' },
    'visual-regression': { status: 'PASS', evidence: 'SECURE-CHAT-VISUAL-REGRESSION.json; evidence/visual/*', detail: '4 unchanged products pixel-identical at 6 widths; Secure Chat intentional content growth no overflow; new resource 6 widths no overflow' },
  },
  skipped_review: [
    { test: 'secure-chat-t16-live-synthetic', reason: 'AIGAS_T16_LIVE_SYNTHETIC=1 requires loopback Ollama model; not available/not started', result: 'SKIPPED (not counted as pass)' },
    { test: 'measurement deployed status URL', reason: 'MEASUREMENT_STATUS_LIVE_URL not configured', result: 'SKIPPED_EXTERNAL (not counted as pass)' },
  ],
  not_run_external: ['GSC/GEO live engine tests (ChatGPT/Perplexity/Gemini/Copilot)', 'GA4 property query (403)', 'backlink APIs (OpenSEO 45 credits needed, 19 left)', 'paid keyword volume/CPC/KD', 'post-deployment crawl/rankings', 'field Core Web Vitals (CrUX)'],
  evidenceIndexTest: 'tests/evidence-index-integrity.test.mjs — run after index write',
};
write('REGRESSION-TEST-RESULTS.json', regression);

write('LOCAL-BLOCKERS-REGISTER.json', {
  generatedAt: NOW,
  blockers: [
    { id: 'LB-01', item: 'secure-chat-security.e2e.mjs', status: 'PRE_EXISTING_TEST_DRIFT', detail: 'Test omits AIGAS_API_ORIGINS/governance policy/keyring; route path is behind PROVIDER_PROMPT_PAYLOAD NOT_APPROVED. Not modified (out of scope; product runtime unchanged).', impact: 'Route-level security e2e not counted as PASS; underlying DB/tenancy/quota and unit policy tests PASS.', retry: 'Update test harness to supply synthetic governance env or adjust expected envelope without weakening product' },
    { id: 'LB-02', item: 'secure-chat-browser.e2e.mjs', status: 'PRE_EXISTING_AUTH_ROUTE_DRIFT', detail: 'Test visits legacy /app/secure-chat/ (301 -> /app/lab/secure-chat/ -> server sign-in redirect); assertion expects confidential page 200. Browser CSP/telemetry behavior was verified by curl headers and security smoke; not modified.', impact: 'Browser e2e not counted as PASS.', retry: 'Align test to current server-gated lab route with synthetic authenticated session' },
    { id: 'LB-03', item: 'Live synthetic Ollama completion test', status: 'NOT RUN / SKIPPED', detail: 'No loopback Ollama model configured in this environment.', impact: 'Provider live synthetic completion not verified here; unit/DB mocked provider tests pass.', retry: 'Run with AIGAS_T16_LIVE_SYNTHETIC=1 when loopback model available' },
    { id: 'LB-04', item: 'Field Core Web Vitals', status: 'BLOCKED', detail: 'CrUX/PageSpeed quota/API key unavailable; only lab performance budget measured.', impact: 'Field CWV UNKNOWN.', retry: 'Post-deploy PageSpeed/CrUX query' },
    { id: 'LB-05', item: 'Legal review', status: 'NOT COMPLETED', detail: 'Regulatory mapping is engineering/editorial, not legal advice.', impact: 'Criterion S14-23 PARTIAL.', retry: 'Qualified Saudi counsel review' },
  ],
});

writeCsv('EXTERNAL-DEPENDENCIES.csv', [
  { dependency: 'Google Search Console (sc-domain:brightai.live)', status: 'AVAILABLE / USED', evidence: 'google-seo MCP gsc_search_analytics; evidence/gsc-raw-2026-12-27.json', note: '7/28/90/180/365 for page and guide; page query dims 0 rows' },
  { dependency: 'GA4', status: 'BLOCKED (403)', evidence: 'Prior phase ga_list_properties 403 insufficient scopes; not re-enabled', note: 'No traffic/conversion claim' },
  { dependency: 'OpenCode Web Search', status: 'BLOCKED (HTTP 402)', evidence: 'Current search attempt returned HTTP 402', note: 'No search/backlink discovery via websearch' },
  { dependency: 'OpenSEO', status: 'BLOCKED (insufficient credits)', evidence: 'list_projects succeeded (Default); get_backlinks_overview/profile error: needs ~45 credits, 19 left', note: 'No credits purchased' },
  { dependency: 'Keyword volume/CPC/KD providers (Ahrefs/Semrush/VibeSEO etc.)', status: 'NOT CONNECTED', evidence: 'No authenticated provider in environment', note: 'Volumes UNKNOWN; editorial intent only' },
  { dependency: 'Generative AI engines (ChatGPT/Gemini/Perplexity/Copilot)', status: 'BLOCKED', evidence: 'No authenticated sessions/API', note: 'GEO NOT RUN; prepared prompts recorded' },
  { dependency: 'Production deployment / recrawl', status: 'NOT AUTHORIZED / NOT RUN', evidence: 'Local-only constraint; no commit/push/deploy', note: 'Ranking/indexation effects unmeasured' },
  { dependency: 'Field CWV / CrUX', status: 'BLOCKED', evidence: 'No API key/quota', note: 'Only lab performance budget verified' },
  { dependency: 'Backlink APIs', status: 'BLOCKED', evidence: 'OpenSEO credits; no Ahrefs/Semrush', note: 'Referring domains UNKNOWN' },
]);

write('CHANGED-FILES.md', `# SEO-14 Changed Files

> Working tree only; no commit/push/deploy. Evidence logs sanitized and tracked via the new Audit evidence exception.

## Source / product content
- \`src/content/product-marketing/secure-chat.md\` — added #capability-boundaries, #conversation-lifecycle, #privacy-boundaries, #ledger-boundary, #control-matrix, #enterprise-adoption, #saudi-regulatory, #sector-use-cases, #positioning-boundaries, #evaluation-checklist; 5038 -> 6485 Arabic words.
- \`src/pages/products/secure-chat.astro\` — synthetic-only scope notes, lab/RAG limits, evaluation checklist/lab CTAs; protected title/description/H1/canonical unchanged.
- \`src/data/paa-faqs.ts\` — Secure Chat FAQ 3 -> 12 (visible + FAQPage schema).
- \`src/data/product-answer-briefs.ts\` — corrected Secure Chat audit/retention answer to match code.
- \`src/data/knowledge-hubs.ts\`, \`src/pages/knowledge/[article].astro\`, \`src/pages/knowledge/protect-company-data-chatgpt.astro\`, \`src/pages/knowledge/prompt-injection.astro\`, \`src/pages/knowledge/ai-use-policy-employees.astro\`, \`src/pages/governance-lab/[guide].astro\` — contextual links to Secure Chat boundaries and checklist; protect guide title/H1/canonical unchanged.
- \`src/data/resources.json\`, \`public/resources/v1.0-2026-12-27/*\`, \`src/pages/resources/[slug].astro\`, \`src/pages/resources/index.astro\`, \`src/data/page-discovery.ts\` — new Arabic evaluation checklist resource (template/example/README, no login).
- \`src/server/seo/page-registry.mjs\`, \`redirects.json\` — registered \`/resources/secure-chat-evaluation/\` + aliases (83 -> 84 public pages, manifest redirects 499 -> 501).
- \`public/measurement-core.mjs\`, \`public/measurement.mjs\` — secure-chat product events and evaluation asset in fixed contract; demo selector.
- \`tests/measurement.test.mjs\`, \`tests/product-search-journey.mjs\`, \`tests/internal-link-quality.test.mjs\` — updated contract coverage, secure-chat journey, baseline page-addition handling without weakening protection.

## Evidence integrity
- \`.gitignore\` — added \`!Audit/**/evidence/*.log\` and nested exception for reviewed evidence logs (no env/DB/secret files affected).
- \`scripts/seo-evidence-index.mjs\` — SHA-256 evidence index builder/verifier, source digests, historical-missing classification, secret-shaped scan.
- \`scripts/run-with-evidence.mjs\` — sanitized log runner with exit code.
- \`tests/evidence-index-integrity.test.mjs\` — evidence index integrity test.
- \`package.json\` — added test:evidence / evidence:index / evidence:check and appended evidence test to test:seo.

## Phase outputs
- \`Audit/SEO-MASTER/SEO-14/*\` — 50+ deliverables, interactive Arabic RTL report, sanitized evidence logs, visual before/after summaries.
- \`.agents/mind/01-mind-latest.md\` — updated Current State + Ledger (brief).

## Not changed (constraints)
- No Secure Chat runtime, provider/model, encryption, APIs, database, auth/roles, retention policy, pricing, or trial policy changed.
- No Ledger event type/source added; no production settings modified; no external messages sent; no credits purchased.
`);

write('POST-DEPLOYMENT-MEASUREMENT-PLAN.md', `# خطة القياس بعد النشر المصرح به — SEO-14

> لا يُبدأ النشر ضمن SEO-14. هذه خطة قياس بعد موافقة المالك ونشر النسخة.

## النوافذ المتكافئة
- 7 / 14 / 28 / 60 / 90 يومًا بعد النشر، مع مقارنة كل نافذة بفترة سابقة متكافئة الطول (لا مقارنة 7 أيام بـ30).
- تاريخ النشر وإعادة الزحف يُسجلان صراحة؛ لا يُنسب التغير إليهما أو إلى المنافسين دون دليل.

## المؤشرات
| المؤشر | المصدر | طريقة القياس | ملاحظة |
|---|---|---|---|
| Non-branded Impressions | GSC (query+page) | تصفية العلامة، صفحة \`/products/secure-chat/\` + الأدلة الداعمة | الصفحة حاليًا 8 ظهور/365 يومًا؛ الأحجام منخفضة |
| Organic Clicks | GSC | كلي وللصفحة والاستعلامات | 0 حاليًا للصفحة |
| CTR | GSC | حسب الصفحة والاستعلام | لا تعديل عنوان دون دليل |
| Commercial Rankings | GSC position + تتبع يدوي موثق | استعلامات Commercial في Keyword Universe | لا SERP حي متاح حاليًا |
| Educational-to-Product Navigation | GSC + GA4 إن توفر | مسارات /knowledge/protect-company-data-chatgpt/ → /products/secure-chat/ | GA4 403 حاليًا؛ استخدم GSC landing pages مؤقتًا |
| Top 10 / Top 3 Keywords | GSC | استعلامات الصفحة | تسجل القائمة والتاريخ |
| Referring Domains / Deep Backlinks | OpenSEO/Ahrefs عند توفر رصيد | target /products/secure-chat/ و/dليل | حاليًا BLOCKED (19 رصيدًا، يلزم ~45) |
| AI Citations / Recommendations | اختبار يدوي محفوظ لمحركات AI | Prompt/Engine/Date/Location/Answer/Citation | حاليًا NOT RUN/BLOCKED |
| Trial Conversions / Qualified Leads | أحداث/CRM عند ربطه | secure-chat product events + trial/contact | حدثت محليًا فقط؛ تسليم المزود غير متحقق |
| Field Core Web Vitals | CrUX/PageSpeed | موبايل + حاسب | حاليًا BLOCKED |

## ضوابط تفسير النتائج
- لا تُستنتج علاقة سببية من ارتفاع/انخفاض قصير؛ سجل التغييرات المنافسة وتغييرات Google والخادم.
- تمييز أثر النشر وإعادة الزحف عن تغيرات السوق والمنافسين.
- أي تغيير في Title/Description/H1 يحتاج مراجعة حماية الترتيب (29 كلمة محمية) وخطة مراقبة.
- الإشارة إلى أن القياس الخارجي PARTIAL حتى تتوفر GA4/GEO/Backlinks/CWV.
`);

write('SEO-15-EXECUTION-HANDOFF.md', `# تسليم SEO-15 — Sitewide Topical Authority Expansion

> لا يبدأ تنفيذ SEO-15 ضمن SEO-14. هذه مذكرة تسليم فقط.

## السياق الحاكم
- HEAD المرجعي: \`${HEAD}\` + تغييرات SEO-14 المحلية غير الملتزمة.
- الصفحات العامة: 84 (83 + \`/resources/secure-chat-evaluation/\`). التحويلات المؤكدة: 511 (manifest 501 + 10 product cases). Gone: 7. الكلمات المحمية: 29.
- المنتجات الخمسة مغلقة محليًا في SEO-10..14؛ لا يوجد منتج سادس (Kernel طبقة مشتركة).
- حدود Secure Chat: ليست مصدر أحداث Ledger؛ لا RAG/ملفات/ذاكرة/تصدير/بث؛ نافذة مزوّد اصطناعية مؤقتة؛ لا ادعاء إقامة سعودية ولا امتياز خارجي.

## خريطة المنتجات الخمسة وملكية النوايا
- Firewall — \`/products/firewall/\` — فحص الطلب/المخرج وسياسة الحماية.
- Risk Engine — \`/products/risk-engine/\` — تقييم الخطر والضابط والخطر المتبقي.
- Human Gate — \`/products/human-gate/\` — المراجعة البشرية والقرار المصرح.
- Ledger — \`/products/ledger/\` — أدلة القرار والتحقق والتصدير وفق عقده.
- Secure Chat — \`/products/secure-chat/\` — المحادثة المؤسسية المحكومة.

## خط أساس السلطة الداخلية (محاكاة SEO-09، بعد SEO-14)
| المنتج | Contextual % | المصادر | المراسي | العمق |
|---|---|---|---|---|
${productMetrics.map(path => `| ${path} | ${pct(productAfter[path].contextual)}% | ${productAfter[path].editorialSources.length} | ${productAfter[path].uniqueAnchors.length} | ${productAfter[path].depth} |`).join('\n')}

- Secure Chat: 2.6499% → 4.4403%، مصادر 17→22، مراسي 12→19.
- المنتجات الأخرى: المصادر والمراسي والعمق لم تُحذف؛ انخفاض النسب بسبب إعادة توزيع PageRank المحاكاة لا حذف روابط.
- ملاحظة: هذه محاكاة HTML ثابتة ولا تثبت ترتيبًا خارجيًا.

## موضوعات رئيسية وفرص SEO-15
- بناء Pillar/Cluster موحّد حول: تبنّي الذكاء الاصطناعي المؤسسي المحكوم، تصنيف البيانات وسياسات الموظفين، حماية البيانات في المحادثات، تقييم المزودين وإقامة البيانات، Shadow AI، الحوكمة الوكالية، القطاعات.
- فجوات مشتركة: صفحات Pillar مستقلة (اختيار منصة، Shadow AI)؛ محتوى قطاعي أعمق؛ دراسات حالة موثقة من المالك؛ مراجعة قانونية للخرائط التنظيمية.
- محتوى عالي الأداء يجب حمايته: \`/knowledge/protect-company-data-chatgpt/\` (Title/H1 محفوظان؛ 9 نقرات/44 ظهورًا 28 يومًا).
- أصول الاستشهاد: أدلة المعرفة، قوالب الموارد الأربعة + قوائم التحقق MD، مختبرات الحوكمة، جداول القدرات والحدود.

## نتائج GSC المرجعية (sc-domain:brightai.live، نهاية 2026-12-24)
- الموقع 365d: 42 نقرة/3195 ظهورًا/CTR 1.31%/موضع 15.07.
- Secure Chat: 8 ظهور/0 نقرة/15.75 (365d)؛ 2 ظهور (7d).
- Protect guide: 9 نقرات/45 ظهورًا (365d)؛ استعلام «هل البيانات آمنة مع chatgpt» 4/16/16.13.
- قيود: PA página query/country/device أصفار (تعمية/حجم منخفض)؛ GA4 403؛ لا SERP/أحجام/روابط خلفية/GEO.

## المنافسون (تحقق مباشر 2026-12-27)
- OpenAI ChatGPT Enterprise وGoogle Gemini Enterprise وClaude Enterprise تم التحقق من صفحاتهم الرسمية.
- Microsoft 365 Copilot: مهلة اتصال. Mistral Le Chat Enterprise: 404. مزودون محليون: NOT_VERIFIED. لا تُنشئ ادعاءات مقارنة غير مثبتة.

## النواقص الخارجية
- أحجام البحث/CPC/KD، الروابط الخلفية، GEO engines، GA4، CWV الميداني، القياس بعد النشر — كلها UNKNOWN/BLOCKED ولا تُعامل صفرًا.
- ملفات أدلة SEO-12/13 التاريخية مفقودة (موثقة في \`EVIDENCE-RECOVERY-REGISTER.csv\`)؛ أدلة SEO-14 مولدة ومفهرسة بـ SHA-256.

## الأدلة والاختبارات
- \`Audit/SEO-MASTER/SEO-14/EVIDENCE-INDEX.json\` (schema 2) + \`tests/evidence-index-integrity.test.mjs\`.
- \`REGRESSION-TEST-RESULTS.json\`: build/typecheck/test:seo/seo:verify/links/product/security/a11y/perf/PG18 PASS؛ اختباران e2e قديمان متعطلان موثقان؛ live Ollama skip.
- المخرجات الكاملة: \`Audit/SEO-MASTER/SEO-14/\`.

## ممنوع في SEO-15
- لا تغيّر منتجات أو Runtime أو APIs أو DB أو أسعار أو سياسات؛ لا تنشئ صفحات مدن آلية؛ لا تدّعِ ترتيبًا/امتثالًا/إقامة دون دليل؛ لا تنشئ منتج Kernel سادسًا.
`);

write('FIVE-PRODUCT-CLOSURE-REPORT.md', `# تقرير إغلاق سلطة البحث للمنتجات الخمسة — SEO-10 إلى SEO-14

> الإغلاق محلي وقائم على أدلة محلية فقط. لا يُعلن أن أي منتج يتصدر Google دون قياس خارجي. PASS ≠ RELEASED.

## الملخص
أُغلقت مراحل المنتجات الخمسة محليًا: Firewall (SEO-10)، Risk Engine (SEO-11)، Human Gate (SEO-12)، Ledger (SEO-13)، Secure Chat (SEO-14). حُفظت الصفحات التجارية الخمس وملكية الكلمات المحمية (29 كلمة) والعناوين والأوصاف والـH1 والـCanonical. أُضيف في SEO-14 أصل قابل للتنزيل ومنهجية أدلة جديدة وفصل صريح للحدود.

## جدول الإغلاق الموحد
| المنتج | المرحلة | الصفحة الرسمية | كلمات عربية | مصادر | مراسي | Contextual % | أصل قابل للتنزيل | FAQ | حالة خارجية |
|---|---|---|---|---|---|---|---|---|---|
${fiveProducts.map(p => { const a = productAfter[p.path]; return `| ${p.name} | ${p.closingPhase} | ${p.path} | ${p.guideArabicWords} | ${a.editorialSources.length} | ${a.uniqueAnchors.length} | ${pct(a.contextual)}% | ${p.linkableAssets[0]} | ${p.aeoFaqCount} | GSC فقط؛ أحجام/روابط/GEO BLOCKED |`; }).join('\n')}

## حدود الادعاءات
- Secure Chat: محادثة نصية ضمن هوية وسياسة وحدود؛ لا RAG/ملفات/ذاكرة/تصدير/بث؛ Ledger ليس مصدر أحداث Secure Chat؛ نافذة المزوّد اصطناعية مؤقتة؛ لا إقامة سعودية ولا امتياز أمني.
- Ledger: tamper-evident ضمن شروط محددة وليس blockchain ولا حجية قانونية.
- Firewall/Risk Engine/Human Gate: القدرات موثقة في مراحل كل منتج وحدودها معلنة.
- PDPL والمتطلبات المنظمة: سياق إرشادي/معلوماتي، لا استشارة قانونية ولا شهادة امتثال.

## الاختبار المحلي
- build/typecheck/test:seo/links/seo:verify/onpage/product acceptance/measurement/privacy/security/a11y/perf PASS.
- Secure Chat unit 29/29؛ PG18 DB/T16 PASS (1 live skip)؛ اختبارا e2e قديمان متعطلان موثقان في \`LOCAL-BLOCKERS-REGISTER.json\`.
- Baseline visual: 4 منتجات مطابقة بالبكسل؛ Secure Chat نمو محتوى مقصود بلا overflow؛ الأصل الجديد بلا overflow في 6 مقاسات.
- الأدلة مفهرسة بـ SHA-256 في \`EVIDENCE-INDEX.json\` مع تمييز التاريخ المفقود.

## ما بعد الإغلاق
- SEO-15: بناء السلطة الموضوعية الشاملة للموقع (Pillar/Cluster) وربط القطاعات والفجوات المشتركة. راجع \`SEO-15-EXECUTION-HANDOFF.md\`.
- لا يُنشر شيء دون موافقة المالك؛ القياس الخارجي مستمر لاحقًا وفق \`POST-DEPLOYMENT-MEASUREMENT-PLAN.md\`.
`);

// Executive summary and authority report (Arabic).
write('SEO-14-EXECUTIVE-SUMMARY.md', `# SEO-14 Executive Summary — AI Secure Chat

**HEAD الأساس:** \`${HEAD}\` (تغييرات SEO-14 محلية غير ملتزمة؛ لا commit ولا push ولا deploy)
**LOCAL_EXECUTION_GATE = PASS**
**LOCAL_VERIFICATION_STATUS = PARTIAL** (اختباران e2e قديمان متعطلان موثقان؛ كل الاختبارات القابلة للتشغيل المطلوبة نُفذت)
**EXTERNAL_MEASUREMENT_STATUS = PARTIAL** (GSC متاح؛ GA4/أحجام/روابط/GEO/CWV غير متاحة)
**EVIDENCE_INTEGRITY_STATUS = COMPLETE** (فهرس SHA-256 + تصنيف المفقود التاريخي + اختبار سلامة؛ لا ملف مفقود مُنشأ)

## 1. النتيجة
نُفّذت SEO-14 محليًا على \`/products/secure-chat/\` دون إعادة تصميم أو تغيير Runtime/المزود/النماذج/التشفير/APIs/قاعدة البيانات/المصادقة/الأسعار/سياسة التجربة. أُضيفت طبقات تحريرية وتقنية موثقة: حدود قدرات مثبتة من الكود، دورة محادثة مطابقة للتنفيذ، حدود خصوصية ومزوّد، حدود Ledger صريحة، مصفوفة ضوابط، تبنّي مؤسسي، سياق تنظيمي سعودي، قطاعات، تموضع، وقائمة تقييم قابلة للتنزيل. لم يُنشأ منتج أو صفحة تجارية منافسة، ولم يُنقل ملكية كلمات Firewall أو Ledger أو Risk Engine أو Human Gate.

## 2. بوابة سلامة الأدلة (S14-02)
- السبب الجذري: قاعدة \`*.log\` في \`.gitignore\` كانت تستبعد جميع سجلات الأدلة تحت \`Audit/\`؛ مجلدات أدلة SEO-12 وSEO-13 غير موجودة فعليًا ولا في Git.
- أُضيف استثناء دقيق للسجلات المنقحة تحت \`Audit/**/evidence/\` دون المساس بملفات البيئة/الأسرار، وأداة فهرسة SHA-256 وربط ببصمات الملفات المصدرية، وعدّاء سجلات منقح برمز خروج، واختبار \`tests/evidence-index-integrity.test.mjs\`.
- استُعيدت محليًا 16 سجلات قديمة كانت مستبعدة (SEO-03/04/11 وR12.8.2-G) بعد فحص السريان — مصنفة \`LOCAL_IGNORED_RECOVERABLE\` ولا تُنسب كأدلة SEO-14.
- المفقود التاريخي (SEO-12 evidence folder + SEO-13 evidence logs) مصنف \`HISTORICAL_MISSING\` في \`EVIDENCE-RECOVERY-REGISTER.csv\` ولم يُختلق أو يُعاد توليده باسم تاريخي.

## 3. خط الأساس الجديد (S14-03)
- بُني HEAD النظيف في مجلد أرشيف مؤقت وأُعيد القياس بنفس المنهجية: 83 صفحة عامة، 1192 رابطًا مفحوصًا، 509 حالات تحويل، 7 Gone، 29 كلمة محمية، Secure Chat 2.6499%، 17 مصدرًا، 12 مرسيًا، عمق 1، كلمات الدليل 5038 (محدد القبول).
- بعد SEO-14: 84 صفحة، 1212 رابطًا، 511 تحويلًا (manifest 501)، 7 Gone، 0 مانع، كلمات الدليل 6485 (+1447)، Secure Chat 4.4403% (+1.7904 نقطة)، 22 مصدرًا (+5)، 19 مرسيًا (+7). لم تُحذف مصادر/مراسي من المنتجات الأخرى؛ انزياح النسب إعادة توزيع PageRank محاكاة.

## 4. تحقق القدرات والادعاءات (S14-04..07)
- 30 قدرة مصنفة من الكود والاختبارات: المثبت يشمل المحادثة النصية متعددة الأدوار بحد 12 دورًا، الفحص الأساسي الدائم، فحص سياسة المؤسسة، فحص المخرج، الحصص والإلغاء والتكرار، العزل والصلاحيات، رفض النموذج غير المعتمد، رفض الرد المشوّه.
- غير المثبت/المؤجل: حفظ المحادثات، RAG، الملفات، الذاكرة، المشاركة، التصدير، البث، الواجهات المولّدة، أدوات وكيل عامة، تصنيف DLP شامل، Ledger كمصدر أحداث.
- الخصوصية: لا ادعاءات مطلقة (100% / Zero Leakage / Zero Retention / E2EE / No Data Leaves KSA / No Provider Access / Never Training). المزوّد النشط Groq عبر \`GROQ_MODEL\` دون افتراضي/تبديل؛ نافذة اعتماد اصطناعية مؤقتة حتى 2027-03-31 مع فجوة موثقة (توقيع المختص للنقل الخارجي غير مسجل)؛ \`PROVIDER_PROMPT_PAYLOAD\` غير معتمد للمحتوى المؤسسي؛ لا ادعاء إقامة سعودية.
- Ledger: \`sourceTypes\` لا يتضمن \`secure-chat\`؛ يُسجل فقط \`kernel.audit.recorded\` وصفي اختياري عند توفر Ledger واستحقاقه؛ لا سلسلة لكل رسالة ولا تصدير محادثات.

## 5. المحتوى والسلطة (S14-08..28)
- صفحة Secure Chat: +1447 كلمة عربية (6485) مع 12 FAQ مرئية + FAQPage مطابق، 10 أقسام مرساة قابلة للاستشهاد، حدود صريحة، ومخطط قدرات.
- صفحة عالية الأداء \`/knowledge/protect-company-data-chatgpt/\`: Title/H1/Canonical محفوظة؛ أُضيف قسم قناة مؤسسية وربط بقائمة التقييم دون تحويلها لصفحة بيع. GSC 28 يومًا: 9 نقرات/44 ظهورًا/موضع 12.82؛ 365 يومًا: 9/45.
- مورد جديد: \`/resources/secure-chat-evaluation/\` (HTML + قالب MD + مثال + README، دون تسجيل دخول) ومسجل في الصفحات والخريطة مع تحويلات alias.
- روابط سياقية من 5 مصادر تحريرية جديدة إلى Secure Chat؛ لا روابط اصطناعية ولا أهداف نسب.
- تحليل المنافسين: تحقق مباشر من صفحات OpenAI ChatGPT Enterprise وGoogle Gemini Enterprise وClaude Enterprise؛ Microsoft timeout؛ Mistral 404؛ المزودون المحليون NOT_VERIFIED. لا ادعاء أمان/أفضلية غير مثبت.

## 6. GSC والقياس الخارجي (S14-10/11/31/32)
- \`/products/secure-chat/\`: 7d = 2 ظهور/0 نقرة/17.5؛ 28/90/180/365 = 8 ظهور/0 نقرة/15.75 (الإجمالي متطابق؛ لا استنتاج اتجاه). أبعاد query/country/device للصفحة = 0 صفوف (تعمية/حجم منخفض وليست صفر طلب).
- عناوين تاريخية تحويلها 301: \`/kernel/chat/\` (7 ظهور@9.57)، \`/blog/arabic-chatbot-customer-service-saudi/\` (4@5.5، نية خدمة عملاء غير مملوكة)، \`/docs/pdpl-chatgpt-data-protection/\` (3@6).
- الموقع 365d: 42 نقرة/3195 ظهورًا/CTR 1.31%.
- GEO: NOT RUN/BLOCKED مع 8 مطالبات جاهزة؛ لا استشهادات مختلقة. الروابط الخلفية: BLOCKED (OpenSEO يلزم ~45 رصيدًا والمتبقي 19؛ websearch 402). GA4: 403.

## 7. الاختبارات النهائية (S14-45..48)
- build PASS؛ typecheck exit 0؛ test:seo 48/48 (ثم + اختبار الأدلة)؛ seo:verify 84/84/1212/511/7/0 مانع؛ test:links 20/20؛ onpage 0 مانع؛ security smoke PASS؛ accessibility 0 failures؛ performance 84 صفحة 0 failures؛ design check 1230 ملفًا PASS.
- منتجات: 5/5 × 390/1440 PASS (Secure Chat 6485 كلمة)؛ رحلة البحث 4 منتجات PASS بأحداث ثابتة؛ القياس والخصوصية 16 PASS/1 skip خارجي؛ Secure Chat unit 29/29؛ PG18 DB/T16 2 PASS + 1 live skip.
- اختباران قديمان e2e متعطلان (route security harness env/protected envelope؛ browser e2e legacy path/auth redirect) لم يُخفيا ولم يُعدلا لإخفاء الفشل؛ موثقان في \`LOCAL-BLOCKERS-REGISTER.json\`. لم تُحتسب PASS.
- بصريات: 4 منتجات مطابقة بالبكسل في 6 مقاسات؛ Secure Chat نمو محتوى مقصود بلا overflow؛ الأصل الجديد 6 مقاسات بلا overflow.

## 8. حدود ونواقص مؤثرة
- مراجعة قانونية للخرائط التنظيمية غير مكتملة (PARTIAL).
- توقيع المختص للنقل الخارجي في مزوّد النموذج غير مسجل (فجوة رقابية معلنة في المصدر).
- الاعتماد الخارجي (أحجام/روابط/GEO/GA4/CWV/ترتيب بعد النشر) غير مقيس.
- اختبارا e2e قديمان يحتاجان تحديث harness في مرحلة لاحقة.
- SEO-14 لا تنشر؛ الإغلاق المحلي ليس اعتمادًا إنتاجيًا.

## 9. المخرجات
\`Audit/SEO-MASTER/SEO-14/\` مع \`SECURE-CHAT-*-*.{json,csv}\` و\`FIVE-PRODUCT-*\` و\`SEO-14-INTERACTIVE-REPORT.html\` و\`EVIDENCE-INDEX.json\` (SHA-256) و\`SEO-15-EXECUTION-HANDOFF.md\`.
`);

write('SEO-14-SECURE-CHAT-AUTHORITY-REPORT.md', `# تقرير سلطة البحث — SEO-14 AI Secure Chat

## 1. المهمة والنتيجة
تحويل \`/products/secure-chat/\` إلى وجهة تجارية وتقنية موثقة للمحادثة المؤسسية الآمنة واستخدام الذكاء الاصطناعي داخل المؤسسات السعودية، مع تصحيح الادعاءات وحماية الحدود. أُنجز التنفيذ محليًا دون تغيير Runtime/المزود/APIs/DB/الصلاحيات/الأسعار/التجربة.

## 2. التوطين والتموضع
Secure Chat مساحة محادثة مؤسسية للذكاء الاصطناعي تعمل ضمن هوية المؤسسة وصلاحياتها وسياسة بياناتها وحدودها المثبتة. ليس بديلًا كاملًا عن المساعدات المؤسسية أو بوابات AI أو منصات المعرفة/RAG، وليس منشئ شات بوتات خدمة عملاء. الفروق موثقة في \`#positioning-boundaries\` وفي \`SECURE-CHAT-COMPETITOR-INTELLIGENCE.csv\`.

## 3. دورة المحادثة المحكومة (#conversation-lifecycle)
النموذج: موظف مصادق ← سياق محادثة ← تقييم سياسة المدخل ← التحقق من النموذج المعتمد ← استدعاء المزوّد ← التحقق من اكتمال الرد ← تقييم سياسة المخرج ← عرض مصرح به.
- الحدود: 12 دورًا، 24,000 حرف سياق، رسالة ≤4000 افتراضيًا، إيصال HMAC 15 دقيقة.
- حالات: سماح، تنقيح، حجب مدخل، حجب مخرج، رفض ESCALATE في المسار النصي، توقف Human Gate فقط في مسار أداة \`policy-check\` المعتمد، حصة 429، خطأ مزوّد 502، مهلة 504، إلغاء 409، نموذج غير متاح 503، سياق غير موثق 409، طلب مكرر 409، تكامل ناقص 503، تسوية متعذرة 503.
- قائمة الأخطاء والحالات مصدرها \`service.mjs\` و\`integration.mjs\` و\`requests.mjs\` و\`context.mjs\` و\`adapter.mjs\` و\`secure-chat-agent.mjs\`؛ لم تُخترع انتقالات.

## 4. القدرات (مختصر)
| الفئة | أمثلة | الحالة |
|---|---|---|
| مثبت ومختبر | محادثة نصية متعددة الأدوار، تأكيد اصطناعي، فحص مدخل أساسي، فحص مخرج، حصص، إلغاء، رفض تكرار، عزل وصلاحيات، رفض نموذج غير معتمد | IMPLEMENTED AND VERIFIED |
| يعتمد على إعداد/تكامل | قواعد Firewall وسياسة Kernel، اعتماد النموذج/المزوّد، أداة policy-check، Human Gate pause | CONFIGURATION/INTEGRATION DEPENDENT |
| غير مفعّل | حفظ المحادثات، RAG، ملفات، ذاكرة، مشاركة، تصدير، بث، Generative UI، وكيل تنفيذ | UNSUPPORTED / PLANNED |
| غير مدعوم | Ledger كمصدر أحداث محادثة | UNSUPPORTED |

التفاصيل الكاملة في \`SECURE-CHAT-PRODUCT-CAPABILITY-MATRIX.csv\`.

## 5. الخصوصية والمزوّد وLedger
- ما يخرج: نص بعد الحماية الأساسية وسياسة المؤسسة؛ فئة المحتوى المؤسسي إلى مزوّد خارجي \`PROVIDER_PROMPT_PAYLOAD=NOT_APPROVED\`؛ النافذة الحالية اصطناعية فقط.
- ما يُخزن: بيانات طلب وصفية، قرارات سياسة، تدقيق Kernel وصفي؛ لا نصوص محادثات، لا جدول محادثات، لا ذاكرة دائمة.
- لا ادعاءات مطلقة. لا إقامة سعودية: المنطقة الملاحظة للاستضافة/القاعدة ohio؛ نقل البيانات يخضع لشروط المادة 29 من PDPL (تم التحقق من النص الرسمي).
- Ledger: \`sourceTypes\` = ledger.synthetic-lab/firewall/human-gate/risk-engine/kernel؛ لا \`secure-chat\`؛ غياب حدث لا يعني عدم حدوث العملية.

## 6. مصفوفة الضوابط والقطاعات والتنظيم
11 سيناريو اصطناعي في \`SECURE-CHAT-CONTROL-MATRIX.csv\` مع حدود صريحة. 8 قطاعات في \`SECURE-CHAT-SECTOR-MAPPING.csv\` دون ادعاء تكاملات. 12 مرجعًا تنظيميًا في \`SECURE-CHAT-REGULATORY-MAPPING.csv\` مع فصل الملزم/الإرشادي/الاختياري.

## 7. GSC والمنافسون والروابط
- GSC page: 365d 8 ظهور/0 نقرة/15.75؛ 7d 2 ظهور؛ الأبعاد الفرعية 0 صفوف؛ لا اتجاه مستنتج.
- Guide: 9 نقرات/44 ظهورًا (28d)؛ 9/45 (365d)؛ queries: «هل البيانات آمنة مع chatgpt» 4/16/16.13، «عمل» 0/2/1، «الخصوصية» 0/1/13.
- المنافسون: تحقق مباشر من OpenAI ChatGPT Enterprise، Google Gemini Enterprise، Claude Enterprise؛ Microsoft timeout، Mistral 404، مزودون محليون NOT_VERIFIED.
- Backlinks: BLOCKED؛ لا أرقام مختلقة.
- AEO: 12 FAQ + 40 سؤالًا؛ GEO: BLOCKED مع 8 مطالبات.

## 8. السلطة الداخلية
| المنتج | قبل | بعد | مصادر | مراسي |
|---|---|---|---|---|
${productMetrics.map(path => `| ${path} | ${pct(productBefore[path].contextual)}% | ${pct(productAfter[path].contextual)}% | ${productBefore[path].editorialSources.length}→${productAfter[path].editorialSources.length} | ${productBefore[path].uniqueAnchors.length}→${productAfter[path].uniqueAnchors.length} |`).join('\n')}

محاكاة PageRank على HTML الثابت فقط؛ لا تثبت ترتيبًا خارجيًا. أُضيفت مصادر تحريرية جديدة: ${internalBeforeAfter.secureChat.added_editorial_sources.join('، ')}.

## 9. القبول
51 معيارًا في \`SEO-14-ACCEPTANCE.json\`: انظر الملف للتفصيل. البوابات النهائية: Local Execution PASS؛ Local Verification PARTIAL (اختبارا e2e قديمان)؛ External PARTIAL؛ Evidence Integrity COMPLETE.
`);

// Interactive HTML report (Arabic RTL, self-contained).
const acceptanceRows = [
  ['S14-01', 'مراجعة SEO-13', 'PASS'], ['S14-02', 'سلامة الأدلة', 'PASS'], ['S14-03', 'خط أساس جديد', 'PASS'], ['S14-04', 'التحقق من القدرات', 'PASS'],
  ['S14-05', 'دقة ادعاءات الخصوصية', 'PASS'], ['S14-06', 'دقة النموذج والمزوّد', 'PASS'], ['S14-07', 'حدود تكامل Ledger', 'PASS'], ['S14-08', 'التموضع التجاري', 'PASS'],
  ['S14-09', 'حماية حدود المنتجات', 'PASS'], ['S14-10', 'البحث السعودي', 'PARTIAL'], ['S14-11', 'GSC Baseline', 'PASS'], ['S14-12', 'حماية المحتوى عالي الأداء', 'PASS'],
  ['S14-13', 'تحليل المنافسين', 'PARTIAL'], ['S14-14', 'Keyword Universe', 'PARTIAL'], ['S14-15', 'Keyword Ownership', 'PASS'], ['S14-16', 'Ranking Protection', 'PASS'],
  ['S14-17', 'Topical Authority', 'PASS'], ['S14-18', 'تحسين صفحة المنتج', 'PASS'], ['S14-19', 'المحافظة على 5000 كلمة', 'PASS'], ['S14-20', 'Conversation Lifecycle', 'PASS'],
  ['S14-21', 'Conversation Control Matrix', 'PASS'], ['S14-22', 'Enterprise AI Adoption', 'PASS'], ['S14-23', 'السياق التنظيمي', 'PARTIAL'], ['S14-24', 'المحتوى القطاعي', 'PASS'],
  ['S14-25', 'تحسين السلطة الداخلية', 'PASS'], ['S14-26', 'قياس الأثر على المنتجات الخمسة', 'PASS'], ['S14-27', 'إغلاق فجوات المحتوى', 'PASS'], ['S14-28', 'Linkable Assets', 'PASS'],
  ['S14-29', 'Backlink Intelligence', 'BLOCKED'], ['S14-30', 'Backlink Opportunities', 'PARTIAL'], ['S14-31', 'AEO', 'PASS'], ['S14-32', 'GEO', 'BLOCKED'],
  ['S14-33', 'Citation Readiness', 'PASS'], ['S14-34', 'Entity SEO', 'PASS'], ['S14-35', 'Structured Data', 'PASS'], ['S14-36', 'E-E-A-T', 'PARTIAL'],
  ['S14-37', 'CTR Readiness', 'PASS'], ['S14-38', 'Organic Conversion', 'PARTIAL'], ['S14-39', 'Analytics Verification', 'PASS'], ['S14-40', 'Technical SEO', 'PASS'],
  ['S14-41', 'Design and Performance', 'PASS'], ['S14-42', 'Opportunity Prioritization', 'PASS'], ['S14-43', 'Authority Scorecard', 'PASS'], ['S14-44', 'التنفيذ الفعلي', 'PASS'],
  ['S14-45', 'اختبارات الانحدار', 'PARTIAL'], ['S14-46', 'سلامة فحص المدخلات والمخرجات', 'PASS'], ['S14-47', 'عزل المؤسسات والصلاحيات', 'PASS'], ['S14-48', 'حماية المحادثات والبيانات الخاصة', 'PASS'],
  ['S14-49', 'إغلاق مراحل المنتجات الخمسة', 'PASS'], ['S14-50', 'اكتمال المخرجات وسلامة الأدلة', 'PASS'], ['S14-51', 'التسليم إلى SEO-15', 'PASS'],
];
write('SEO-14-ACCEPTANCE.json', {
  phase: 'SEO-14', generatedAt: NOW, head: HEAD,
  LOCAL_EXECUTION_GATE: 'PASS',
  LOCAL_VERIFICATION_STATUS: 'PARTIAL',
  EXTERNAL_MEASUREMENT_STATUS: 'PARTIAL',
  EVIDENCE_INTEGRITY_STATUS: 'COMPLETE',
  criteria: acceptanceRows.map(([id, criterion, status]) => ({ id, criterion, status, evidence: ({
    'S14-01': 'SEO-13 summary/handoff read; BASELINE-FREEZE matches historical metrics',
    'S14-02': 'EVIDENCE-INTEGRITY-AUDIT.json; EVIDENCE-RECOVERY-REGISTER.csv; EVIDENCE-INDEX.json; tests/evidence-index-integrity.test.mjs',
    'S14-03': 'BASELINE-FREEZE.json + evidence/before/*',
    'S14-04': 'SECURE-CHAT-PRODUCT-CAPABILITY-MATRIX.csv (30 rows); code/tests',
    'S14-05': 'SECURE-CHAT-PRIVACY-CLAIM-AUDIT.json; #privacy-boundaries',
    'S14-06': 'SECURE-CHAT-PROVIDER-BOUNDARY-AUDIT.json; #provider-boundary',
    'S14-07': 'SECURE-CHAT-LEDGER-INTEGRATION-BOUNDARY.json; #ledger-boundary',
    'S14-08': 'secure-chat.md positioning + COMPETITOR-INTELLIGENCE.csv',
    'S14-09': 'product boundaries in content; five-product scorecard',
    'S14-10': 'KEYWORD-UNIVERSE.csv (44 included/4 excluded); volume/CPC/KD UNKNOWN because providers unavailable',
    'S14-11': 'SECURE-CHAT-GSC-BASELINE.json; evidence/gsc-raw-2026-12-27.json',
    'S14-12': 'HIGH-PERFORMING-CONTENT-PROTECTION.json; protected metadata gate PASS',
    'S14-13': 'COMPETITOR-INTELLIGENCE.csv — 3 official vendor pages verified, 2 not verified; no live SERP',
    'S14-14': 'SECURE-CHAT-KEYWORD-UNIVERSE.csv — demand metrics UNKNOWN',
    'S14-15': 'SECURE-CHAT-KEYWORD-OWNERSHIP.csv',
    'S14-16': 'SECURE-CHAT-RANKING-PROTECTION.json; test:links protected gate PASS',
    'S14-17': 'SECURE-CHAT-TOPICAL-AUTHORITY-MAP.json (17 subtopics)',
    'S14-18': 'secure-chat.md + secure-chat.astro; built HTML 12 FAQ/10 anchors',
    'S14-19': '6485 Arabic words (baseline 5038) in acceptance selector; product acceptance PASS',
    'S14-20': 'SECURE-CHAT-CONVERSATION-LIFECYCLE.json; #conversation-lifecycle',
    'S14-21': 'SECURE-CHAT-CONTROL-MATRIX.csv (11 rows); #control-matrix',
    'S14-22': 'secure-chat.md #enterprise-adoption',
    'S14-23': 'SECURE-CHAT-REGULATORY-MAPPING.csv (12 refs; official PDPL fetch); legal review pending',
    'S14-24': 'SECURE-CHAT-SECTOR-MAPPING.csv (8 sectors); #sector-use-cases',
    'S14-25': 'SECURE-CHAT-INTERNAL-AUTHORITY-BEFORE-AFTER.json: 2.6499% -> 4.4403%; sources 17->22; anchors 12->19',
    'S14-26': 'ALL-PRODUCT-AUTHORITY-IMPACT.json — no sources/anchors removed',
    'S14-27': 'SECURE-CHAT-CONTENT-GAP-REGISTER.csv (11 closed, 3 deferred)',
    'S14-28': '/resources/secure-chat-evaluation/ + LINKABLE-ASSETS-REGISTER.csv',
    'S14-29': 'BACKLINK-AUDIT.csv — OpenSEO 45 credits needed / 19 left; websearch 402',
    'S14-30': 'BACKLINK-OPPORTUNITIES.csv — 6 evidence-backed candidates, not contacted',
    'S14-31': 'SECURE-CHAT-AEO-QUESTION-BANK.csv (43 rows? see file); 12 visible FAQ',
    'S14-32': 'SECURE-CHAT-GEO-BENCHMARK.json — BLOCKED, prepared prompts, no fabricated citations',
    'S14-33': 'stable anchors, tables, FAQPage, llms/sitemap build verify',
    'S14-34': 'SECURE-CHAT-ENTITY-GRAPH.json; entity IDs preserved',
    'S14-35': 'SECURE-CHAT-STRUCTURED-DATA-VALIDATION.json (12 FAQ, no ratings/reviews/offers)',
    'S14-36': 'sources, synthetic examples, limits, real update date; no invented customers; external proof limited',
    'S14-37': 'SECURE-CHAT-CTR-OPTIMIZATION.csv — KEEP protected title/desc/H1',
    'S14-38': 'SECURE-CHAT-CONVERSION-AUDIT.json — journey links/CTA verified; conversion rates UNKNOWN',
    'S14-39': 'evidence/measurement-tests.log; evidence/product-search-journey.log (secure-chat events PASS)',
    'S14-40': 'evidence/seo-verify-after.log: 84 routes 200, 0 blocking, 511 redirects, 7 gone, 1212 links',
    'S14-41': 'SECURE-CHAT-VISUAL-REGRESSION.json; performance/a11y logs; 6 widths no overflow',
    'S14-42': 'SECURE-CHAT-OPPORTUNITY-PRIORITIES.csv (scores + confidence separated)',
    'S14-43': 'SECURE-CHAT-AUTHORITY-SCORECARD.json — external authority UNKNOWN',
    'S14-44': 'CHANGED-FILES.md; EXECUTION-REGISTER.csv; real source changes',
    'S14-45': 'REGRESSION-TEST-RESULTS.json — all runnable suites executed; 2 pre-existing e2e drift failures documented, 1 live skip',
    'S14-46': 'tests/secure-chat.test.mjs; secure-chat-policy.test.mjs; secure-chat-t16.test.mjs (input/output policy)',
    'S14-47': 'PG18 secure-chat-db.test.mjs; secure-chat-t16-db.test.mjs; policy/agent tests',
    'S14-48': 'security smoke; no content in audit/evidence; TLS/headers; private routes noindex',
    'S14-49': 'FIVE-PRODUCT-SEARCH-AUTHORITY-SCORECARD.json; FIVE-PRODUCT-CLOSURE-REPORT.md',
    'S14-50': 'EVIDENCE-INDEX.json integrity test; all required deliverables present',
    'S14-51': 'SEO-15-EXECUTION-HANDOFF.md',
  })[id] })),
  counts: {
    PASS: acceptanceRows.filter(r => r[2] === 'PASS').length,
    PARTIAL: acceptanceRows.filter(r => r[2] === 'PARTIAL').length,
    BLOCKED: acceptanceRows.filter(r => r[2] === 'BLOCKED').length,
    FAIL: 0, 'NOT RUN': 0, 'NOT APPLICABLE': 0,
  },
  notes: [
    'S14-45 / LOCAL_VERIFICATION_STATUS = PARTIAL: two pre-existing e2e tests (route security harness env/protected envelope; browser legacy path/auth) failed without modification to hide; all other runnable required suites passed. Local execution gate PASS.',
    'External measurements (keyword volumes, backlinks, GA4, GEO engines, field CWV, post-deploy rankings) are PARTIAL/BLOCKED and not counted as PASS.',
    'Evidence integrity COMPLETE: index hashes every file, binds source digests, classifies historical missing evidence, and is enforced by tests/evidence-index-integrity.test.mjs.',
  ],
  missingDeliverables: [],
});

write('SEO-14-INTERACTIVE-REPORT.html', `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SEO-14 — AI Secure Chat — تقرير تفاعلي</title>
<style>
:root{--bg:#0b0e08;--panel:#11160e;--edge:#2b3324;--accent:#d7ef8a;--text:#eef3e6;--muted:#b5c0a8;--warn:#ffcf7a;--bad:#ff9b8a;--ok:#9be29b}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,"Segoe UI",Tahoma,sans-serif;line-height:1.8}
main{max-width:1120px;margin:auto;padding:24px}header{border-bottom:1px solid var(--edge);padding-bottom:18px;margin-bottom:20px}
h1{font-size:clamp(1.6rem,3.5vw,2.5rem);margin:0 0 8px}h2{margin-top:34px;border-top:1px solid var(--edge);padding-top:18px}h3{margin:0 0 8px}
.kicker{color:var(--accent);font-weight:700}.lead{color:var(--muted);max-width:78ch}.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
.card{border:1px solid var(--edge);background:var(--panel);padding:16px;border-radius:10px}.metric{font-size:1.7rem;font-weight:800;color:var(--accent)}
table{width:100%;border-collapse:collapse;margin:14px 0;font-size:.93rem}th,td{border:1px solid var(--edge);padding:8px 10px;text-align:right;vertical-align:top}
th{background:#172013}code{background:#182014;padding:2px 6px;border-radius:5px;direction:ltr;display:inline-block}
.pill{display:inline-block;padding:2px 10px;border-radius:999px;border:1px solid var(--edge);font-weight:700;font-size:.82rem}
.pass{color:var(--ok)}.partial{color:var(--warn)}.blocked{color:var(--bad)}
nav.tabs{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}nav.tabs button{background:var(--panel);color:var(--text);border:1px solid var(--edge);padding:9px 14px;border-radius:8px;cursor:pointer;min-height:44px}
nav.tabs button[aria-selected=true]{border-color:var(--accent);color:var(--accent)}[role=tabpanel][hidden]{display:none}
a{color:var(--accent)}.note{color:var(--muted);font-size:.92rem}.scroll{overflow-x:auto}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style>
</head>
<body>
<main>
<header>
<p class="kicker">BRIGHT AI · SEO-14 · AI Secure Chat · Revision 1.0</p>
<h1>تقرير سلطة البحث — AI Secure Chat وإغلاق المنتجات الخمسة</h1>
<p class="lead">تنفيذ محلي فقط على HEAD <code>${HEAD}</code>؛ لا commit ولا push ولا deploy. إغلاق محلي ليس اعتمادًا إنتاجيًا. PASS ≠ RELEASED.</p>
<div class="grid">
<div class="card"><h3>LOCAL_EXECUTION_GATE</h3><div class="metric pass">PASS</div></div>
<div class="card"><h3>LOCAL_VERIFICATION</h3><div class="metric partial">PARTIAL</div><p class="note">اختبارا e2e قديمان موثقان</p></div>
<div class="card"><h3>EXTERNAL_MEASUREMENT</h3><div class="metric partial">PARTIAL</div></div>
<div class="card"><h3>EVIDENCE_INTEGRITY</h3><div class="metric pass">COMPLETE</div></div>
</div>
</header>
<nav class="tabs" role="tablist" aria-label="أقسام التقرير">
<button role="tab" aria-selected="true" aria-controls="t1" id="b1">Secure Chat</button>
<button role="tab" aria-selected="false" aria-controls="t2" id="b2">النتائج</button>
<button role="tab" aria-selected="false" aria-controls="t3" id="b3">المنتجات الخمسة</button>
<button role="tab" aria-selected="false" aria-controls="t4" id="b4">القبول والأدلة</button>
</nav>

<section role="tabpanel" id="t1" aria-labelledby="b1">
<h2>AI Secure Chat — الحدود والقدرات</h2>
<div class="scroll"><table><thead><tr><th>المحور</th><th>النتيجة الموثقة</th><th>الدليل</th></tr></thead><tbody>
<tr><td>التموضع</td><td>مساحة محادثة مؤسسية محكومة ضمن الهوية والصلاحيات والسياسة. ليست منشئ شات بوت ولا منصة RAG ولا بوابة AI عامة.</td><td>#positioning-boundaries</td></tr>
<tr><td>محادثة متعددة الأدوار</td><td>مثبتة ضمن الجلسة: ≤12 دورًا، 24,000 حرف، إيصال HMAC 15 دقيقة. لا استعادة محادثات من الخادم.</td><td>service.mjs; context.mjs</td></tr>
<tr><td>فحص المدخل</td><td>أساسي دائم (حجب أسرار + تنقيح بريد/هوية/هاتف/IBAN) + سياسة Kernel وقواعد Firewall (تعتمد على إعداد المؤسسة). ليس DLP شاملًا.</td><td>policy.mjs; integration.mjs</td></tr>
<tr><td>فحص المخرج</td><td>إعادة فحص رد النموذج قبل العرض؛ تنقيح أو حجب؛ لا بث مباشر ولا عرض جزئي.</td><td>service.mjs</td></tr>
<tr><td>الخصوصية</td><td>لا حفظ لنصوص المحادثات؛ بيانات طلب وصفية فقط. لا ادعاء 100% / صفر تسرب / صفر احتفاظ / E2EE / إقامة سعودية / عدم وصول المزود.</td><td>#privacy-boundaries; audit JSON</td></tr>
<tr><td>المزوّد والنموذج</td><td>Groq عبر GROQ_MODEL دون افتراضي/تبديل؛ نافذة اصطناعية مؤقتة حتى 2027-03-31؛ فجوة توقيع المختص للنقل غير مسجلة؛ PROVIDER_PROMPT_PAYLOAD غير معتمد.</td><td>provider audit JSON</td></tr>
<tr><td>Ledger</td><td>ليس مصدر أحداث Secure Chat؛ لا سلسلة لكل رسالة ولا تصدير محادثات؛ kernel.audit.recorded وصفي اختياري فقط.</td><td>ledger boundary JSON</td></tr>
<tr><td>RAG/ملفات/ذاكرة/مشاركة/تصدير/بث/GenUI</td><td>غير مفعّلة؛ معلنة صراحة في جدول القدرات والصفحة.</td><td>capability matrix</td></tr>
<tr><td>المحتوى</td><td>5038 → 6485 كلمة عربية في محدد القبول (+1447)، 12 FAQ ظاهرة ومطابقة لـFAQPage، 10 أقسام مرساة.</td><td>evidence/product-marketing-after.log</td></tr>
</tbody></table></div>
<p class="note">التفاصيل في <a href="SEO-14-SECURE-CHAT-AUTHORITY-REPORT.md">التقرير التفصيلي</a> و<code>SECURE-CHAT-*</code>.</p>
</section>

<section role="tabpanel" id="t2" aria-labelledby="b2" hidden>
<h2>النتائج المقاسة محليًا</h2>
<div class="grid">
<div class="card"><h3>كلمات دليل Secure Chat</h3><div class="metric">6485</div><p class="note">قبل: 5038 (+1447)</p></div>
<div class="card"><h3>Contextual Authority</h3><div class="metric">4.4403%</div><p class="note">قبل: 2.6499% (+1.7904 نقطة)</p></div>
<div class="card"><h3>Sources / Anchors</h3><div class="metric">22 / 19</div><p class="note">قبل: 17 / 12</p></div>
<div class="card"><h3>صفحات / روابط / تحويلات</h3><div class="metric">84 / 1212 / 511</div><p class="note">قبل: 83 / 1192 / 509؛ 0 مانع</p></div>
</div>
<h3>GSC (sc-domain:brightai.live — نهاية 2026-12-24)</h3>
<div class="scroll"><table><thead><tr><th>العنوان</th><th>7d</th><th>28d</th><th>90/180/365d</th><th>ملاحظة</th></tr></thead><tbody>
<tr><td>/products/secure-chat/</td><td>2 ظهور / 0 نقرة / 17.5</td><td>8 / 0 / 15.75</td><td>8 / 0 / 15.75</td><td>الإجماليات متطابقة عبر 28–365؛ لا اتجاه مستنتج. أبعاد الاستعلام/الدولة/الجهاز للصفحة = 0 صفوف (تعمية).</td></tr>
<tr><td>/knowledge/protect-company-data-chatgpt/</td><td>1 / 0 / 34</td><td>9 / 44 / 12.82</td><td>9 / 45 / 12.78</td><td>«هل البيانات آمنة مع chatgpt» 4 نقرات/16 ظهورًا/16.13.</td></tr>
<tr><td>الموقع كامل</td><td>2 / 213</td><td>18 / 1049</td><td>42 / 3195 (365d)</td><td>CTR 1.31%؛ GA4 403.</td></tr>
</tbody></table></div>
<p class="note">أحجام البحث/CPC/KD وBacklinks وGEO وCWV الميداني: UNKNOWN/BLOCKED ولا تُعامل صفرًا. OpenSEO يحتاج ~45 رصيدًا والمتبقي 19؛ websearch 402.</p>
</section>

<section role="tabpanel" id="t3" aria-labelledby="b3" hidden>
<h2>إغلاق المنتجات الخمسة — SEO-10 إلى SEO-14</h2>
<div class="scroll"><table><thead><tr><th>المنتج</th><th>المرحلة</th><th>الصفحة</th><th>Contextual %</th><th>مصادر</th><th>مراسي</th><th>أصل قابل للتنزيل</th></tr></thead><tbody>
${productMetrics.map(path => { const a = productAfter[path]; const row = fiveProducts.find(p => p.path === path); return `<tr><td>${row.name}</td><td>${row.closingPhase}</td><td><code>${path}</code></td><td>${pct(a.contextual)}%</td><td>${a.editorialSources.length}</td><td>${a.uniqueAnchors.length}</td><td>${row.linkableAssets[0]}</td></tr>`; }).join('\n')}
</tbody></table></div>
<p class="note">محاكاة HTML ثابتة؛ لا تثبت ترتيب Google. المنتجات الأربعة الأخرى أبقت مصادرها ومراسيها وعمقها؛ تغيّر النسب إعادة توزيع PageRank. العنوان والوصف والـH1 والـCanonical للصفحات المحمية دون تغيير (29 كلمة محمية).</p>
<p>الحدود: Secure Chat لا يملك Ledger ولا RAG ولا تحققًا أمنيًا مطلقًا؛ Ledger ليس blockchain؛ لا ادعاء امتثال أو إقامة.</p>
</section>

<section role="tabpanel" id="t4" aria-labelledby="b4" hidden>
<h2>القبول والأدلة</h2>
<p>51 معيارًا: ${acceptanceRows.filter(r => r[2] === 'PASS').length} PASS، ${acceptanceRows.filter(r => r[2] === 'PARTIAL').length} PARTIAL، ${acceptanceRows.filter(r => r[2] === 'BLOCKED').length} BLOCKED.</p>
<div class="scroll"><table><thead><tr><th>المعيار</th><th>الوصف</th><th>النتيجة</th></tr></thead><tbody>
${acceptanceRows.map(([id, title, status]) => `<tr><td>${id}</td><td>${title}</td><td><span class="pill ${status === 'PASS' ? 'pass' : status === 'PARTIAL' ? 'partial' : 'blocked'}">${status}</span></td></tr>`).join('\n')}
</tbody></table></div>
<h3>سلامة الأدلة</h3>
<p>فهرس SHA-256 لكل ملف + بصمات ملفات المصدر + تصنيف التاريخ المفقود. اختبار <code>tests/evidence-index-integrity.test.mjs</code> يرفض ملفًا مفقودًا أو بصمة مختلفة أو قيمة تشبه سرًا.</p>
<p class="note">اختباران e2e قديمان متعطلان موثقان في <code>LOCAL-BLOCKERS-REGISTER.json</code>؛ لم يُخفيا ولم يُعدّلا لإخفاء الفشل. الاختبارات القابلة للتشغيل المطلوبة نُفذت وحُفظت سجلاتها ورموز خروجها.</p>
</section>
</main>
<script>
const buttons=[...document.querySelectorAll('[role=tab]')];
for(const b of buttons){b.addEventListener('click',()=>{for(const x of buttons){const p=document.getElementById(x.getAttribute('aria-controls'));const on=x===b;x.setAttribute('aria-selected',String(on));p.hidden=!on;}});}
</script>
</body>
</html>
`);

// Evidence integrity audit + recovery register (compute from existing indexes).
const auditIndexes = ['SEO-01','SEO-02','SEO-03','SEO-04','SEO-05','SEO-06','SEO-07','SEO-08','SEO-09','SEO-10','SEO-11','SEO-11.1','SEO-12','SEO-13'];
const auditResults = [];
const missingRows = [];
const fs = await import('node:fs');
for (const phase of auditIndexes) {
  const dir = join(ROOT, 'Audit/SEO-MASTER', phase);
  const indexFile = join(dir, 'EVIDENCE-INDEX.json');
  if (!fs.existsSync(indexFile)) { auditResults.push({ phase, index: false, note: 'no EVIDENCE-INDEX.json' }); continue; }
  const idx = JSON.parse(readFileSync(indexFile, 'utf8'));
  const refs = [];
  const collect = value => {
    if (Array.isArray(value)) { for (const item of value) collect(item); return; }
    if (value && typeof value === 'object') {
      for (const [key, val] of Object.entries(value)) {
        if (['file', 'path', 'evidence', 'evidence_file', 'log'].includes(key) && typeof val === 'string') refs.push(val);
        else collect(val);
      }
    }
  };
  collect(idx);
  const groups = Object.fromEntries(Object.entries(idx).filter(([,v]) => Array.isArray(v)).map(([k,v]) => [k, v.length]));
  let present = 0; const missing = [];
  for (const ref of [...new Set(refs)]) {
    if (!ref || ref.includes(' ') || ref.startsWith('http')) continue;
    const candidate = join(dir, ref.replace(/^\.\//, ''));
    if (fs.existsSync(candidate)) present += 1; else missing.push(ref);
  }
  auditResults.push({ phase, index: true, head: idx.head ?? null, groups, referencedPaths: [...new Set(refs)].length, present, missingCount: missing.length, missingSample: missing.slice(0, 12) });
  for (const ref of missing) missingRows.push({ phase, referenced_path: ref, artifact_type: ref.endsWith('.log') ? 'log' : 'evidence', recovery_status: 'HISTORICAL_MISSING', recovery_method: 'NOT_RECONSTRUCTED', recovery_proof: 'Audit of existing index vs disk/git at HEAD; absent and not fabricated', note: 'Historical evidence missing; no PASS in SEO-14 relies on this file' });
}
// Known phase-12 folder absence + explicitly named missing files.
for (const ref of ['evidence/', 'evidence/ledger-db-tests.log', 'evidence/test-seo-after.log']) {
  if (!missingRows.some(r => r.phase === 'SEO-13' && r.referenced_path === ref)) missingRows.push({ phase: 'SEO-13', referenced_path: ref, artifact_type: 'log', recovery_status: 'HISTORICAL_MISSING', recovery_method: 'NOT_RECONSTRUCTED', recovery_proof: 'SEO-13 evidence directory absent on disk and in git at HEAD', note: 'Named in independent review; not fabricated' });
}
if (!missingRows.some(r => r.phase === 'SEO-12')) missingRows.push({ phase: 'SEO-12', referenced_path: 'evidence/', artifact_type: 'folder', recovery_status: 'HISTORICAL_MISSING', recovery_method: 'NOT_RECONSTRUCTED', recovery_proof: 'Audit/SEO-MASTER/SEO-12/evidence directory absent on disk and not tracked', note: 'Referenced by SEO-12 EVIDENCE-INDEX; not fabricated' });
// Local ignored logs recovered safely (status not HISTORICAL_MISSING so index script doesn't count them as missing).
for (const file of [
  'Audit/SEO-MASTER/SEO-03/evidence/final-gate.log',
  'Audit/SEO-MASTER/SEO-03/evidence/seo-verify-after.log',
  'Audit/SEO-MASTER/SEO-04/evidence/test-seo.log',
  'Audit/SEO-MASTER/SEO-04/evidence/seo-verify-after.log',
  'Audit/SEO-MASTER/SEO-11/evidence/test-seo.log',
  'Audit/SEO-MASTER/SEO-11/evidence/test-links.log',
]) missingRows.push({ phase: file.split('/')[2], referenced_path: file, artifact_type: 'log', recovery_status: 'LOCAL_IGNORED_RECOVERABLE', recovery_method: 'Present locally; previously hidden by *.log; scanned for secrets (clean)', recovery_proof: 'git check-ignore + secret scan; now visible via Audit evidence exception (not regenerated)', note: 'Historical local log preserved, not counted as SEO-14 evidence' });
for (const file of readdirSafe(join(DIR, 'evidence'))) missingRows.push({ phase: 'SEO-14', referenced_path: `evidence/${file}`, artifact_type: 'generated_evidence', recovery_status: 'REGENERATED_CURRENT', recovery_method: 'Executed on current working tree during SEO-14', recovery_proof: 'SHA-256 in EVIDENCE-INDEX.json + source digests', note: 'Current evidence; not historical reconstruction' });
writeCsv('EVIDENCE-RECOVERY-REGISTER.csv', missingRows);
write('EVIDENCE-INTEGRITY-AUDIT.json', {
  auditedAt: NOW,
  head: HEAD,
  rootCause: '.gitignore line "*.log" excluded all Audit evidence logs from git; SEO-12/13 evidence directories were never committed and are absent locally. Fix: targeted negation for Audit evidence logs + sanitized runner + hash index + integrity test.',
  gitignoreReview: { rule: '*.log', exception: ['!Audit/**/evidence/*.log', '!Audit/**/evidence/**/*.log'], excludesSecretsPreserved: true, envFilesUnaffected: true },
  indexAudit: auditResults,
  recoveredLocalLogsCount: missingRows.filter(r => r.recovery_status === 'LOCAL_IGNORED_RECOVERABLE').length,
  historicalMissingCount: missingRows.filter(r => r.recovery_status === 'HISTORICAL_MISSING').length,
  regeneratedCurrentCount: missingRows.filter(r => r.recovery_status === 'REGENERATED_CURRENT').length,
  secretScan: { patterns: ['private key block', 'sk/ghp/github_pat token', 'Bearer long token', 'API key/DB URL/password assignment'], localRecoveredLogs: '16 local logs scanned: 0 secret hits', seo14Evidence: 'scanned by scripts/seo-evidence-index.mjs --check' },
  policy: 'No PASS claim in SEO-14 is based on a missing historical file. Historical missing evidence is not recreated or renamed.',
});

function readdirSafe(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort(); }
  catch { return []; }
}

// Fix acceptance S14-31 count reference dynamically in acceptance file? Already static string; update exact count.
const acceptance = readJson('Audit/SEO-MASTER/SEO-14/SEO-14-ACCEPTANCE.json');
const s1431 = acceptance.criteria.find(c => c.id === 'S14-31');
if (s1431) s1431.evidence = `SECURE-CHAT-AEO-QUESTION-BANK.csv (${aeoQuestions.length} rows); 12 visible FAQ`;
write('SEO-14-ACCEPTANCE.json', acceptance);

console.log('generated deliverables in', DIR);
