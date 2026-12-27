// SEO-09 — Internal Link Quality Gate.
//
// Reads the prerendered HTML in `dist/client`, builds the `<main>`-only
// internal link graph for the 83 public registry pages, and enforces the
// SEO-09 acceptance rules:
//   - zero broken internal targets / fragments (delegated to the link graph),
//   - zero anchors pointing at redirect sources (final destinations only),
//   - zero orphan pages (no inbound <main> link),
//   - zero weak pages (one inbound <main> source or fewer),
//   - every public page reachable from `/` within 3 clicks,
//   - zero generic anchors in content placements,
//   - every product cluster has enough content inbound and cluster spread,
//   - product anchor text stays diversified,
//   - protected ranking pages keep their SEO-08 title, description, H1 and canonical.
//
// `<main>` excludes the shared header and footer but includes breadcrumbs and
// in-page nav, matching the SEO-08 handoff methodology. "content" excludes
// breadcrumb and nav placements for anchor-quality rules.
//
// Usage:
//   node scripts/internal-link-quality.mjs --out Audit/SEO-MASTER/SEO-09/INTERNAL-LINK-GRAPH-AFTER.json
//   node scripts/internal-link-quality.mjs --check
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { publicPages, publicSite, sitemapPaths } from '../src/server/seo/indexability.mjs';
import { DEFAULT_DIST, DEFAULT_ENTRY, scanInternalLinks } from './internal-link-graph.mjs';

export const PRODUCT_SLUGS = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'];
export const PRODUCT_PATHS = PRODUCT_SLUGS.map(slug => `/products/${slug}/`);
export const PROTECTED_PATHS = ['/products/firewall/', '/products/ledger/'];

export const GENERIC_ANCHORS = new Set([
  'هنا', 'اضغط هنا', 'انقر هنا', 'المزيد', 'اقرأ المزيد', 'تفاصيل', 'اقرأ', 'رابط', '←', '->', 'click here', 'here', 'read more',
]);

const MAX_DEPTH = 3;
const MIN_PRODUCT_CONTENT_INBOUND = 10;
const MIN_PRODUCT_CLUSTER_SPREAD = 5;
const MAX_PRODUCT_TOP_ANCHOR_SHARE = 0.6;
const MAX_PRODUCT_PRIMARY_ANCHOR_SHARE = 0.5;

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(value) {
  return String(value ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const code = entity[1].toLowerCase() === 'x' ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function plainText(html) {
  return decodeEntities(
    String(html ?? '')
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ').trim();
}

function normalizePagePath(pathname) {
  if (!pathname) return '/';
  let path = pathname;
  try { path = decodeURIComponent(path); } catch { /* keep raw path */ }
  if (!path.startsWith('/')) path = `/${path}`;
  if (path.length > 1 && !path.endsWith('/')) path += '/';
  return path;
}

function resolveInternalHref(href, source, origin) {
  const raw = decodeEntities(href).trim();
  if (!raw || raw.startsWith('#')) return null;
  if (/^(?:mailto:|tel:|javascript:|data:|blob:)/i.test(raw) || raw.startsWith('//')) return null;
  let url;
  try {
    url = new URL(raw, origin + source);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  let rawPath = url.pathname;
  try { rawPath = decodeURIComponent(rawPath); } catch { /* keep */ }
  return { href: raw, rawPath, path: normalizePagePath(rawPath), search: url.search, hash: url.hash };
}

function extractMeta(html) {
  const title = plainText(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');
  const descriptionTag = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0])
    .find(tag => (/\bname\s*=\s*"description"/i.test(tag)));
  const description = plainText(/\bcontent\s*=\s*"([^"]*)"/i.exec(descriptionTag ?? '')?.[1] ?? '');
  const canonical = /\brel="canonical"[^>]*\bhref="([^"]*)"/i.exec(html)?.[1]
    ?? /\bhref="([^"]*)"[^>]*\brel="canonical"/i.exec(html)?.[1] ?? '';
  const robots = /\bname="robots"[^>]*\bcontent="([^"]*)"/i.exec(html)?.[1] ?? '';
  const h1Raw = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? '';
  return { title, description, canonical, robots, h1: plainText(h1Raw) };
}

/**
 * Extract `<main>` anchors with placement. Breadcrumb/nav blocks are
 * classified separately so anchor-quality rules can ignore navigation text
 * while graph reachability still counts every `<main>` link.
 */
export function parsePageLinks(html, source, origin = publicSite) {
  const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html);
  const main = (mainMatch?.[1] ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, ' ');
  const ranges = [];
  for (const match of main.matchAll(/<nav\b[^>]*class="[^"]*\bbreadcrumb\b[^"]*"[^>]*>[\s\S]*?<\/nav>/gi)) {
    ranges.push({ start: match.index, end: match.index + match[0].length, placement: 'breadcrumb' });
  }
  for (const match of main.matchAll(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi)) {
    const start = match.index;
    const end = start + match[0].length;
    if (!ranges.some(range => start >= range.start && end <= range.end)) {
      ranges.push({ start, end, placement: 'nav' });
    }
  }
  const links = [];
  const allHrefs = [];
  for (const match of main.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = match[1] ?? '';
    const hrefMatch = /\bhref\s*=\s*"([^"]*)"/i.exec(attrs) ?? /\bhref\s*=\s*'([^']*)'/i.exec(attrs);
    if (!hrefMatch) continue;
    const href = hrefMatch[1];
    allHrefs.push(decodeEntities(href));
    const resolved = resolveInternalHref(href, source, origin);
    if (!resolved) continue;
    const position = match.index ?? 0;
    const placement = ranges.find(range => position >= range.start && position < range.end)?.placement ?? 'content';
    const inner = match[2];
    let anchor = plainText(inner);
    if (!anchor) {
      const aria = /\baria-label\s*=\s*"([^"]*)"/i.exec(attrs)?.[1];
      const alt = /\balt\s*=\s*"([^"]*)"/i.exec(inner)?.[1];
      anchor = plainText(aria ?? alt ?? '');
    }
    links.push({
      source,
      target: resolved.path,
      rawPath: resolved.rawPath,
      href: resolved.href,
      search: resolved.search,
      hash: resolved.hash,
      anchor,
      placement,
    });
  }
  return { links, hrefs: allHrefs };
}

function htmlRoutes(dist) {
  const routes = [];
  const walk = (directory, prefix = '') => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (/ \d+(?:\.\w+)?$/u.test(entry.name)) continue;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(join(directory, entry.name), relative);
      else if (entry.name === 'index.html') {
        routes.push({ route: `/${relative.replace(/index\.html$/u, '')}`, file: join(directory, entry.name) });
      }
    }
  };
  walk(dist);
  return routes;
}

/**
 * Build the sitewide internal link graph from built HTML.
 * `edges` holds every `<main>` internal link whose target is a public page.
 */
export function buildInternalLinkGraph({
  dist = DEFAULT_DIST,
  origin = publicSite,
  pages = publicPages.map(page => page.path),
  meta = new Map(publicPages.map(page => [page.path, page])),
  extraHrefs = true,
} = {}) {
  if (!existsSync(dist)) throw new Error(`missing build output: ${dist} (run \`npm run build\`)`);
  const publicSet = new Set(pages);
  const nodeMap = new Map([...publicSet].map(path => [path, {
    path,
    type: meta.get(path)?.type ?? null,
    cluster: meta.get(path)?.cluster ?? null,
    primary: meta.get(path)?.primary ?? null,
    intent: meta.get(path)?.intent ?? null,
    inbound: new Set(),
    inboundContent: new Set(),
    outbound: new Set(),
    anchors: new Map(),
    depth: null,
    meta: null,
  }]));
  const edges = [];
  const redirectLinks = [];
  const allHrefs = [];
  let mainHrefs = 0;

  for (const { route, file } of htmlRoutes(dist)) {
    const html = readFileSync(file, 'utf8');
    const isPublic = publicSet.has(route);
    if (isPublic && nodeMap.has(route)) nodeMap.get(route).meta = extractMeta(html);
    const parsed = parsePageLinks(html, route, origin);
    mainHrefs += parsed.hrefs.length;
    if (extraHrefs) allHrefs.push({ source: route, hrefs: parsed.hrefs });
    if (!isPublic) continue;
    for (const link of parsed.links) {
      if (!publicSet.has(link.target) || link.target === route) continue;
      edges.push(link);
      const targetNode = nodeMap.get(link.target);
      const sourceNode = nodeMap.get(route);
      targetNode.inbound.add(route);
      if (link.placement === 'content') {
        targetNode.inboundContent.add(route);
        const existing = targetNode.anchors.get(link.anchor) ?? { count: 0, sources: new Set() };
        existing.count += 1;
        existing.sources.add(route);
        targetNode.anchors.set(link.anchor, existing);
      }
      sourceNode.outbound.add(link.target);
      if (nodeMap.get(route).meta) sourceNode.meta = nodeMap.get(route).meta;
    }
  }

  // BFS depth from `/` over `<main>` links (breadcrumb/nav included).
  const adjacency = new Map([...nodeMap.keys()].map(path => [path, new Set()]));
  for (const edge of edges) adjacency.get(edge.source)?.add(edge.target);
  const queue = ['/'];
  if (nodeMap.has('/')) nodeMap.get('/').depth = 0;
  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    const currentDepth = nodeMap.get(current)?.depth ?? 0;
    for (const target of adjacency.get(current) ?? []) {
      const node = nodeMap.get(target);
      if (!node || node.depth !== null) continue;
      node.depth = currentDepth + 1;
      queue.push(target);
    }
  }

  const pagesOut = {};
  for (const [path, node] of [...nodeMap.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const anchors = [...node.anchors.entries()]
      .map(([anchor, value]) => ({ anchor, count: value.count, sources: [...value.sources].sort() }))
      .sort((a, b) => b.count - a.count || a.anchor.localeCompare(b.anchor));
    const contentAnchorCount = anchors.reduce((sum, item) => sum + item.count, 0);
    pagesOut[path] = {
      path,
      type: node.type,
      cluster: node.cluster,
      primary: node.primary,
      intent: node.intent,
      inbound: [...node.inbound].sort(),
      inboundCount: node.inbound.size,
      inboundContent: [...node.inboundContent].sort(),
      inboundContentCount: node.inboundContent.size,
      outbound: [...node.outbound].sort(),
      outboundCount: node.outbound.size,
      depth: node.depth,
      orphan: node.inbound.size === 0,
      weak: node.inbound.size <= 1,
      anchors,
      contentAnchorCount,
      topAnchor: anchors[0] ?? null,
      topAnchorShare: contentAnchorCount && anchors[0] ? Number((anchors[0].count / contentAnchorCount).toFixed(3)) : 0,
      meta: node.meta,
    };
  }

  const edgeRows = edges.map(edge => ({
    source: edge.source,
    target: edge.target,
    anchor: edge.anchor,
    placement: edge.placement,
    href: edge.href,
  }));

  const depthValues = Object.values(pagesOut).map(page => page.depth);
  const summary = {
    pages: Object.keys(pagesOut).length,
    edges: edgeRows.length,
    contentEdges: edgeRows.filter(edge => edge.placement === 'content').length,
    navigationEdges: edgeRows.filter(edge => edge.placement !== 'content').length,
    uniqueTargets: new Set(edgeRows.map(edge => edge.target)).size,
    orphans: Object.values(pagesOut).filter(page => page.orphan).length,
    weakPages: Object.values(pagesOut).filter(page => page.weak).length,
    pagesAtDepth3Plus: depthValues.filter(depth => depth !== null && depth >= 3).length,
    overMaxDepth: depthValues.filter(depth => depth === null || depth > 3).length,
    unreachable: depthValues.filter(depth => depth === null).length,
    maxDepth: Math.max(0, ...depthValues.filter(depth => depth !== null)),
    mainHrefs,
  };

  return {
    generatedAt: new Date().toISOString(),
    source: `${dist} built HTML (local); <main> links; ${origin}`,
    origin,
    pages: pagesOut,
    edges: edgeRows,
    allHrefs,
    summary,
  };
}

/**
 * Evaluate the SEO-09 gate over a graph + broken-link scan.
 * Returns blocking issues, warnings and metrics.
 */
export function evaluateInternalLinkGate({
  graph,
  scan = { broken: [], brokenAnchors: [] },
  redirectSources = new Map(),
  protectedBaseline = new Map(),
  metaByPath = null,
  limits = {},
}) {
  const issues = [];
  const add = (severity, rule, path, detail) => issues.push({ severity, rule, path, detail });
  const minProductInbound = limits.minProductContentInbound ?? MIN_PRODUCT_CONTENT_INBOUND;
  const minClusterSpread = limits.minProductClusterSpread ?? MIN_PRODUCT_CLUSTER_SPREAD;
  const maxDepth = limits.maxDepth ?? MAX_DEPTH;

  for (const broken of scan.broken ?? []) {
    add('BLOCKING', 'broken-internal', broken.href, broken.reason ?? 'unresolved target');
  }
  for (const broken of scan.brokenAnchors ?? []) {
    add('BLOCKING', 'broken-anchor', broken.href, broken.reason ?? 'missing fragment');
  }

  // Check the collected <main> anchors; the separate link scanner covers the build.
  for (const entry of graph.allHrefs ?? []) {
    for (const href of entry.hrefs) {
      const resolved = resolveInternalHref(href, entry.source, graph.origin);
      if (!resolved) continue;
      const match = redirectSources.has(resolved.rawPath) ? resolved.rawPath : null;
      if (match) add('BLOCKING', 'link-to-redirect-source', entry.source, `${href} -> ${match} (redirects to ${redirectSources.get(match)})`);
    }
  }

  const contentByTarget = new Map();
  for (const edge of graph.edges) {
    if (edge.placement !== 'content') continue;
    if (!contentByTarget.has(edge.target)) contentByTarget.set(edge.target, []);
    contentByTarget.get(edge.target).push(edge);
  }

  for (const page of Object.values(graph.pages)) {
    if (page.orphan) add('BLOCKING', 'orphan-page', page.path, '0 inbound <main> links');
    else if (page.weak) add('BLOCKING', 'weak-page', page.path, `${page.inboundCount} inbound <main> source(s)`);
    if (page.depth === null) add('BLOCKING', 'unreachable-page', page.path, 'no <main> path from /');
    else if (page.depth > maxDepth) add('BLOCKING', 'deep-page', page.path, `depth ${page.depth} > ${maxDepth}`);
  }

  for (const [target, edges] of contentByTarget) {
    for (const edge of edges) {
      if (!edge.anchor || GENERIC_ANCHORS.has(edge.anchor.trim().toLowerCase())) {
        add('BLOCKING', 'generic-anchor', edge.source, `generic anchor "${edge.anchor}" -> ${target}`);
      }
    }
  }

  // Product cluster authority + anchor concentration.
  for (const productPath of PRODUCT_PATHS) {
    const page = graph.pages[productPath];
    if (!page) {
      add('BLOCKING', 'product-missing', productPath, 'product page missing from graph');
      continue;
    }
    const edges = contentByTarget.get(productPath) ?? [];
    if (page.inboundContentCount < minProductInbound) {
      add('BLOCKING', 'product-cluster-thin', productPath, `${page.inboundContentCount} content inbound pages < ${minProductInbound}`);
    }
    const sourceClusters = new Set(
      [...new Set(edges.map(edge => edge.source))]
        .map(source => graph.pages[source]?.cluster)
        .filter(Boolean),
    );
    if (sourceClusters.size < minClusterSpread) {
      add('BLOCKING', 'product-cluster-narrow', productPath, `${sourceClusters.size} source clusters < ${minClusterSpread}`);
    }
    const total = edges.filter(edge => edge.anchor).length;
    if (total >= 10) {
      const counts = new Map();
      for (const edge of edges) counts.set(edge.anchor, (counts.get(edge.anchor) ?? 0) + 1);
      const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const topShare = sorted[0][1] / total;
      if (topShare > MAX_PRODUCT_TOP_ANCHOR_SHARE) {
        add('BLOCKING', 'product-anchor-overuse', productPath, `top anchor share ${(topShare * 100).toFixed(1)}% > ${MAX_PRODUCT_TOP_ANCHOR_SHARE * 100}% ("${sorted[0][0]}")`);
      }
      const primary = String(page.primary ?? '').trim();
      if (primary) {
        const primaryShare = edges.filter(edge => edge.anchor.includes(primary)).length / total;
        if (primaryShare > MAX_PRODUCT_PRIMARY_ANCHOR_SHARE) {
          add('BLOCKING', 'product-primary-anchor-overuse', productPath, `primary keyword anchor share ${(primaryShare * 100).toFixed(1)}% > ${MAX_PRODUCT_PRIMARY_ANCHOR_SHARE * 100}%`);
        }
      }
    }
  }

  // Ranking-protection baseline (SEO-08 AFTER-AUDIT for firewall + ledger).
  if (metaByPath) {
    for (const path of PROTECTED_PATHS) {
      const baseline = protectedBaseline.get(path);
      const current = metaByPath.get(path);
      if (!baseline || !current) {
        add('BLOCKING', 'protected-baseline-missing', path, 'protected baseline or built metadata missing');
        continue;
      }
      for (const field of ['title', 'description', 'canonical', 'h1', 'robots']) {
        const before = Array.isArray(baseline[field]) ? baseline[field][0] : baseline[field];
        if (before == null || current[field] == null || String(before).trim() !== String(current[field]).trim()) {
          add('BLOCKING', 'protected-page-changed', path, `${field} changed: "${String(before).slice(0, 60)}" -> "${String(current[field]).slice(0, 60)}"`);
        }
      }
    }
  }

  const blocking = issues.filter(issue => issue.severity === 'BLOCKING');
  const warnings = issues.filter(issue => issue.severity === 'WARNING');
  return {
    status: blocking.length ? 'FAIL' : 'PASS',
    summary: {
      blocking: blocking.length,
      warnings: warnings.length,
      rulesChecked: [
        'broken-internal', 'broken-anchor', 'link-to-redirect-source', 'orphan-page', 'weak-page',
        'deep-page', 'unreachable-page', 'generic-anchor', 'product-cluster-thin', 'product-cluster-narrow',
        'product-anchor-overuse', 'product-primary-anchor-overuse', 'protected-page-changed', 'protected-baseline-missing',
      ],
      metrics: {
        pages: graph.summary.pages,
        edges: graph.summary.edges,
        contentEdges: graph.summary.contentEdges,
        orphans: graph.summary.orphans,
        weakPages: graph.summary.weakPages,
        pagesAtDepth3Plus: graph.summary.pagesAtDepth3Plus,
        maxDepth: graph.summary.maxDepth,
      },
    },
    issues,
  };
}

export function loadRedirectSources(manifestPath = new URL('../redirects.json', import.meta.url)) {
  const data = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const map = new Map();
  for (const item of data.redirects ?? []) {
    if (!item?.source || !item?.destination) continue;
    let pathname = item.source;
    try { pathname = new URL(item.source, publicSite).pathname; } catch { /* keep */ }
    try { pathname = decodeURIComponent(pathname); } catch { /* keep */ }
    map.set(pathname, item.destination);
  }
  return map;
}

export function loadProtectedBaseline(auditPath = new URL('../Audit/SEO-MASTER/SEO-08/AFTER-AUDIT.json', import.meta.url)) {
  const map = new Map();
  if (!existsSync(auditPath)) return map;
  try {
    const data = JSON.parse(readFileSync(auditPath, 'utf8'));
    for (const row of data.pages ?? []) {
      if (PROTECTED_PATHS.includes(row.path)) map.set(row.path, row);
    }
  } catch { /* baseline stays absent instead of blocking on a corrupt audit file */ }
  return map;
}

export function auditInternalLinks({ dist = DEFAULT_DIST, entry = DEFAULT_ENTRY, origin = publicSite, checkScan = true } = {}) {
  const graph = buildInternalLinkGraph({ dist, origin });
  const scan = checkScan ? scanInternalLinks({ dist, entry }) : { broken: [], brokenAnchors: [] };
  const redirectSources = loadRedirectSources();
  const protectedBaseline = loadProtectedBaseline();
  const metaByPath = new Map(Object.values(graph.pages).map(page => [page.path, page.meta]));
  const gate = evaluateInternalLinkGate({ graph, scan, redirectSources, protectedBaseline, metaByPath });
  return { graph, scan, gate };
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  const distIndex = args.indexOf('--dist');
  const result = auditInternalLinks({ dist: distIndex !== -1 ? args[distIndex + 1] : DEFAULT_DIST });
  const payload = {
    phase: 'SEO-09',
    generatedAt: new Date().toISOString(),
    source: 'dist/client built HTML (local); <main> links; public page registry',
    limitations: [
      'Local pre-deployment HTML only; not production crawl or Google index state.',
      'No external backlink tool, search volume, CPC, KD, field CWV or conversion data.',
    ],
    summary: result.graph.summary,
    gate: result.gate,
    pages: result.graph.pages,
    edges: result.graph.edges,
  };
  if (outIndex !== -1 && args[outIndex + 1]) {
    // Lazy import to keep the parsing module synchronous for tests.
    const { mkdirSync, writeFileSync } = await import('node:fs');
    const { dirname } = await import('node:path');
    mkdirSync(dirname(args[outIndex + 1]), { recursive: true });
    writeFileSync(args[outIndex + 1], JSON.stringify(payload, null, 2) + '\n');
  }
  console.log(JSON.stringify({ summary: payload.summary, gate: payload.gate.summary }, null, 2));
  if (result.gate.issues.length) {
    for (const issue of result.gate.issues) console.error(`${issue.severity} [${issue.rule}] ${issue.path}: ${issue.detail}`);
  }
  if (args.includes('--check') && result.gate.summary.blocking > 0) process.exitCode = 1;
}
