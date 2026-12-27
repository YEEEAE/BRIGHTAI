// SEO-09 — Internal Link Quality Gate regression tests.
//
// Unit checks use a temp build fixture; the built-site check runs against
// `dist/client` (run `npm run build` first) and fails the suite on any
// blocking rule: broken links, redirect-source links, orphan/weak/deep pages,
// generic anchors, thin/narrow product clusters, anchor overuse, or changed
// protected ranking pages.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import {
  auditInternalLinks,
  buildInternalLinkGraph,
  evaluateInternalLinkGate,
  followRedirects,
  loadProtectedBaseline,
  parsePageLinks,
} from '../scripts/internal-link-quality.mjs';
import { pageRank } from '../scripts/seo-link-authority.mjs';
import { DEFAULT_DIST, DEFAULT_ENTRY } from '../scripts/internal-link-graph.mjs';
import { publicPages } from '../src/server/seo/indexability.mjs';

function fixture(files, pages, meta = new Map()) {
  const root = mkdtempSync(join(tmpdir(), 'internal-link-quality-'));
  const dist = join(root, 'dist');
  for (const [path, content] of Object.entries(files)) {
    const file = join(dist, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  const graph = buildInternalLinkGraph({ dist, pages, meta });
  return { root, dist, graph };
}

test('parser reads main anchors, placements and accessible names', () => {
  const html = `<header><a href="/ghost/">Header</a></header><main>
    <nav class="breadcrumb" aria-label="مسار التنقل"><a href="/">الرئيسية</a></nav>
    <nav class="document-toc"><a href="#part">داخل</a><a href="/about/">عن</a></nav>
    <p>اقرأ <a href="/about/">تفاصيل الخدمة</a> و<a href="/contact/" aria-label="تواصل معنا"><img alt="تواصل" src="/x.png"></a>.</p>
    <a href="https://example.org/">خارجي</a><a href="mailto:a@b.c">بريد</a><a href="#top">أعلى</a>
  </main><footer><a href="/footer-only/">Footer</a></footer>`;
  const parsed = parsePageLinks(html, '/');
  assert.deepEqual(parsed.links.map(link => [link.target, link.placement, link.anchor]), [
    ['/', 'breadcrumb', 'الرئيسية'],
    ['/about/', 'nav', 'عن'],
    ['/about/', 'content', 'تفاصيل الخدمة'],
    ['/contact/', 'content', 'تواصل معنا'],
  ]);
  assert.deepEqual(parsed.hrefs, ['/', '#part', '/about/', '/about/', '/contact/', 'https://example.org/', 'mailto:a@b.c', '#top']);
});

test('graph computes inbound, outbound and BFS depth from main links only', () => {
  const { graph } = fixture({
    'index.html': '<main><a href="/about/">عن</a></main><footer><a href="/contact/">ت</a></footer>',
    'about/index.html': '<main><a href="/contact/">تواصل</a></main>',
    'contact/index.html': '<main><a href="/">الرئيسية</a></main>',
  }, ['/', '/about/', '/contact/']);
  assert.equal(graph.summary.pages, 3);
  assert.equal(graph.pages['/'].inboundCount, 1);
  assert.equal(graph.pages['/about/'].depth, 1);
  assert.equal(graph.pages['/contact/'].depth, 2);
  assert.equal(graph.pages['/contact/'].inboundContentCount, 1);
  assert.equal(graph.edges.some(edge => edge.target === '/footer-only/'), false);
});

test('gate blocks orphan, weak, deep and generic anchors', () => {
  const { graph } = fixture({
    'index.html': '<main><a href="/about/">عن</a></main>',
    'about/index.html': '<main><a href="/about/">تكرار</a></main>',
    'orphan/index.html': '<main><a href="/">هنا</a></main>',
  }, ['/', '/about/', '/orphan/']);
  // /about/ has one inbound; /orphan/ has none. Add a generic anchor issue.
  const gate = evaluateInternalLinkGate({ graph, scan: { broken: [], brokenAnchors: [] }, limits: { minProductContentInbound: 0, minProductClusterSpread: 0 } });
  const rules = new Set(gate.issues.map(issue => issue.rule));
  assert(rules.has('weak-page'));
  assert(rules.has('orphan-page'));
  assert(rules.has('generic-anchor'));
  assert.equal(gate.status, 'FAIL');
});

test('gate blocks redirect-source links and broken targets', () => {
  const { graph } = fixture({
    'index.html': '<main><a href="/about.html">عن</a></main>',
    'about/index.html': '<main><a href="/">الرئيسية</a></main>',
  }, ['/', '/about/']);
  const gate = evaluateInternalLinkGate({
    graph,
    scan: { broken: [{ href: '/missing/', reason: 'no-static-file-and-no-server-route', sources: ['/'] }], brokenAnchors: [] },
    redirectSources: new Map([['/about.html', '/about/']]),
    limits: { minProductContentInbound: 0, minProductClusterSpread: 0 },
  });
  const rules = gate.issues.map(issue => issue.rule);
  assert(rules.includes('broken-internal'));
  assert(rules.includes('link-to-redirect-source'));
});

test('gate fails closed when protected metadata or its baseline is missing', () => {
  const { graph } = fixture({ 'index.html': '<main></main>' }, ['/']);
  const gate = evaluateInternalLinkGate({
    graph,
    metaByPath: new Map(),
    protectedBaseline: new Map(),
    limits: { minProductContentInbound: 0, minProductClusterSpread: 0 },
  });
  assert.ok(gate.issues.some(issue => issue.rule === 'protected-baseline-missing'));
});

test('built site passes the internal link quality gate with zero blocking issues', () => {
  assert.ok(existsSync(DEFAULT_DIST), `missing ${DEFAULT_DIST}; run \`npm run build\` first`);
  assert.ok(existsSync(DEFAULT_ENTRY), `missing ${DEFAULT_ENTRY}; run \`npm run build\` first`);
  const { graph, gate } = auditInternalLinks();
  const detail = JSON.stringify(gate.issues.slice(0, 20), null, 2);
  assert.equal(gate.summary.blocking, 0, detail);
  const approved = JSON.parse(readFileSync(new URL('../Audit/SEO-MASTER/SEO-09/INTERNAL-LINK-GRAPH-AFTER.json', import.meta.url)));
  const currentPages = new Set(Object.keys(graph.pages));
  // SEO-14 intentionally adds /resources/secure-chat-evaluation/. The baseline
  // check protects against removals and requires the graph to cover the whole
  // registry; it must not block a registered, reviewed page addition.
  for (const path of Object.keys(approved.pages)) assert.ok(currentPages.has(path), `approved page removed: ${path}`);
  assert.deepEqual([...currentPages].sort(), publicPages.map(page => page.path).sort());
  assert.equal(graph.summary.orphans, 0);
  assert.equal(graph.summary.weakPages, 0);
  assert.ok(graph.summary.maxDepth <= 3, `max depth ${graph.summary.maxDepth}`);
  assert.ok(graph.pages['/terms/'].inboundCount >= 2, '/terms/ must have at least two main inbound sources');
  for (const path of ['/authors/brightai-team/', '/authors/yazeed-alshareef/']) {
    assert.ok(graph.pages[path].inboundCount >= 2, `${path} inbound ${graph.pages[path].inboundCount}`);
    assert.ok(graph.pages[path].depth <= 3, `${path} depth ${graph.pages[path].depth}`);
  }
  for (const path of ['/products/firewall/', '/products/risk-engine/', '/products/human-gate/', '/products/ledger/', '/products/secure-chat/']) {
    assert.ok(graph.pages[path].inboundContentCount >= 10, `${path} content inbound ${graph.pages[path].inboundContentCount}`);
  }
  assert.ok(loadProtectedBaseline().has('/products/firewall/'));
  assert.ok(loadProtectedBaseline().has('/products/ledger/'));
  console.log(`internal link quality: ${graph.summary.pages} pages, ${graph.summary.edges} main edges, 0 blocking; max depth ${graph.summary.maxDepth}`);
});

test('missing registry HTML fails closed', () => {
  assert.throws(() => fixture({ 'index.html': '<main></main>' }, ['/', '/missing/']), /missing built HTML/);
});

test('HTML recovery handles unquoted relative URLs, entities, nested names, and hidden links', () => {
  const html = `<MAIN><p id=reference>اسم &amp; وصف
    <p><a HREF=../%61bout?x=1&amp;y=2#%D8%B9 aria-labelledby=reference><img alt=بديل></a>
    <a href='//brightai.live/path'>صفحة <strong>داخلية</strong></a>
    <div hidden><a href=/hidden/>مخفي</a></div></main>`;
  const links = parsePageLinks(html, '/docs/').links;
  assert.deepEqual(links.map(({ target, search, anchor }) => [target, search, anchor]), [
    ['/about/', '?x=1&y=2', 'اسم & وصف'],
    ['/path/', '', 'صفحة داخلية'],
  ]);
});

test('redirect chain resolves the final canonical path and detects cycles', () => {
  const redirects = new Map([['/old', '/other/'], ['/other/', '/docs/']]);
  assert.equal(new URL(followRedirects('/old/', redirects).final).pathname, '/docs/');
  assert.equal(followRedirects('/old/', redirects).chain.length, 2);
  redirects.set('/docs/', '/old/');
  assert.equal(followRedirects('/old/', redirects).loop, true);
});

test('simulated authority conserves mass with dangling pages and deduplicates repeated edges', () => {
  const pages = ['/', '/guide/', '/product/'];
  const edge = { source: '/', target: '/product/', template: true };
  const contextual = { source: '/', target: '/guide/', template: false };
  const scores = pageRank(pages, [edge, contextual], { navigationWeight: 0.2 });
  assert.deepEqual(scores, pageRank(pages, [edge, edge, contextual], { navigationWeight: 0.2 }));
  assert.ok(scores.get('/guide/') > scores.get('/product/'));
  assert.ok(Math.abs([...scores.values()].reduce((sum, score) => sum + score, 0) - 1) < 1e-12);
});
