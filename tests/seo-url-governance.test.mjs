import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicRedirectForRequest } from '../src/server/seo/redirects.mjs';
import { publicPages, sitemapPaths, gatedSurfaces } from '../src/server/seo/page-registry.mjs';
import { parameterPolicy, parameterPolicyFor, isCampaignParameter, isWorkspaceSelector } from '../src/server/seo/parameter-policy.mjs';
import {
  validateRedirectGraph, validateProductCanonicalProtection, validateSitemapMembership,
  isSafeInternalLocation, PRODUCT_CANONICAL_PATHS,
} from '../src/server/seo/url-governance.mjs';

const manifest = JSON.parse(readFileSync(new URL('../redirects.json', import.meta.url), 'utf8'));
const extraTargets = gatedSurfaces.map(surface => surface.path.replace(':product', 'firewall'))
  .concat(['/sitemap-index.xml', '/request-access/', '/docs/design-system/', '/docs/api-contract/']);
const graphInput = {
  redirects: manifest.redirects,
  gone: manifest.gone ?? [],
  sitemapPaths: sitemapPaths(),
  publicPaths: publicPages.map(page => page.path),
  allowedTargets: extraTargets,
};
const query = '?utm_source=search&utm_campaign=%D8%B9%D8%B1%D8%B6';

test('the real redirect manifest is an acyclic one-hop graph with safe internal targets', () => {
  assert.deepEqual(validateRedirectGraph(graphInput), []);
  for (const { source, destination } of manifest.redirects) {
    assert(isSafeInternalLocation(destination), `${source} -> ${destination}`);
  }
});

test('every redirect source and gone path stays out of the sitemap and the canonical registry', () => {
  const sitemap = sitemapPaths();
  const sources = new Set(manifest.redirects.map(row => row.source.replace(/\/$/, '') || '/'));
  const gone = new Set((manifest.gone ?? []).map(row => row.source.replace(/\/$/, '') || '/'));
  for (const path of sitemap) {
    const key = path.replace(/\/$/, '') || '/';
    assert(!sources.has(key), `redirect source in sitemap: ${path}`);
    assert(!gone.has(key), `gone path in sitemap: ${path}`);
  }
  assert.deepEqual(validateSitemapMembership(sitemap.map(path => 'https://brightai.live' + path), {
    sitemapPaths: sitemap,
    redirectSources: manifest.redirects.map(row => row.source),
    goneSources: (manifest.gone ?? []).map(row => row.source),
  }), []);
});

test('the five official product URLs are commercial canonical owners and Kernel stays shared', () => {
  assert.deepEqual(validateProductCanonicalProtection(publicPages), []);
  for (const path of PRODUCT_CANONICAL_PATHS) {
    const page = publicPages.find(entry => entry.path === path);
    assert(page?.index && page?.sitemap && page?.intent === 'commercial', path);
  }
  assert(publicPages.some(page => page.path === '/kernel/' && page.type === 'lab'));
});

test('redirect graph validation rejects loops, chains, self redirects, missing targets, sitemap leaks and unbounded gone entries', () => {
  const base = { sitemapPaths: ['/a/'], publicPaths: ['/a/', '/b/'] };
  const types = rows => validateRedirectGraph({ ...base, redirects: rows }).map(issue => issue.type);
  assert(types([{ source: '/a/', destination: '/a/' }]).includes('self-redirect'));
  assert(types([{ source: '/x/', destination: '/y/' }, { source: '/y/', destination: '/x/' }]).includes('redirect-loop'));
  assert(types([{ source: '/x/', destination: '/y/' }, { source: '/y/', destination: '/a/' }]).includes('redirect-chain'));
  assert(types([{ source: '/x/', destination: '/nowhere/' }]).includes('unknown-destination'));
  assert(types([{ source: '/a/', destination: '/b/' }]).includes('redirect-source-in-sitemap'));
  assert(types([{ source: '/x/', destination: '//evil.example/' }]).includes('unsafe-destination'));
  assert(types([{ source: '/x/', destination: 'https://evil.example/' }]).includes('unsafe-destination'));
  const goneIssue = validateRedirectGraph({ ...base, gone: [{ source: '/gone/' }] }).map(issue => issue.type);
  assert(goneIssue.includes('gone-missing-reason'));
  const conflict = validateRedirectGraph({ ...base, redirects: [{ source: '/x/', destination: '/a/' }], gone: [{ source: '/x/', reason: 'r' }] }).map(issue => issue.type);
  assert(conflict.includes('redirect-gone-conflict'));
  assert(validateSitemapMembership(['https://brightai.live/a/?utm_source=x'], { sitemapPaths: ['/a/'] }).some(issue => issue.type === 'parameter-in-sitemap'));
  assert(validateSitemapMembership(['https://brightai.live/app/'], { sitemapPaths: [] }).some(issue => issue.type === 'private-in-sitemap'));
});

test('legacy content recovery redirects stay one hop and preserve campaign queries for GET and HEAD', () => {
  for (const [source, destination] of [
    ['/docs/kernel-audit-evidence/', '/products/ledger/'],
    ['/docs/human-approval-layer/', '/products/human-gate/'],
    ['/docs/kernel-nvidia-proxy/', '/kernel/'],
    ['/docs/ai-governance-platform/', '/knowledge/choose-ai-governance-platform/'],
    ['/docs/pdpl-chatgpt-data-protection/', '/knowledge/protect-company-data-chatgpt/'],
    ['/answer/nca-ecc-controls/', '/knowledge/ai-cybersecurity-nca/'],
    ['/answer/ai-safety-platform-enterprise/', '/products/'],
    ['/blog/ai-vs-machine-learning-explained/', '/knowledge/ai-governance-saudi/'],
    ['/blog/ai-implementation-cost-saudi/', '/pricing/'],
    ['/cookie-policy/', '/privacy/'],
    ['/privacy-policy/', '/privacy/'],
    ['/tools/ai-governance-controls/', '/resources/responsibility-evidence-matrix/'],
  ]) {
    assert(manifest.redirects.some(row => row.source === source), source);
    for (const method of ['GET', 'HEAD']) {
      assert.deepEqual(publicRedirectForRequest(method, source, query), { status: 301, location: destination + query }, `${method} ${source}`);
      assert.equal(publicRedirectForRequest(method, destination + query), undefined, `self redirect on ${destination}`);
    }
  }
});

test('permanently removed pages return 410 for GET and HEAD and never redirect', () => {
  for (const path of ['/design/buttons/', '/offline/', '/demo/workshop-preview/']) {
    for (const method of ['GET', 'HEAD']) {
      assert.deepEqual(publicRedirectForRequest(method, path, query), { status: 410 }, `${method} ${path}`);
    }
  }
  for (const path of ['/design/buttons/', '/design/cards/', '/design/colors/', '/design/forms/', '/design/typography/', '/offline/', '/demo/workshop-preview/']) {
    assert(manifest.gone.some(row => row.source === path && row.reason), `gone entry: ${path}`);
  }
  assert.equal(publicRedirectForRequest('POST', '/design/buttons/'), undefined);
});

test('parameter policy covers every functional and tracking parameter and bounds selectors', () => {
  const names = new Set(parameterPolicy.map(entry => entry.name));
  for (const name of ['from', 'scenario', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'returnTo', 'workspace', 'request', 'event']) {
    assert(names.has(name), name);
  }
  assert.equal(parameterPolicyFor('scenario').class, 'FUNCTIONAL');
  assert.equal(parameterPolicyFor('from').class, 'CONTEXTUAL');
  assert.equal(parameterPolicyFor('utm_source').class, 'TRACKING');
  assert.equal(parameterPolicyFor('workspace').class, 'SECURITY-SENSITIVE');
  assert.equal(parameterPolicyFor('unknown-param').class, 'UNKNOWN');
  assert(isCampaignParameter('utm_campaign', 'x'.repeat(256)));
  assert(!isCampaignParameter('utm_campaign', 'x'.repeat(257)));
  assert(!isCampaignParameter('token', 'abc'));
  const id = '11111111-1111-4111-8111-111111111111';
  assert(isWorkspaceSelector('/app/lab/kernel/', 'workspace', id));
  assert(!isWorkspaceSelector('/app/lab/kernel/', 'workspace', 'not-a-uuid'));
  assert(isWorkspaceSelector('/app/lab/kernel/', 'returnTo', '/app/lab/ledger/'));
  assert(!isWorkspaceSelector('/app/lab/kernel/', 'returnTo', 'https://evil.example/'));
  assert(isWorkspaceSelector('/app/lab/human-gate/', 'request', id));
  assert(!isWorkspaceSelector('/app/lab/human-gate/', 'request', '../x'));
  assert(isWorkspaceSelector('/app/lab/ledger/', 'event', 'evt:123'));
});

test('redirect resolution blocks external, protocol-relative and malformed paths', () => {
  for (const path of ['//evil.example/', '/k%6Eowledge', '/PRODUCTS/FIREWALL/', '/Products/Firewall']) {
    const result = publicRedirectForRequest('GET', path, query);
    if (!result) continue;
    assert.equal(result.status, 301);
    assert(isSafeInternalLocation(result.location), path);
    assert.equal(new URL(result.location, 'https://brightai.live').origin, 'https://brightai.live', path);
  }
  assert.equal(publicRedirectForRequest('GET', '/%E0%A4%A'), undefined);
  assert.equal(publicRedirectForRequest('POST', '/PRODUCTS/FIREWALL/'), undefined);
  assert.deepEqual(publicRedirectForRequest('GET', '/DEMO.html', '?utm_source=test&token=secret&returnTo=https://evil.example'), {
    status: 301, location: '/app/lab/?utm_source=test',
  });
});
