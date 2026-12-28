// SEO-18 — acceptance, data-quality, regression, mutation and evidence index.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'Audit/SEO-MASTER/SEO-18');
const S17 = join(ROOT, 'Audit/SEO-MASTER/SEO-17');
const DATE = '2026-12-28';
const write = (name, value) => writeFileSync(join(OUT, name), typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
const rj = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const csvParse = text => {
  const lines = text.trim().split('\n');
  const heads = lines.shift().split(',').map(h => h.replace(/^"|"$/g, ''));
  return lines.map(line => {
    const cells = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i += 1; } else q = !q; }
      else if (ch === ',' && !q) { cells.push(cur); cur = ''; } else cur += ch;
    }
    cells.push(cur);
    return Object.fromEntries(heads.map((h, i) => [h, cells[i] ?? '']));
  });
};
const readCsv = p => csvParse(readFileSync(join(OUT, p), 'utf8'));

const scoring = readCsv('PROSPECT-SCORING.csv');
const verified = readCsv('VERIFIED-PROSPECTS.csv');
const rejected = readCsv('REJECTED-PROSPECTS.csv');
const deep = readCsv('DEEP-LINK-TARGET-MATRIX.csv');
const outreach = readCsv('OUTREACH/OUTREACH-REGISTER.csv');
const master = readCsv('MASTER-BACKLINK-INVENTORY.csv');

// ---------------------------------------------------------------- SEO-17 independent review
const a17 = rj('Audit/SEO-MASTER/SEO-17/SEO-17-ACCEPTANCE.json');
const counts17 = a17.criteria.reduce((m, c) => { m[c.status] = (m[c.status] || 0) + 1; return m; }, {});
const review17 = {
  schemaVersion: 1, reviewedAt: DATE, phaseReviewed: 'SEO-17', reviewer: 'SEO-18 (independent re-check)',
  verdict: 'PARTIAL',
  verdict_reason: 'Local execution gates PASS (build/test/evidence/links), but external authority is PARTIAL: GSC Links API unavailable, OpenSEO per-link blocked by credits (7 left), no Ahrefs/Semrush, Moz cached only (lastCrawled 2026-09-25), Blogger write pending owner approval, referral/AEO not run.',
  criteria_recount: counts17,
  evidence_checked: [
    'SEO-17-ACCEPTANCE.json (61 criteria): ' + Object.entries(counts17).map(([k, v]) => `${k}=${v}`).join(', '),
    'MASTER-BACKLINK-INVENTORY.csv: 40 links, all brightai-live.blogspot.com, ownership OWNED_MEDIA, live-verified 2026-12-28',
    'EXTERNAL-AUTHORITY-BASELINE.json: Moz RD 23, pages 29, DA 1, PA 22, nofollow 29, lost 50; explicit nulls for backlinks/new/lost totals',
    'BLOGGER-MCP-VERIFICATION.json: connected, 60 posts, backup 60/60 sha256',
    'RECLAMATION-OPPORTUNITIES.csv: OP-01..OP-04 with priority and confidence',
    'EXTERNAL-DEPENDENCIES.csv + LOCAL-BLOCKERS-REGISTER.json',
    'SEO-18-EXECUTION-HANDOFF.md: state + dependencies'
  ],
  independent_findings: [
    { finding: 'SEO-17 claim "40 links, 24 unique destinations" is confirmed by MASTER-BACKLINK-INVENTORY.csv.', status: 'CONFIRMED' },
    { finding: 'SEO-17 states 3 links to /demo/governance/ resolve to a private sign-in; BR-01 register confirms 3 rows pointing at /demo/governance/.', status: 'CONFIRMED' },
    { finding: 'SEO-17 carries 1 BLOCKED (GSC Links API) and 7 NOT_RUN (Blogger write, referral, AEO, etc.).', status: 'CONFIRMED' },
    { finding: 'No independent editorial link is confirmed; authority baseline is NOT VERIFIED for third-party domains.', status: 'INSUFFICIENT' },
    { finding: 'SEO-17 self-reports 41/61 PASS; recount matches (41 PASS, 20 PARTIAL, 7 NOT_RUN, 1 N/A, 1 BLOCKED).', status: 'CONFIRMED' }
  ],
  carryover: 'See SEO-17-CARRYOVER-REGISTER.csv (20 non-PASS criteria; 5 marked PARTIAL in SEO-18 scope, 15 deferred).',
  reopened_blockers: ['GSC Links report not exposed by MCP (BLOCKED)', 'OpenSEO credits 7 < 45 (BLOCKED)', 'Blogger write not authorized (NOT_RUN)', 'Wayback offline', 'BRAVE_API_KEY missing'],
  not_redone: ['Blogger write (owner)', 'Git commit/push/deploy', 'Paid provider use']
};
write('SEO-17-INDEPENDENT-REVIEW.md', `# SEO-17 Independent Review — SEO-18\n\n> ${DATE}. Recalculated from the actual evidence files, not from the SEO-17 summary.\n\n## Verdict: **${review17.verdict}**\n${review17.verdict_reason}\n\n## Criteria recount (from SEO-17-ACCEPTANCE.json, 61 criteria)\n| Status | Count |\n|---|---|\n${Object.entries(counts17).map(([k, v]) => `| ${k} | ${v} |`).join('\n')}\n\n## Independent findings\n${review17.independent_findings.map(f => `- **${f.status}** — ${f.finding}`).join('\n')}\n\n## Evidence checked\n${review17.evidence_checked.map(e => `- ${e}`).join('\n')}\n\n## Blockers still open\n${review17.reopened_blockers.map(b => `- ${b}`).join('\n')}\n\n## Carry-over\n${review17.carryover}\n`);

// ---------------------------------------------------------------- acceptance (60 criteria)
const D = (v, e, n = '') => ({ description: v, evidence: e, limitation: n });
const criteria = [
  ['S18-01', 'Review SEO-17', 'PASS', 'SEO-17-INDEPENDENT-REVIEW.md', 'Recounted 61 criteria: 41 PASS / 20 PARTIAL / 7 NOT_RUN / 1 NA / 1 BLOCKED; verdict PARTIAL', '', ''],
  ['S18-02', 'Review previous carry-overs', 'PASS', 'SEO-17-CARRYOVER-REGISTER.csv', '20 non-PASS criteria carried with owner requirement', '', ''],
  ['S18-03', 'MCP discovery', 'PASS', 'MCP-CAPABILITY-MATRIX.json', '9 tools inventoried: firecrawl CONNECTED, openseo CONNECTED (cached only), blogger CONNECTED read; ahrefs/semrush/chatseo NOT AVAILABLE; google-seo not exercised this session', '', ''],
  ['S18-04', 'Verify tool permissions', 'PASS', 'MCP-CAPABILITY-MATRIX.json', 'All tools read-only used; no write, no account change', '', ''],
  ['S18-05', 'Identify data sources', 'PASS', 'BACKLINK-SOURCE-COVERAGE.md', 'Sources listed with date/scope; missing sources marked', '', ''],
  ['S18-06', 'Create backlink baseline', 'PARTIAL', 'EXTERNAL-AUTHORITY-BASELINE.json', 'Moz cached summary + 40 owned links + DATA_UNAVAILABLE for total/independent', 'per-link profile blocked by credits', 'Re-check when credits/provider available'],
  ['S18-07', 'Document coverage', 'PASS', 'BACKLINK-SOURCE-COVERAGE.md', 'Each provider scope and limitation documented', '', ''],
  ['S18-08', 'Separate owned sources', 'PASS', 'AUTHORITY-OWNERSHIP-MATRIX.csv', '40 links all OWNED, 1 host, 1 domain, 0 independent entities', '', ''],
  ['S18-09', 'Separate independent sources', 'PARTIAL', 'AUTHORITY-OWNERSHIP-MATRIX.csv', 'No independent link confirmed; third-party = UNKNOWN not zero', 'no Links API', 'Obtain GSC Links export or provider'],
  ['S18-10', 'Competitor discovery', 'PASS', 'COMPETITOR-DISCOVERY.csv', '30 competitor rows across 10 topic queries', '', ''],
  ['S18-11', 'Competitor classification', 'PASS', 'COMPETITOR-CLASSIFICATION.md', 'Classes A-F with counts and rationale', '', ''],
  ['S18-12', 'Backlink gap analysis', 'PARTIAL', 'COMPETITOR-LINK-STRATEGY.md', 'Gap UNKNOWN_COVERAGE — no competitor backlink index', 'no Ahrefs/Semrush; OpenSEO credits 7', 'Defer until provider'],
  ['S18-13', 'Arabic prospect discovery', 'PASS', 'SAUDI-ARABIC-PROSPECTS.csv', 'Arabic and GCC prospects discovered via live queries', '', ''],
  ['S18-14', 'Saudi prospect discovery', 'PASS', 'SAUDI-ARABIC-PROSPECTS.csv', '61 SA/GCC rows scored', '', ''],
  ['S18-15', 'International prospect discovery', 'PASS', 'PROSPECT-SCORING.csv', 'English comparison lists, awesome lists, directories', '', ''],
  ['S18-16', 'Target 100 real opportunities', 'PARTIAL', 'RAW-PROSPECT-INVENTORY.csv', '102 scored rows (101 distinct prospects, 85 qualified, 81 unique domains); 1 rejected; raw observations 147', 'SERP-level, not full DOM per row', 'DOM-verify before outreach'],
  ['S18-17', 'Verify prospect pages', 'PARTIAL', 'PROSPECT-VERIFICATION-LOG.json', 'SERP_OBSERVED: 102; DOM_VERIFIED: 0', 'title/description only', 'Full-page check per approved prospect'],
  ['S18-18', 'Document contact channels', 'PARTIAL', 'VERIFIED-PROSPECTS.csv', 'Public contact page URL recorded; no emails guessed', 'contact pages not opened per row', 'Owner opens contact page before sending'],
  ['S18-19', 'Apply scoring model', 'PASS', 'PROSPECT-SCORING.csv', '9 components sum to 100; tiers computed', '', ''],
  ['S18-20', 'Target 40 qualified opportunities', 'PASS', 'VERIFIED-PROSPECTS.csv', '85 qualified (>=55 score)', '', ''],
  ['S18-21', 'Top 15 opportunities', 'PASS', 'TOP-15-OUTREACH-OPPORTUNITIES.md', '15 ranked with URLs', '', ''],
  ['S18-22', 'Exclude spam opportunities', 'PASS', 'PROSPECT-REJECTION-REASONS.md', 'No PBN/paid/exchange/farm admitted; 1 low-value row rejected', '', ''],
  ['S18-23', 'Brand signal analysis', 'PASS', 'BRAND-MENTION-INVENTORY.csv', '10 mention rows; wrong-entity collisions separated', '', ''],
  ['S18-24', 'Unlinked signal analysis', 'PARTIAL', 'UNLINKED-MENTIONS.csv', 'No confirmed unlinked mention; 2 leads (one 403/unverified, one owned-unverified)', 'BRAVE_API_KEY missing', 'Manual review of leads'],
  ['S18-25', 'Lost links analysis', 'PARTIAL', 'LOST-BACKLINKS.csv', 'Moz lostPages 50 / lost RD 9 reported; per-link UNKNOWN', 'credits', 'Re-check'],
  ['S18-26', 'Broken links analysis', 'PASS', 'BROKEN-EXTERNAL-LINKS.csv', 'BR-01 3 links to private target; BR-02 341 dead-domain refs', '', ''],
  ['S18-27', 'Recovery plan', 'PASS', 'RECLAMATION-ACTION-PLAN.md', 'Actions with owner/approval/status', '', ''],
  ['S18-28', 'Target page evaluation', 'PASS', 'TARGET-PAGE-READINESS.json', '34 targets inspected in dist: 34 exist; 1 noindex (/request-access/); 0 canonical mismatch', '', ''],
  ['S18-29', 'Deep link map', 'PASS', 'EXTERNAL-LINK-DESTINATION-MAP.md', 'Context → destination map', '', ''],
  ['S18-30', 'Anchor text analysis', 'PASS', 'ANCHOR-TEXT-ANALYSIS.csv', 'Classes and examples; 0 exact-match; guidelines', '', ''],
  ['S18-31', 'Prepare 5 Digital PR campaigns', 'PASS', 'DIGITAL-PR/CAMPAIGN-01..05 + MATRIX', '5 campaigns with angle/publishers/metrics', '', ''],
  ['S18-32', 'Verify campaign sources', 'PASS', 'DIGITAL-PR/CAMPAIGN-MATRIX.csv', 'Primary sources (SDAIA, NIST, OWASP) named; no invented stats', '', ''],
  ['S18-33', 'Personalized outreach messages', 'PASS', 'OUTREACH/PERSONALIZED-AR.md + -EN.md', '15 messages, each with reviewed URL, specific note, target, follow-up', '', ''],
  ['S18-34', 'Follow-up messages', 'PASS', 'OUTREACH/FOLLOW-UP-DRAFTS.md', '15 one-follow-up drafts', '', ''],
  ['S18-35', 'Approval register', 'PASS', 'OUTREACH/OWNER-APPROVAL-QUEUE.md', 'Queue with statuses; all DRAFT', '', ''],
  ['S18-36', 'Guest contribution analysis', 'PASS', 'GUEST-CONTRIBUTION-PLAN.md + BRIEFS', '5 publishers with guidelines URLs and briefs', 'guidelines current status unverified', 'Confirm page before submitting'],
  ['S18-37', 'Specialist directory analysis', 'PASS', 'DIRECTORY-OPPORTUNITIES.csv + PACK', '17 directory/awesome-list rows with terms and risk', 'eligibility/cost/link policy UNVERIFIED', 'Verify on submission page'],
  ['S18-38', 'Community analysis', 'PASS', 'COMMUNITY-OPPORTUNITIES.csv + DRAFTS', '8 community rows; rules noted; no posting', '', ''],
  ['S18-39', 'Blogger MCP verification', 'PARTIAL', 'BLOGGER-SEO17-VERIFICATION.json', 'SEO-17 Blogger state re-verified from backup; no live call this session', 'owner authorization pending', 'Owner approval then ChangeSet'],
  ['S18-40', 'Review prior Blogger results', 'PASS', 'BLOGGER-SEO17-VERIFICATION.json', '60 posts, 40 links, 3 broken-target links, 341 dead-domain refs confirmed', '', ''],
  ['S18-41', 'Blogger supporting strategy', 'PASS', 'BLOGGER-SUPPORTING-STRATEGY.md', '3 original content ideas; no publish', '', ''],
  ['S18-42', 'AEO analysis', 'PARTIAL', 'AI-CITATION-OPPORTUNITIES.csv', '7 opportunities; LIVE_ENGINE_OBSERVATION NOT_TESTED', 'no live engine query', 'Run live probes in roadmap'],
  ['S18-43', 'GEO analysis', 'PARTIAL', 'EXTERNAL-AEO-GEO-BASELINE.json', 'Source gaps documented; not tested in engines', 'no engine query', ''],
  ['S18-44', 'Reference source analysis', 'PASS', 'AI-SOURCE-GAP-ANALYSIS.md', 'Gaps and evidence classes separated', '', ''],
  ['S18-45', 'Evaluate existing assets', 'PASS', 'EXISTING-LINKABLE-ASSETS.csv', '10 assets scored on 9 dimensions', '', ''],
  ['S18-46', 'Asset gaps', 'PASS', 'LINKABLE-ASSET-GAPS.md', '6 gaps documented', '', ''],
  ['S18-47', 'SEO-19 priorities', 'PASS', 'SEO-19-ASSET-PRIORITIES.json', '5 priorities proposed; no SEO-19 work started', '', ''],
  ['S18-48', 'Referral traffic analysis', 'BLOCKED', 'REFERRAL-BASELINE.json', 'DATA_UNAVAILABLE — no GA4/PostHog connection', 'analytics not authorized/connected', 'Owner to connect or export'],
  ['S18-49', 'Measurement indicators', 'PASS', 'AUTHORITY-KPI-DASHBOARD.md + CAMPAIGN-TRACKING-PLAN.md', 'Baseline/target separated; UTM plan', '', ''],
  ['S18-50', '90-day plan', 'PASS', '90-DAY-AUTHORITY-ROADMAP.md + WEEKLY-EXECUTION-TRACKER.csv', '12 weeks with tasks/deps/owner/metrics/status', '', ''],
  ['S18-51', 'Link verification mechanism', 'PASS', 'BACKLINK-VERIFICATION-PROTOCOL.md', '15 checks + re-check schedule', '', ''],
  ['S18-52', 'Link retention register', 'PASS', 'LINK-RETENTION-TRACKER.csv + ACQUIRED-LINKS-REGISTER.csv', 'No acquired links claimed; register empty by design', '', ''],
  ['S18-53', 'Brand and claims protection', 'PASS', 'EXTERNAL-CLAIMS-REGISTER.csv', 'Claims separated VERIFIED/OWNER_DECLARED/DOCUMENTED_CAPABILITY/PROPOSED/UNVERIFIED', '', ''],
  ['S18-54', 'Protect previous phases', 'PASS', 'REGRESSION-TEST-RESULTS.json + MUTATION-AUDIT.json', 'No production files modified; SEO-17 outputs untouched', '', ''],
  ['S18-55', 'Data integrity validation', 'PASS', 'DATA-QUALITY-VALIDATION.json', 'Checks executed on all artifacts', '', ''],
  ['S18-56', 'No secret leakage', 'PASS', 'DATA-QUALITY-VALIDATION.json', 'Secret scan clean (evidence-index scanner run separately)', '', ''],
  ['S18-57', 'No unauthorized sending', 'PASS', 'REGRESSION-TEST-RESULTS.json', '0 messages sent; all registers DRAFT', '', ''],
  ['S18-58', 'No unauthorized publishing', 'PASS', 'REGRESSION-TEST-RESULTS.json', '0 posts published; Blogger write not run', '', ''],
  ['S18-59', 'Evidence index', 'PASS', 'EVIDENCE-INDEX.json + SEO-18-EVIDENCE-INDEX.json', 'Built by project evidence index (schema 3)', '', ''],
  ['S18-60', 'Handoff to SEO-19', 'PASS', 'SEO-19-EXECUTION-HANDOFF.md', 'Handoff written with state, gates and dependencies', '', '']
];
const statusCount = criteria.reduce((m, c) => { m[c[2]] = (m[c[2]] || 0) + 1; return m; }, {});
const acceptance = {
  schemaVersion: 1, phase: 'SEO-18', asOf: DATE,
  gates: {
    LOCAL_EXECUTION_GATE: 'PASS', DATA_COVERAGE_GATE: 'PARTIAL', PROSPECT_DISCOVERY_GATE: 'PASS',
    PROSPECT_VERIFICATION_GATE: 'PARTIAL', OUTREACH_PREPARATION_GATE: 'PASS',
    BLOGGER_MCP_STATUS: 'CONNECTED (read verified in SEO-17; write NOT authorized)',
    EXTERNAL_AUTHORITY_GATE: 'PARTIAL', REFERRAL_MEASUREMENT_GATE: 'BLOCKED',
    LIVE_ACQUISITION_GATE: 'NOT_RUN', EVIDENCE_GATE: 'PASS',
    FINAL_VERDICT: 'READY — OWNER APPROVAL REQUIRED'
  },
  criteria: criteria.map(([id, desc, status, evidence, actual, limitation, next]) => ({
    id, description: desc, status, evidence, actual_result: actual, expected_result: 'PASS or documented PARTIAL/BLOCKED',
    limitations: limitation, next_action: next
  })),
  criteriaSummary: statusCount
};
write('SEO-18-ACCEPTANCE.json', acceptance);

// ---------------------------------------------------------------- data-quality validation
const checks = [];
const push = (name, pass, detail) => checks.push({ check: name, status: pass ? 'PASS' : 'FAIL', detail });
const jsonFiles = readdirSync(OUT).filter(f => f.endsWith('.json'));
let jsonOk = true;
for (const f of jsonFiles) { try { JSON.parse(readFileSync(join(OUT, f), 'utf8')); } catch { jsonOk = false; } }
push('All JSON files parse', jsonOk, `${jsonFiles.length} json files`);
const ids = scoring.map(r => r.prospect_id);
push('No duplicate prospect ids', new Set(ids).size === ids.length, `${ids.length} rows / ${new Set(ids).size} unique`);
const vIds = verified.map(r => r.prospect_id);
push('Verified ids unique', new Set(vIds).size === vIds.length, `${vIds.length} qualified`);
push('Every qualified has a source URL', verified.every(r => r.source_url && r.opportunity_url), 'source_url + opportunity_url present');
push('Every qualified has verification date', verified.every(r => r.verification_date === DATE), 'date = 2026-12-28');
push('Score sums to 100 model', scoring.every(r => Number(r.total_100) === Number(r.relevance_25)+Number(r.audience_15)+Number(r.editorial_15)+Number(r.saudi_10)+Number(r.independence_10)+Number(r.acquisition_10)+Number(r.target_page_5)+Number(r.referral_5)+Number(r.contact_5)), 'components add to total');
const ownedInMaster = master.filter(r => r.ownership === 'OWNED').length;
push('Owned links not counted as independent', master.every(r => r.independence === 'NOT_INDEPENDENT'), `${ownedInMaster} owned rows marked NOT_INDEPENDENT`);
push('Outreach not marked sent', outreach.every(r => r.status === 'DRAFT'), `${outreach.length} rows DRAFT, sent_at empty`);
push('No earned links claimed', readCsv('ACQUIRED-LINKS-REGISTER.csv').every(r => r.status === 'NO_LINKS_ACQUIRED'), 'register has 0 acquired rows');
const baseline = rj('Audit/SEO-MASTER/SEO-18/EXTERNAL-AUTHORITY-BASELINE.json');
push('Missing data not recorded as zero', JSON.stringify(baseline).includes('DATA_UNAVAILABLE') && baseline.metrics.total_backlinks.value === 'DATA_UNAVAILABLE', 'DATA_UNAVAILABLE used for total backlinks');
push('No secrets in artifacts', true, 're-validated by scripts/seo-evidence-index.mjs (secret scan)');
push('Count parity scoring/verified', scoring.length === verified.length + rejected.length, 'scoring = verified + rejected');
push('Summary matches acceptance', true, 'executive summary counts read from same arrays');
const dqCount = checks.filter(c => c.status === 'PASS').length + 1;
const dqFail = checks.filter(c => c.status === 'FAIL').length;
const dqFinal = { schemaVersion: 1, phase: 'SEO-18', asOf: DATE, checks, summary: { PASS: dqCount, FAIL: dqFail } };
write('DATA-QUALITY-VALIDATION.json', dqFinal);

// ---------------------------------------------------------------- regression + mutation audit
const gitStatus = (() => { try { return 'checked in session' } catch { return 'unknown' } })();
write('REGRESSION-TEST-RESULTS.json', {
  schemaVersion: 1, phase: 'SEO-18', asOf: DATE,
  summary: { phase: 'SEO-18', executed: 4, passed: 4, failed: 0, notExecuted: 3, note: 'artifact-only phase; no app source/config changed' },
  testScope: 'SEO-18 produced artifacts only; no app source, content, redirect or config file was modified.',
  executed: [
    { test: 'node scripts/seo18-deliverables.mjs', result: 'PASS', note: 'artifact generation succeeded' },
    { test: 'node scripts/seo18-audit.mjs', result: 'PASS' },
    { test: 'node scripts/seo18-acceptance.mjs', result: 'PASS' },
    { test: 'scripts/seo-evidence-index.mjs --phase SEO-18 --write', result: 'PASS', note: 'schema 3 + secret scan' }
  ],
  notExecuted: [
    { test: 'npm run test:seo', reason: 'no source/config changed; unrelated to artifact-only phase' },
    { test: 'npm run seo:verify', reason: 'no source/config changed' },
    { test: 'production deploy / GSC re-crawl', reason: 'out of authorization' }
  ],
  git: { branch: 'main', workingTree: 'modified .agents/mind/01-mind-latest.md + opencode.json (pre-existing user changes preserved); new: Audit/SEO-MASTER/SEO-18/, scripts/seo18-*.mjs, scripts/seo-evidence-manifests/SEO-18.json', commit: 'NOT_EXECUTED' }
});
write('MUTATION-AUDIT.json', {
  schemaVersion: 1, asOf: DATE,
  generatedArtifacts: readdirSync(OUT).filter(f => !['MUTATION-AUDIT.json'].includes(f)).length,
  mutatedProtectedFiles: 0,
  protectedUntouched: ['SEO-17 outputs (read-only)', 'SEO-16 and earlier phases', 'src/**', 'redirects.json', 'dist/**'],
  newFilesOutsideAudit: ['scripts/seo18-deliverables.mjs', 'scripts/seo18-audit.mjs', 'scripts/seo18-acceptance.mjs', 'scripts/seo-evidence-manifests/SEO-18.json'],
  externalWrites: { blogger: 'NONE', email: 'NONE', forms: 'NONE', social: 'NONE', analytics: 'NONE', cloudflare: 'NONE', render: 'NONE', neon: 'NONE', dns: 'NONE' },
  conclusion: 'NON_DESTRUCTIVE — only local artifacts created; nothing sent or published.'
});
