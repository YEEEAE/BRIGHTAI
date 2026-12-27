import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateTopicalGate } from '../scripts/seo-topical-audit.mjs';
import { PRODUCT_PATHS } from '../scripts/internal-link-quality.mjs';
import { publicSite } from '../src/server/seo/indexability.mjs';

const protectedGuide = '/knowledge/protect-company-data-chatgpt/';
function fixture() {
  const before = ['/', protectedGuide, '/knowledge/pillar/', '/knowledge/cluster/', ...PRODUCT_PATHS].map(path => ({
    path, primaryKeyword: path, primaryIntent: 'informational', canonical: publicSite + path,
    indexable: true, schemaIssues: [], ids: ['stable'], inlinks: ['/'], mainSha256: 'same',
  }));
  const graph = { edges: [{ source: '/knowledge/pillar/', target: '/knowledge/cluster/' }],
    products: PRODUCT_PATHS.map(path => ({ path, editorialSources: ['/'], uniqueAnchors: ['product'], depth: 1 })) };
  return { before, after: structuredClone(before), map: { pillars: [
    { id: 'pillar', topic: 'Governance', owner: '/knowledge/pillar/', clusters: [
      { id: 'cluster', topic: 'Adoption', owner: '/knowledge/cluster/', section: 'stable' },
    ] },
  ] }, beforeGraph: structuredClone(graph), graph, redirects: new Map(), protectedRows: [],
  locations: before.map(row => row.canonical) };
}

test('topical gate accepts routable registered owners with stable fragment and product sources', () => {
  assert.deepEqual(evaluateTopicalGate(fixture()).blockers, []);
});

test('missing owner and repeated ownership fail; uncertain linking is editorial only', () => {
  const input = fixture();
  input.graph.edges = [];
  assert.equal(evaluateTopicalGate(input).status, 'PASS');
  assert.match(evaluateTopicalGate(input).warnings.join(), /editorial pillar/);
  const pillar = input.map.pillars[0];
  pillar.clusters[0].section = 'missing';
  input.map.pillars.push({ ...pillar, id: 'other' });
  const result = evaluateTopicalGate(input);
  assert.match(result.blockers.join(), /missing owner\/fragment/);
  assert.match(result.blockers.join(), /duplicate pillar location/);
});

test('rejects private/redirect sitemap URLs and protected losses', () => {
  const input = fixture();
  input.locations.push(publicSite + '/app/lab/');
  input.redirects.set('/knowledge/cluster/', '/knowledge/pillar/');
  input.after.find(row => row.path === protectedGuide).title = 'Changed';
  input.graph.products[0].editorialSources = [];
  const result = evaluateTopicalGate(input);
  assert.equal(result.status, 'FAIL');
  for (const expected of ['/app/lab/', 'non-public sitemap location https://brightai.live/knowledge/cluster/',
    'protected title changed', 'lost product sources']) assert.ok(result.blockers.some(message => message.includes(expected)));
});

test('historical protection resolves to its owner, and depth must be finite', () => {
  const input = fixture();
  input.protectedRows = [{ target_path: '/legacy/pillar/' }];
  input.redirects.set('/legacy/pillar/', '/knowledge/pillar/');
  assert.equal(evaluateTopicalGate(input).status, 'PASS');
  input.graph.products[0].depth = null;
  input.graph.products.pop();
  const result = evaluateTopicalGate(input);
  assert.equal(result.status, 'FAIL');
  assert.match(result.blockers.join(), /unreachable\/increased/);
  assert.match(result.blockers.join(), /missing\/duplicate/);
});
