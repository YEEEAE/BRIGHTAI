import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicRedirectForRequest } from '../src/server/seo/redirects.mjs';

const { redirects } = JSON.parse(readFileSync(new URL('../redirects.json', import.meta.url), 'utf8'));
const query = '?utm_source=search&utm_campaign=%D8%B9%D8%B1%D8%B6';

test('every public alias returns the same 301 destination and preserves the query for GET and HEAD', () => {
  for (const source of ['/lab.html', '/lab/index.html']) {
    assert(redirects.some(entry => entry.source === source && entry.destination === '/app/lab/'));
  }
  for (const [source, destination] of [
    ['/demo/governance/', '/app/lab/'],
    ['/demo/firewall/', '/app/lab/firewall/'],
    ['/lab/firewall/', '/app/lab/firewall/'],
    ['/lab.html', '/app/lab/'],
  ]) {
    assert(redirects.some(entry => entry.source === source && entry.destination === destination), source);
  }
  const sources = new Set(redirects.map(entry => entry.source));
  assert(!redirects.some(entry => sources.has(entry.destination)), 'redirect chain detected');
  for (const { source, destination } of redirects) {
    for (const method of ['GET', 'HEAD']) {
      assert.deepEqual(publicRedirectForRequest(method, source, query), {
        status: 301,
        location: destination + query,
      }, `${method} ${source}`);
    }
    assert.equal(publicRedirectForRequest('GET', destination), undefined, `self redirect: ${destination}`);
  }
});

test('legacy search and GSC sector URLs resolve to their current equivalents', () => {
  for (const [source, destination] of [
    ['/docs/ai-governance-saudi-arabia/', '/knowledge/ai-governance-saudi/'],
    ['/hub/ai-governance/', '/docs/topics/ai-governance/'],
    ['/hub/agentic-ai-governance/', '/docs/topics/ai-governance/'],
    ['/docs/pdpl-ai-complete-guide/', '/knowledge/pdpl-and-ai/'],
    ['/solutions/government-ai-governance/', '/solutions/government/'],
    ['/solutions/healthcare-ai-governance/', '/solutions/healthcare/'],
    ['/solutions/manufacturing-ai-governance/', '/solutions/manufacturing/'],
    ['/solutions/banking-ai-governance/riyadh/', '/solutions/finance/'],
    ['/kernel/scenarios/', '/kernel/'],
    // 2026-12-21 closure of the historical GSC 404/unmapped URLs: each maps
    // to its nearest semantic owner, never blanket to the homepage.
    ['/blog/pdpl-impact/', '/knowledge/pdpl-and-ai/'],
    ['/blog/ai-firewall-why-you-need-it/', '/products/firewall/'],
    ['/kernel/audit/', '/products/ledger/'],
    ['/kernel/chat/', '/products/secure-chat/'],
    ['/docs/nca-ecc-ai-controls/', '/knowledge/ai-cybersecurity-nca/'],
    ['/blog/sama-ai/', '/solutions/finance/'],
    ['/hub/', '/docs/'],
    ['/blog/', '/docs/'],
    ['/data-processing-agreement/', '/knowledge/pdpl-and-ai/'],
  ]) {
    assert.deepEqual(publicRedirectForRequest('GET', source, query), {
      status: 301,
      location: destination + query,
    });
  }
});

test('the reported aliases match in raw and encoded URL path forms', () => {
  assert.deepEqual(publicRedirectForRequest('GET', '/knowledge', '?audit=1'), {
    status: 301,
    location: '/docs/?audit=1',
  });
  const arabic = '/docs/حوكمة الذكاء الاصطناعي في السعودية';
  const encodedArabic = new URL(`https://example.test${arabic}`).pathname;
  const expected = {
    status: 301,
    location: '/knowledge/ai-governance-saudi/?audit=1',
  };
  assert.deepEqual(publicRedirectForRequest('GET', arabic, '?audit=1'), expected);
  assert.deepEqual(publicRedirectForRequest('GET', encodedArabic, '?audit=1'), expected);
});

test('unsupported methods and unknown paths do not receive public redirects', () => {
  assert.equal(publicRedirectForRequest('POST', '/knowledge', '?audit=1'), undefined);
  assert.equal(publicRedirectForRequest('GET', '/not-an-alias', '?audit=1'), undefined);
});

test('known case variants use the official public URL without losing context', () => {
  for (const method of ['GET', 'HEAD']) {
    for (const source of ['/PRODUCTS/FIREWALL/', '/Products/Firewall']) {
      assert.deepEqual(publicRedirectForRequest(method, source, query), {
        status: 301, location: '/products/firewall/' + query,
      });
    }
  }
  for (const source of ['/PRODUCTS/NOT-A-PRODUCT/', '/APP/LAB/NOT-A-PRODUCT/', '/AUTH/SIGN-UP/'])
    assert.equal(publicRedirectForRequest('GET', source), undefined);
  assert.deepEqual(publicRedirectForRequest('GET', '/APP/LAB/FIREWALL/'), {
    status: 301, location: '/app/lab/firewall/',
  });
});

test('lab aliases normalize in one hop and discard unrelated parameters', () => {
  for (const path of ['/DEMO.html', '/APP/LAB/index.HTML', '/Lab/Governance/']) {
    assert.deepEqual(publicRedirectForRequest('GET', path, '?utm_source=test&token=x'),
      { status: 301, location: '/app/lab/?utm_source=test' });
  }
  assert.equal(publicRedirectForRequest('GET', '/app/lab/', '?utm_source=test'), undefined);
});

test('workspace selectors survive canonical navigation without entering analytics', async () => {
  const { safeAnalyticsPath } = await import('../src/server/observability/url-policy.mjs');
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(safeAnalyticsPath('/app/lab/risk-engine/' + id + '/'), '/app/');
  for (const [section, query] of [['ledger', '?event=' + id], ['kernel', '?workspace=' + id],
    ['kernel', '?returnTo=%2Fapp%2Flab%2Fledger%2F'], ['human-gate', '?request=' + id]]) {
    assert.equal(publicRedirectForRequest('GET', '/app/lab/' + section + '/', query), undefined);
  }
});

test('lab redirects retain valid resource context for the destination product only', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  for (const [product, key] of [
    ['kernel', 'workflow'], ['firewall', 'check'], ['risk-engine', 'assessment'],
    ['human-gate', 'approval'], ['human-gate', 'review-assessment'],
    ['ledger', 'assessment'], ['secure-chat', 'assessment'],
  ]) {
    const canonical = `/app/lab/${product}/`;
    assert.equal(publicRedirectForRequest('GET', canonical, `?${key}=${id}&workspace=${id}`), undefined);
    assert.deepEqual(publicRedirectForRequest('GET', canonical, `?${key}=invalid&workspace=${id}`),
      { status: 301, location: `${canonical}?workspace=${id}` });
  }
  assert.deepEqual(publicRedirectForRequest('GET', '/app/lab/firewall/', `?approval=${id}&workspace=${id}`),
    { status: 301, location: `/app/lab/firewall/?workspace=${id}` });
});
