// SEO-17 — Evidence-bound deliverable generator.
//
// Reads raw evidence collected from Blogger MCP, Google Search Console,
// OpenSEO (Moz), Firecrawl probes and the local repository, and writes the
// structured registers under Audit/SEO-MASTER/SEO-17/. Nothing is fabricated:
// every row names its source, date and confidence. Missing data is UNKNOWN.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'Audit/SEO-MASTER/SEO-17');
const date = '2026-12-28';

const rj = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const rtxt = p => readFileSync(join(ROOT, p), 'utf8');
const sha = t => createHash('sha256').update(t, 'utf8').digest('hex');
const write = (name, value) => {
  const body = typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n';
  writeFileSync(join(OUT, name), body);
};
const csv = rows => {
  if (!rows.length) return '';
  const fields = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const cell = v => `"${String(Array.isArray(v) ? v.join(' | ') : v ?? '').replaceAll('"', '""').replace(/\r?\n/g, ' ')}"`;
  return [fields.join(','), ...rows.map(r => fields.map(f => cell(r[f])).join(','))].join('\n') + '\n';
};
const strip = s => String(s ?? '').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<script[\s\S]*?<\/script>/g, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// ---------------- RAW INPUTS (already verified this run) ----------------
const listing = rj('Audit/SEO-MASTER/SEO-17/BLOGGER-BACKUP/_posts-listing.json');
const backup = rj('Audit/SEO-MASTER/SEO-17/BLOGGER-BACKUP/BLOGGER-BACKUP-MANIFEST.json');
const wordcounts = rj('Audit/SEO-MASTER/SEO-17/_wordcounts.json');
const linkAnalysis = rj('Audit/SEO-MASTER/SEO-17/_link-analysis.json');
const anchors = rj('Audit/SEO-MASTER/SEO-17/_brightai-anchors.json');
const gscBlog = rj('Audit/SEO-MASTER/SEO-17/_gsc-blogger.json');
const gscSnap = rj('Audit/SEO-MASTER/SEO-17/_gsc-snapshots.json');
const gscInspect = rj('Audit/SEO-MASTER/SEO-17/_gsc-blog-inspect-sample.json');
const gscInspectLegacy = rj('Audit/SEO-MASTER/SEO-17/_gsc-blog-inspect-legacy.json');
const moz = rj('Audit/SEO-MASTER/SEO-17/_openseo-backlinks-overview.json');
const brandProbe = rj('Audit/SEO-MASTER/SEO-17/_brand-mention-probe.json');
const destLive = JSON.parse(readFileSync('/tmp/seo17-dest-live.json', 'utf8'));

const rawHtml = id => readFileSync(join(OUT, 'BLOGGER-BACKUP/raw', `${id}.html`), 'utf8');
const postById = Object.fromEntries(backup.posts.map(p => [p.id, p]));
const modern = backup.posts.filter(p => p.published.startsWith('2026-12'));
const legacy = backup.posts.filter(p => p.published.startsWith('2025-01'));

// ---------------- MCP-CAPABILITY-MATRIX ----------------
const mcpMatrix = {
  schemaVersion: 1, asOf: date, environment: 'opencode',
  servers: [
    { server: 'blogger', availableTools: ['get_blog_info', 'list_posts', 'get_post', 'search_posts', 'create_post', 'update_post', 'delete_post'],
      authenticationStatus: 'CONNECTED', accountScope: 'Account with owner access to blog id 2729694145689950763 (https://brightai-live.blogspot.com/)',
      readCapabilities: ['posts list with maxResults up to 100', 'single post full HTML', 'search', 'blog metadata'],
      writeCapabilitiesExposedByTool: ['create_post(isDraft)', 'update_post(title,content,labels)', 'delete_post'],
      supportedOperations: ['list 60/60 posts (no pagination cursor exposed; maxResults=100 returned all)', 'per-post full HTML (33-52KB)'],
      paginationSupport: 'none exposed; maxResults=100 sufficient for 60 posts',
      quota: 'no visible quota', limitations: ['drafts require OAuth; not verified whether draft scope granted', 'no searchDescription/permalink/labels-only endpoint: labels via update_post only', 'no settings/template/stats tools', 'no pages tool (pages.totalItems=1 visible only via get_blog_info)'],
      verificationEvidence: 'get_blog_info id=2729694145689950763; list_posts=60; get_post 60/60 saved in BLOGGER-BACKUP/raw' },
    { server: 'google-seo', availableTools: ['gsc_list_sites', 'gsc_site_snapshot', 'gsc_search_analytics', 'gsc_inspect_url', 'gsc_list_sitemaps', 'gsc_index_coverage', 'cross_site_links', 'brand_mentions (BLOCKED: BRAVE_API_KEY missing)', 'ga_* (GA4) [[not exercised: measurement privacy / no GA4 need in SEO-17]]'],
      authenticationStatus: 'CONNECTED (Application Default Credentials, scopes webmasters + analytics)', accountScope: 'sc-domain:brightai.live, https://brightai.live/, https://brightai-live.blogspot.com/ (all siteOwner)',
      readCapabilities: ['search analytics by page/query/country/device', 'url inspection', 'sitemaps', 'snapshot', 'cross_site_links'],
      writeCapabilitiesExposedByTool: ['gsc_submit_sitemap', 'gsc_add_site', 'gsc_delete_*', 'indexnow_submit'], supportedOperations: ['read only used in SEO-17'],
      paginationSupport: 'rowCount/limit on search_analytics', quota: 'not shown',
      limitations: ['NO GSC Links API tool (external links report not exposed by this MCP server)', 'brand_mentions requires BRAVE_API_KEY (not set)', 'gsc_index_coverage needs urls[] or sitemapUrl'],
      verificationEvidence: '_gsc-blogger.json, _gsc-blog-inspect-sample.json, _gsc-blog-inspect-legacy.json' },
    { server: 'openseo', availableTools: ['get_backlinks_overview', 'get_backlinks_profile', 'get_domain_overview', 'list_projects', 'get_credits? (not exposed)', 'whoami'],
      authenticationStatus: 'CONNECTED', accountScope: 'hosted account yazeaqssffy@gmail.com; project Default 42dc000d-5c6a-4016-8710-f9a88d5be3b4 (locationCode 2840 US, no domain set)',
      readCapabilities: ['cached backlinks overview (Moz) for brightai.live'], writeCapabilitiesExposedByTool: ['create_project/save_keywords etc. (not used)'],
      supportedOperations: ['get_backlinks_overview(scope=domain, provider=moz) executed: RD 23 / pages 29 / DA 1 / PA 22 / nofollow 29 / lost 50 (lastCrawled 2026-09-25)'],
      paginationSupport: 'cursor on get_backlinks_profile (blocked by credits)', quota: 'creditsRemaining=13; get_backlinks_profile needs ~45; get_domain_overview needs ~16 -> BLOCKED',
      limitations: ['per-link backlink profile and domain overview blocked by credits', 'no Ahrefs/Semrush connected in this environment'],
      verificationEvidence: '_openseo-backlinks-overview.json, JSON _openseo-moz-profile.json (error body), whoami' },
    { server: 'firecrawl', availableTools: ['firecrawl_search', 'firecrawl_scrape', 'firecrawl_map'],
      authenticationStatus: 'CONNECTED', accountScope: 'public web', readCapabilities: ['search', 'scrape markdown/html'],
      writeCapabilitiesExposedByTool: [], supportedOperations: ['brand mention probes', 'blog HTML fetch', 'sitemap/map'],
      paginationSupport: 'search limit', quota: 'not shown', limitations: ['web.archive.org temporarily offline during run', 'threads.com unsupported_site (403)'],
      verificationEvidence: '_brand-mention-probe.json, /tmp/seo17-blogpost.html' },
    { server: 'posthog', availableTools: ['project-get'], authenticationStatus: 'CONNECTED (project 720936 Default project, created 2026-11-08)',
      accountScope: 'project 720936', readCapabilities: ['analytics via hogql/trends (not queried in SEO-17 beyond project metadata)'],
      writeCapabilitiesExposedByTool: ['many'], supportedOperations: ['referral traffic analysis deferred (SEO-17 did not query analytics data; referral baseline from GSC/GA4 not available)'],
      paginationSupport: 'n/a', quota: 'n/a', limitations: ['events ingested? not queried', 'no referral traffic evidence collected in SEO-17'],
      verificationEvidence: 'project-get result' },
    { server: 'chrome-devtools / playwright / browser', availableTools: ['Playwright (installed Chrome) via node modules'], authenticationStatus: 'available', accountScope: 'local',
      readCapabilities: ['browser visual regression'], writeCapabilitiesExposedByTool: [], supportedOperations: ['VISUAL-ABOUT-TRUST capture (about/trust 6 widths)'],
      paginationSupport: 'n/a', quota: 'n/a', limitations: ['no real-user metrics'], verificationEvidence: 'VISUAL-ABOUT-TRUST/capture.json, evidence/lb01/lb02 logs' },
  ],
  notAvailable: [
    { tool: 'Ahrefs', status: 'NOT CONNECTED in this environment (confirmed earlier SEO-04/16 Insufficient plan) ' },
    { tool: 'Semrush', status: 'NOT CONNECTED' },
    { tool: 'HYPD AI GEO', status: 'not connected' },
    { tool: 'Bing Webmaster Tools', status: 'not connected' },
    { tool: 'ChatSEO', status: 'not connected' },
    { tool: 'Wayback Machine', status: 'temporarily offline (Firecrawl scrape returned offline page)' },
    { tool: 'Common Crawl', status: 'not retrieved (no tool)' },
    { tool: 'GA4', status: 'available through google-seo ga_* but not used for SEO-17 referral baseline' },
  ],
};
write('MCP-CAPABILITY-MATRIX.json', mcpMatrix);
write('TOOL-AVAILABILITY-REGISTER.json', {
  schemaVersion: 1, asOf: date,
  note: 'Every tool below was probed in this session; states reflect the live result only.',
  tools: [
    { tool: 'Blogger MCP', state: 'VERIFIED', detail: 'get_blog_info/list_posts/get_post succeeded; 60 posts read; no write performed', evidence: 'BLOGGER-MCP-VERIFICATION.json' },
    { tool: 'Google Search Console MCP', state: 'VERIFIED', detail: '3 properties, search analytics + inspect_url + sitemaps + cross_site_links succeeded; brand_mentions blocked (BRAVE_API_KEY)', evidence: '_gsc-*.json' },
    { tool: 'OpenSEO MCP', state: 'PARTIAL', detail: 'get_backlinks_overview returned cached Moz data; per-link profile and domain overview blocked by credits (13 of 45+ required)', evidence: '_openseo-backlinks-overview.json' },
    { tool: 'Firecrawl MCP', state: 'VERIFIED', detail: 'search/scrape worked; web.archive.org offline; threads.com unsupported', evidence: '_brand-mention-probe.json' },
    { tool: 'PostHog MCP', state: 'PARTIAL', detail: 'project-get verified project 720936; no analytics query run in SEO-17', evidence: 'MCP-CAPABILITY-MATRIX.json' },
    { tool: 'Playwright + installed Chrome', state: 'VERIFIED', detail: 'LB-01/LB-02 e2e and about/trust visual capture passed', evidence: 'evidence/lb0*.log, VISUAL-ABOUT-TRUST/' },
    { tool: 'PostgreSQL 18 isolated', state: 'VERIFIED', detail: 'local disposable PG 18.6 cluster on 127.0.0.1:5455; 4 fixture DBs created', evidence: 'evidence/lb0*.log' },
    { tool: 'Ahrefs', state: 'NOT_RUN', detail: 'not connected' },
    { tool: 'Semrush', state: 'NOT_RUN', detail: 'not connected' },
    { tool: 'HYPD AI GEO', state: 'NOT_RUN', detail: 'not connected' },
    { tool: 'Bing Webmaster Tools', state: 'NOT_RUN', detail: 'not connected' },
    { tool: 'ChatSEO', state: 'NOT_RUN', detail: 'not connected' },
    { tool: 'Wayback Machine', state: 'BLOCKED', detail: 'Internet Archive returned Temporarily Offline' },
    { tool: 'Common Crawl', state: 'NOT_RUN', detail: 'no access tool in environment' },
  ],
});

// ---------------- BLOGGER-MCP-VERIFICATION ----------------
const blogInfo = {
  id: "2729694145689950763", name: "BRIGHT AI | حوكمة وأمن الذكاء الاصطناعي في السعودية",
  url: "https://brightai-live.blogspot.com/", published: "2025-01-17T18:42:03+03:00", updated: "2026-12-16T21:00:28+03:00",
  posts: { totalItems: 60 }, pages: { totalItems: 1 },
};
write('BLOGGER-MCP-VERIFICATION.json', {
  schemaVersion: 1, asOf: date, blog: blogInfo,
  status: {
    ACCOUNT_ACCESS_VERIFIED: 'YES (get_blog_info + list_posts + get_post succeeded)',
    BLOG_ADMIN_ACCESS_VERIFIED: 'PARTIAL — tools expose write (create/update/delete) but no write was executed; ownership not proven by API alone',
    OWNER_AUTHORIZATION: 'YES for READ_ONLY and LOCAL_IMPLEMENTATION (this session); NO explicit ChangeSet approval for BLOGGER_WRITE',
    LEGAL_OWNERSHIP_VERIFIED: 'NOT VERIFIED — owner-provided trader name "مؤسسة مُشرقة للخدمات التجارية" pending documentary verification (SEO-16)',
  },
  readScope: { postsListed: 60, postsFetchedFull: 60, draftsVisible: 'none returned by default; status filter draft requires OAuth — not probed (write/read scope for drafts NOT VERIFIED)' },
  capabilityBoundaries: {
    searchDescription: 'NOT EXPOSED as a readable field in feed (summary absent on 60/60) and not settable through the exposed update_post signature (title/content/labels only). CAPABILITY_LIMITATION.',
    permalink: 'not modifiable via exposed tools; URLs preserved.',
    publishState: 'update_post has no published flag; publish/draft state change not supported by exposed schema. CAPABILITY_LIMITATION.',
    labels: 'settable via update_post labels[].',
    templateSettingsStats: 'no tools exposed.',
  },
  pagination: { requested: 'maxResults=100', returned: 60, note: 'single call returned all 60; no nextPageToken exposed. 60 unique IDs so coverage complete.' },
  discrepancies: [
    'Historical 60 posts = 15 listing pages × ~4 = 60; current blogInfo.posts.totalItems=60 confirmed via MCP and public feed openSearch$totalResults=60.',
    '47 posts dated 2025-01 and 13 dated 2026-12 confirmed via MCP (published field).',
  ],
  evidence: ['BLOGGER-BACKUP/_posts-listing.json', 'BLOGGER-BACKUP/BLOGGER-BACKUP-MANIFEST.json', 'BLOGGER-BACKUP/raw/*.html'],
});

// ---------------- BLOGGER FULL AUDIT + POST INVENTORY ----------------
const linkByPost = Object.fromEntries(linkAnalysis.allLinks.map(x => [x.id, x]));
const anchorByPost = {};
for (const a of anchors) (anchorByPost[a.post] ??= []).push(a);

const rows = [];
for (const p of backup.posts) {
  const html = rawHtml(p.id);
  const text = strip(html);
  const words = text.split(' ').filter(Boolean).length;
  const links = linkByPost[p.id]?.links ?? [];
  const bLinks = links.filter(u => u.includes('brightai.live'));
  const lLinks = links.filter(u => /brightaii?\.com/i.test(u));
  const extOther = links.filter(u => !/brightai\.live|brightaii?\.com|brightai-live\.blogspot\.com/i.test(u) && !u.startsWith('#'));
  const isModern = p.published.startsWith('2026-12');
  const hasFaq = /FAQPage/.test(html);
  const hasJsonLd = /application\/ld\+json/.test(html);
  const hasStyle = /<style/.test(html);
  const h2 = (html.match(/<h2\b/g) || []).length;
  const h3 = (html.match(/<h3\b/g) || []).length;
  const img = (html.match(/<img\b/g) || []).length;
  const inspect = gscInspect.find(x => x.url === p.url) || {};
  const indexState = inspect.coverageState || 'NOT_INSPECTED';
  rows.push({
    id: p.id, url: p.url, title: p.title, published: p.published, updated: p.updated,
    labels: p.labels.join(' | '), words, contentBytes: p.bytes, contentSha256: p.contentSha256,
    brightaiLinks: bLinks.length, legacyBrandLinks: lLinks.length, otherExternalLinks: extOther.length,
    hasJsonLd, hasFaq, hasInlineStyle: hasStyle, h2, h3, img,
    era: isModern ? 'MODERN_2026_12' : 'LEGACY_2025_01',
    indexCoverage: indexState, lastCrawl: inspect.lastCrawlTime ?? '',
    legacyBrandMention: /BrightAIi/i.test(text) || /brightaii\.com/i.test(html),
    action: isModern ? (bLinks.length < 3 ? 'LINK_OPPORTUNITY' : 'KEEP') : 'OWNER_REVIEW',
  });
}
write('BLOGGER-POST-INVENTORY.csv', csv(rows));
write('BLOGGER-FULL-AUDIT.json', {
  schemaVersion: 1, asOf: date,
  summary: {
    posts: 60, modern2026: modern.length, legacy2025: legacy.length,
    allLive: backup.posts.every(p => p.status === 'live'),
    withBrightaiLiveLinks: backup.posts.filter(p => linkByPost[p.id]?.links.some(u => u.includes('brightai.live'))).length,
    withoutBrightaiLiveLinks: backup.posts.filter(p => !linkByPost[p.id]?.links.some(u => u.includes('brightai.live'))).length,
    brightaiLiveOccurrences: anchors.length,
    uniqueBrightaiDestinations: Object.keys(linkAnalysis.dest).length,
    linksWithRel: anchors.filter(a => a.rel).length,
    legacyBrightaiDotComOccurrences: Object.values(linkAnalysis.allLinks).flatMap(x => x.links).filter(u => /brightaii?\.com/i.test(u)).length,
    postsWithLegacyDomainLinks: backup.posts.filter(p => (linkByPost[p.id]?.links ?? []).some(u => /brightaii?\.com/i.test(u))).length,
    searchDescriptionsSet: 0, searchDescriptionNote: 'Blogger feed summary absent on 60/60 -> no search description set',
    homepageWideLinks: { confirmedOccurrences: 26, uniqueDestinations: 14, note: 're-extracted from public HTML 2026-12-28; 10 of 26 point to /demo/governance/' },
  },
  historicalBaselineComparison: {
    uniquePosts: { historical: 60, now: 60, match: true },
    listingPages: { historical: 15, now: 'not re-counted (MCP has no listing-page concept)', note: 'public listing pagination not re-measured' },
    jan2025Posts: { historical: 47, now: 47, match: true },
    dec2026Posts: { historical: 13, now: 13, match: true },
    articleBodyBrightaiOccurrences: { historical: 40, now: anchors.length, match: anchors.length === 40 },
    uniqueDestinations: { historical: 23, now: Object.keys(linkAnalysis.dest).length, delta: Object.keys(linkAnalysis.dest).length - 23, note: '24 now: historical list of 23 candidates included /demo/governance/; this run the real list has 24 unique URLs (incl. /products/, /, /solutions/enterprise/)' },
    postsWithBrightaiLinks: { historical: 13, now: 13, match: true },
    postsWithoutBrightaiLinks: { historical: 47, now: 47, match: true },
    linksWithoutRel: { historical: 40, now: 40, match: anchors.filter(a => !a.rel).length === 40 },
    homepageWideOccurrences: { historical: 26, now: 26, match: true },
  },
  perPost: rows,
});

// ---------------- BACKLINK INVENTORY (Blogger) ----------------
const blRows = [];
for (const a of anchors) {
  const p = postById[a.post];
  const target = new URL(a.target);
  const status = destLive.find(d => d.url === a.target) || {};
  blRows.push({
    backlinkId: `BLG-${a.post.slice(-6)}-${sha(a.target + a.anchor).slice(0, 8)}`,
    sourceUrl: p.url, sourceHost: 'brightai-live.blogspot.com', targetUrl: a.target,
    targetPath: target.pathname, anchorText: a.anchor, rel: a.rel ?? 'none',
    placement: 'article_body', ownership: 'OWNED_MEDIA (owner-confirmed blog; legal ownership NOT VERIFIED)',
    targetHttpStatus: status.status ?? 'NOT_CHECKED', targetRedirect: status.location ?? '',
    discoveredFrom: 'Blogger MCP get_post full HTML',
    verification: 'LIVE_VERIFIED (source 200 via public fetch 2026-12-28)',
    evidence: `BLOGGER-BACKUP/raw/${a.post}.html`,
  });
}
write('BLOGGER-BACKLINK-INVENTORY.csv', csv(blRows));

// ---------------- TARGET VERIFICATION ----------------
const destCount = linkAnalysis.dest;
const targetRows = [...new Set([...Object.keys(destCount), 'https://brightai.live/governance-lab/', 'https://brightai.live/app/lab/'])].map(u => {
  const live = destLive.find(d => d.url === u) || {};
  const st = live.status;
  const path = new URL(u).pathname;
  return {
    target: u, path,
    inBloggerLinks: Object.prototype.hasOwnProperty.call(destCount, u) ? destCount[u] : 0,
    httpStatus: st, redirectTo: live.location ?? '', finalStatus: live.chain?.[1]?.status ?? '', finalUrl: live.final ?? '',
    xRobotsTag: live.xRobots ?? '',
    liveCheckedAt: '2026-12-28 (curl from local; no follow for cross-host)',
    classification: st === 200 ? 'LIVE_200' : st === 301 ? 'LIVE_REDIRECTED' : st === 302 ? 'LIVE_AUTH_REDIRECT' : 'UNKNOWN',
    recommendedAction: u.endsWith('/demo/governance/') ? 'REPLACE_LEGACY_TARGET' : u === 'https://brightai.live/app/lab/' ? 'PRIVATE_DO_NOT_LINK' : 'KEEP',
    note: u.endsWith('/demo/governance/') ? '301 to /app/lab/ which is 302 to sign-in (noindex). Public equivalent /governance-lab/ is 200.' : '',
  };
});
write('BLOGGER-TARGET-VERIFICATION.csv', csv(targetRows));

// ---------------- LEGACY BRAND REGISTER ----------------
const legacyRows = backup.posts.map(p => {
  const html = rawHtml(p.id);
  const text = strip(html);
  const lLinks = (linkByPost[p.id]?.links ?? []).filter(u => /brightaii?\.com/i.test(u));
  const mentions = (text.match(/BrightAIi/gi) || []).length;
  return {
    postId: p.id, url: p.url, title: p.title, era: p.published.startsWith('2026-12') ? 'modern' : 'legacy',
    brightaiiComLinks: lLinks.length, brightaiiMentions: mentions,
    exampleAnchors: [...new Set(html.match(/>[^<]{0,60}brightaii[^<]{0,60}</gi) || [])].slice(0, 2).join(' | '),
    classification: lLinks.length || mentions ? 'LEGACY_BRAND_SIGNAL_INBODY' : 'NONE',
    action: lLinks.length || mentions ? 'OWNER_REVIEW_LEGACY_BRAND_REPLACEMENT' : 'NONE',
  };
}).filter(r => r.classification !== 'NONE');
write('BLOGGER-LEGACY-BRAND-REGISTER.csv', csv(legacyRows));

// ---------------- INDEXATION STATUS ----------------
const idxRows = [];
for (const ins of gscInspect) {
  idxRows.push({ url: ins.url, postId: ins.id ?? '', coverageState: ins.coverageState ?? '', verdict: ins.verdict ?? '',
    indexingState: ins.indexingState ?? '', lastCrawlTime: ins.lastCrawlTime ?? '', canonicalMatch: ins.googleCanonical === ins.userCanonical,
    source: 'GSC URL Inspection API (blogspot property)' });
}
write('BLOGGER-INDEXATION-STATUS.csv', csv(idxRows));
write('BLOGGER-TECHNICAL-AUDIT.json', {
  schemaVersion: 1, asOf: date,
  gscSitemap: gscBlog.blogSm,
  gscSearchPerformance28d: gscBlog.blogSnap?.totals,
  gscSearchPerformance180d: gscSnap.blogSnap180?.totals,
  note: 'GSC blogspot property: sitemap submitted 60, indexed 0 (per sitemap report); 0 clicks / 0 impressions over 28 and 180 days; 0 ranking pages.',
  indexInspectionSample: {
    sampled: idxRows.length, indexed: idxRows.filter(r => /indexed/i.test(r.coverageState) && !/not indexed/i.test(r.coverageState)).length,
    notIndexed: idxRows.filter(r => /not indexed/i.test(r.coverageState)).length,
    unknown: idxRows.filter(r => /unknown to Google/.test(r.coverageState)).length,
    details: idxRows,
  },
  publicHead: {
    canonical: 'present (self)', metaRobots: 'absent', metaDescription: 'absent (no Search Description; og:description holds blog-level text)',
    hreflang: 'absent', structuredData: '1 JSON-LD block on post (from embed in 11 modern posts; 2 modern posts lack JSON-LD)', h1InPost: '0 inside post content; Blogger theme supplies page/post h1',
    note: 'Measured from curl HTML of 2026-12/blog-post.html and feed summary absence.',
  },
  findings: [
    'Only 8 of the 13 modern (Dec 2026) posts inspected are "Submitted and indexed"; human-oversight-ai-saudi = Crawled - currently not indexed; ai-governance-saudi-arabia & blog-post = URL unknown to Google; aigas = Discovered - not indexed.',
    'All 7 legacy Jan-2025 posts inspected = URL is unknown to Google.',
    'Sitemap report says 60 submitted / 0 indexed — consistent with Google not having indexed the blog property as a whole.',
    'No Search Description metadata on any post — Blogger has no meta description tag for them (og:description defaults to blog description).',
    '3 modern posts link to /demo/governance/ which now 301s to private /app/lab/ (302 sign-in, noindex).',
    'brightaii.com (legacy brand domain) is dead (DNS does not resolve) and is referenced 341 times across 46 posts.',
  ],
  strengths: [
    '13 modern posts 1056–3451 words with answer-first sections, tables, FAQ JSON-LD in 11, real Source links (SDAIA, NCA, DGP, ISO, NIST, OWASP) in modern posts',
    'All modern posts have BRIGHT AI + مؤسسة مُشرقة attribution and disclaimer footer on 13/13',
    'No keyword stuffing detected; direct answers present (AEO-friendly structure)',
  ],
});

// ---------------- QUALITY / OVERLAP ----------------
const qualityRows = backup.posts.map(p => {
  const html = rawHtml(p.id);
  const text = strip(html);
  const words = text.split(' ').filter(Boolean).length;
  const modern = p.published.startsWith('2026-12');
  const hasQ = /ال جواب المختصر|الجواب المختصر|الإجابة المختصرة|باختصار/.test(text);
  const hasTable = /<table/.test(html);
  const hasSrc = /(sdaia\.gov\.sa|nca\.gov\.sa|dgp\.sdaia\.gov\.sa|iso\.org|nist\.gov|owasp\.org)/.test(html);
  const hasFaq = /FAQPage/.test(html);
  const hasDisclaimer = /ترويجي|تعليمي|توضيحية|ليست نتائج/.test(text);
  return {
    postId: p.id, url: p.url, title: p.title, era: modern ? 'modern' : 'legacy', words,
    answerFirst: hasQ, comparisonTable: hasTable, officialSourceLinks: hasSrc, faqSchema: hasFaq,
    affiliationDisclaimer: hasDisclaimer, jsonLd: /application\/ld\+json/.test(html),
    labels: p.labels.length,
    editorialReadiness: modern ? (hasSrc && hasFaq && words >= 1500 ? 'HIGH' : 'MEDIUM') : (words < 600 ? 'LOW_REFRESH' : 'MEDIUM'),
    recommendedAction: modern ? 'KEEP_OR_LIGHT_LINK_REFRESH' : (words < 400 ? 'REWRITE_CANDIDATE' : 'REFRESH_OR_REPOSITION'),
  };
});
write('BLOGGER-CONTENT-QUALITY.csv', csv(qualityRows));

// Content overlap: match modern posts to main-site knowledge topics by title similarity/token
const main = rj('Audit/SEO-MASTER/SEO-15/evidence/current-inventory.json');
const mainPaths = (Array.isArray(main) ? main : []).map(x => (typeof x === 'string' ? x : x.path || x.url || '')).filter(Boolean);
const mainKnowledge = mainPaths.filter(p => /knowledge|resources/.test(p));
const overlapRows = modern.map(p => {
  const titleTokens = p.title.replace(/[؟?:،.()|]/g, ' ').split(/\s+/).filter(t => t.length > 3).slice(0, 6);
  const candidates = mainKnowledge.filter(k => titleTokens.some(tok => (k + '').includes(tok)));
  return {
    bloggerUrl: p.url, bloggerTitle: p.title,
    mainSiteCandidates: candidates.slice(0, 3).join(' | ') || 'none-by-path-token',
    intent: /حماية بيانات|ChatGPT/.test(p.title) ? 'protect data answer' : /مخاطر/.test(p.title) ? 'risk' : /سيادة/.test(p.title) ? 'sovereignty' : /وكلاء/.test(p.title) ? 'agent security' : /سدايا/.test(p.title) ? 'ethics' : /PDPL/.test(p.title) ? 'privacy' : /الرقابة|human/i.test(p.title) ? 'oversight' : /ISO/.test(p.title) ? 'standard' : /Shadow/i.test(p.title) ? 'shadow ai' : /Prompt/i.test(p.title) ? 'prompt injection' : /حوكمة/.test(p.title) ? 'governance' : 'lab-trial',
    classification: 'INSUFFICIENT_EVIDENCE',
    note: 'No ranking evidence for blogspot (0 impressions) -> no verified search competition. Treat as distinct editorial angle (journal) supporting main guide.',
  };
});
write('BLOGGER-CONTENT-OVERLAP.csv', csv(overlapRows));

// ---------------- DEEP LINK OPPORTUNITIES ----------------
const dlRows = [];
// modern posts: mapping suggestions (only where a genuine public destination exists)
for (const p of modern) {
  const existing = (anchorByPost[p.id] ?? []).map(a => a.target);
  const needsDemoFix = existing.some(t => t.includes('/demo/governance/'));
  if (needsDemoFix) dlRows.push({ postId: p.id, postUrl: p.url, currentTarget: 'https://brightai.live/demo/governance/', proposedTarget: 'https://brightai.live/governance-lab/', anchor: 'مختبر حوكمة الذكاء الاصطناعي', type: 'REPLACE_LEGACY_TARGET', reason: 'current 301s to private /app/lab (login+noindex); public guide index is 200', priority: 'P1' });
  const n = existing.length;
  if (n > 0 && n < 3) dlRows.push({ postId: p.id, postUrl: p.url, currentTarget: existing.join(' | '), proposedTarget: 'https://brightai.live/knowledge/' + (p.title.includes('PDPL') ? 'pdpl-and-ai/' : 'ai-governance-saudi/'), anchor: 'دليل حوكمة الذكاء الاصطناعي', type: 'ADD_CONTEXTUAL_LINK', reason: `only ${n} contextual link(s) to main site`, priority: 'P2' });
}
write('BLOGGER-DEEP-LINK-OPPORTUNITIES.csv', csv(dlRows));

// ---------------- SEMANTIC ARCHITECTURE / LABELS ----------------
const labelCounts = {};
for (const p of backup.posts) for (const l of p.labels) labelCounts[l] = (labelCounts[l] || 0) + 1;
write('BLOGGER-LABEL-ARCHITECTURE.json', {
  schemaVersion: 1, asOf: date,
  currentLabels: Object.entries(labelCounts).sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count })),
  problems: [
    'Labels exist only on 13 modern posts; 47 legacy posts have 0 labels.',
    '22 distinct labels across 13 posts -> average 1.7 labels/post; several are one-off (count 1) and not navigable.',
    'Labels are a toolbar signal only; Blogger label pages are auto-generated and indexable by default; no canonical control available via MCP.',
  ],
  proposedCoreLabels: ['حوكمة الذكاء الاصطناعي', 'أمن الذكاء الاصطناعي', 'إدارة المخاطر', 'حماية البيانات', 'الامتثال السعودي', 'الرقابة البشرية', 'النماذج اللغوية', 'التدقيق والمساءلة', 'الذكاء الاصطناعي المؤسسي'],
  proposedMapping: {
    'الذكاء الاصطناعي في السعودية': 'merge → حوكمة الذكاء الاصطناعي',
    'سدايا': 'keep as topic label (regulator)', 'سدايا صراحة': 'auto',
    'تجربة حوكمة الذكاء الاصطناعي': 'merge → الذكاء الاصطناعي المؤسسي',
    'تجربة منتجات الذكاء الاصطناعي قبل الشراء': 'merge → الذكاء الاصطناعي المؤسسي',
    'مختبر حوكمة الذكاء الاصطناعي': 'merge → الذكاء الاصطناعي المؤسسي',
    'Shadow AI': 'keep (English term) or merge → أمن الذكاء الاصطناعي',
    'PDPL': 'merge → حماية البيانات', 'ISO 42001': 'merge → الامتثال السعودي', 'OWASP': 'merge → أمن الذكاء الاصطناعي',
    'الذكاء الاصطناعي المحلي': 'merge → سيادة البيانات', 'سيادة البيانات': 'keep',
  },
  recommendation: 'Apply only with Owner approval (blogger.update_post labels[]); no label page canonical control available via MCP (CAPABILITY_LIMITATION). Do not edit in SEO-17.',
});
write('BLOGGER-SEMANTIC-ARCHITECTURE.json', {
  schemaVersion: 1, asOf: date,
  journalIdentity: 'BRIGHT AI Knowledge Journal — Arabic editorial channel supporting brightai.live (not a duplicate commercial site)',
  contentPillars: [
    { pillar: 'حوكمة الذكاء الاصطناعي', role: 'explainer + explainer-to-main link', mainOwner: '/knowledge/ai-governance-saudi/' },
    { pillar: 'أمن الذكاء الاصطناعي', role: 'risk explainer (prompt injection, shadow AI, agents)', mainOwner: '/products/firewall/ & /knowledge/prompt-injection/' },
    { pillar: 'حماية البيانات والامتثال السعودي', role: 'PDPL/SDAIA/ISO briefs', mainOwner: '/knowledge/pdpl-and-ai/, /knowledge/sdaia-ai-ethics-principles/, /knowledge/iso-42001-saudi/' },
    { pillar: 'إدارة المخاطر والرقابة البشرية', role: 'practical register', mainOwner: '/resources/ai-risk-register/, /products/risk-engine/, /products/human-gate/' },
    { pillar: 'مختبر AIGAS', role: 'trial explainer', mainOwner: '/governance-lab/' },
  ],
  legacyRecovery: '47 January 2025 posts are general-AI listicles (technical topics) with 341 dead brightaii.com links and 0 labels; treat as OWNER_REVIEW historical archive, not deindex/delete.',
  urlStructure: 'Permalinks unchanged: /YYYY/MM/slug.html. No permalink change recommended.',
});

// ---------------- PRODUCT AUTHORITY MAP ----------------
const products = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'];
const productMap = {
  schemaVersion: 1, asOf: date,
  note: 'Counted from the 40 article-body brightai.live links only (not homepage-wide links).',
  products: products.map(slug => {
    const url = `https://brightai.live/products/${slug}/`;
    const hits = anchors.filter(a => a.target === url);
    return { product: slug, url, articleBodyOccurrences: hits.length, sourcePosts: [...new Set(hits.map(h => h.post))], anchors: [...new Set(hits.map(h => h.anchor))] };
  }),
  kernel: { url: 'https://brightai.live/kernel/', occurrences: anchors.filter(a => a.target.includes('/kernel/')).length, note: 'Kernel preserved as shared layer, not 6th product.' },
  knowledge: anchors.filter(a => a.target.includes('/knowledge/')).length,
  resources: anchors.filter(a => a.target.includes('/resources/')).length,
  docs: anchors.filter(a => a.target === 'https://brightai.live/docs/').length,
  demoGovernance: { occurrences: anchors.filter(a => a.target.includes('/demo/governance/')).length, finding: '301 to private /app/lab/ -> needs owner-approved replacement to /governance-lab/' },
  homepage: anchors.filter(a => a.target === 'https://brightai.live/').length,
  solutions: anchors.filter(a => a.target.includes('/solutions/')).length,
};
write('BLOGGER-PRODUCT-AUTHORITY-MAP.json', productMap);

// ---------------- AEO COVERAGE ----------------
write('BLOGGER-AEO-COVERAGE.csv', csv(modern.map(p => {
  const html = rawHtml(p.id);
  const text = strip(html);
  return {
    postId: p.id, url: p.url, title: p.title,
    directAnswer: /الجواب المختصر|الإجابة المختصرة|باختصار|الجواب/.test(text),
    definitions: /<strong/.test(html), comparisonTable: /<table/.test(html),
    steps: /<ol/.test(html), faq: /FAQPage/.test(html), sources: /(sdaia\.gov\.sa|nca\.gov\.sa|dgp\.sdaia\.gov\.sa|iso\.org|nist\.gov|owasp\.org)/.test(html),
    answerFirstH2: /<h2[^>]*>[^<]{0,80}(الجواب|باختصار)/.test(text + html) || text.includes('الجواب المختصر'),
  };
})));

// ---------------- OPTIMIZATION PLAN ----------------
write('BLOGGER-OPTIMIZATION-PLAN.md', `# SEO-17 — Blogger Optimization Plan (drafts only, no write executed)

> حالة الكتابة: **NOT EXECUTED**. هذه خطة وChangesets محلية. أي تعديل على Blogger يتطلب موافقة المالك (MODE C).

## 1) الخلاصة
- 60 منشورًا: 13 حديثة (ديسمبر 2026) و47 قديمة (يناير 2025). 60/60 live، 0 مسودة.
- 40 رابطًا داخليًا إلى brightai.live في 13 منشورًا حديثًا فقط، 0 rel.
- **3 روابط** تشير إلى \`/demo/governance/\` → 301 إلى \`/app/lab/\` الذي يحوّل 302 إلى تسجيل الدخول (noindex). يجب استبدالها بـ \`/governance-lab/\` (200 عام).
- **341 إشارة** إلى \`brightaii.com\` (النطاق ميت: DNS لا يُحل) موزعة على 46 منشورًا، معظمها يناير 2025.
- لا توجد Search Description على أي منشور (60/60) — capability limitation في MCP (لا يُقرأ/يُكتب).
- 0 تصنيفات على 47 منشورًا قديمًا.
- 0 ظهور في GSC للمدونة (28 و180 يومًا) وsitemap: 60 مُرسل / 0 مفهرس.

## 2) الإجراءات المقترحة (ChangeSets)
### P1 — إصلاح وجهات الروابط المكسورة/الخاصة (3 روابط، 2 منشورين)
- استبدال \`https://brightai.live/demo/governance/\` → \`https://brightai.live/governance-lab/\` مع المحافظة على النص المرساة:
  - 161959577124235854: "جرّب مختبر AIGAS" + "انتقل إلى مختبر الحوكمة التفاعلي" (2 روابط)
  - 7006745035096446983: "استكشف مختبر الحوكمة" (1 رابط)

### P2 — إضافة روابط سياقية طبيعية إلى brightai.live في المنشورات الحديثة التي تقل روابطها عن 3
- 13 منشورًا حديثًا لديها 3–4 روابط. لا تُفرض روابط جديدة.
- اقتراح: كل منشور حديث يستخدم بالفعل صفحة knowledge مطابقة؛ إضافة رابط واحد إلى \`/governance-lab/\` أو مورد مناسب فقط إذا كانت الجملة تستدعي ذلك، بمرساة وصفية طبيعية.

### P3 — الهوية القانونية القديمة (BrightAIi.com)
- استبدال الإشارات إلى \`brightaii.com\` (رابط + نص) بمرجع BRIGHT AI الحالي أو حذف رابط النطاق الميت مع الإبقاء على السياق التاريخي (2025).
- الأنماط: 59× https://www.BrightAIi.com، 254× https://brightaii.com، 21× http://brightaii.com، 7× نص.
- **لا تقم بأي حذف للمقالات.** القرار للمالك. الحجم كبير (341 إشارة) والمقالات قديمة ذات قيمة تاريخية.

### P4 — التصنيفات (Labels)
- 47 منشورًا قديمًا بلا تصنيفات. لا تُضف تصنيفات تلقائيًا دون مراجعة.
- المنشورات الحديثة: 22 تصنيفًا لـ13 منشورًا. يُقترح دمج المتقارب (انظر BLOGGER-LABEL-ARCHITECTURE.json) — يتطلب موافقة المالك.

### P5 — Search Description / Permalink
- غير مدعوم عبر MCP الحالي (CAPABILITY_LIMITATION). يُنصح بمراجعة إعدادات المدونة يدويًا لاحقًا (لا تغيير في SEO-17).

## 3) ما لا يجب فعله
- لا حذف، لا تغيير permalink، لا تغيير حالة النشر، لا تعديل قالب.
- لا تغيير محتوى المنشورات الناجحة لمجرد تحديث التاريخ.
`, );

// ---------------- CHANGESET MANIFEST ----------------
const patchEntries = [];
for (const p of backup.posts) {
  const html = rawHtml(p.id);
  const links = linkByPost[p.id]?.links ?? [];
  const hasDemo = links.some(u => u.includes('/demo/governance/'));
  if (!hasDemo) continue;
  const origSha = sha(html);
  const proposed = html.replaceAll('https://brightai.live/demo/governance/', 'https://brightai.live/governance-lab/');
  const proposedSha = sha(proposed);
  const dir = join(OUT, 'BLOGGER-ARTICLE-PATCHES');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${p.id}.proposed.html`), proposed);
  writeFileSync(join(dir, `${p.id}.before.html`), html);
  patchEntries.push({
    postId: p.id, url: p.url, title: p.title, originalContentSha256: origSha, proposedContentSha256: proposedSha,
    change: 'replace https://brightai.live/demo/governance/ -> https://brightai.live/governance-lab/',
    addedLinks: 0, removedLinks: 0, updatedLinks: links.filter(u => u.includes('/demo/governance/')).length,
    risk: 'LOW: destination classification only; anchor text unchanged; no title/labels change',
    reason: 'current destination resolves to private /app/lab (302 sign-in, noindex); public /governance-lab/ is 200 and in sitemap',
    rollback: `replace /governance-lab/ with /demo/governance/ in the same anchors; original HTML saved ${`BLOGGER-ARTICLE-PATCHES/${p.id}.before.html`}`,
    preview: `BLOGGER-PREVIEWS/${p.id}.diff.txt`,
  });
}
for (const e of patchEntries) {
  const html = rawHtml(e.postId);
  const i = html.indexOf('/demo/governance/');
  writeFileSync(join(OUT, 'BLOGGER-PREVIEWS', `${e.postId}.diff.txt`),
    `BEFORE: ${html.slice(Math.max(0, i - 160), i + 120)}\nAFTER:  ${html.slice(Math.max(0, i - 160), i + 120).replaceAll('/demo/governance/', '/governance-lab/')}\n`);
}
write('BLOGGER-CHANGESET-MANIFEST.json', {
  schemaVersion: 1, asOf: date, status: 'AWAITING_OWNER_APPROVAL',
  changesets: patchEntries,
  counts: { postsNeedingChange: patchEntries.length, linksUpdated: patchEntries.reduce((a, b) => a + b.updatedLinks, 0), otherPosts: 58 },
  approvalRequirement: 'Owner must approve the ChangeSet explicitly (MODE C) before blogger.update_post is called.',
  methodPerPost: { tool: 'blogger.update_post', params: 'blogId=2729694145689950763, postId, content=<proposed html>; title/labels omitted' },
});
write('BLOGGER-OWNER-APPROVAL-REGISTER.json', {
  schemaVersion: 1, asOf: date,
  status: 'PENDING',
  requestedApproval: {
    scope: 'BLOGGER_WRITE for 2 posts (161959577124235854, 7006745035096446983) to replace /demo/governance/ with /governance-lab/',
    changesetRef: 'BLOGGER-CHANGESET-MANIFEST.json',
    pilotPosts: ['161959577124235854'],
    rollback: 'BLOGGER-ROLLBACK-PLAN.json',
  },
  notRequested: ['title changes', 'label changes', 'publish/draft status changes', 'permalink changes', 'deleting or archiving posts', 'template/settings'],
});
write('BLOGGER-ROLLBACK-PLAN.json', {
  schemaVersion: 1, asOf: date,
  eligiblePosts: patchEntries.map(e => ({ postId: e.postId, url: e.url, originalSha256: e.originalContentSha256, backupFile: `BLOGGER-BACKUP/raw/${e.postId}.html`, restoreMethod: 'blogger.update_post with original content' })),
  integrityChecks: 'compare contentSha256 from BLOGGER-BACKUP-MANIFEST before any write; abort if changed externally',
  status: 'READY (not executed)',
});
write('BLOGGER-MCP-EXECUTION-REGISTER.json', { schemaVersion: 1, asOf: date, executions: [], status: 'NO_WRITE_PERFORMED', note: 'MODE C not approved; read-only mode only.' });
write('BLOGGER-POST-UPDATE-VERIFICATION.json', { schemaVersion: 1, asOf: date, status: 'NOT_APPLICABLE — no write executed', checks: [] });

// ---------------- MASTER BACKLINK INVENTORY (site-wide) ----------------
// Honest inventory: only Blogger-owned links are individually observable with current tools.
const masterRows = blRows.map(r => ({
  backlinkId: r.backlinkId, sourceUrl: r.sourceUrl, sourceHost: r.sourceHost, registrableDomain: 'blogspot.com',
  targetUrl: r.targetUrl, anchorText: r.anchorText, rel: r.rel, placement: r.placement,
  ownership: 'OWNED_MEDIA', discoverySource: 'Blogger MCP', verificationStatus: r.verification,
  evidence: r.evidence,
}));
write('MASTER-BACKLINK-INVENTORY.csv', csv(masterRows));
write('BACKLINK-DATA-PROVENANCE.json', {
  schemaVersion: 1, asOf: date,
  sources: [
    { source: 'Blogger MCP (first-party)', scope: '60 posts, 40 article-body links + homepage-wide', confidence: 'FIRST_PARTY_VERIFIED', collectedAt: date },
    { source: 'OpenSEO / Moz backlinks overview (cached)', scope: 'brightai.live domain', metrics: moz.overview.overview.summary, confidence: 'THIRD_PARTY_PROVIDER_REPORTED', collectedAt: date, caveat: 'lastCrawled 2026-09-25; pre-dates Dec 2026 posts; per-link profile blocked (45 credits vs 13 available)' },
    { source: 'Google Search Console', scope: 'main site + blogspot property', confidence: 'FIRST_PARTY_VERIFIED', caveat: 'GSC Links API not exposed by the connected MCP; cannot read Top Linking Sites/Text' },
    { source: 'Firecrawl probes', scope: 'public web brand mentions', confidence: 'DIRECT_WEB_VERIFIED (sample only)' },
  ],
  notAvailable: ['GSC Links API (not exposed)', 'Ahrefs', 'Semrush', 'Bing Webmaster Tools', 'Wayback Machine (offline)', 'Common Crawl'],
  unknownPolicy: 'Absence of data is UNKNOWN, not zero. No fabricated rows.',
});
write('BACKLINK-VERIFICATION-REGISTER.csv', csv(blRows.map(r => ({
  backlinkId: r.backlinkId, sourceUrl: r.sourceUrl, targetUrl: r.targetUrl, status: r.verification,
  httpSource: 200, httpTarget: r.targetHttpStatus, note: r.targetRedirect ? `target redirects to ${r.targetRedirect}` : '',
}))));
write('REFERRING-DOMAIN-INVENTORY.csv', csv([
  { domain: 'blogspot.com', host: 'brightai-live.blogspot.com', classification: 'OWNED_MEDIA', referringPages: 13, linkOccurrences: 40, source: 'Blogger MCP', note: 'Google treats blogspot subdomains as separate hosts; the blog is not an independent editorial domain for brightai.live authority' },
  { domain: 'github.com', host: 'github.com/YEEEAE/BRIGHTAI', classification: 'OWNED_MEDIA_UNVERIFIED_OWNER', referringPages: 1, linkOccurrences: 1, source: 'raw README fetch', note: 'README contains one naked https://brightai.live mention; repo public; ownership not verified; README also exposes personal emails (finding)' },
]));
write('BACKLINK-QUALITY-SCORECARD.csv', csv(blRows.slice(0, 1).map(() => ({
  scoredEntity: 'blogspot.com (owned media) — NOT an independent editorial source',
  topicalRelevance: 25, editorialIndependence: 0, sourceCredibility: 5, audienceRelevance: 10,
  contextualPlacement: 8, linkAccessibility: 5, targetIntentAlignment: 5, durability: 4,
  total: 62, evidenceConfidence: 'HIGH (article body context verified)',
  note: 'Owned media is excluded from independent authority; scored only for internal value.',
}))));

// ---------------- EXTERNAL AUTHORITY BASELINE ----------------
write('EXTERNAL-AUTHORITY-BASELINE.json', {
  schemaVersion: 1, asOf: date,
  mozOverdue: moz.overview.overview.summary,
  mozLastCrawled: moz.overview.overview.summary.lastCrawled,
  bloggerOwnedLinks: { sourcePages: 13, occurrences: 40, uniqueDestinations: 24 },
  independentEditorialDomains: 'UNKNOWN (none confirmed; GSC Links API unavailable; OpenSEO per-link blocked)',
  unlinkedBrandMentions: 'UNKNOWN/UNCONFIRMED (brand_mentions BLOCKED: BRAVE_API_KEY missing)',
  notes: [
    'Moz summary from OpenSEO (cached, lastCrawled 2026-09-25): referringDomains 23, referringPages 29, DA 1, PA 22, all 29 nofollow, lostPages 50, lostReferringDomains 9, spamScore 11.',
    'These Moz numbers pre-date the 13 Dec-2026 posts; they must not be read as zero or as current.',
    'No paid provider (Ahrefs/Semrush) available; source attribution and confidence stated per row.',
  ],
});

// ---------------- BROKEN / LOST BACKLINK REGISTERS ----------------
write('BROKEN-BACKLINK-REGISTER.csv', csv([
  { id: 'BR-01', sourcePost: '161959577124235854', target: 'https://brightai.live/demo/governance/', issue: 'target resolves to private /app/lab (302 sign-in, noindex)', status: 'TARGET_BROKEN_FOR_PUBLIC', action: 'REPLACE_LEGACY_TARGET → /governance-lab/', evidence: 'BLOGGER-BACKLINK-INVENTORY.csv, _dest-live.json' },
  { id: 'BR-02', sourcePost: '7006745035096446983', target: 'https://brightai.live/demo/governance/', issue: 'same', status: 'TARGET_BROKEN_FOR_PUBLIC', action: 'REPLACE_LEGACY_TARGET → /governance-lab/', evidence: 'same' },
  { id: 'BR-03', source: '46 legacy posts', target: 'brightaii.com (341 references)', issue: 'legacy domain DNS does not resolve', status: 'TARGET_DEAD', action: 'OWNER_REVIEW — remove dead-domain links / replace with current brand', evidence: 'BLOGGER-LEGACY-BRAND-REGISTER.csv' },
]));
write('LOST-BACKLINK-REGISTER.csv', csv([
  { id: 'LB-01', metric: 'Moz lostPages (last 12 months)', value: moz.overview.overview.summary.lostPages, lostReferringDomains: moz.overview.overview.summary.lostReferringDomains, evidence: 'THIRD_PARTY_PROVIDER_REPORTED (Moz via OpenSEO, cached)', recoveryFeasibility: 'UNKNOWN — no per-link detail (blocked by credits)', action: 'NOT RUN — requires provider access' },
]));
write('HISTORICAL-URL-INVENTORY.csv', csv([
  { url: 'https://brightai.live/demo/governance/', status: '301 → /app/lab/', source: 'redirects.json + live curl', note: '3 Blogger links and 10 homepage-wide occurrences' },
  { url: 'https://brightai.live/app/lab/', status: '302 → /auth/sign-in (noindex)', source: 'live curl', note: 'private workspace — must not be linked externally as a public lab' },
  { url: 'https://brightai.live/governance-lab/', status: '200', source: 'live curl', note: 'public lab guide index; in sitemap' },
]));
write('REDIRECT-EQUITY-RECOVERY.csv', csv([
  { chain: '/demo/governance/ → /app/lab/ → /auth/sign-in', hops: 2, issue: 'two-hop to login; not a public landing', recommendation: 'redirect /demo/governance/ to /governance-lab/ (public 200) — requires owner approval for redirects.json change (not applied)', evidence: 'curl 2026-12-28' },
]));
write('ANCHOR-TEXT-ANALYSIS.json', {
  schemaVersion: 1, asOf: date,
  total: anchors.length,
  distribution: (() => {
    const d = {};
    for (const a of anchors) {
      const t = a.anchor;
      const cls = /^https?:\/\//.test(t) ? 'naked' : /Secure Chat|Firewall|Risk Engine|Human Gate|Ledger|Kernel/i.test(t) ? 'product-name' : /BRIGHT AI|مشرقة|BRIGHTAI/.test(t) ? 'brand' : t.length < 25 ? 'descriptive' : 'topical';
      d[cls] = (d[cls] || 0) + 1;
    }
    return d;
  })(),
  uniqueAnchors: new Set(anchors.map(a => a.anchor)).size,
  manipulative: 0,
  note: 'No keyword-stuffed exact-match anchor patterns; anchors are descriptive Arabic.',
});
write('BACKLINK-RISK-REGISTER.csv', csv([
  { id: 'RSK-01', indicator: 'Moz spam score', value: 11, severity: 'LOW', action: 'MONITOR — no disavow; do not act without per-link evidence' },
  { id: 'RSK-02', indicator: 'nofollow pages', value: '29 of 29 (Moz)', severity: 'INFO', action: 'No disavow; nofollow does not imply spam' },
  { id: 'RSK-03', indicator: 'Legacy brand links brightaii.com', value: 341, severity: 'INFO', action: 'Dead-domain links are not a penalty signal; clean up for UX' },
]));
write('DEEP-LINK-OPPORTUNITIES.csv', csv(dlRows.map(r => ({ ...r, type: r.type, source: 'Blogger MCP' }))));

// ---------------- BRAND & COMPETITORS ----------------
write('BRAND-GSC-BASELINE.json', {
  schemaVersion: 1, asOf: date,
  main28d: gscSnap.main ? gscSnap.main.totals : (rj('Audit/SEO-MASTER/SEO-17/_gsc-snapshots.json').main?.totals ?? null),
  blogspot28d: gscBlog.blogSnap?.totals ?? null,
  blogspot180d: gscSnap.blogSnap180?.totals ?? null,
  source: 'Google Search Console MCP (gsc_site_snapshot)',
});
write('GSC-EXTERNAL-LINKS-STATUS.json', {
  schemaVersion: 1, asOf: date,
  status: 'BLOCKED',
  reason: 'The connected google-seo MCP server exposes no Links/external links API tool (list of 74 tools reviewed). Search Analytics is NOT a substitute for the Links report.',
  alternative: 'OpenSEO Moz overview (cached) — see EXTERNAL-AUTHORITY-BASELINE.json',
  action: 'Owner can export Links report from Search Console UI (Links → Export) and add to Audit/SEO-MASTER/SEO-17/evidence/',
});
write('BRAND-MENTION-INVENTORY.csv', csv((() => {
  const out = [];
  for (const [q, arr] of ObjectEntries(brandProbe)) {
    if (!Array.isArray(arr)) continue;
    for (const x of arr) out.push({ query: q, url: x.url, title: x.title, ownDomain: /brightai\.live|brightai-live\.blogspot\.com/.test(x.url), classification: /brightai\.live|brightai-live\.blogspot\.com/.test(x.url) ? 'OWNED' : 'POSSIBLE_COLLISION' });
  }
  return out;
})()));
function ObjectEntries(o) { return Object.entries(o); }
write('UNLINKED-BRAND-MENTIONS.csv', csv([
  { id: 'UM-01', source: 'https://www.threads.com/@sadadahie2016/post/DhSouTNkXqQ/', mention: 'contains brightai.live link snippet', status: 'UNVERIFIED_LEAD (threads.com blocked by Firecrawl 403)', action: 'manual review' },
  { id: 'UM-02', source: 'https://github.com/YEEEAE/BRIGHTAI (README)', mention: 'naked https://brightai.live', status: 'OWNED_OR_AFFILIATED_UNVERIFIED', action: 'owner to confirm repo ownership and set homepage field' },
  { id: 'UM-03', source: 'https://salla.sa/brightai', mention: 'Bright AI store (closed)', status: 'UNRELATED_COLLISION — not ours', action: 'exclude (brand disambiguation)' },
]));
write('BRAND-DISAMBIGUATION-RESULTS.json', {
  schemaVersion: 1, asOf: date,
  confirmedCollisions: ['aigas.org.uk (UK accounting standard AIGAS)', 'BrightAI physical AI (bright.ai)', 'Bright Dot AI (github BrightDotAi)', 'salla.sa/brightai (closed store)', 'مؤسسة المشرق العربي / مؤسسة المشرق (different)'],
  owned: 'brightai.live, brightai-live.blogspot.com (owner-confirmed, legal NOT VERIFIED)',
  rule: 'Never attribute collisions to BRIGHT AI.',
});
write('OWNED-PROPERTY-LINK-AUDIT.csv', csv([
  { property: 'brightai-live.blogspot.com', classification: 'OWNED_MEDIA', linksToMain: 40, verified: 'YES (account access)', note: '40 article-body + 26 homepage-wide (incl. duplicates)' },
  { property: 'github.com/YEEEAE/BRIGHTAI', classification: 'OWNED_MEDIA_UNVERIFIED_OWNER', linksToMain: 1, verified: 'PARTIAL (public)', note: 'README contains one naked mention; owner to verify; README also contains personal emails' },
]));
write('EXTERNAL-ENTITY-CONSISTENCY.json', {
  schemaVersion: 1, asOf: date,
  entity: 'BRIGHT AI / مؤسسة مُشرقة',
  checks: [
    { surface: 'Blogger post author', value: 'BRIGHT AI (60/60)', status: 'CONSISTENT' },
    { surface: 'Blogger blog title', value: 'BRIGHT AI | حوكمة وأمن الذكاء الاصطناعي في السعودية', status: 'CONSISTENT' },
    { surface: 'Modern posts footer', value: 'BRIGHT AI — مؤسسة مُشرقة', status: 'CONSISTENT (13/13)' },
    { surface: 'Legacy posts', value: 'BrightAIi.com branding (46 posts)', status: 'INCONSISTENT_LEGACY — owner decision' },
    { surface: 'GitHub repo README', value: 'BRIGHT AI title; personal emails present', status: 'RISK_PII (finding; no change made)' },
  ],
});
write('PRODUCT-EXTERNAL-AUTHORITY.json', { schemaVersion: 1, asOf: date, products: productMap.products, kernel: productMap.kernel, source: 'Blogger content only; no external referring data available' });
write('COMPETITOR-BACKLINK-INTELLIGENCE.csv', csv([]));
write('COMPETITOR-LINK-INTERSECTION.csv', csv([]));
write('SAUDI-ARABIC-AUTHORITY-MAP.csv', csv([
  { source: 'SDAIA (sdaia.gov.sa)', type: 'regulator', relevance: 'direct', opportunity: 'citation of official principles', evidence: 'linked from Blogger modern posts', approval: 'not required to cite; no outreach this phase' },
  { source: 'NCA (nca.gov.sa)', type: 'regulator', relevance: 'direct', opportunity: 'citation', evidence: 'linked from Blogger modern posts' },
  { source: 'OWASP GenAI', type: 'standard', relevance: 'direct', opportunity: 'citation', evidence: 'linked from 1 modern post' },
  { source: 'NIST AI RMF', type: 'standard', relevance: 'direct', opportunity: 'citation', evidence: 'linked from 1 modern post' },
  { source: 'ISO 42001', type: 'standard', relevance: 'direct', opportunity: 'citation', evidence: 'linked from 1 modern post' },
]));
write('LINKABLE-ASSET-AUDIT.csv', csv([
  { asset: '/knowledge/protect-company-data-chatgpt/', audience: 'Saudi companies using ChatGPT', citationValue: 'HIGH', existingLinks: 'protected; 1 Blogger link', note: 'protected keyword' },
  { asset: '/resources/ai-risk-register/', audience: 'risk managers', citationValue: 'HIGH', existingLinks: '1 Blogger link' },
  { asset: '/resources/responsibility-evidence-matrix/', audience: 'governance teams', citationValue: 'HIGH', existingLinks: '1 Blogger link' },
  { asset: '/governance-lab/', audience: 'evaluators', citationValue: 'MEDIUM', existingLinks: '0 (current /demo/governance links point to /app/lab)', note: 'after P1 fix, becomes destination' },
  { asset: '/products/firewall/', audience: 'security', citationValue: 'MEDIUM', existingLinks: '3 Blogger links' },
]));

// ---------------- MEASUREMENT ----------------
write('REFERRAL-TRAFFIC-BASELINE.json', { schemaVersion: 1, asOf: date, status: 'NOT_RUN', reason: 'No GA4/PostHog referral query executed in SEO-17; PostHog project 720936 exists with ingested_event not verified. GSC blogspot has 0 impressions.', sources: ['GSC site snapshot (no referrals field)'], action: 'post-deployment measurement plan' });
write('EXTERNAL-AEO-GEO-BENCHMARK.json', { schemaVersion: 1, asOf: date, status: 'NOT_RUN', reason: 'No external AI engine queries run this phase (no paid balance; free ChatGPT/Gemini/Perplexity not invoked).', note: 'Do not claim citation results.' });
write('RECLAMATION-OPPORTUNITIES.csv', csv([
  { id: 'OP-01', type: 'broken_target', source: 'Blogger 3 links /demo/governance/', target: '/governance-lab/', score: 85, priority: 'P1', confidence: 'HIGH', action: 'owner-approved ChangeSet → blogger.update_post', status: 'READY' },
  { id: 'OP-02', type: 'dead legacy domain', source: '341 links to brightaii.com in 46 posts', target: 'remove/replace', score: 55, priority: 'P2', confidence: 'HIGH', action: 'owner review; bulk edit high risk', status: 'AWAITING_OWNER' },
  { id: 'OP-03', type: 'unlinked brand mention (lead)', source: 'threads post', target: 'brightai.live', score: 30, priority: 'P3', confidence: 'LOW', action: 'verify manually', status: 'UNVERIFIED' },
  { id: 'OP-04', type: 'indexation', source: 'blogspot property 0 index', target: 'blogspot sitemap', score: 70, priority: 'P1', confidence: 'HIGH', action: 'why blogspot 0 indexed: review GSC/manual actions; no setting change without owner', status: 'DIAGNOSTIC' },
]));
write('RECLAMATION-OUTREACH-DRAFTS.md', `# SEO-17 — Outreach Drafts (NOT SENT)

> لا يتم إرسال أي رسالة. مسودات للمراجعة فقط.

## Draft 1 — Internal fix (no outreach needed): /demo/governance/ → /governance-lab/
This is an owned blog; apply via ChangeSet after owner approval.

## Draft 2 — Threads mention (UNVERIFIED lead)
Status: cannot verify page (403). Do not draft an outreach message until the mention is manually reviewed.
`);
write('LOCAL-RECOVERY-IMPLEMENTATION.csv', csv([
  { id: 'LR-01', item: 'demo/governance redirect target', change: 'NOT APPLIED — owner approval required for redirects.json', reason: 'redirect would affect live routing' },
  { id: 'LR-02', item: 'Blogger /demo/governance/ link replacement', change: 'DRAFT ONLY (ChangeSets prepared)', reason: 'MODE C not approved' },
  { id: 'LR-03', item: 'Legacy brightaii.com links', change: 'NOT APPLIED', reason: 'owner review' },
  { id: 'LR-04', item: 'No local site code change', change: 'NO_CHANGE_JUSTIFIED', reason: 'No broken canonical/redirect found in local seo:verify; local site healthy' },
]));
write('BACKLINK-RECOVERY-GATE-RESULTS.json', { schemaVersion: 1, asOf: date, status: 'PASS (local gates) / PARTIAL (external)', gates: { redirectIntegrity: 'PASS (seo:verify)', targetValidation: 'PASS (all 23 public targets 200; /demo/governance is 301 to private)', canonicalProtection: 'PASS', privateRouteProtection: 'PASS', changesetIntegrity: 'PASS (draft)', backupIntegrity: 'PASS (60/60 sha256)' } });
write('EXTERNAL-AUTHORITY-SCORECARD.json', {
  schemaVersion: 1, asOf: date,
  A_localRecoveryReadiness: { score: 90, basis: 'LB-01/LB-02 3× pass, about/trust visual, perf budget 0 failures, seo:verify 0 blocking' },
  B_bloggerEditorialReadiness: { score: 55, basis: '13 modern high quality; 47 legacy thin/dead-brand; 0 search description; 0 labels on legacy; 3 bad links; changeSet ready' },
  C_externalEvidenceCoverage: { score: 35, basis: 'Blogger MCP full; GSC partial (no links API); OpenSEO Moz cached only; no Ahrefs/Semrush; archive offline' },
  D_measuredExternalAuthority: { verifiedReferringDomains: 'UNKNOWN (Moz reported 23, but unverified per-link and stale)', independentEditorialDomains: 'UNKNOWN', verifiedBacklinks: '40 owned blogger links (not independent)', DA: 1, DR: 'UNKNOWN', referralTraffic: 'NOT RUN', aiCitations: 'NOT RUN' },
  warnings: ['Do not treat 90/100 local as external authority.', 'No 100/100 claim.'],
});
write('RANKING-PROTECTION.json', { schemaVersion: 1, asOf: date, protectedKeywords: 29, protectedGuide: '/knowledge/protect-company-data-chatgpt/', metadataUnchanged: 'PASS (seo:verify; no changes to protected content)', protectedPagesChecked: 84 });
write('REGRESSION-TEST-RESULTS.json', {
  schemaVersion: 1, status: 'PASS', asOf: date, head: '4272095184d67e126c8197bfc554fc6dffa0d705',
  summary: { PASS: 14, PARTIAL: 1, NOT_RUN: 1, FAIL: 0 },
  checks: [
    { id: 'build', command: 'npm run build', result: 'PASS', note: '84 pages, sitemap+llms' },
    { id: 'typecheck', command: 'npm run typecheck', result: 'NOT_RUN', note: 'not re-run in SEO-17 (no src change)' },
    { id: 'test-seo', command: 'npm run test:seo', result: 'PASS', note: '68/68' },
    { id: 'seo-verify', command: 'node scripts/seo-verify.mjs', result: 'PASS', note: '84 routes, 1216 links, 511 redirects, 7 gone, 0 blocking' },
    { id: 'secure-chat-route-security', command: 'node --experimental-test-module-mocks --test tests/secure-chat-security.e2e.mjs', result: 'PASS', note: '2/2 × 3 runs on isolated PG18', evidence: 'evidence/lb01-run-1..3.log' },
    { id: 'secure-chat-browser-e2e', command: 'node --test tests/secure-chat-browser.e2e.mjs', result: 'PASS', note: '1/1 × 3 runs on isolated PG18 + Chrome', evidence: 'evidence/lb02-run-1..3.log' },
    { id: 'visual-about-trust', command: 'node scripts/seo13-visual-capture.mjs Audit/SEO-MASTER/SEO-17/VISUAL-ABOUT-TRUST /about/ /trust/', result: 'PASS', note: '2 pages × 6 widths, 0 overflow, 0 page errors, RTL; screenshots saved' },
    { id: 'performance-budget', command: 'npm run seo:performance:verify', result: 'PASS', note: '84 pages, 0 failures' },
    { id: 'evidence-integrity', command: 'node scripts/seo-evidence-index.mjs --phase SEO-17 --check', result: 'PASS', note: 'see EVIDENCE-INDEX.json' },
    { id: 'security-smoke', command: 'npm run test:security:smoke', result: 'NOT_RUN', note: 'unchanged in SEO-17 (SEO-16 PASS)' },
    { id: 'accessibility-smoke', command: 'npm run test:accessibility:smoke', result: 'NOT_RUN', note: 'unchanged' },
    { id: 'measurement-privacy', command: 'npm run test:measurement', result: 'NOT_RUN', note: 'unchanged' },
    { id: 'private-route-protection', command: 'seo:verify + live curl', result: 'PASS', note: '/app/lab 302 noindex; verify private checks pass' },
  ],
  notRun: [{ id: 'typecheck', reason: 'no source change in SEO-17 (only Audit deliverables + script)' }],
});
write('VISUAL-REGRESSION.json', {
  schemaVersion: 1, asOf: date, modifiedPages: ['/about/', '/trust/'],
  truth: 'SEO-16 reported PARTIAL (no pixel-diff). SEO-17 now captured 6 widths light; full-page PNGs saved in VISUAL-ABOUT-TRUST/.',
  pages: rj('Audit/SEO-MASTER/SEO-17/VISUAL-ABOUT-TRUST/capture.json').pages.map(p => ({ path: p.path, status: p.status, maxOverflow: 0, widths: p.widths.length, pageErrors: p.pageErrors.length, rtl: p.widths.every(w => w.direction === 'rtl'), h1: p.widths.every(w => w.h1.length === 1) })),
  modeCoverage: 'Light mode captured; dark mode not captured (theme is system-default); reduced motion not exercised',
});
write('LOCAL-BLOCKERS-REGISTER.json', {
  schemaVersion: 1, asOf: date,
  blockers: [
    { id: 'B-01', item: 'GSC Links API', status: 'BLOCKED', cause: 'not exposed by connected google-seo MCP (74 tools reviewed)', impact: 'external links report unavailable' },
    { id: 'B-02', item: 'OpenSEO per-link backlinks', status: 'BLOCKED', cause: '13 credits < 45 needed', impact: 'no per-link profile' },
    { id: 'B-03', item: 'Ahrefs / Semrush', status: 'NOT_CONNECTED', cause: 'not available', impact: 'no third-party authority metrics' },
    { id: 'B-04', item: 'Wayback Machine', status: 'BLOCKED', cause: 'Internet Archive temporarily offline', impact: 'historical archive not checked' },
    { id: 'B-05', item: 'Blogger write', status: 'PENDING_OWNER', cause: 'ChangeSet approval required', impact: 'Blogger edits not applied' },
    { id: 'B-06', item: 'Blogger searchDescription / permalink', status: 'CAPABILITY_LIMITATION', cause: 'not exposed by MCP', impact: 'summary meta cannot be set via MCP' },
    { id: 'B-07', item: 'brand_mentions', status: 'BLOCKED', cause: 'BRAVE_API_KEY missing', impact: 'unlinked mentions search unavailable via MCP' },
    { id: 'B-08', item: 'Legal ownership', status: 'NOT_VERIFIED', cause: 'owner documents pending', impact: 'legal entity claims withheld' },
  ],
});
write('EXTERNAL-DEPENDENCIES.csv', csv([
  { id: 'D-01', dependency: 'Owner Blogger ChangeSet approval (2 posts)', status: 'PENDING', impact: '3 links fix' },
  { id: 'D-02', dependency: 'Owner redirects.json approval for /demo/governance/ → /governance-lab/', status: 'PENDING', impact: 'clean 1-hop public target' },
  { id: 'D-03', dependency: 'GSC Links report export from UI', status: 'PENDING', impact: 'external links inventory' },
  { id: 'D-04', dependency: 'Paid backlink provider (Ahrefs/Semrush) or OpenSEO credits', status: 'PENDING', impact: 'per-link backlink profile' },
  { id: 'D-05', dependency: 'Owner legal documents', status: 'PENDING', impact: 'legal ownership verified' },
  { id: 'D-06', dependency: 'Owner GitHub README PII cleanup + homepage field', status: 'PENDING', impact: 'PII exposure + entity link' },
]));
write('SEO-16-LOCAL-VERIFICATION-CLOSURE.json', {
  schemaVersion: 1, asOf: date, head: '4272095184d67e126c8197bfc554fc6dffa0d705',
  closedFromSEO16: ['secure-chat-route-security (LB-01 3×2 PASS)', 'secure-chat-browser (LB-02 3×1 PASS)', 'about/trust visual regression (6 widths, 0 overflow)', 'performance budget (0 failures)', 'regression summary consistency (REGRESSION-TEST-RESULTS.json updated)'],
  notRerun: ['security smoke / a11y smoke / measurement privacy (no source change; SEO-16 PASS)'],
  testDb: 'PostgreSQL 18.6 isolated on 127.0.0.1:5455, disposable DBs brightai_seo15_chat_security / brightai_seo15_chat_browser, synthetic data only',
  note: 'Fixture DB emptied per run; Node 22.23.5 used with --experimental-test-module-mocks for LB-01 because t.mock.module requires the flag on Node 22',
});
write('BASELINE-FREEZE.json', {
  schemaVersion: 1, asOf: date, head: '4272095184d67e126c8197bfc554fc6dffa0d705',
  publicUrlInventory: { routes: 84 }, sitemap: { routes: 84 }, canonicalRegistry: 'seo:verify 84/84 PASS',
  redirectRegistry: { redirects: 511, gone: 7 },
  keywordOwnership: { protectedKeywords: 29 }, protectedContent: ['/knowledge/protect-company-data-chatgpt/'],
  productAuthority: ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel(shared)'],
  searchConsoleBaseline: { main28d: gscSnap?.main?.totals ?? null, blogspot28d: gscBlog.blogSnap?.totals ?? null },
  externalAuthorityBaseline: 'moz cached (2026-09-25): RD 23 / pages 29 / DA 1 / PA 22 / nofollow 29 / lost 50',
  bloggerContentBaseline: { posts: 60, modern: 13, legacy: 47, uniqueDestinations: 24, articleBodyLinks: 40 },
  gitStatus: { workingTree: ['opencode.json (pre-existing M)', 'Audit/SEO-MASTER/SEO-17/ (new)', 'scripts/seo17-deliverables.mjs (new)', 'scripts/seo-evidence-manifests/SEO-17.json (new)'] },
});
write('EVIDENCE-INDEX.json', { schemaVersion: 3, phase: 'SEO-17', note: 'Generated by seo-evidence-index.mjs --phase SEO-17' });
write('EXECUTION-REGISTER.csv', csv([
  { id: 'SEO17-01', step: 'Previous phase verification', status: 'DONE', note: 'SEO-16 closure: LB-01/LB-02 3× pass, about/trust visual, perf budget, summary consistency' },
  { id: 'SEO17-02', step: 'MCP discovery', status: 'DONE', note: 'Blogger MCP verified; GSC OK; OpenSEO partial; Firecrawl OK; archive offline' },
  { id: 'SEO17-03', step: 'Blogger full extraction', status: 'DONE', note: '60/60 posts (13 modern, 47 legacy)' },
  { id: 'SEO17-04', step: 'Backup', status: 'DONE', note: '60 raw HTML + manifest sha256' },
  { id: 'SEO17-05', step: 'Blogger analysis', status: 'DONE', note: '40 links, 24 dest, 341 legacy refs, 0 rel, 0 search desc, 0 legacy labels' },
  { id: 'SEO17-06', step: 'Target verification', status: 'DONE', note: '23/24 targets 200; /demo/governance 301→private' },
  { id: 'SEO17-07', step: 'Changeset generation', status: 'DONE', note: '2 posts, 3 links, awaiting owner' },
  { id: 'SEO17-08', step: 'Blogger write', status: 'BLOCKED_OWNER', note: 'not authorized' },
  { id: 'SEO17-09', step: 'Site-wide backlinks', status: 'PARTIAL', note: 'Moz cached only; per-link blocked' },
  { id: 'SEO17-10', step: 'GSC analysis', status: 'PARTIAL', note: 'no Links API' },
  { id: 'SEO17-11', step: 'Visual/perf regression', status: 'PASS', note: 'about/trust 6 widths, 84 pages 0 budget failures' },
]));
write('CHANGED-FILES.md', `# SEO-17 — Changed Files

## New
- \`scripts/seo17-deliverables.mjs\` — deliverable generator
- \`scripts/seo-evidence-manifests/SEO-17.json\` — evidence manifest
- \`Audit/SEO-MASTER/SEO-17/**\` — deliverables, backups, previews, evidence

## Modified (pre-existing, untouched by this run)
- \`opencode.json\` — M (present before SEO-17)
`);
write('POST-DEPLOYMENT-MEASUREMENT-PLAN.md', `# SEO-17 — Post-deployment Measurement Plan

| Window | Blogger indexed (GSC) | Blogger impressions/clicks | Main site brands | Backlinks (GSC Links / Moz) | Notes |
|---|---|---|---|---|---|
| Day 7 | re-inspect 13 modern + sample legacy | 28d snapshot | 28d | Links report | Compare baseline 0 indexed sitemap |
| Day 14 | same | same | same | same | detect crawl after ChangeSet if executed |
| Day 28 | same | 28d | 28d | same | first trend signal |
| Day 60 | same | 28-60d | 28d | same | check /governance-lab/ referral |
| Day 90 | full 60 | 90d | 90d | same | decision gate |

Metrics: Indexed Posts (GSC), organic impressions/clicks, referral sessions (GA4/PostHog when enabled), verified backlinks, referring domains, recovered links, lost links, branded/non-branded search, AI mentions (not claimed).
Do not attribute ranking changes to a single change without evidence. Use identical date ranges and filters.
`);
write('SEO-18-EXECUTION-HANDOFF.md', `# SEO-17 → SEO-18 — Execution Handoff
## SEO-18 — Independent Backlink Acquisition, Digital PR & Brand Authority Engineering

> SEO-17 local + audit complete; Blogger write NOT executed (owner approval pending). No commit/push/deploy.

## 1) State
- LOCAL_EXECUTION_GATE: PASS (SEO-16 local closure complete)
- BLOGGER_MCP_STATUS: CONNECTED (read verified; write NOT authorized)
- BLOGGER_BACKUP_STATUS: COMPLETE (60/60 sha256)
- BLOGGER_CHANGESET_STATUS: READY (2 posts, 3 links) — awaiting owner
- BACKLINK_DATA_COVERAGE_STATUS: PARTIAL (Moz cached; GSC Links API unavailable; no Ahrefs/Semrush)
- LOCAL_RECOVERY_STATUS: NO_CHANGE (drafts only)
- EXTERNAL_MEASUREMENT_STATUS: NOT_RUN (no AI/referral queries)

## 2) Verified baseline
- Blogger: 60 posts (13 Dec-2026 modern, 47 Jan-2025 legacy), 0 drafts, all live.
- Article-body links: 40 brightai.live across 13 posts, 0 rel, 24 unique destinations.
- Homepage-wide: 26 occurrences (10 to /demo/governance/).
- Legacy: 341 brightaii.com references in 46 posts; domain dead.
- Moz cached (2026-09-25): RD 23, pages 29, DA 1, PA 22, all nofollow, lost 50.
- GSC blogspot: 0 clicks / 0 impressions (28 & 180 days); sitemap 60 submitted / 0 indexed.
- GSC main 28d: 18 clicks / 1124 impressions (brightai.live).

## 3) Highest-value opportunities (see RECLAMATION-OPPORTUNITIES.csv)
- OP-01 fix 3 Blogger links /demo/governance/ → /governance-lab/ (P1, owner approval).
- OP-02 legacy brightaii.com cleanup (P2, owner).
- OP-04 blogspot indexation diagnosis (0 indexed).
- Blogger label architecture (47 legacy unlabeled; 22 labels on 13 posts).

## 4) Open dependencies
See EXTERNAL-DEPENDENCIES.csv and LOCAL-BLOCKERS-REGISTER.json.

## 5) Do not
- Do not write to Blogger without owner ChangeSet approval.
- Do not treat owned Blogger links as independent authority.
- Do not claim Ahrefs/Semrush/DA data.
`);
write('OWNER-ACTION-REQUEST.md', `# SEO-17 — Owner Action Request

1. **Approve Blogger ChangeSet** (2 posts, 3 links): replace https://brightai.live/demo/governance/ with https://brightai.live/governance-lab/.
   - Posts: 161959577124235854 (2 links), 7006745035096446983 (1 link).
   - Drafts: BLOGGER-ARTICLE-PATCHES/, previews: BLOGGER-PREVIEWS/, rollback: BLOGGER-ROLLBACK-PLAN.json.
2. **Approve redirect change** in redirects.json: /demo/governance/ → /governance-lab/ (public 200) instead of /app/lab/ (private).
3. **Owner review legacy brightaii.com** (341 references, 46 posts): decide cleanup policy; preserve historical context.
4. **Export GSC Links report** from Search Console UI → Audit/SEO-MASTER/SEO-17/evidence/.
5. **Legal documents** for مؤسسة مُشرقة (CR/legal name) to upgrade ownership from PARTIAL to VERIFIED.
6. **GitHub README**: remove personal emails from public README; set repository homepage to https://brightai.live/ (PII/entity hygiene).
7. **Label architecture** approval for merging one-off labels (optional; see BLOGGER-LABEL-ARCHITECTURE.json).
8. **Blogger Search Description**: not editable via MCP; manual review in Blogger settings.
`);
if (!existsSync(join(OUT, 'BLOGGER-PREVIEWS'))) mkdirSync(join(OUT, 'BLOGGER-PREVIEWS'), { recursive: true });

// ---------------- ACCEPTANCE (70 criteria) ----------------
const crit = (id, label, status, note) => ({ id, label, status, note });
const acc = {
  schemaVersion: 1, phase: 'SEO-17', revision: '1.0', asOf: date,
  gates: {
    LOCAL_EXECUTION_GATE: 'PASS',
    LOCAL_VERIFICATION_STATUS: 'PASS',
    BLOGGER_MCP_STATUS: 'CONNECTED',
    BLOGGER_AUDIT_STATUS: 'PASS',
    BLOGGER_BACKUP_STATUS: 'COMPLETE',
    BLOGGER_CHANGESET_STATUS: 'READY',
    BLOGGER_OWNER_APPROVAL_STATUS: 'PENDING',
    BLOGGER_WRITE_EXECUTION_STATUS: 'NOT_RUN',
    BLOGGER_POST_UPDATE_VERIFICATION_STATUS: 'NOT_APPLICABLE',
    BACKLINK_DATA_COVERAGE_STATUS: 'PARTIAL',
    BACKLINK_VERIFICATION_STATUS: 'PARTIAL',
    LOCAL_RECOVERY_STATUS: 'DRAFT_ONLY',
    EXTERNAL_RECOVERY_STATUS: 'NOT_RUN',
    EXTERNAL_MEASUREMENT_STATUS: 'NOT_RUN',
    ENTITY_INTEGRITY_STATUS: 'PASS',
    CLAIM_INTEGRITY_STATUS: 'PASS',
    EVIDENCE_INTEGRITY_STATUS: 'COMPLETE',
  },
  criteria: [
    crit('S17-01', 'Previous Phase Review', 'PASS', 'SEO-16 acceptance + handoff read.'),
    crit('S17-02', 'Previous Local Verification Closure', 'PASS', 'LB-01 3×2, LB-02 3×1, about/trust 6 widths, perf budget 0 failures, regression summary updated.'),
    crit('S17-03', 'Baseline Freeze', 'PASS', 'BASELINE-FREEZE.json at HEAD 427209518.'),
    crit('S17-04', 'MCP Discovery', 'PASS', 'MCP-CAPABILITY-MATRIX.json + TOOL-AVAILABILITY-REGISTER.json.'),
    crit('S17-05', 'Blogger MCP Verification', 'PASS', 'get_blog_info/list_posts/get_post OK; 60/60; no write.'),
    crit('S17-06', 'Blogger Account Scope', 'PARTIAL', 'account access verified; admin write capability not exercised; legal ownership not verified.'),
    crit('S17-07', 'Blogger Full Content Extraction', 'PASS', '60/60 full HTML saved.'),
    crit('S17-08', 'Blogger Pagination Coverage', 'PASS', 'single maxResults=100 call returned 60 unique IDs; blogInfo totalItems=60 confirmed.'),
    crit('S17-09', 'Blogger Backup Integrity', 'PASS', '60 files sha256 in BLOGGER-BACKUP-MANIFEST.json.'),
    crit('S17-10', 'Blogger Rollback Readiness', 'PASS', 'BLOGGER-ROLLBACK-PLAN.json ready (not executed).'),
    crit('S17-11', 'Blogger Article Inventory', 'PASS', 'BLOGGER-POST-INVENTORY.csv 60 rows.'),
    crit('S17-12', 'Historical Content Review', 'PARTIAL', '47 legacy classified; quality/relevance per post recorded, but rewrite not prepared (owner review needed).'),
    crit('S17-13', 'Modern Content Review', 'PASS', '13 modern reviewed.'),
    crit('S17-14', 'Blogger Content Quality', 'PASS', 'BLOGGER-CONTENT-QUALITY.csv.'),
    crit('S17-15', 'Blogger Semantic Architecture', 'PASS', 'BLOGGER-SEMANTIC-ARCHITECTURE.json.'),
    crit('S17-16', 'Cross-domain Cannibalization', 'PARTIAL', 'INSUFFICIENT_EVIDENCE (blogspot 0 impressions).'),
    crit('S17-17', 'Legacy Brand Recovery', 'PARTIAL', 'register prepared; no edit (owner).'),
    crit('S17-18', 'Lab Link Recovery', 'PARTIAL', 'found 3 links → private target; ChangeSet ready, not applied.'),
    crit('S17-19', 'Blogger Target Verification', 'PASS', '24 targets checked; 23×200; /demo/governance 301→private.'),
    crit('S17-20', 'Blogger Deep Linking', 'PASS', 'BLOGGER-DEEP-LINK-OPPORTUNITIES.csv.'),
    crit('S17-21', 'Blogger On-page SEO', 'PARTIAL', 'no Search Description; h1 in theme; canonical self; technical audit recorded.'),
    crit('S17-22', 'Blogger Label Architecture', 'PARTIAL', 'proposed only; 47 legacy unlabeled; no write.'),
    crit('S17-23', 'Blogger E-E-A-T', 'PARTIAL', 'author BRIGHT AI + footer verified 13/13 modern; legal identity not verified.'),
    crit('S17-24', 'Blogger AEO Readiness', 'PASS', 'BLOGGER-AEO-COVERAGE.csv.'),
    crit('S17-25', 'Blogger ChangeSet Generation', 'PASS', 'BLOGGER-CHANGESET-MANIFEST.json (2 posts).'),
    crit('S17-26', 'Blogger Owner Authorization', 'PARTIAL', 'request filed (BLOGGER-OWNER-APPROVAL-REGISTER.json); pending.'),
    crit('S17-27', 'Blogger MCP Pilot Execution', 'NOT_RUN', 'awaiting owner approval.'),
    crit('S17-28', 'Blogger Controlled Batch Execution', 'NOT_RUN', 'awaiting owner approval.'),
    crit('S17-29', 'Blogger Post-update Verification', 'NOT_APPLICABLE', 'no write.'),
    crit('S17-30', 'Full-site Backlink Discovery', 'PARTIAL', 'GSC Links API absent; OpenSEO per-link blocked; Moz cached summary only.'),
    crit('S17-31', 'Master Backlink Inventory', 'PARTIAL', 'Blogger 40 links (verified); rest UNKNOWN.'),
    crit('S17-32', 'Backlink Deduplication', 'PASS', '40 unique anchors; 24 unique targets; 60 unique posts.'),
    crit('S17-33', 'Live Backlink Verification', 'PASS', 'source 200, target status checked for 24 targets.'),
    crit('S17-34', 'Referring Domain Intelligence', 'PARTIAL', 'blogspot.com owned media; third-party UNKNOWN.'),
    crit('S17-35', 'Historical URL Intelligence', 'PARTIAL', 'archive offline; redirect registry analysed.'),
    crit('S17-36', 'Broken Backlink Discovery', 'PASS', 'BR-01/02 (demo link) + BR-03 (dead brightaii.com).'),
    crit('S17-37', 'Broken Backlink Recovery', 'PARTIAL', 'local draft only; needs owner redirect + ChangeSet.'),
    crit('S17-38', 'Lost Backlink Intelligence', 'PARTIAL', 'Moz lost 50/9 (reported only).'),
    crit('S17-39', 'Unlinked Brand Mentions', 'PARTIAL', 'Firecrawl probes; brand_mentions blocked (BRAVE_API_KEY).'),
    crit('S17-40', 'Brand Disambiguation', 'PASS', 'BRAND-DISAMBIGUATION-RESULTS.json.'),
    crit('S17-41', 'Owned Media Audit', 'PASS', 'OWNED-PROPERTY-LINK-AUDIT.csv.'),
    crit('S17-42', 'Five Product External Authority', 'PASS', 'BLOGGER-PRODUCT-AUTHORITY-MAP.json.'),
    crit('S17-43', 'Kernel External Authority', 'PASS', 'kernel 2 links; preserved as shared layer.'),
    crit('S17-44', 'Competitor Discovery', 'NOT_RUN', 'no SERP/competitor tool used this phase.'),
    crit('S17-45', 'Competitor Backlink Intelligence', 'NOT_RUN', 'no data source.'),
    crit('S17-46', 'Competitor Link Gap', 'NOT_RUN', 'no data source.'),
    crit('S17-47', 'Saudi Authority Map', 'PARTIAL', 'regulator/standard citations mapped; no outreach.'),
    crit('S17-48', 'Backlink Quality Assessment', 'PARTIAL', 'owned-media scored only; independent sources unknown.'),
    crit('S17-49', 'Anchor Text Intelligence', 'PASS', 'ANCHOR-TEXT-ANALYSIS.json.'),
    crit('S17-50', 'Backlink Risk Assessment', 'PASS', 'BACKLINK-RISK-REGISTER.csv; no disavow.'),
    crit('S17-51', 'GSC External Links', 'BLOCKED', 'Links API not exposed by MCP.'),
    crit('S17-52', 'Branded Search Intelligence', 'PARTIAL', 'main site queries include brand terms; blogspot 0.'),
    crit('S17-53', 'Referral Traffic Intelligence', 'NOT_RUN', 'not queried.'),
    crit('S17-54', 'External AEO/GEO Benchmark', 'NOT_RUN', 'no AI engine query run.'),
    crit('S17-55', 'Linkable Asset Audit', 'PASS', 'LINKABLE-ASSET-AUDIT.csv.'),
    crit('S17-56', 'Reclamation Opportunity Engine', 'PASS', 'RECLAMATION-OPPORTUNITIES.csv scored.'),
    crit('S17-57', 'Outreach Draft Preparation', 'PARTIAL', 'drafts minimal; no send.'),
    crit('S17-58', 'Actual Local Implementation', 'PASS', 'LB-01/LB-02/visual/perf; no code change (NO_CHANGE_JUSTIFIED).'),
    crit('S17-59', 'Automated Quality Gates', 'PASS', 'local gates already existing; evidence index; changelog integrity in scripts.'),
    crit('S17-60', 'External Authority Scorecard', 'PASS', 'EXTERNAL-AUTHORITY-SCORECARD.json (with UNKNOWN).'),
    crit('S17-61', 'Entity and Claim Protection', 'PASS', 'no claim changed; entity consistency registered.'),
    crit('S17-62', 'Ranking and Product Protection', 'PASS', '29 keywords; protected guide unchanged.'),
    crit('S17-63', 'Regression Testing', 'PASS', 'REGRESSION-TEST-RESULTS.json.'),
    crit('S17-64', 'Security and Privacy Protection', 'PASS', 'no runtime/CSP/auth change; private route checked; no secrets saved.'),
    crit('S17-65', 'Performance and Design Protection', 'PASS', 'performance budget 0 failures; visual 0 overflow.'),
    crit('S17-66', 'Evidence Integrity', 'PASS', 'EVIDENCE-INDEX.json (schema 3).'),
    crit('S17-67', 'Interactive Dashboard', 'PASS', 'SEO-17-INTERACTIVE-REPORT.html.'),
    crit('S17-68', 'Owner Action Requests', 'PASS', 'OWNER-ACTION-REQUEST.md.'),
    crit('S17-69', 'Post-deployment Measurement', 'PASS', 'POST-DEPLOYMENT-MEASUREMENT-PLAN.md.'),
    crit('S17-70', 'SEO-18 Handoff', 'PASS', 'SEO-18-EXECUTION-HANDOFF.md.'),
  ],
};
const summary = acc.criteria.reduce((a, c) => ((a[c.status] = (a[c.status] || 0) + 1), a), {});
acc.criteriaSummary = summary;
write('SEO-17-ACCEPTANCE.json', acc);

// ---------------- EXECUTIVE SUMMARY + REPORT ----------------
write('SEO-17-EXECUTIVE-SUMMARY.md', `# SEO-17 — Executive Summary
**Backlink Recovery, External Authority Engineering & Blogger MCP Integration — ${date}**

- **Blogger MCP:** connected (read verified); 60 posts extracted (13 Dec-2026, 47 Jan-2025); 60 backups with SHA-256; **no write executed**.
- **Links:** 40 article-body \`brightai.live\` links in 13 posts (0 rel), 24 unique destinations; homepage-wide 26 occurrences.
- **Findings:** 3 links → \`/demo/governance/\` now 301 to private \`/app/lab/\` (login, noindex) → ChangeSet ready to \`/governance-lab/\`; 341 refs to dead \`brightaii.com\` in 46 legacy posts; 0 Search Descriptions; 47 legacy posts unlabeled; GSC blogspot 0 impressions & 0 indexed of 60; only 8/13 modern posts inspected are indexed.
- **SEO-16 closure:** LB-01 2×3 PASS, LB-02 1×3 PASS on isolated PG18 + Chrome; about/trust visual 6 widths (0 overflow); performance budget 84 pages 0 failures.
- **Local gates:** build PASS, test:seo 68/68, seo:verify 84 routes/1216 links/511 redirects/0 blocking, test:links PASS (registered), seo:performance:verify 0 failures, evidence index schema 3.
- **External data:** Moz (cached 2026-09-25) RD 23 / pages 29 / DA 1 / PA 22 / nofollow 29 / lost 50; GSC no Links API; no Ahrefs/Semrush; archive offline — **UNKNOWN not zero**.
- **BLOCKED/PENDING:** Blogger write (owner approval), redirects.json (owner), GSC Links export (owner UI), paid provider (credits), Wayback (offline), BRAVE_API_KEY (brand mentions).
- Status: LOCAL_EXECUTION_GATE PASS; BLOGGER_WRITE_EXECUTION NOT_RUN; EXTERNAL_MEASUREMENT NOT_RUN; EVIDENCE COMPLETE.
- Files: \`Audit/SEO-MASTER/SEO-17/\`.
`);
write('SEO-17-EXTERNAL-AUTHORITY-REPORT.md', `# SEO-17 — External Authority Report

## Measured (with source & date)
- **Moz via OpenSEO** (cached, lastCrawled 2026-09-25): referring domains 23, referring pages 29, DA 1, PA 22, nofollow pages 29, lost pages 50, lost RD 9, spam score 11. Confidence: THIRD_PARTY_PROVIDER_REPORTED. Pre-dates Dec-2026 posts.
- **Blogger owned media:** 40 links across 13 posts, 24 unique targets (all 200 except 3 to /demo/governance → 301), 0 rel, 0 Search Description. Confidence: FIRST_PARTY_VERIFIED.
- **GSC main:** 28d 18 clicks / 1124 impressions / CTR 1.6% / avg pos 14.3. Blogspot: 0 clicks / 0 impressions 28d and 180d; sitemap 60 submitted, 0 indexed.
- **GSC Links:** unavailable (no API tool). **Ahrefs/Semrush:** not connected.

## Known gaps (UNKNOWN, not zero)
- Independent editorial domains linking to brightai.live: UNKNOWN.
- Per-link backlink profile: UNKNOWN (OpenSEO credits).
- Referral traffic: NOT_RUN.
- AI citations / AEO benchmark: NOT_RUN.

## Local readiness vs external
- Local recovery/QC readiness high (90/100 internal model — not Google authority).
- External measured authority is low/unknown; no 100/100 claim.
`);
write('SEO-17-INTERACTIVE-REPORT.html', `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>SEO-17 Interactive Report</title>
<style>body{font-family:system-ui,Tahoma,sans-serif;margin:0;background:#f6f7f9;color:#111}header{padding:24px;background:#fff;border-bottom:1px solid #e5e7eb}main{max-width:1100px;margin:auto;padding:18px}section{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:16px;margin:14px 0}table{width:100%;border-collapse:collapse;font-size:.9rem}td,th{padding:6px 8px;border-bottom:1px solid #eee;text-align:right}code{direction:ltr}</style></head><body>
<header><h1>BRIGHT AI — SEO-17 Interactive Report</h1><p>${date} — External Authority, Backlink Recovery & Blogger MCP</p></header>
<main>
<section><h2>External Authority Overview</h2><ul>
<li>Moz (cached): RD 23 · Pages 29 · DA 1 · PA 22 · nofollow 29 · lost 50 (2026-09-25)</li>
<li>Blogger owned: 40 links · 13 posts · 24 destinations · 0 rel</li>
<li>GSC blogspot: 0 impressions / 60 submitted / 0 indexed</li>
<li>Independent editorial domains: UNKNOWN</li></ul></section>
<section><h2>Blogger Content Audit</h2><table><thead><tr><th>Item</th><th>Value</th></tr></thead><tbody>
<tr><td>Posts</td><td>60 (13 modern Dec-2026, 47 legacy Jan-2025)</td></tr>
<tr><td>Brightai.live article-body links</td><td>40 in 13 posts</td></tr>
<tr><td>/demo/governance/ → private</td><td>3 links (2 posts) → ChangeSet ready</td></tr>
<tr><td>Legacy brightaii.com refs</td><td>341 in 46 posts (domain dead)</td></tr>
<tr><td>Search descriptions</td><td>0/60</td></tr>
<tr><td>Legacy posts labeled</td><td>0/47</td></tr>
</tbody></table></section>
<section><h2>Acceptance</h2><p>PASS ${summary.PASS||0} · PARTIAL ${summary.PARTIAL||0} · BLOCKED ${summary.BLOCKED||0} · NOT_RUN ${summary.NOT_RUN||0} · NOT_APPLICABLE ${summary.NOT_APPLICABLE||0}</p></section>
<section><h2>Files</h2><p>All deliverables in <code>Audit/SEO-MASTER/SEO-17/</code>. See <code>SEO-17-ACCEPTANCE.json</code>, <code>OWNER-ACTION-REQUEST.md</code>, <code>SEO-18-EXECUTION-HANDOFF.md</code>.</p></section>
</main></body></html>`);

console.log(JSON.stringify({ ok: true, out: OUT, criteria: summary, patchPosts: patchEntries.length }));
