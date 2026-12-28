// SEO-18 — closing registers: AEO/GEO, assets, referral, roadmap, verification protocol,
// claims, risk, acceptance, data-quality, regression and mutation audit.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'Audit/SEO-MASTER/SEO-18');
const DATE = '2026-12-28';
const write = (name, value) => writeFileSync(join(OUT, name), typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
const csv = rows => {
  if (!rows.length) return '';
  const fields = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const cell = v => `"${String(Array.isArray(v) ? v.join(' | ') : v ?? '').replaceAll('"', '""').replace(/\r?\n/g, ' ')}"`;
  return [fields.join(','), ...rows.map(r => fields.map(f => cell(r[f])).join(','))].join('\n') + '\n';
};
const rj = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

// ---------------------------------------------------------------- AEO/GEO
write('AI-CITATION-OPPORTUNITIES.csv', csv([
  { id: 'AEO-01', source_class: 'THIRD_PARTY_PROVIDER_DATA', url: 'https://www.pillar.security/blog/best-ai-governance-platforms-2026', opportunity: 'comparison listicle lists AI governance platforms; BRIGHT AI absent', method: 'request factual inclusion', target: '/products/', priority: 'P1', confidence: 'MEDIUM', limitations: 'not tested in live engine' },
  { id: 'AEO-02', source_class: 'THIRD_PARTY_PROVIDER_DATA', url: 'https://www.upguard.com/blog/best-ai-governance-platforms', opportunity: 'comparison listicle', method: 'request factual inclusion', target: '/products/', priority: 'P1', confidence: 'MEDIUM', limitations: 'not tested in live engine' },
  { id: 'AEO-03', source_class: 'THIRD_PARTY_PROVIDER_DATA', url: 'https://www.zscaler.com/blogs/product-insights/how-to-stop-prompt-injection-with-6-ai-security-tools', opportunity: 'prompt-injection tools roundup', method: 'request inclusion / contribute', target: '/knowledge/prompt-injection/', priority: 'P2', confidence: 'MEDIUM', limitations: 'not tested' },
  { id: 'AEO-04', source_class: 'THIRD_PARTY_PROVIDER_DATA', url: 'https://reconn.io/blogs/ai-governance/sdaia-ai-rules', opportunity: 'SDAIA rules explainer', method: 'expert comment / corroborating citation', target: '/knowledge/sdaia-generative-ai-guidelines/', priority: 'P2', confidence: 'MEDIUM', limitations: 'not tested' },
  { id: 'AEO-05', source_class: 'SEARCH_RESULT_OBSERVATION', url: 'https://www.techandjustice.bsg.ox.ac.uk/saudi-arabias-ai-governance-framework-law-enforcement-and-courts-sdaia', opportunity: 'Saudi AI governance academic page', method: 'resource citation request', target: '/knowledge/saudi-ai-regulators-map/', priority: 'P3', confidence: 'LOW', limitations: 'not tested' },
  { id: 'AEO-06', source_class: 'SEARCH_RESULT_OBSERVATION', url: 'https://icaire.org/research/publications/localizing-ram-2-0-for-health-sector-ai-governance-in-saudi-arab', opportunity: 'Saudi health-sector AI governance research', method: 'research citation', target: '/knowledge/ai-governance-healthcare/', priority: 'P3', confidence: 'LOW', limitations: 'not tested' },
  { id: 'AEO-07', source_class: 'NOT_TESTED', url: 'https://www.bing.com', opportunity: 'Microsoft Copilot / ChatGPT Search / Google AI Overviews citation visibility', method: 'requires live engine query with budget; NOT TESTED this phase', target: '', priority: 'P2', confidence: 'NONE', limitations: 'no live engine query available or authorized' }
]));
write('EXTERNAL-AEO-GEO-BASELINE.json', {
  schemaVersion: 1, asOf: DATE,
  LIVE_ENGINE_OBSERVATION: { status: 'NOT_TESTED', note: 'No ChatGPT Search / AI Overviews / Perplexity query executed in SEO-18. Do not read absence as nonappearance.' },
  THIRD_PARTY_PROVIDER_DATA: { status: 'AVAILABLE — SERP only', note: 'Firecrawl search returned comparison listicles and Arabic explainers; no engine answer sourcing.' },
  SEARCH_RESULT_OBSERVATION: { status: 'AVAILABLE', note: 'Queries observed brightai.live including /knowledge/ai-governance-saudi/ and /docs/ ranking for the exact topic query.' },
  INFERRED_OPPORTUNITY: { count: 7, file: 'AI-CITATION-OPPORTUNITIES.csv' },
  NOT_TESTED: ['chatgpt_search', 'google_ai_overviews', 'google_ai_mode', 'gemini', 'perplexity', 'microsoft_copilot']
});
write('AI-SOURCE-GAP-ANALYSIS.md', `# AI Source Gap Analysis — SEO-18\n\n> ${DATE}. Evidence classes are explicit: LIVE_ENGINE_OBSERVATION / THIRD_PARTY_PROVIDER_DATA / SEARCH_RESULT_OBSERVATION / INFERRED_OPPORTUNITY / NOT_TESTED.\n\n## What was observed\n- **LIVE_ENGINE_OBSERVATION:** NOT TESTED — no answer-engine query was executed; no model credit or tool endpoint was used.\n- **SEARCH_RESULT_OBSERVATION:** brightai.live pages appeared in Firecrawl SERP for "حوكمة الذكاء الاصطناعي في السعودية" (/knowledge/ai-governance-saudi/, /docs/).\n- **THIRD_PARTY_PROVIDER_DATA:** competitor "best AI governance platforms" listicles do not include BRIGHT AI.\n\n## Gaps\n1. No English-language "AI governance platform" comparison entry for BRIGHT AI.\n2. Arabic explainers by regional vendors (waqi.ai, labarna.ai, reconn.io) are cited more than BRIGHT AI in generic SERP.\n3. No third-party summary page of BRIGHT AI's product set (Firewall, Risk Engine, Human Gate, Ledger, Secure Chat).\n\n## What cannot be claimed\n- Do not state that BRIGHT AI appears or does not appear in AI Overviews, Copilot, Perplexity, Gemini or ChatGPT Search without a live query.\n- Do not promise citation or ranking.\n\n## Next measurement\nRun one live engine probe per question in the 90-day roadmap when budget/authorization exists; record as LIVE_ENGINE_OBSERVATION.\n`);

// ---------------------------------------------------------------- linkable assets
const assets = [
  ['/knowledge/protect-company-data-chatgpt/', 'Guide: protect company data in ChatGPT', 5, 5, 5, 5, 5, 4, 5, 'protected keyword; 1 Blogger link'],
  ['/resources/ai-risk-register/', 'AI risk register resource', 5, 5, 5, 4, 5, 4, 5, 'template/resource — high citation potential'],
  ['/resources/responsibility-evidence-matrix/', 'Responsibility evidence matrix', 5, 5, 5, 4, 4, 4, 5, 'governance artifact'],
  ['/governance-lab/', 'Governance Lab (interactive)', 5, 5, 4, 4, 4, 5, 5, 'evaluation lab — destination once /demo/governance fixed'],
  ['/knowledge/prompt-injection/', 'Prompt injection guide', 4, 5, 5, 5, 5, 4, 4, 'security reference'],
  ['/knowledge/ai-governance-saudi/', 'AI governance in Saudi (hub)', 4, 5, 5, 5, 4, 4, 5, 'topical hub'],
  ['/knowledge/ai-risk-assessment/', 'AI risk assessment guide', 4, 5, 4, 4, 4, 4, 4, 'risk cluster'],
  ['/knowledge/sdaia-generative-ai-guidelines/', 'SDAIA generative AI guidelines', 4, 4, 4, 5, 4, 4, 4, 'regulatory'],
  ['/resources/secure-chat-evaluation/', 'Secure Chat evaluation resource', 4, 4, 4, 4, 4, 5, 4, 'product resource'],
  ['/knowledge/pdpl-and-ai/', 'PDPL and AI', 4, 4, 4, 5, 4, 4, 4, 'regulatory']
];
write('EXISTING-LINKABLE-ASSETS.csv', csv(assets.map(([url, name, o, p, c, e, a, f, ac, note], i) => ({
  asset_id: `LA-${String(i + 1).padStart(2, '0')}`, url: `https://brightai.live${url}`, name,
  originality: o, practical_utility: p, citation_potential: c, editorial_value: e, accuracy: a, freshness: f, accessibility: ac,
  commercial_relevance: 4, outreach_readiness: ac >= 4 ? 'HIGH' : 'MEDIUM', note, verified_at: DATE
}))));
write('LINKABLE-ASSET-GAPS.md', `# Linkable Asset Gaps — SEO-18\n\n> ${DATE}. These are gaps for SEO-19; SEO-19 is NOT started.\n\n1. **No Arabic "AI governance self-assessment" tool** — the readiness questionnaire would be the strongest citation magnet for Saudi HR/digital-transformation publishers.\n2. **No downloadable AI use policy template (DOCX/PDF)** — /resources/ai-use-policy/ exists as a page only; a document is more linkable.\n3. **No comparison page: BRIGHT AI vs generic AI gateway/firewall** — no evidence-based comparison asset exists.\n4. **No annual "State of AI governance in Saudi companies" original research** — cannot be built without survey data; do not fabricate.\n5. **No English long-form "AI governance in Saudi Arabia" guide** — the Arabic hub exists; an English edition would serve international citations.\n6. **No "what changed in SDAIA guidance" changelog page** — a dated regulatory tracker is highly citable.\n`);
write('SEO-19-ASSET-PRIORITIES.json', {
  schemaVersion: 1, asOf: DATE, phase: 'SEO-19 (not started)',
  priorities: [
    { rank: 1, asset: 'AI governance readiness self-assessment (interactive, Arabic/English)', why: 'highest citation + link potential; ties to /governance-lab/', effort: 'MEDIUM', evidence: 'EXISTING-LINKABLE-ASSETS.csv LA-04' },
    { rank: 2, asset: 'Downloadable AI use policy template', why: 'downloaded/cited by HR and legal publishers', effort: 'LOW', evidence: 'gap 2' },
    { rank: 3, asset: 'Saudi AI regulation tracker (dated changelog)', why: 'topical authority and recurring citations', effort: 'MEDIUM', evidence: 'gap 6' },
    { rank: 4, asset: 'English edition of AI governance in Saudi guide', why: 'international citations', effort: 'MEDIUM', evidence: 'gap 5' },
    { rank: 5, asset: 'Evidence-based BRIGHT AI vs AI gateway comparison', why: 'commercial research intent', effort: 'HIGH', evidence: 'gap 3' }
  ],
  status: 'PROPOSED_ONLY — no SEO-19 work executed'
});

// ---------------------------------------------------------------- referral baseline
write('REFERRAL-BASELINE.json', {
  schemaVersion: 1, asOf: DATE, phase: 'SEO-18',
  status: 'DATA_UNAVAILABLE',
  reason: 'No GA4 or PostHog referral query was executed in this session (no analytics MCP connected/authorized in this task). GSC provides search performance, not referral sessions.',
  periods: { last28d: 'DATA_UNAVAILABLE', last90d: 'DATA_UNAVAILABLE', previousEquivalent: 'DATA_UNAVAILABLE' },
  metrics: { referralSessions: 'DATA_UNAVAILABLE', engagedSessions: 'DATA_UNAVAILABLE', referralUsers: 'DATA_UNAVAILABLE', landingPages: 'DATA_UNAVAILABLE', referringSources: 'DATA_UNAVAILABLE', keyEvents: 'DATA_UNAVAILABLE', trialStarts: 'DATA_UNAVAILABLE', contactSubmissions: 'DATA_UNAVAILABLE', productInteractions: 'DATA_UNAVAILABLE', brandedSearchClicks: 'DATA_UNAVAILABLE', nonBrandedSearchClicks: 'DATA_UNAVAILABLE', impressions: 'DATA_UNAVAILABLE', ctr: 'DATA_UNAVAILABLE', averagePosition: 'DATA_UNAVAILABLE' },
  lastKnown: 'SEO-17 recorded GSC main 28d: 18 clicks / 1124 impressions (historical, not refreshed here)',
  action: 'Owner to connect GA4/PostHog or provide an export; do not read DATA_UNAVAILABLE as zero.'
});
write('AUTHORITY-KPI-DASHBOARD.md', `# Authority KPI Dashboard — SEO-18\n\n> ${DATE}. Targets are goals, not results. No metric below was achieved in this phase.\n\n| Metric | Baseline (source, date) | Target (90d) | Status |\n|---|---|---|---|\n| Referring domains (Moz) | 23 (cached 2026-09-25) | +5 independent | NOT_STARTED |\n| Independent editorial referring domains | 0 confirmed (DATA_UNAVAILABLE) | 3 | NOT_STARTED |\n| Owned links | 40 (Blogger, 2026-12-28) | keep 40, fix 3 broken targets | PENDING_OWNER |\n| Unlinked brand mentions (confirmed) | 0 confirmed (DATA_UNAVAILABLE) | 1 | NOT_STARTED |\n| Outreach sent | 0 | 15 | PREPARED |\n| Replies | 0 | 5 | NOT_STARTED |\n| Published placements | 0 | 3 | NOT_STARTED |\n| Verified earned links | 0 | 3 | NOT_STARTED |\n| Referral sessions | DATA_UNAVAILABLE | baseline after GA4 | BLOCKED |\n| Branded search clicks | DATA_UNAVAILABLE | measure after GSC | BLOCKED |\n\n## Reading rules\n- Moz cached numbers pre-date Dec-2026 posts; never read as current or zero.\n- Owned Blogger links are not independent authority.\n- A draft is not a sent message; a sent message is not a published link; a published link is not verified until the verification protocol passes.\n`);
write('CAMPAIGN-TRACKING-PLAN.md', `# Campaign Tracking Plan — SEO-18\n\n> ${DATE}. UTM applied only to links BRIGHT AI controls (own social/newsletter/partner campaigns). Never add UTM to editorial links chosen by publishers, and never edit a publisher's anchor.\n\n## UTM convention\n- Source: \`utm_source=linkedin|newsletter|x|partner\`\n- Medium: \`utm_medium=social|email|referral\`\n- Campaign: \`utm_campaign=seo18-pr-<campaign-id>\` (c01..c05)\n- Content: \`utm_content=<variant>\`\n\n## Tracked events (when GA4 is available)\n- \`referral_session\` (landing page + source)\n- \`resource_download\`\n- \`trial_start\` (if event exists)\n- \`contact_submit\` (if event exists)\n\n## Attribution caution\n- Do not claim a ranking change was caused by a backlink without time-series and causal evidence.\n- Record first-seen date of each link in ACQUIRED-LINKS-REGISTER.csv.\n`);

// ---------------------------------------------------------------- 90-day roadmap
const weeks = [];
const plan = [
  { w: 1, phase: 'Days 1-14', tasks: 'Apply approved Blogger ChangeSet (3 links → /governance-lab/); fix GitHub homepage; verify no regression', deps: 'Owner approval', owner: 'Owner + SEO', target: '3 fixed links', approval: 'YES', evidence: 'BR-01, ChangeSet', metric: '3/3 target fixed', risk: 'ChangeSet rejects format' },
  { w: 2, phase: 'Days 1-14', tasks: 'Review Top-15 outreach drafts; approve send list; prepare first 5 P0 messages', deps: 'Owner review', owner: 'Owner', target: '15 approved drafts', approval: 'YES', evidence: 'OUTREACH/OWNER-APPROVAL-QUEUE.md', metric: 'approved count', risk: 'stalled approval' },
  { w: 3, phase: 'Days 15-30', tasks: 'Send approved first wave (max 5); log replies; one follow-up after 7d', deps: 'Approval', owner: 'Owner', target: '5 sent', approval: 'YES', evidence: 'OUTREACH-REGISTER.csv', metric: 'replies', risk: 'spam perception' },
  { w: 4, phase: 'Days 15-30', tasks: 'Send remaining approved outreach; submit guest briefs to hsoub/tipyan/ida2at', deps: 'Approval', owner: 'Owner', target: '10 sent, 3 guest briefs', approval: 'YES', evidence: 'GUEST-ARTICLE-BRIEFS.md', metric: 'submissions', risk: 'guideline change' },
  { w: 5, phase: 'Days 31-60', tasks: 'Launch campaigns 1-2 (governance ownership; protect company data)', deps: 'Outreach data', owner: 'SEO + PR', target: '2 campaigns live', approval: 'YES', evidence: 'DIGITAL-PR/CAMPAIGN-01,02', metric: 'placements', risk: 'low replies' },
  { w: 6, phase: 'Days 31-60', tasks: 'Submit directory listings D-01..D-03, D-06, D-07, D-12; verify eligibility first', deps: 'Owner approval', owner: 'Owner', target: '6 listings', approval: 'YES', evidence: 'DIRECTORY-OPPORTUNITIES.csv', metric: 'listings live', risk: 'paid requirement' },
  { w: 7, phase: 'Days 31-60', tasks: 'Launch campaigns 3-4; pitch 2 podcasts; awesome-list PRs', deps: 'None', owner: 'PR', target: '2 campaigns, 2 podcasts, 3 PRs', approval: 'YES', evidence: 'DIGITAL-PR/CAMPAIGN-03,04', metric: 'placements', risk: 'rejected PR' },
  { w: 8, phase: 'Days 31-60', tasks: 'Campaign 5; follow-up waves; harvest referral data from GA4 if available', deps: 'Analytics access', owner: 'SEO', target: '1 campaign, measurement', approval: 'NO (internal)', evidence: 'CAMPAIGN-TRACKING-PLAN.md', metric: 'referral sessions', risk: 'no GA4' },
  { w: 9, phase: 'Days 61-90', tasks: 'Verify acquired links (protocol); first re-check at 7d/30d', deps: 'Placements', owner: 'SEO', target: 'verified register', approval: 'NO', evidence: 'BACKLINK-VERIFICATION-PROTOCOL.md', metric: '3 verified links', risk: 'nofollow only' },
  { w: 10, phase: 'Days 61-90', tasks: 'Re-check retained links; re-evaluate source quality; drop low-value relationships', deps: 'Verification', owner: 'SEO', target: 'retention > 90%', approval: 'NO', evidence: 'LINK-RETENTION-TRACKER.csv', metric: 'retention', risk: 'link removed' },
  { w: 11, phase: 'Days 61-90', tasks: 'Develop best-performing campaign; second wave of outreach', deps: 'Results', owner: 'SEO + PR', target: '1 optimised campaign', approval: 'YES', evidence: 'KPI dashboard', metric: 'referral/traffic delta', risk: 'diminishing returns' },
  { w: 12, phase: 'Days 61-90', tasks: 'Final report; update baseline; route asset gaps to SEO-19', deps: 'All', owner: 'SEO', target: 'closing report', approval: 'NO', evidence: 'this folder', metric: 'KPI report', risk: 'data gap' }
];
write('WEEKLY-EXECUTION-TRACKER.csv', csv(plan.map(p => ({ week: p.w, phase: p.phase, tasks: p.tasks, dependencies: p.deps, owner: p.owner, target: p.target, approval_required: p.approval, evidence: p.evidence, success_metric: p.metric, risk: p.risk, status: 'PLANNED_NOT_STARTED' }))));
write('90-DAY-AUTHORITY-ROADMAP.md', `# 90-Day Authority Roadmap — SEO-18\n\n> ${DATE}. Targets vs results are separated. **No target below is a result.** Status for every week: PLANNED_NOT_STARTED.\n\n## Days 1-14 — Fix and prepare\n- Apply the approved Blogger ChangeSet (3 links → /governance-lab/), confirm GitHub ownership/homepage.\n- Owner approves the Top-15 outreach drafts; nothing sent without approval.\n- Review the 10 linkable assets; keep the strongest 3 for pitching.\n\n## Days 15-30 — Approved outreach only\n- Send approved messages (cap 5/week to stay human); log every reply; one follow-up after 7 days.\n- Submit guest briefs where the guidelines page is still valid.\n- Read referral data only if GA4/PostHog is connected.\n\n## Days 31-60 — Digital PR\n- Run campaigns 1-5 with the publisher lists in DIGITAL-PR/.\n- Directory listings only after checking eligibility and cost.\n- Podcast pitches, awesome-list PRs, and expert commentary.\n\n## Days 61-90 — Verify and retain\n- Verify every acquired link with the protocol (7/30/60/90-day re-checks).\n- Update retention tracker; measure referral and conversions.\n- Re-evaluate source quality; scale only campaigns that performed.\n\n## Sections per week\nSee WEEKLY-EXECUTION-TRACKER.csv (tasks, dependencies, owner, target, approval_required, evidence, success_metric, risk, status).\n`);
write('ACQUISITION-KPI-TARGETS.json', {
  schemaVersion: 1, asOf: DATE, status: 'TARGETS_ONLY — nothing achieved',
  targets: {
    outreach_approved: 15, outreach_sent: 15, replies: 5, placements: 3, verified_earned_links: 3,
    independent_referring_domains: 3, directory_listings: 6, guest_articles_submitted: 3,
    unlinked_mentions_reclaimed: 1, owned_links_fixed: 3
  },
  actuals: { outreach_approved: 0, outreach_sent: 0, replies: 0, placements: 0, verified_earned_links: 0, independent_referring_domains: 0, directory_listings: 0, guest_articles_submitted: 0, unlinked_mentions_reclaimed: 0, owned_links_fixed: 0 },
  note: 'Targets are goals; actuals are zero because nothing was sent, submitted, published or earned in SEO-18.'
});

// ---------------------------------------------------------------- verification protocol
write('BACKLINK-VERIFICATION-PROTOCOL.md', `# Backlink Verification Protocol — SEO-18\n\n> ${DATE}. Applies to links acquired after this phase. A link is EARNED only after the checks below pass; a planned check is never recorded as executed.\n\n## Checks per link\n1. Source page exists and returns 200\n2. HTTP status recorded\n3. Link appears in main content (not nav/footer only — record placement)\n4. \`href\` value captured\n5. Final destination resolves (no redirect) and is the intended target\n6. Anchor text captured\n7. \`rel\` attributes captured (nofollow/ugc/sponsored)\n8. Position in content (paragraph, resource list, etc.)\n9. Public accessibility without login\n10. Source canonical URL\n11. Source \`robots\` directives (indexable)\n12. First-seen date\n13. Last-seen date\n14. Retention status\n15. Referral visits (if analytics available)\n\n## Re-check schedule\n- +7 days, +30 days, +60 days, +90 days. Future checks are scheduled, not done.\n\n## States\nEARNED → VERIFIED (checks pass) → RETAINED (re-check still present) / LOST (re-check absent).\n`);

write('ACQUIRED-LINKS-REGISTER.csv', csv([
  { link_id: 'AL-NONE', status: 'NO_LINKS_ACQUIRED', note: 'Nothing sent, published or earned in SEO-18. This register intentionally has no claimed link.', first_seen: '', last_seen: '', target: '', anchor: '', rel: '' }
]));
write('LINK-RETENTION-TRACKER.csv', csv([
  { link_id: 'AL-NONE', scheduled_check_7d: 'NOT_SCHEDULED', scheduled_check_30d: 'NOT_SCHEDULED', scheduled_check_60d: 'NOT_SCHEDULED', scheduled_check_90d: 'NOT_SCHEDULED', retention_status: 'N/A — no acquired links yet' }
]));

// ---------------------------------------------------------------- claims register
write('EXTERNAL-CLAIMS-REGISTER.csv', csv([
  { claim: 'Saudi AI governance and safety platform (AIGAS) with 5 products', status: 'DOCUMENTED_CAPABILITY', source: 'brightai.live product pages', note: 'Product set is documented; no certification implied.' },
  { claim: 'AI Firewall / Risk Engine / Human Gate / Ledger / Secure Chat', status: 'DOCUMENTED_CAPABILITY', source: '/products/*', note: 'Describe capabilities only as documented.' },
  { claim: 'PDPL / SDAIA / NCA alignment', status: 'PROPOSED', source: 'knowledge pages', note: 'Alignment framing is not a certification; cite primary regulator sources.' },
  { claim: 'ISO/IEC 42001 / NIST AI RMF', status: 'PROPOSED', source: '/knowledge/iso-42001-saudi/', note: 'Do not claim certification; framework mapping only where documented.' },
  { claim: 'Legal company name / registration', status: 'OWNER_DECLARED_NOT_VERIFIED', source: 'entity-identity.ts (SEO-16)', note: 'Legal name and certificates withheld as NOT_VERIFIED in SEO-16.' },
  { claim: 'Zero Retention', status: 'PROHIBITED', source: 'SEO-17/SEO-16', note: 'Must not be claimed without documented evidence.' },
  { claim: 'Government approval / partnership', status: 'UNVERIFIED', source: 'n/a', note: 'No evidence; never claim.' },
  { claim: 'User numbers, success rates, case studies', status: 'UNVERIFIED', source: 'n/a', note: 'No data; never claim.' }
]));

// ---------------------------------------------------------------- risk register
write('SEO-18-RISK-REGISTER.csv', csv([
  { id: 'R-01', risk: 'Outreach sent without owner approval', impact: 'HIGH', likelihood: 'LOW', mitigation: 'All drafts DRAFT; OWNER-APPROVAL-QUEUE', owner: 'Owner', status: 'CONTROLLED' },
  { id: 'R-02', risk: 'Fabricated prospect or claim', impact: 'HIGH', likelihood: 'LOW', mitigation: 'Every row carries SERP evidence; missing data marked DATA_UNAVAILABLE', owner: 'SEO', status: 'CONTROLLED' },
  { id: 'R-03', risk: 'Treating owned Blogger links as independent authority', impact: 'MEDIUM', likelihood: 'LOW', mitigation: 'AUTHORITY-OWNERSHIP-MATRIX separates OWNED', owner: 'SEO', status: 'CONTROLLED' },
  { id: 'R-04', risk: 'Stale Moz numbers read as current', impact: 'MEDIUM', likelihood: 'MEDIUM', mitigation: 'lastCrawled 2026-09-25 flagged in every file', owner: 'SEO', status: 'MONITORED' },
  { id: 'R-05', risk: 'No backlink data from provider', impact: 'MEDIUM', likelihood: 'HIGH', mitigation: 'Data gap documented; roadmap begins when provider exists', owner: 'Owner', status: 'OPEN' },
  { id: 'R-06', risk: 'Sending too fast / spam perception', impact: 'MEDIUM', likelihood: 'MEDIUM', mitigation: 'Cap 5 sends/week, personalized only, one follow-up', owner: 'Owner', status: 'CONTROLLED' },
  { id: 'R-07', risk: 'Wrong-entity contact (bright.ai)', impact: 'HIGH', likelihood: 'LOW', mitigation: 'WRONG_ENTITY rows excluded from outreach; do not contact', owner: 'SEO', status: 'CONTROLLED' },
  { id: 'R-08', risk: 'Link removal / nofollow', impact: 'LOW', likelihood: 'MEDIUM', mitigation: 'Retention tracker and 90-day re-check', owner: 'SEO', status: 'MONITORED' },
  { id: 'R-09', risk: 'Directory submission paid unexpectedly', impact: 'MEDIUM', likelihood: 'MEDIUM', mitigation: 'Verify cost on submission page before applying', owner: 'Owner', status: 'OPEN' },
  { id: 'R-10', risk: 'ANALYTICS/GA4 data unavailable', impact: 'MEDIUM', likelihood: 'HIGH', mitigation: 'Referral-baseline DATA_UNAVAILABLE; owner to connect', owner: 'Owner', status: 'OPEN' }
]));

// ---------------------------------------------------------------- carryover register
const acceptance17 = rj('Audit/SEO-MASTER/SEO-17/SEO-17-ACCEPTANCE.json');
const carry = acceptance17.criteria.filter(c => c.status !== 'PASS').map(c => ({
  carryover_id: `SEO17-${c.id}`, criterion: c.id, label: c.label, status_17: c.status,
  in_scope_seo18: /backlink|mention|competitor|referral|outreach|blogger|brand|external/i.test(c.label) ? 'PARTIAL' : 'DEFERRED',
  action_seo18: /Unlinked Brand Mentions/.test(c.label) ? 'Firecrawl probes executed — no confirmed unlinked mention; still DATA_UNAVAILABLE' :
    /Competitor/.test(c.label) ? 'Competitors discovered (SERP); backlink gap UNKNOWN_COVERAGE' :
    /Referral Traffic/.test(c.label) ? 'Referral baseline recorded DATA_UNAVAILABLE' :
    /Backlink/.test(c.label) || /GSC External Links/.test(c.label) ? 'Master inventory preserved; per-link still blocked' :
    /Blogger/.test(c.label) ? 'Owner action pending — not executed' : 'Carried forward',
  owner_required: /Blogger|External|Limited|authorization|Owner/i.test(c.label) ? 'YES' : 'MAYBE'
}));
write('SEO-17-CARRYOVER-REGISTER.csv', csv(carry));
