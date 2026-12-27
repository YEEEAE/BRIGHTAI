// A3 — internal link graph regression.
//
// Fails when any same-origin target in the built HTML does not resolve to a
// static file in `dist/client` or a route in the built Node server manifest.
// Run `npm run build` first; CI runs this after the build step.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import {
  DEFAULT_DIST,
  DEFAULT_ENTRY,
  indexStaticFiles,
  isServerRoute,
  loadServerRouteIndex,
  scanInternalLinks,
} from '../scripts/internal-link-graph.mjs';

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'internal-link-graph-'));
  const dist = join(root, 'dist');
  for (const [path, content] of Object.entries(files)) {
    const file = join(dist, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  const entry = join(root, 'entry.mjs');
  writeFileSync(entry, JSON.stringify({
    routes: [
      { route: '/server', pattern: '^\\/server\\/$' },
      { route: '/app/trial', pattern: '^\\/app\\/trial\\/$' },
      { route: '/app/[product]', pattern: '^\\/app\\/([^/]+?)\\/$' },
    ],
  }));
  return { dist, entry };
}

test('static pages, assets and server routes resolve; a missing target fails', () => {
  const { dist, entry } = fixture({
    'index.html': '<a href="/target/">Page</a><a href="/server/">Server</a><a href="/assets/logo.txt">Asset</a><a href="/missing/">Missing</a>',
    'target/index.html': '<h1 id="top">Destination</h1>',
    'assets/logo.txt': 'logo',
  });
  const graph = scanInternalLinks({ dist, entry });
  assert.deepEqual(graph.broken.map(item => item.href), ['/missing/']);
  assert.equal(graph.broken[0].reason, 'no-static-file-and-no-server-route');
  assert.equal(graph.pages, 2);
});

test('server-rendered routes without an HTML file are not broken', () => {
  const { dist, entry } = fixture({
    'index.html': '<a href="/server/">Server</a><a href="/app/trial/">Trial</a><a href="/app/kernel/">Kernel</a>',
  });
  const graph = scanInternalLinks({ dist, entry });
  assert.deepEqual(graph.broken, []);
  assert.equal(graph.uniqueTargets, 3);
});

test('same-origin fragments are checked while external and non-navigable URLs are ignored', () => {
  const { dist, entry } = fixture({
    'index.html': [
      '<a href="https://example.org/x">External</a>',
      '<a href="mailto:ops@example.org">Mail</a>',
      '<a href="tel:+966500000000">Phone</a>',
      '<a href="javascript:void(0)">Script</a>',
      '<a href="//cdn.example.org/x">Protocol relative</a>',
      '<a href="#section">Same page</a>',
    ].join(''),
  });
  assert.deepEqual(scanInternalLinks({ dist, entry }).brokenAnchors, [
    { href: '#section', reason: 'missing-anchor', sources: ['/'] },
  ]);
});

test('a fragment must exist on its static destination', () => {
  const { dist, entry } = fixture({
    'index.html': '<a href="/target/#top">Good</a><a href="/target/#absent">Bad</a><a href="/server/#absent">Server</a>',
    'target/index.html': '<h1 id="top">Destination</h1>',
  });
  const graph = scanInternalLinks({ dist, entry });
  assert.deepEqual(graph.broken, []);
  assert.deepEqual(graph.brokenAnchors.map(item => item.href), ['/target/#absent']);
});

test('anchors inside scripts and HTML comments are not links', () => {
  const { dist, entry } = fixture({
    'index.html': '<script>const x = \'<a href="/ghost/">x</a>\'</script><!-- <a href="/ghost/"> --><a href="/target/">Real</a>',
    'target/index.html': 'ok',
  });
  const graph = scanInternalLinks({ dist, entry });
  assert.deepEqual(graph.broken, []);
  assert.equal(graph.uniqueTargets, 1);
});

test('duplicate " 2" build artifacts are ignored', () => {
  const { dist, entry } = fixture({
    'index.html': '<a href="/target/">Page</a>',
    'target/index.html': 'ok',
    'target 2/index.html': '<a href="/phantom/">Phantom</a>',
  });
  const index = indexStaticFiles(dist);
  assert.deepEqual([...index.pages.keys()], ['/', '/target/']);
  assert.deepEqual(scanInternalLinks({ dist, entry }).broken, []);
});

test('the built site has zero broken targets and zero broken anchors', () => {
  assert.ok(existsSync(DEFAULT_DIST), `missing ${DEFAULT_DIST}; run \`npm run build\` first`);
  assert.ok(existsSync(DEFAULT_ENTRY), `missing ${DEFAULT_ENTRY}; run \`npm run build\` first`);
  const graph = scanInternalLinks();
  const detail = JSON.stringify({ broken: graph.broken.slice(0, 20), brokenAnchors: graph.brokenAnchors.slice(0, 20) }, null, 2);

  // Guard the extractor itself: if a build change stops the route manifest
  // from being readable, every server route would look missing and the check
  // would become either noisy or, worse, silently vacuous.
  assert.ok(graph.serverRoutes > 100, `server route manifest looks unreadable (${graph.serverRoutes} routes)`);
  assert.ok(graph.uniqueTargets > 100, `link scan looks incomplete (${graph.uniqueTargets} targets)`);
  assert.deepEqual(graph.broken, [], `broken internal targets:\n${detail}`);
  assert.deepEqual(graph.brokenAnchors, [], `broken fragment targets:\n${detail}`);

  console.log(`link graph: ${graph.pages} pages, ${graph.uniqueTargets} unique targets, ${graph.serverRoutes} server routes, 0 broken`);
});

test('server route matching is trailing-slash tolerant and pattern aware', () => {
  const { entry } = fixture({});
  const server = loadServerRouteIndex(entry);
  assert.equal(isServerRoute(server, '/server'), true);
  assert.equal(isServerRoute(server, '/server/'), true);
  assert.equal(isServerRoute(server, '/app/kernel/'), true);
  assert.equal(isServerRoute(server, '/nope/'), false);
});

test('public navigation keeps the lab CTA on the direct Google sign-in entry', () => {
  const home = readFileSync(join(DEFAULT_DIST, 'index.html'), 'utf8');
  assert.match(home, /<a\b[^>]*class="lab-link"[^>]*href="\/auth\/sign-in\/\?returnTo=%2Fapp%2Flab%2F"/);
  assert.match(home, /data-google-cta/);
  assert.match(home, /data-google-destination="mode=sign-in&amp;returnTo=%2Fapp%2Flab%2F"/);
  assert.match(home, /data-google-target="\/app\/lab\/"/);
  const product = readFileSync(join(DEFAULT_DIST, 'products', 'firewall', 'index.html'), 'utf8');
  assert(product.includes('href="/app/lab/firewall/"'), 'product page links to the official lab route');
  assert(product.includes('href="/app/lab/firewall/"'), 'product page keeps the trial entry on the real app route');
  assert.doesNotMatch(product, /href="\/demo\//, 'product page must not link to the retired simulation');
  const products = readFileSync(join(DEFAULT_DIST, 'products', 'index.html'), 'utf8');
  for (const slug of ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat']) {
    assert(products.includes(`href="/app/lab/${slug}/"`), `catalog links to /app/lab/${slug}/`);
  }
  assert.doesNotMatch(products, /href="\/lab\//, 'catalog must not link to the retired /lab/ tree');
});

test('reports malformed URL encoding and broken same-origin hrefs across landmarks', () => {
  const { dist, entry } = fixture({
    'index.html': `<header><a href=//brightai.live/missing>غياب</a></header>
      <footer><a href=/%zz>مسار</a></footer>`,
  });
  assert.deepEqual(scanInternalLinks({ dist, entry }).broken.map(issue => issue.reason), [
    'no-static-file-and-no-server-route', 'malformed-encoding',
  ]);
});
