import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'parse5';
import { clusters, publicPages, publicSite } from '../src/server/seo/indexability.mjs';
import { followRedirects, loadRankingProtection, loadRedirectSources, PRODUCT_PATHS } from './internal-link-quality.mjs';
import { readLinkDocument } from './seo-link-document.mjs';

const protectedGuide = '/knowledge/protect-company-data-chatgpt/';
const digest = text => createHash('sha256').update(text).digest('hex');
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const norm = value => String(value).normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
const attribute = (node, name) => node.attrs?.find(a => a.name === name)?.value;
const nodeText = node => (node.childNodes ?? []).map(child => child.value ?? nodeText(child)).join('');
const publicPaths = new Set(publicPages.map(page => page.path));
const isPublicAsset = path => /^\/(?:resources|downloads)\/[\w./-]+\.(?:md|pdf|csv|json|zip)$/u.test(path);
const safeFragment = value => /^#[a-z0-9][a-z\d_.:-]*$/iu.test(value) ? value : '';
function citationURL(value) {
  try {
    const url = new URL(value);
    return !/^https?:$/u.test(url.protocol) || url.username || url.password ? null : url.origin + url.pathname;
  } catch { return null; }
}

function schemas(html) {
  const nodes = [];
  const issues = [];
  const collect = value => {
    if (Array.isArray(value)) return value.forEach(collect);
    if (value?.['@type']) nodes.push(value);
    if (value?.['@graph']) collect(value['@graph']);
  };
  const walk = node => {
    if (node.tagName === 'script' && attribute(node, 'type') === 'application/ld+json') {
      try { collect(JSON.parse(nodeText(node))); } catch { issues.push('invalid JSON-LD'); }
    }
    for (const child of node.childNodes ?? []) walk(child);
  };
  walk(parse(html));
  return { nodes, issues };
}

export function inventory(dist, graph) {
  const inbound = new Map();
  for (const edge of graph.edges) {
    if (!edge.template) inbound.set(edge.target, new Set([...(inbound.get(edge.target) ?? []), edge.source]));
  }
  return publicPages.map(page => {
    const html = readFileSync(join(dist, page.path.slice(1), 'index.html'), 'utf8');
    const doc = readLinkDocument(html, page.path, publicSite);
    const { nodes, issues } = schemas(html);
    const article = nodes.find(node => [].concat(node['@type']).some(type => /Article|BlogPosting/i.test(type)));
    const sources = [...new Set(doc.links.filter(link => link.inMain && !link.resolved)
      .map(link => citationURL(link.href)).filter(Boolean))];
    const words = doc.mainText.split(/\s+/u).filter(Boolean).length;
    return {
      path: page.path, type: page.type, topic: clusters[page.cluster], cluster: page.cluster,
      primaryIntent: page.intent, secondaryIntent: 'NOT CLASSIFIED', primaryKeyword: page.primary,
      supportingKeywords: page.keywords.filter(keyword => keyword !== page.primary), entity: article?.about?.name ?? null,
      words, arabicTokens: doc.mainText.match(/[\p{Script=Arabic}]+/gu)?.length ?? 0,
      quality: doc.hasMain && doc.meta.h1 && words ? 'HTML_BASE_CHECKED; EDITORIAL_NOT_SCORED' : 'REVIEW',
      published: article?.datePublished ?? null, modified: article?.dateModified ?? null,
      owner: article?.publisher?.name ?? null, sources,
      citationIRIs: [].concat(article?.citation ?? []).map(citationURL).filter(Boolean), reviewer: article?.reviewedBy?.name ?? null,
      inlinks: [...(inbound.get(page.path) ?? [])].sort(),
      outlinks: [...new Set(doc.links.filter(link => link.inMain && link.resolved && !link.hidden)
        .flatMap(({ resolved }) => publicPaths.has(resolved.path) ? [resolved.path + safeFragment(resolved.hash)] :
          isPublicAsset(resolved.rawPath) ? [resolved.rawPath] : []))],
      ids: [...doc.ids], authority: 'STATIC CONTEXTUAL INLINKS; NOT EXTERNAL AUTHORITY',
      gsc: 'JOIN SITEWIDE-GSC-BASELINE BY CANONICAL; ABSENT ROW UNKNOWN', conversionRole: page.goal,
      indexable: page.index && !/\b(noindex|none)\b/i.test(doc.meta.robots),
      ...doc.meta, schemaTypes: [...new Set(nodes.flatMap(node => node['@type']))],
      schemaIssues: issues, htmlBytes: Buffer.byteLength(html), htmlSha256: digest(html), mainSha256: digest(doc.mainText),
    };
  });
}

export function sitemapMembers(dist) {
  const locations = xml => Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/gu), match => match[1]);
  const indexes = locations(readFileSync(join(dist, 'sitemap-index.xml'), 'utf8'));
  if (!indexes.length || new Set(indexes).size !== indexes.length) throw new Error('Empty or duplicate sitemap index');
  return indexes.flatMap(entry => {
    const url = new URL(entry);
    if (url.origin !== publicSite || url.search || url.hash || !/^\/sitemap-\d+\.xml$/u.test(url.pathname)) {
      throw new Error('Unexpected sitemap index entry');
    }
    return locations(readFileSync(join(dist, url.pathname.slice(1)), 'utf8'));
  });
}

function protectedTarget(path, redirects) {
  const { final, loop } = followRedirects(path, redirects);
  const target = new URL(final);
  return !loop && target.origin === publicSite && !target.search && !target.hash ? target.pathname : null;
}

export function evaluateTopicalGate({ before, after, beforeGraph, graph, map, locations, redirects, protectedRows }) {
  const blockers = [], warnings = [];
  const byPath = new Map(after.map(row => [row.path, row]));
  const prior = new Map(before.map(row => [row.path, row]));
  const listed = new Set(locations);
  const requireFact = (truth, message) => { if (!truth) blockers.push(message); };
  const unique = (seen, value, label) => {
    requireFact(typeof value === 'string' && value && !seen.has(value), `${label}: ${value ?? '(missing)'}`);
    seen.add(value);
  };
  const keys = new Set();
  requireFact(byPath.size === after.length && listed.size === locations.length && listed.size === byPath.size, 'sitemap duplicate or count mismatch');
  for (const row of after) {
    unique(keys, norm(row.primaryKeyword ?? ''), 'duplicate/absent primary keyword');
    requireFact(row.indexable && listed.has(publicSite + row.path) && row.canonical === publicSite + row.path, `canonical/index/sitemap ${row.path}`);
    requireFact(!row.schemaIssues.length, `invalid schema ${row.path}`);
  }
  for (const loc of listed) {
    let url;
    try { url = new URL(loc); } catch { blockers.push(`malformed sitemap location ${loc}`); continue; }
    requireFact(url.origin === publicSite && !url.search && !url.hash && byPath.has(url.pathname)
      && !/^\/(?:app|api|auth)(?:\/|$)/i.test(url.pathname) && !redirects.has(url.pathname), `non-public sitemap location ${loc}`);
  }
  const targets = protectedRows.map(row => {
    const target = protectedTarget(row.target_path, redirects);
    requireFact(target, `invalid protected target ${row.target_path}`);
    return target;
  });
  for (const path of new Set([protectedGuide, ...PRODUCT_PATHS, ...targets.filter(Boolean)])) {
    const old = prior.get(path), now = byPath.get(path);
    if (!old || !now) { blockers.push(`missing protected page ${path}`); continue; }
    for (const key of ['title', 'description', 'h1', 'canonical', 'robots', 'primaryIntent', 'indexable']) {
      requireFact(old[key] === now[key], `protected ${key} changed: ${path}`);
    }
    if (PRODUCT_PATHS.includes(path)) requireFact(old.mainSha256 === now.mainSha256, `product main changed: ${path}`);
  }
  for (const path of PRODUCT_PATHS) {
    const baselineRows = beforeGraph.products.filter(row => row.path === path);
    const currentRows = graph.products.filter(row => row.path === path);
    if (baselineRows.length !== 1 || currentRows.length !== 1) { blockers.push(`missing/duplicate product graph ${path}`); continue; }
    const [old] = baselineRows;
    const [product] = currentRows;
    requireFact(old.editorialSources.every(source => product.editorialSources.includes(source)), `lost product sources ${path}`);
    requireFact(old.uniqueAnchors.every(anchor => product.uniqueAnchors.includes(anchor)), `lost product anchors ${path}`);
    requireFact(Number.isFinite(product.depth) && Number.isFinite(old.depth) && product.depth <= old.depth, `unreachable/increased product depth ${path}`);
  }
  const ids = new Set(), intents = new Set(), pillarLocations = new Set();
  requireFact(Array.isArray(map.pillars) && map.pillars.length > 0, 'missing pillar map');
  for (const pillar of map.pillars ?? []) {
    unique(pillarLocations, `${pillar.owner}#${pillar.section ?? ''}`, 'duplicate pillar location');
    for (const row of [pillar, ...(pillar.clusters ?? [])]) {
      unique(ids, row.id, 'duplicate topical ID');
      unique(intents, norm(`${row.intent ?? 'informational'}:${row.topic ?? ''}`), 'duplicate declared topic/intent');
      const owner = byPath.get(row.owner);
      requireFact(typeof row.topic === 'string' && row.topic.trim(), `missing topic label ${row.id}`);
      requireFact(owner && (!row.section || owner.ids.includes(row.section.replace(/^#/u, ''))), `missing owner/fragment ${row.id}`);
      if (owner && !owner.inlinks.length && owner.path !== '/') {
        const linked = graph.edges.some(edge => edge.target === row.owner && edge.source !== row.owner);
        (linked ? warnings : blockers).push(`no ${linked ? 'contextual' : 'HTML'} inlink: ${row.id} (${row.owner})`);
      }
      if (owner && row !== pillar && row.owner !== pillar.owner &&
        !graph.edges.some(edge => !edge.template && ((edge.source === pillar.owner && edge.target === row.owner) ||
          (edge.source === row.owner && edge.target === pillar.owner)))) warnings.push(`no direct editorial pillar relationship: ${row.id}`);
    }
  }
  return { status: blockers.length ? 'FAIL' : 'PASS', pages: byPath.size, protectedKeywords: protectedRows.length, blockers, warnings,
    scope: 'Local technical checks; editorial warnings are not removal decisions. Product minimum also requires product-marketing acceptance selector.' };
}

export function writeCsv(file, rows) {
  if (!rows.length) throw new Error(`Empty CSV: ${file}`);
  const fields = Object.keys(rows[0]);
  const csv = value => `"${String(Array.isArray(value) ? value.join(' | ') : value ?? '').replaceAll('"', '""')}"`;
  writeFileSync(file, [fields.join(','), ...rows.map(row => fields.map(key => csv(row[key])).join(','))].join('\n') + '\n');
}

function main(args) {
  const [mode, dist, graphPath, output] = args;
  if (!['freeze','verify'].includes(mode) || !dist || !graphPath || !output) throw Error('Usage: seo-topical-audit.mjs freeze|verify DIST GRAPH OUTPUT_DIR');
  const json = (name, value) => writeFileSync(join(output, name), JSON.stringify(value, null, 2) + '\n');
  const graph = readJson(graphPath);
  const after = inventory(dist, graph);
  if (mode === 'freeze') {
    json('evidence/baseline-inventory.json', after);
    return;
  }
  const before = readJson(join(output, 'evidence/baseline-inventory.json'));
  const beforeGraph = readJson(join(output, 'evidence/baseline-graph.json'));
  const map = readJson(join(output, 'MASTER-TOPICAL-AUTHORITY-MAP.json'));
  const locations = sitemapMembers(dist);
  const protection = loadRankingProtection();
  const redirects = loadRedirectSources();
  const gate = evaluateTopicalGate({ before, after, beforeGraph, graph, map, locations, redirects, protectedRows: protection });
  const drop = ({ ids, outlinks, inlinks, schemaIssues, ...row }) => ({ ...row, inlinks: inlinks.length, outlinks: outlinks.length });
  writeCsv(join(output, 'SITEWIDE-CONTENT-INVENTORY.csv'), after.map(drop));
  writeCsv(join(output, 'INDEXABILITY-REGISTER.csv'), after.map(row => ({ path: row.path, canonical: row.canonical,
    indexable: row.indexable, sitemapIncluded: locations.includes(row.canonical), discovered: 'UNKNOWN', crawled: 'UNKNOWN', indexed: 'UNKNOWN' })));
  writeCsv(join(output, 'SITEWIDE-KEYWORD-OWNERSHIP.csv'), after.map(row => ({ path: row.path, intent: row.primaryIntent,
    keyword: row.primaryKeyword, supporting: row.supportingKeywords, topic: row.topic, conversionRole: row.conversionRole })));
  writeCsv(join(output, 'CONTENT-LIFECYCLE-REGISTER.csv'), after.map(row => ({ path: row.path, contentOwner: row.owner ?? 'UNASSIGNED',
    reviewer: row.reviewer ?? 'NOT VERIFIED', published: row.published, substantiveUpdate: row.modified, nextReview: 'UNSCHEDULED',
    regulatorySensitivity: ['standards', 'legal', 'privacy'].includes(row.cluster) ? 'REVIEW REQUIRED' : 'NOT CLASSIFIED',
    updateTrigger: 'Source, product contract, or intended audience changes' })));
  json('evidence/current-inventory.json', after);
  json('STRUCTURED-DATA-VALIDATION.json', { scope: 'Parse and type census; see final seo:verify for policy checks', pages: after.map(({path, schemaTypes, schemaIssues}) => ({path, schemaTypes, schemaIssues})) });
  json('RANKING-PROTECTION.json', { scope: 'SEO-07/08 frozen keyword register; exact metadata diff against clean HEAD', protectedRows: protection,
    metadata: [...new Set(protection.map(row => row.target_path))].map(recorded => {
      const path = protectedTarget(recorded, redirects);
      return { recorded, path, before: selectProtected(before.find(row => row.path === path)),
        after: selectProtected(after.find(row => row.path === path)),
        monitoring: 'GSC query/page at 7, 14, 28, 60, 90 days after authorized deploy' };
    }), blockers: gate.blockers.filter(message => message.includes('protected')) });
  json('HIGH-PERFORMING-CONTENT-PROTECTION.json', { path: protectedGuide, before: selectProtected(before.find(row => row.path === protectedGuide)),
    after: selectProtected(after.find(row => row.path === protectedGuide)), gsc: 'SITEWIDE-GSC-BASELINE.json',
    monitoring: 'Check protected URL + query families; inspect canonical/ranking only if movement persists.' });
  json('TOPICAL-QUALITY-GATE-RESULTS.json', gate);
  json('ALL-PRODUCT-AUTHORITY-IMPACT.json', { method: graph.method, baseline: beforeGraph.products, after: graph.products });
  json('SITEWIDE-INTERNAL-AUTHORITY-BEFORE-AFTER.json', { method: graph.method, baseline: beforeGraph.summary, after: graph.summary,
    evidence: ['evidence/baseline-graph.json', 'evidence/current-graph.json'] });
  const identity = ({ source, target, anchor }) => JSON.stringify([source, target, anchor]);
  const beforeEdges = new Set(beforeGraph.edges.filter(edge => !edge.template).map(identity));
  const afterEdges = new Set(graph.edges.filter(edge => !edge.template).map(identity));
  const allAfterEdges = new Set(graph.edges.map(identity));
  const added = graph.edges.filter(edge => !edge.template && !beforeEdges.has(identity(edge)));
  const reclassified = beforeGraph.edges.filter(edge => !edge.template && !afterEdges.has(identity(edge))
    && allAfterEdges.has(identity(edge)));
  const removed = beforeGraph.edges.filter(edge => !edge.template && !allAfterEdges.has(identity(edge)));
  if (added.length || removed.length || reclassified.length) writeCsv(join(output, 'CONTEXTUAL-LINK-REGISTER.csv'), [
    ...added.map(edge => ({ status: 'ADDED', ...edge })),
    ...reclassified.map(edge => ({ status: 'RECLASSIFIED_TEMPLATE', ...edge })),
    ...removed.map(edge => ({ status: 'REMOVED', ...edge })),
  ]);
  console.log(JSON.stringify(gate));
  if (gate.blockers.length) process.exitCode = 1;
}

function selectProtected(row) {
  if (!row) return null;
  const { title, description, h1, canonical, robots, primaryIntent, indexable } = row;
  return { title, description, h1, canonical, robots, primaryIntent, indexable };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main(process.argv.slice(2));
