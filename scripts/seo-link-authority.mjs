import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { publicPages, publicSite } from '../src/server/seo/indexability.mjs';
import { buildInternalLinkGraph, followRedirects, loadRankingProtection, loadRedirectSources, PRODUCT_PATHS, GENERIC_ANCHORS } from './internal-link-quality.mjs';
import { parseCsv } from './seo-indexation-report.mjs';
import { readLinkDocument, resolveSiteHref } from './seo-link-document.mjs';

const phase = 'Audit/SEO-MASTER/SEO-09';
const output = (name, info) => writeFileSync(join(phase, name), JSON.stringify(info) + '\n');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const csv = (name, rows) => {
  const fields = Object.keys(rows[0]);
  const quote = value => '"' + String(Array.isArray(value) ? value.join(' | ') : value ?? '').replaceAll('"', '""') + '"';
  writeFileSync(join(phase, name), [fields.join(','), ...rows.map(row => fields.map(field => quote(row[field])).join(','))].join('\n') + '\n');
};
const routes = publicPages.map(page => page.path);
const routeSet = new Set(routes);
const seo07 = 'Audit/SEO-MASTER/SEO-07';
const seo08 = 'Audit/SEO-MASTER/SEO-08';
const redirects = loadRedirectSources();
const registry = new Map(publicPages.map(page => [page.path, page]));
const ownership = new Map(json(join(seo07, 'SEARCH-OWNERSHIP-REGISTRY.json')).clusters
  .map(row => [new URL(row.owner).pathname, row]));
const gsc = new Map(json(join(seo07, 'gsc-global-90-pages.json')).rows.map(row => [new URL(row.keys[0]).pathname, row]));

const productTopics = {
  firewall: /حقن التعليمات|تنقيح|تصنيف البيانات|جدار حماية|تسرب|تسرّب|سياسة المدخلات|prompt injection|firewall/iu,
  'risk-engine': /تقييم المخاطر|تقييم مخاطر|تقييم الأثر|خطر متبق|مصفوفة مخاطر|سجل مخاطر|risk engine|nist ai rmf/iu,
  'human-gate': /موافقة بشرية|الموافقة البشرية|فصل المهام|المراجع والمعتمد|اعتماد قرار|human gate|استكمال الأدلة/iu,
  ledger: /سجل تدقيق|أدلة التدقيق|سجل القرار|أدلة القرار|مسار تدقيق|تصدير الأدلة|ledger/iu,
  'secure-chat': /المحادثة|محادثة|الإجابة|إجابة|chatgpt|secure chat|مساعد داخلي|مساعدات المحادثة/iu,
};
const slugOf = path => path.split('/').filter(Boolean).at(-1);
const htmlFor = (dist, route) => readFileSync(join(dist, route.slice(1), 'index.html'), 'utf8');
const hash = text => createHash('sha256').update(text).digest('hex');
const topics = text => Object.entries(productTopics).filter(([, pattern]) => pattern.test(text)).map(([slug]) => slug);
const tokenize = text => new Set(String(text ?? '').toLowerCase().replace(/[\u064b-\u065f\u0670]/gu, '')
  .replace(/[إأآ]/gu, 'ا').split(/[^\p{L}\p{N}]+/u)
  .filter(word => word.length > 2 && !['الذكاء', 'الاصطناعي', 'المنشآت', 'السعودية', 'brightai', 'aigas', 'دليل', 'على', 'عند', 'إلى', 'دون'].includes(word)));
const overlap = (left, right) => [...left].filter(word => right.has(word)).length;

function extractNetwork(dist, build, browserInput) {
  const documents = new Map(routes.map(path => [path, readLinkDocument(htmlFor(dist, path), path, publicSite)]));
  const browser = existsSync(browserInput) ? json(browserInput) : null;
  const stages = new Map();
  for (const row of browser?.results ?? []) {
    if (!stages.has(row.path)) stages.set(row.path, []);
    for (const [stage, links] of Object.entries(row.stages)) {
      stages.get(row.path).push({ stage: `${row.width}:${stage}`, links });
    }
  }
  const links = [];
  const fingerprints = new Map();
  for (const [source, doc] of documents) {
    const known = new Set();
    const records = new Map();
    const observed = new Map();
    for (const { stage, links: rendered } of stages.get(source) ?? []) {
      for (const link of rendered) {
        const key = `${link.region}\t${link.href}`;
        if (!observed.has(key)) observed.set(key, { link, present: new Set(), visible: new Set() });
        observed.get(key).present.add(stage);
        if (link.visible) observed.get(key).visible.add(stage);
      }
    }
    const add = ({ href, resolved, region, placement, anchor, accessibleName, context, hidden }, renderedOnly = false) => {
      if (!resolved || resolved.malformedEncoding || !href.trim()) return;
      const key = `${region}\t${href}`;
      known.add(key);
      const record = observed.get(key);
      const redirect = followRedirects(resolved.rawPath, redirects);
      const final = redirect.chain.length ? new URL(redirect.final).pathname : resolved.path;
      const targetDocument = documents.get(final);
      const canonical = targetDocument?.meta.canonical;
      const canonicalTarget = canonical && new URL(canonical, publicSite).origin === publicSite
        ? new URL(canonical, publicSite).pathname : final;
      const templateKey = JSON.stringify([region, placement, canonicalTarget, anchor, context || '']);
      if (!fingerprints.has(templateKey)) fingerprints.set(templateKey, new Set());
      fingerprints.get(templateKey).add(source);
      const edge = {
        source, href, target: canonicalTarget, rawPath: resolved.rawPath, query: resolved.search, fragment: resolved.hash,
        destinationCanonical: canonical ?? null, redirectChain: redirect.chain, loop: redirect.loop,
        region, placement, anchor, accessibleName, context, staticHidden: hidden, renderedOnly,
        visibleAt: [...(record?.visible ?? [])], observedAt: [...(record?.present ?? [])], templateKey,
        inPublicGraph: routeSet.has(canonicalTarget) && canonicalTarget !== source,
      };
      links.push(edge);
      if (!renderedOnly) {
        const canonicalKey = JSON.stringify([region, resolved.rawPath, resolved.hash]);
        if (!records.has(canonicalKey)) records.set(canonicalKey, []);
        records.get(canonicalKey).push(edge);
      }
    };
    for (const link of doc.links) add(link);
    for (const [key, { link, present, visible }] of observed) {
      if (known.has(key)) continue;
      const resolved = resolveSiteHref(link.href, new URL(source, publicSite), publicSite);
      if (!resolved) continue;
      const equivalents = records.get(JSON.stringify([link.region, resolved.rawPath, resolved.hash])) ?? [];
      if (resolved.search && equivalents.length && equivalents.every(edge => !edge.observedAt.length)) {
        // Hydration rewrote the href of an existing element without changing its destination.
        for (const edge of equivalents) {
          edge.renderedHref = link.href;
          edge.visibleAt = [...visible];
          edge.observedAt = [...present];
        }
        continue;
      }
      add({
        ...link, placement: link.main ? 'nav' : 'template',
        resolved,
        anchor: link.anchor ?? '', accessibleName: '', context: '', hidden: false,
      }, true);
    }
  }
  for (const edge of links) {
    const referringPages = fingerprints.get(edge.templateKey).size;
    edge.repeatedSourceCount = referringPages;
    edge.template = edge.placement !== 'content' || referringPages > 1;
    edge.eligible = edge.inPublicGraph && !edge.staticHidden &&
      (edge.visibleAt.length > 0 || (!edge.observedAt.length && !edge.renderedOnly));
    delete edge.templateKey;
  }
  const edges = links.filter(edge => edge.eligible);
  const main = buildInternalLinkGraph({ dist });
  const pages = Object.fromEntries(routes.map(path => [path, {
    path, topic: registry.get(path).cluster, type: registry.get(path).type, intent: registry.get(path).intent,
    primary: registry.get(path).primary, product: ownership.get(path)?.product ?? 'cross-product',
    mainDepth: main.pages[path].depth,
  }]));
  const depths = new Map([['/', 0]]);
  const queue = ['/'];
  const adjacency = new Map(routes.map(path => [path, new Set()]));
  for (const edge of edges) adjacency.get(edge.source).add(edge.target);
  for (const path of queue) for (const next of adjacency.get(path)) {
    if (depths.has(next)) continue;
    depths.set(next, depths.get(path) + 1);
    queue.push(next);
  }
  for (const path of routes) pages[path].depth = depths.get(path) ?? null;
  return {
    build, capturedAt: browser?.capturedAt ?? null, browserCoverage: browser?.results.length ?? 0,
    pages, links, edges, main: main.summary,
    summary: { pages: routes.length, edges: edges.length, contextual: edges.filter(edge => !edge.template).length },
  };
}

export function pageRank(paths, edges, { damping = 0.85, navigationWeight = 1 } = {}) {
  const adjacency = new Map(paths.map(path => [path, new Map()]));
  for (const { source, target, template } of edges) {
    const weight = template ? navigationWeight : 1;
    const outgoing = adjacency.get(source);
    if (weight > 0 && outgoing && adjacency.has(target) && target !== source) {
      outgoing.set(target, Math.max(outgoing.get(target) ?? 0, weight));
    }
  }
  const scores = new Map(paths.map(path => [path, 1 / paths.length]));
  for (let iteration = 0; iteration < 300; iteration++) {
    const next = new Map(paths.map(path => [path, (1 - damping) / paths.length]));
    let dangling = 0;
    for (const [source, outgoing] of adjacency) {
      const total = [...outgoing.values()].reduce((sum, value) => sum + value, 0);
      if (total === 0) dangling += scores.get(source);
      for (const [target, weight] of outgoing) next.set(target, next.get(target) + damping * scores.get(source) * weight / total);
    }
    let delta = 0;
    for (const path of paths) {
      const score = next.get(path) + damping * dangling / paths.length;
      delta += Math.abs(score - scores.get(path));
      scores.set(path, score);
    }
    if (delta < 1e-12) return scores;
  }
  throw new Error('PageRank did not converge');
}

function evaluate(source, target, anchor, context) {
  const a = registry.get(source);
  const b = registry.get(target);
  const sourceWords = tokenize(a.primary);
  const targetWords = tokenize(b.primary);
  const lexical = overlap(sourceWords, targetWords);
  const text = [a.primary, context].join(' ');
  const sourceProducts = topics(text);
  const targetProduct = PRODUCT_PATHS.includes(target) ? slugOf(target) : null;
  const functionalMatch = targetProduct ? sourceProducts.includes(targetProduct) : topics(b.primary).some(topic => sourceProducts.includes(topic));
  const intent = a.intent === b.intent ? 'same' : (b.type === 'product' && functionalMatch) ||
    ['informational', 'commercial'].includes(a.intent) && ['informational', 'commercial'].includes(b.intent) ? 'complementary' : 'different';
  const descriptive = anchor.trim().length > 2 && !GENERIC_ANCHORS.has(anchor.trim().toLowerCase());
  const anchorMatch = overlap(tokenize(anchor), targetWords) > 0 || Boolean(targetProduct && topics(anchor).includes(targetProduct));
  const conflicts = b.type === 'product' && (a.cluster === 'legal' || a.type === 'legal') && !functionalMatch;
  const journey = functionalMatch || lexical > 1 ? 'specific follow-up' : a.cluster === b.cluster ? 'topic navigation' : 'general discovery';
  const topicalLabel = anchorMatch && descriptive;
  const score = 3 * Number(functionalMatch) + Math.min(lexical, 2) + Number(a.cluster === b.cluster) +
    Number(intent !== 'different') + 2 * Number(topicalLabel) + Number(journey === 'specific follow-up');
  const relevance = conflicts ? 'Conflicting intent' : score >= 6 ? 'Highly relevant' : score >= 4 ? 'Relevant' :
    score >= 2 ? 'Limited relevance' : 'Irrelevant';
  return {
    sourceTopic: a.cluster, destinationTopic: b.cluster, sourceIntent: a.intent, destinationIntent: b.intent,
    intentCompatibility: intent, keywordOwner: b.primary, productRelevance: functionalMatch, anchorQuality: descriptive && anchorMatch ? 'descriptive and topical' :
      descriptive ? 'descriptive, check destination fit' : 'generic or missing', journey, commercialRelevance: Boolean(targetProduct),
    evidenceConfidence: functionalMatch && lexical > 0 ? 'medium' : 'low', score, relevance,
  };
}

function analyse(beforeDir, afterDir) {
  const evidence = join(phase, 'evidence/seo-09.1/browser');
  const currentBrowser = process.env.SEO_LINK_CURRENT_BROWSER ?? join(evidence, 'current.json');
  const before = extractNetwork(beforeDir, 'c9ac03771 (before SEO-09)', join(evidence, 'baseline.json'));
  const after = extractNetwork(afterDir, '681b07bdd + working tree', currentBrowser);
  const context = after.edges.filter(edge => !edge.template);
  const navigation = after.edges.filter(edge => edge.template);
  output('FULL-SITE-LINK-GRAPH-BEFORE.json', before);
  output('FULL-SITE-LINK-GRAPH-AFTER.json', after);
  output('CONTEXTUAL-LINK-GRAPH.json', { pages: after.pages, edges: context });
  output('NAVIGATION-LINK-GRAPH.json', { pages: after.pages, edges: navigation });
  const simulate = graph => ({
    full: pageRank(routes, graph.edges), context: pageRank(routes, graph.edges, { navigationWeight: 0 }),
    weighted: pageRank(routes, graph.edges, { navigationWeight: 0.2 }),
  });
  const pre = simulate(before);
  const post = simulate(after);
  const rank = rows => new Map([...rows.entries()].sort((a, b) => b[1] - a[1]).map(([path], index) => [path, index + 1]));
  const rankings = rank(post.context);
  const metrics = routes.map(path => {
    const inbound = context.filter(edge => edge.target === path);
    const sources = new Set(inbound.map(edge => edge.source));
    const anchors = new Set(inbound.map(edge => edge.anchor));
    const totalAuthority = [...sources].reduce((sum, source) => sum + post.context.get(source), 0);
    return {
      path, topic: after.pages[path].topic, product: after.pages[path].product, fullBefore: pre.full.get(path),
      fullAfter: post.full.get(path), contextualBefore: pre.context.get(path), contextualAfter: post.context.get(path),
      weightedBefore: pre.weighted.get(path), weightedAfter: post.weighted.get(path),
      navigationInfluence: post.full.get(path) - post.context.get(path),
      referringSourceAuthority: totalAuthority, uniqueReferrers: sources.size, distinctAnchors: anchors.size,
      depthBefore: before.pages[path].depth, depthAfter: after.pages[path].depth,
      contextualRank: rankings.get(path), commercial: PRODUCT_PATHS.includes(path), topicHub: ['topic', 'docs-hub', 'hub', 'pillar'].includes(after.pages[path].type),
    };
  });
  csv('INTERNAL-PAGERANK-SIMULATION.csv', metrics);
  const semantic = context.map(edge => ({
    source: edge.source, target: edge.target, anchor: edge.anchor, context: edge.context,
    ...evaluate(edge.source, edge.target, edge.anchor, edge.context),
    decision: 'review signal',
  }));
  csv('SEMANTIC-LINK-RELEVANCE.csv', semantic);
  const support = PRODUCT_PATHS.flatMap(product => routes.filter(source => source !== product).flatMap(source => {
    const inbound = semantic.filter(row => row.source === source && row.target === product);
    const doc = readLinkDocument(htmlFor(afterDir, source), source, publicSite);
    const metadata = `${doc.meta.title} ${doc.meta.description} ${doc.meta.h1}`;
    const functional = productTopics[slugOf(product)].test(metadata.replace(/AIGAS [\w -]+$/u, ''));
    if (!functional && !inbound.length) return [];
    return [{ product, source, pageType: registry.get(source).type, topicEvidence: functional ? doc.meta.description : '',
      contextualLinks: inbound.length, anchors: inbound.map(row => row.anchor),
      decision: functional ? inbound.length ? 'functional support; linked' : 'functional match; review link' : 'linked; verify editorial fit' }];
  }));
  csv('PRODUCT-SUPPORT-MATRIX.csv', support);
  const existing = new Set(after.edges.map(edge => edge.source + '\t' + edge.target));
  const opportunities = routes.flatMap(source => {
    const doc = readLinkDocument(htmlFor(afterDir, source), source, publicSite);
    return routes.filter(target => target !== source && !existing.has(source + '\t' + target)).flatMap(target => {
      const anchor = registry.get(target).primary;
      const context = doc.meta.description;
      const assessment = evaluate(source, target, anchor, context);
      if (assessment.score < 5 || assessment.relevance === 'Conflicting intent' || !anchor) return [];
      const sourceAuthority = post.context.get(source);
      const targetRow = metrics.find(page => page.path === target);
      const searchImpressions = gsc.get(target)?.impressions ?? null;
      const score = assessment.score * 10 + (assessment.commercialRelevance ? 7 : 0) +
        Math.max(0, 8 - targetRow.uniqueReferrers) + Math.min(8, sourceAuthority * 160) + Math.min(5, Math.log1p(searchImpressions ?? 0));
      return [{
        source, target, anchor, context, reason: assessment.journey, priority: score >= 78 ? 'HIGH' : score >= 60 ? 'MEDIUM' : 'LOW',
        score: Number(score.toFixed(2)), sourceAuthority, targetReferrers: targetRow.uniqueReferrers,
        evidence: { ...assessment, observedSeo07Impressions: searchImpressions }, decision: 'EDITORIAL REVIEW',
      }];
    });
  }).sort((a, b) => b.score - a.score);
  const implemented = semantic.filter(row => row.source === '/knowledge/ai-hallucinations-controls/' &&
    ['/products/secure-chat/', '/governance-lab/chat-response-review/'].includes(row.target))
    .map(row => ({ ...row, priority: 'HIGH', reason: 'مسار تطبيق ومراجعة الادعاء من الدليل إلى المنتج والتمرين العام',
      evidence: 'تحقق نصي من سياق القسم والوجهتين', decision: 'IMPLEMENTED' }));
  output('LINK-OPPORTUNITIES-ENGINE-RESULTS.json', { sourcesEvaluated: routes.length, implemented, opportunities });

  const ranking = loadRankingProtection().map(row => {
    const resolved = followRedirects(row.target_path, redirects);
    const final = new URL(resolved.final).pathname;
    const baselineFile = htmlFor(beforeDir, final);
    const currentFile = htmlFor(afterDir, final);
    const baseline = readLinkDocument(baselineFile, final, publicSite);
    const current = readLinkDocument(currentFile, final, publicSite);
    const metadataUnchanged = JSON.stringify(baseline.meta) === JSON.stringify(current.meta);
    const copyUnchanged = baseline.mainText === current.mainText;
    return {
      keyword: row.keyword, target: row.target_path, final, redirects: resolved.chain,
      metadataUnchanged, copyUnchanged, beforeTextHash: hash(baseline.mainText), afterTextHash: hash(current.mainText),
      intent: registry.get(final)?.intent, keywordOwner: registry.get(final)?.primary,
      status: metadataUnchanged && copyUnchanged && !resolved.loop ? 'PASS' : 'REVIEW',
    };
  });
  const conflicts = parseCsv(readFileSync(join(seo08, 'CANNIBALIZATION-REVIEW.csv'), 'utf8')).map(row => {
    const resolved = row.observed_urls.split(/\s+\|\s+/u).map(url => followRedirects(url, redirects));
    const destinations = [...new Set(resolved.map(item => new URL(item.final).pathname))];
    const active = destinations.filter(path => routeSet.has(path));
    const ownerPaths = [...new Set((row.owner.match(/\/[a-z0-9/-]+\//giu) ?? [])
      .map(path => new URL(followRedirects(path, redirects).final).pathname).filter(path => routeSet.has(path)))];
    const crossSector = active.filter(path => path.startsWith('/solutions/') && ownerPaths.some(owner =>
      owner.startsWith('/solutions/') && owner !== path) && !ownerPaths.includes(path));
    let classification = row.classification;
    if (active.length === 1 && resolved.some(item => item.chain.length)) classification = 'Consolidated by redirect';
    if (active.length > 1 && /^Historical Redirect/iu.test(classification)) classification = 'Multiple final destinations; review intent';
    if (crossSector.length) classification = 'Multiple final destinations with sector mismatch; monitor';
    return { query: row.query, previousClassification: row.classification, classification, ownerPaths,
      recordedOwner: row.owner, active, crossSector, resolved, decision: row.status, liveValidation: 'NOT RUN' };
  });
  output('RANKING-PROTECTION-VALIDATION.json', { ranking, conflicts, registeredKeywords: ranking.length });
  return { before, after, metrics, semantic, opportunities: [...implemented, ...opportunities], support };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [baseline, current = 'dist/client'] = process.argv.slice(2);
  if (!baseline) throw new Error('Usage: seo-link-authority.mjs BASELINE_DIST [CURRENT_DIST]');
  const { before, after } = analyse(baseline, current);
  console.log(JSON.stringify({ before: before.summary, after: after.summary }));
}

export { analyse, extractNetwork };
