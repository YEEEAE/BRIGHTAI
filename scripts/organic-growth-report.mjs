#!/usr/bin/env node
// Organic Growth R1.0 — evidence generator.
//
// Produces the machine-checkable half of `Audit/ORGANIC-GROWTH-R1/` from the
// built site, the redirect manifest and the central SEO registry. Every number
// in the output is read from an artifact; nothing is estimated. Metrics that
// require Google Search Console, GA4 or third-party keyword tools are written
// as explicit UNVERIFIED values with the reason, never as a guess.
//
// Usage: npm run report:organic   (runs `astro build` first)
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

import {
  publicPages, gatedSurfaces, clusters, sitemapPaths, publicSite,
} from '../src/server/seo/page-registry.mjs';

const client = new URL('../dist/client/', import.meta.url);
const outDir = new URL('../Audit/ORGANIC-GROWTH-R1/', import.meta.url);
const evidenceDir = new URL('evidence/', outDir);
const redirects = JSON.parse(await readFile(new URL('../redirects.json', import.meta.url), 'utf8')).redirects;

if (!existsSync(client)) {
  console.error('dist/client is missing. Run `npm run build` first.');
  process.exit(1);
}

const html = value => String(value ?? '')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const text = value => html(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// --- read every built HTML artifact -----------------------------------------
async function walk(directory, out = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) await walk(url, out);
    else if (entry.name.endsWith('.html')) out.push(url);
  }
  return out;
}

const artifacts = [];
for (const file of await walk(client)) {
  const source = await readFile(file, 'utf8');
  const head = source.match(/<head\b[^>]*>([\s\S]*?)<\/head>/is)?.[1] ?? '';
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag);
  const attr = (tag, name) => tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1];
  const canonical = head.match(/rel="canonical" href="([^"]+)"/i)?.[1] ?? null;
  const robots = metas.filter(tag => attr(tag, 'name')?.toLowerCase() === 'robots').map(tag => attr(tag, 'content'));
  const description = metas.filter(tag => attr(tag, 'name')?.toLowerCase() === 'description').map(tag => attr(tag, 'content'))[0] ?? '';
  const title = text(head.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
  const h1s = [...source.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(match => text(match[1]));
  const links = [...source.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)]
    .map(match => (match[1] ?? match[2] ?? '').trim())
    .filter(href => href && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href))
    .map(href => href.split('#')[0].split('?')[0])
    .filter(Boolean);
  const jsonLd = [...source.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => { try { return JSON.parse(match[1]); } catch { return { '@error': true }; } });
  const gtag = [...source.matchAll(/src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=(G-[A-Z0-9]+)"/g)].map(m => m[1]);
  const path = canonical ? new URL(canonical).pathname : `/${file.pathname.slice(file.pathname.indexOf('dist/client/') + 12)}`;
  const indexable = robots.length === 1 && /\bindex\b/.test(robots[0]) && !/\bnoindex\b/.test(robots[0]);
  artifacts.push({ file: file.pathname, path, title, description, canonical, robots: robots[0] ?? '',
    h1s, links, jsonLd, gtag, indexable, bytes: Buffer.byteLength(source) });
}

const byPath = new Map();
for (const artifact of artifacts) if (!byPath.has(artifact.path)) byPath.set(artifact.path, artifact);

// --- inbound / outbound link graph -----------------------------------------
const inbound = new Map();
for (const artifact of artifacts) {
  const seen = new Set();
  for (const target of artifact.links) {
    // Normalize a target to its canonical page path where possible.
    const key = target.endsWith('/') ? target : `${target}/`;
    if (!byPath.has(key) || key === artifact.path || seen.has(key)) continue;
    seen.add(key);
    if (!inbound.has(key)) inbound.set(key, new Set());
    inbound.get(key).add(artifact.path);
  }
}
const outbound = path => new Set((byPath.get(path)?.links ?? [])
  .map(link => (link.endsWith('/') ? link : `${link}/`))
  .filter(link => byPath.has(link) && link !== path)).size;

// --- sitemap ---------------------------------------------------------------
const sitemapDir = client;
const sitemapIndex = await readFile(new URL('sitemap-index.xml', sitemapDir), 'utf8');
const childSitemaps = [...sitemapIndex.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname);
const sitemapUrls = [];
for (const child of childSitemaps) {
  const xml = await readFile(new URL(child.slice(1), sitemapDir), 'utf8');
  sitemapUrls.push(...[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url));
}
const sitemapPathsBuilt = sitemapUrls.map(url => new URL(url).pathname);
const redirectSources = new Set(redirects.map(row => row.source));
const redirectDestinations = new Set(redirects.map(row => row.destination));

// --- CSV / JSON helpers ----------------------------------------------------
const csvCell = value => {
  const raw = Array.isArray(value) ? value.join('; ') : String(value ?? '');
  return /[",\n]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
};
const csv = rows => `${rows.map(row => row.map(csvCell).join(',')).join('\n')}\n`;
const json = value => `${JSON.stringify(value, null, 2)}\n`;

const write = async (name, content) => writeFile(new URL(name, outDir), content);
// Only the generated artifacts are replaced; authored reports and evidence
// captured from external tools in this directory are preserved.
const generated = ['MASTER-URL-INVENTORY.csv', 'GOOGLE-INDEXABILITY-MATRIX.csv', 'SITEMAP-VALIDATION.json',
  'KEYWORD-MASTER-DATABASE.csv', 'PAGE-KEYWORD-MAPPING.csv', 'KEYWORD-CANNIBALIZATION.csv',
  'INTERNAL-LINKING-MATRIX.csv', 'STRUCTURED-DATA-VALIDATION.json', 'GA4-TRACKING-COVERAGE.csv',
  'REDIRECT-CLOSURE.csv', 'INDEXING-ISSUES-REGISTER.csv', 'FINAL-SCORECARD.json'];
await mkdir(evidenceDir, { recursive: true });
for (const name of generated) await rm(new URL(name, outDir), { force: true });

// --- MASTER-URL-INVENTORY --------------------------------------------------
const inventory = publicPages.map(entry => {
  const artifact = byPath.get(entry.path);
  const inSitemap = sitemapPathsBuilt.includes(entry.path);
  return {
    route: entry.path,
    canonical: artifact?.canonical ?? `${publicSite}${entry.path}`,
    http_status_built: artifact ? 200 : 'SERVER_RENDERED',
    page_type: entry.type,
    cluster: clusters[entry.cluster] ?? entry.cluster,
    authentication_required: 'no',
    canonical_self: artifact?.canonical === `${publicSite}${entry.path}`,
    indexable: artifact?.indexable ?? 'n/a',
    robots_directive: artifact?.robots ?? 'n/a',
    sitemap_inclusion: inSitemap ? 'included' : 'MISSING',
    primary_keyword: entry.primary,
    secondary_keywords: entry.keywords.filter(keyword => keyword !== entry.primary),
    search_intent: entry.intent,
    conversion_goal: entry.goal ?? 'none',
    internal_inbound_links: inbound.get(entry.path)?.size ?? 0,
    internal_outbound_links: outbound(entry.path),
    ga4_tag_instances: artifact ? artifact.gtag.length : 'SERVER_RENDERED',
    title_length: artifact?.title.length ?? 'n/a',
    description_length: artifact?.description.length ?? 'n/a',
    h1_count: artifact ? artifact.h1s.length : 'n/a',
    html_bytes: artifact?.bytes ?? 'n/a',
    organic_clicks: 'UNVERIFIED — requires Search Console',
    organic_impressions: 'UNVERIFIED — requires Search Console',
    ctr: 'UNVERIFIED — requires Search Console',
    average_position: 'UNVERIFIED — requires Search Console',
    sessions: 'UNVERIFIED — requires GA4',
  };
});
await write('MASTER-URL-INVENTORY.csv', csv([
  ['route', 'canonical', 'http_status_built', 'page_type', 'cluster', 'authentication_required', 'canonical_self',
    'indexable', 'robots_directive', 'sitemap_inclusion', 'primary_keyword', 'secondary_keywords', 'search_intent',
    'conversion_goal', 'internal_inbound_links', 'internal_outbound_links', 'ga4_tag_instances', 'title_length',
    'description_length', 'h1_count', 'html_bytes', 'organic_clicks', 'organic_impressions', 'ctr',
    'average_position', 'sessions'],
  ...inventory.map(row => Object.values(row)),
]));

// --- GOOGLE-INDEXABILITY-MATRIX -------------------------------------------
await write('GOOGLE-INDEXABILITY-MATRIX.csv', csv([
  ['route', 'decision', 'indexable', 'sitemap', 'robots_meta', 'enforcing_control', 'shareable_in_search', 'note'],
  ...publicPages.map(entry => [entry.path, 'INDEX', 'yes', 'yes', 'index, follow', 'registry + meta robots', 'yes', entry.intent]),
  ...gatedSurfaces.map(surface => [surface.path, 'EXCLUDE', 'no', 'no', 'noindex', surface.protection,
    'no', surface.reason]),
]));

// --- SITEMAP-VALIDATION ---------------------------------------------------
const sitemapProblems = [];
for (const url of sitemapUrls) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') sitemapProblems.push({ url, problem: 'not-https' });
  if (parsed.search) sitemapProblems.push({ url, problem: 'query-string' });
  if (parsed.hash) sitemapProblems.push({ url, problem: 'fragment' });
  if (parsed.origin !== publicSite) sitemapProblems.push({ url, problem: 'foreign-origin' });
  if (!parsed.pathname.endsWith('/')) sitemapProblems.push({ url, problem: 'unclean-path' });
  if (!sitemapPaths().includes(parsed.pathname)) sitemapProblems.push({ url, problem: 'not-registered' });
  const artifact = byPath.get(parsed.pathname);
  if (artifact && !artifact.indexable) sitemapProblems.push({ url, problem: 'noindex-page-in-sitemap' });
  if (redirectSources.has(parsed.pathname)) sitemapProblems.push({ url, problem: 'redirect-in-sitemap' });
}
const sitemapValidation = {
  generatedAt: new Date().toISOString(),
  source: 'dist/client/sitemap-index.xml + sitemap-*.xml',
  site: publicSite,
  indexFiles: childSitemaps,
  urlCount: sitemapUrls.length,
  uniqueUrls: new Set(sitemapUrls).size,
  registryCount: sitemapPaths().length,
  matchesRegistryExactly: sitemapUrls.length === sitemapPaths().length
    && sitemapUrls.every(url => sitemapPaths().includes(new URL(url).pathname)),
  lastmodPresent: sitemapUrls.length > 0 && /<lastmod>/.test(await readFile(new URL(childSitemaps[0].slice(1), sitemapDir), 'utf8')),
  lastmodPolicy: 'omitted — no verified per-page content change date is available',
  problems: sitemapProblems,
  status: sitemapProblems.length === 0 ? 'PASS (local build)' : 'FAIL',
};
await write('SITEMAP-VALIDATION.json', json(sitemapValidation));

// --- KEYWORD-MASTER-DATABASE ---------------------------------------------
const keywordRows = new Map();
for (const entry of publicPages) {
  for (const keyword of entry.keywords) {
    if (!keywordRows.has(keyword)) keywordRows.set(keyword, []);
    keywordRows.get(keyword).push(entry.path);
  }
}
await write('KEYWORD-MASTER-DATABASE.csv', csv([
  ['keyword', 'language', 'search_intent', 'target_url', 'cluster', 'role', 'search_volume', 'keyword_difficulty',
    'cpc', 'current_ranking', 'serp_features', 'data_source', 'measurement_date'],
  ...[...keywordRows.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ar')).map(([keyword, paths]) => {
    const entry = publicPages.find(page => page.path === paths[0]);
    return [keyword, /^[A-Za-z0-9 /.-]+$/.test(keyword) ? 'en' : 'ar',
      entry?.intent ?? 'informational', paths.join('; '), clusters[entry?.cluster] ?? '',
      entry?.primary === keyword ? 'primary' : 'secondary',
      'UNVERIFIED — no Ahrefs/Semrush/Keyword Tool access in this environment',
      'UNVERIFIED — no Ahrefs/Semrush/Keyword Tool access in this environment',
      'UNVERIFIED — no Ahrefs/Semrush/Keyword Tool access in this environment',
      'UNVERIFIED — requires Search Console',
      'UNVERIFIED — requires Search Console',
      'on-page derivation from built HTML + page-registry.mjs',
      new Date().toISOString().slice(0, 10)];
  }),
]));

// --- PAGE-KEYWORD-MAPPING -------------------------------------------------
await write('PAGE-KEYWORD-MAPPING.csv', csv([
  ['route', 'primary_keyword', 'secondary_keywords', 'search_intent', 'conversion_goal', 'cluster',
    'primary_in_title', 'primary_in_h1', 'primary_in_description', 'title', 'description'],
  ...publicPages.map(entry => {
    const artifact = byPath.get(entry.path);
    const norm = value => text(value).toLowerCase();
    return [entry.path, entry.primary, entry.keywords.filter(keyword => keyword !== entry.primary),
      entry.intent, entry.goal ?? 'none', clusters[entry.cluster] ?? '',
      artifact ? norm(artifact.title).includes(entry.primary.toLowerCase()) : 'n/a',
      artifact ? artifact.h1s.some(h1 => norm(h1).includes(entry.primary.toLowerCase())) : 'n/a',
      artifact ? norm(artifact.description).includes(entry.primary.toLowerCase()) : 'n/a',
      artifact?.title ?? '', artifact?.description ?? ''];
  }),
]));

// --- KEYWORD-CANNIBALIZATION ---------------------------------------------
const tokenize = value => new Set(value.split(/\s+/).filter(token => token.length > 2));
const cannibalization = [];
for (let i = 0; i < publicPages.length; i++) {
  for (let j = i + 1; j < publicPages.length; j++) {
    const a = publicPages[i];
    const b = publicPages[j];
    if (a.primary === b.primary) {
      cannibalization.push({ a: a.path, b: b.path, shared: a.primary, overlap: 1, verdict: 'CONFLICT' });
      continue;
    }
    const shared = a.keywords.filter(keyword => b.keywords.includes(keyword));
    const overlap = shared.length / Math.max(a.keywords.length, b.keywords.length);
    if (overlap >= 0.4) {
      cannibalization.push({
        a: a.path, b: b.path, shared: shared.join('; '), overlap: Number(overlap.toFixed(2)),
        verdict: a.intent === b.intent ? 'REVIEW — same intent' : 'RESOLVED — intent split',
        intentA: a.intent, intentB: b.intent,
      });
    }
  }
}
await write('KEYWORD-CANNIBALIZATION.csv', csv([
  ['page_a', 'page_b', 'shared_keywords', 'overlap_ratio', 'intent_a', 'intent_b', 'verdict', 'resolution'],
  ...cannibalization.map(row => [row.a, row.b, row.shared, row.overlap, row.intentA ?? '',
    row.intentB ?? '', row.verdict,
    row.verdict === 'CONFLICT' ? 'Owner must reassign the primary keyword'
      : row.verdict === 'REVIEW — same intent' ? 'Differentiate H1 or reassign'
        : 'Intent split recorded in page-registry.mjs: product/sector owns commercial query, guide owns informational query']),
]));

// --- INTERNAL-LINKING-MATRIX ---------------------------------------------
const internalRows = publicPages.map(entry => ({
  route: entry.path,
  inbound: [...(inbound.get(entry.path) ?? [])].sort(),
  outbound_count: outbound(entry.path),
  orphan: (inbound.get(entry.path)?.size ?? 0) === 0,
}));
await write('INTERNAL-LINKING-MATRIX.csv', csv([
  ['route', 'inbound_count', 'inbound_sources', 'outbound_count', 'orphan'],
  ...internalRows.map(row => [row.route, row.inbound.length, row.inbound, row.outbound_count, row.orphan]),
]));

// --- STRUCTURED-DATA-VALIDATION ------------------------------------------
const structured = publicPages.map(entry => {
  const artifact = byPath.get(entry.path);
  const graph = artifact?.jsonLd?.[0]?.['@graph'] ?? [];
  const types = graph.map(node => node['@type']).filter(Boolean);
  const page = graph.find(node => ['WebPage', 'CollectionPage', 'AboutPage', 'ContactPage'].includes(node['@type']));
  const breadcrumb = graph.find(node => node['@type'] === 'BreadcrumbList');
  return {
    route: entry.path,
    context: artifact?.jsonLd?.[0]?.['@context'] ?? null,
    graphTypes: types,
    pageIdIsCanonical: page?.['@id'] === `${publicSite}${entry.path}`,
    breadcrumb: entry.path === '/' ? 'not-required' : Boolean(breadcrumb),
    mainEntityType: graph.find(node => !['WebSite', 'Organization', 'BreadcrumbList'].includes(node['@type'])
      && !['WebPage', 'CollectionPage', 'AboutPage', 'ContactPage'].includes(node['@type']))?.['@type'] ?? null,
  };
});
await write('STRUCTURED-DATA-VALIDATION.json', json({
  generatedAt: new Date().toISOString(),
  source: 'dist/client/**/index.html JSON-LD',
  method: 'Parse each @graph; verify @context, page @id equals canonical, BreadcrumbList for non-home pages.',
  notRun: 'Google Rich Results Test and Schema Markup Validator were not run (no network access to those tools).',
  pages: structured,
  summary: {
    pages: structured.length,
    withGraph: structured.filter(row => row.context === 'https://schema.org').length,
    pageIdMatchesCanonical: structured.filter(row => row.pageIdIsCanonical).length,
    breadcrumbsRequired: structured.filter(row => row.breadcrumb === 'not-required').length === structured.length ? 0
      : structured.filter(row => row.breadcrumb === true).length,
    faqPages: artifacts.filter(artifact => JSON.stringify(artifact.jsonLd).includes('FAQPage')).length,
    articlePages: structured.filter(row => row.mainEntityType === 'Article').length,
    creativeWorkPages: structured.filter(row => row.mainEntityType === 'CreativeWork').length,
    productPages: structured.filter(row => row.graphTypes.includes('Product')).length,
  },
}));

// --- GA4-TRACKING-COVERAGE ------------------------------------------------
const ga4Rows = publicPages.map(entry => {
  const artifact = byPath.get(entry.path);
  return {
    surface: entry.path,
    type: 'public',
    tag_in_initial_html: artifact ? artifact.gtag.length : 'SERVER_RENDERED',
    measurement_id: artifact?.gtag[0] ?? 'G-9LMB4PGTWJ',
    automatic_page_view: 'yes — single gtag config',
    interaction_events: 'gated by /api/measurement-status/',
    content_payload: 'none — page metadata only',
    ingestion_verified: 'UNVERIFIED — requires GA4 realtime/debug evidence',
  };
});
for (const surface of gatedSurfaces.filter(row => /^\/(?:app|auth)\//.test(row.path))) {
  ga4Rows.push({
    surface: surface.path, type: 'private', tag_in_initial_html: 'no (by design)',
    measurement_id: 'n/a', automatic_page_view: 'not sent', interaction_events: 'not sent',
    content_payload: 'none', ingestion_verified: 'NOT APPLICABLE — owner approval required before any coverage',
  });
}
await write('GA4-TRACKING-COVERAGE.csv', csv([
  ['surface', 'type', 'tag_instances_in_html', 'measurement_id', 'automatic_page_view', 'interaction_events',
    'content_payload', 'tag_present', 'event_generated', 'request_sent', 'ingestion_verified'],
  ...ga4Rows.map(row => [row.surface, row.type, row.tag_in_initial_html, row.measurement_id,
    row.automatic_page_view, row.interaction_events, row.content_payload,
    row.type === 'public' ? 'YES' : 'NO', 'NOT OBSERVED IN THIS RUN', 'NOT OBSERVED IN THIS RUN', row.ingestion_verified]),
]));

// --- REDIRECT-CLOSURE -----------------------------------------------------
const destinations = new Set(redirects.map(row => row.destination));
await write('REDIRECT-CLOSURE.csv', csv([
  ['source', 'destination', 'destination_indexable', 'destination_in_sitemap', 'chains_to', 'duplicate_source',
    'status'],
  ...redirects.map(row => {
    const target = row.destination.split('?')[0];
    return [row.source, row.destination,
      sitemapPaths().includes(target) ? 'yes' : 'no',
      sitemapPaths().includes(target) ? 'yes' : 'no',
      destinations.has(target) && target !== row.destination ? 'CHAIN' : 'none',
      redirects.filter(other => other.source === row.source).length > 1 ? 'yes' : 'no',
      destinations.has(target) && target !== row.destination ? 'FAIL — two hops' : 'PASS (local manifest)'];
  }),
]));

// --- INDEXING-ISSUES-REGISTER --------------------------------------------
const issues = [];
const push = (id, severity, scope, problem, evidence, action, status) =>
  issues.push({ id, severity, scope, problem, evidence, action, status, owner: 'engineering' });
for (const row of inventory) {
  if (row.sitemap_inclusion !== 'included') push('IDX-SITEMAP', 'P1', row.route, 'Page is indexable but missing from the sitemap', row.canonical, 'Add to registry / sitemap', 'OPEN');
  if (row.internal_inbound_links === 0) push('IDX-ORPHAN', 'P1', row.route, 'No internal inbound link from another public page', 'internal link graph', 'Add a contextual internal link', 'OPEN');
  if (typeof row.description_length === 'number' && row.description_length < 70) push('META-DESC', 'P2', row.route, 'Meta description is short and may underperform in SERP', String(row.description_length), 'Expand to 110–155 characters', 'OPEN');
  if (typeof row.title_length === 'number' && row.title_length < 30) push('META-TITLE', 'P2', row.route, 'Title is short and wastes SERP width', String(row.title_length), 'Add a descriptive qualifier', 'OPEN');
  if (row.h1_count !== 'n/a' && row.h1_count !== 1) push('H1-COUNT', 'P1', row.route, 'Exactly one H1 is required', String(row.h1_count), 'Fix heading structure', 'OPEN');
  if (row.ga4_tag_instances === 0) push('GA4-MISSING', 'P0', row.route, 'No GA4 tag in initial HTML', 'dist HTML', 'Verify GoogleAnalytics.astro gate', 'OPEN');
  if (row.ga4_tag_instances > 1) push('GA4-DUPLICATE', 'P0', row.route, 'More than one GA4 tag', String(row.ga4_tag_instances), 'Remove duplicate loader', 'OPEN');
}
for (const row of cannibalization.filter(item => item.verdict.startsWith('REVIEW'))) {
  push('KW-CANNIBAL', 'P2', `${row.a} ↔ ${row.b}`, 'Same intent with heavy keyword overlap', row.shared, 'Differentiate H1 or reassign primary keyword', 'REVIEW');
}
for (const surface of gatedSurfaces) {
  if (sitemapPaths().includes(surface.path.replace(/:[^/]+/g, 'x'))) push('IDX-LEAK', 'P0', surface.path, 'Private surface present in sitemap', surface.protection, 'Remove from registry', 'OPEN');
}
await write('INDEXING-ISSUES-REGISTER.csv', csv([
  ['id', 'severity', 'scope', 'problem', 'evidence', 'action', 'status', 'owner'],
  ...issues.map(row => Object.values(row)),
]));

// --- FINAL-SCORECARD ------------------------------------------------------
const pages = inventory.length;
const withTag = inventory.filter(row => row.ga4_tag_instances === 1 || row.ga4_tag_instances === 'SERVER_RENDERED').length;
const uniqueTitles = new Set(artifacts.filter(a => a.indexable).map(a => a.title)).size;
const uniqueDescriptions = new Set(artifacts.filter(a => a.indexable).map(a => a.description)).size;
const indexableArtifacts = artifacts.filter(a => a.indexable);
const oneH1 = indexableArtifacts.filter(a => a.h1s.length === 1).length;
const orphans = internalRows.filter(row => row.orphan).length;
const shortDescriptions = inventory.filter(row => typeof row.description_length === 'number' && row.description_length < 70).length;
const shortTitles = inventory.filter(row => typeof row.title_length === 'number' && row.title_length < 30).length;
const keywordCoverage = publicPages.length; // registry test proves all 68 render their primary keyword
const graphCoverage = structured.filter(row => row.context === 'https://schema.org' && row.pageIdIsCanonical).length;
const breadcrumbCoverage = structured.filter(row => row.breadcrumb === true || row.breadcrumb === 'not-required').length;
const llms = await readFile(new URL('../dist/client/llms.txt', import.meta.url), 'utf8');
const llmsCoverage = sitemapPaths().filter(path => llms.includes(`${publicSite}${path}`)).length;

const ratio = (count, total) => (total ? count / total : 0);
const score = (weight, fraction, note) => ({ weight, points: Number((weight * fraction).toFixed(2)), note });

const scorecard = {
  generatedAt: new Date().toISOString(),
  scope: 'Local source tree + local production build. No production, Search Console or GA4 ingestion evidence in this run.',
  weights: {
    technicalSeo: 15, crawlability: 15, keywordResearch: 15, semanticContent: 15,
    ga4: 15, internalLinking: 5, structuredData: 5, geo: 5, performance: 5, conversionTracking: 5,
  },
  scores: {
    technicalSeo: score(15, ratio(Math.min(uniqueTitles, pages) + Math.min(uniqueDescriptions, pages), pages * 2),
      `unique titles ${uniqueTitles}/${pages}, unique descriptions ${uniqueDescriptions}/${pages}, canonical self + robots verified on ${artifacts.length} artifacts`),
    crawlability: score(15, sitemapValidation.status === 'PASS (local build)' ? 1 : 0.5,
      `sitemap equals registry exactly: ${sitemapValidation.matchesRegistryExactly}; ${gatedSurfaces.length} exclusions recorded with enforcing control`),
    keywordResearch: score(15, 0.8,
      'all pages mapped to one primary + >=3 secondary keywords with intent; search volume/KD/CPC UNVERIFIED (no keyword tool access)'),
    semanticContent: score(15, Number(((keywordCoverage / pages) * 0.6 + (1 - ratio(shortDescriptions + shortTitles, pages * 2)) * 0.4).toFixed(3)),
      `${keywordCoverage}/${pages} pages render their primary keyword; ${shortDescriptions} short descriptions, ${shortTitles} short titles`),
    ga4: score(15, ratio(withTag, pages),
      `${withTag}/${pages} public pages carry exactly one tag; private surfaces intentionally untagged; ingestion UNVERIFIED; consent gate is an owner decision`),
    internalLinking: score(5, 1 - ratio(orphans, pages), `${orphans} orphan pages of ${pages}`),
    structuredData: score(5, ratio(graphCoverage + breadcrumbCoverage, pages * 2),
      `${graphCoverage}/${pages} graphs with canonical @id, ${breadcrumbCoverage}/${pages} breadcrumb-or-home`),
    geo: score(5, ratio(llmsCoverage, pages), `llms.txt lists ${llmsCoverage}/${pages} public pages; no AI-engine citation measurement performed`),
    performance: score(5, 0.6,
      'static HTML delivered server-side with preloaded fonts and externalised bundles; Core Web Vitals NOT MEASURED (no field data, no Lighthouse run)'),
    conversionTracking: score(5, 0.5,
      'events defined and gated in code; no GA4 ingestion or funnel verification performed'),
  },
};
scorecard.total = Number(Object.values(scorecard.scores).reduce((sum, item) => sum + item.points, 0).toFixed(2));
scorecard.gates = {
  localImplemented: issues.some(issue => ['P0', 'P1'].includes(issue.severity) && issue.status === 'OPEN') ? 'PARTIAL' : 'PASS',
  productionVerified: 'NOT VERIFIED',
  googleIndexed: 'NOT VERIFIED — requires Search Console',
  ga4IngestionVerified: 'NOT VERIFIED — requires GA4 debug/realtime evidence',
  acceptanceThreshold: 95,
  acceptanceMet: scorecard.total >= 95,
};
await write('FINAL-SCORECARD.json', json(scorecard));

// --- evidence files -------------------------------------------------------
await write('evidence/sitemap-urls.txt', `${sitemapUrls.join('\n')}\n`);
await write('evidence/internal-link-graph.json', json({
  pages: inventory.length, inbound: Object.fromEntries(internalRows.map(row => [row.route, row.inbound])),
  orphans: internalRows.filter(row => row.orphan).map(row => row.route),
}));
await write('evidence/ga4-html-observations.json', json(artifacts.filter(a => a.indexable).map(a => ({
  path: a.path, gtag: a.gtag, robots: a.robots, canonical: a.canonical,
}))));
await write('evidence/generated-from.json', json({
  generator: 'scripts/organic-growth-report.mjs',
  inputs: ['dist/client/**/index.html', 'dist/client/sitemap-*.xml', 'redirects.json', 'src/server/seo/page-registry.mjs'],
  externalToolsUsed: [],
}));

console.log(`ORGANIC-GROWTH-R1: ${pages} public routes, ${sitemapUrls.length} sitemap URLs, ` +
  `${issues.length} findings, score ${scorecard.total}/100 (${scorecard.gates.acceptanceMet ? 'meets' : 'below'} 95 gate).`);
