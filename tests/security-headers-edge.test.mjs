import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applySecurityPolicy, CSP_REPORT_PATH as NODE_REPORT_PATH } from '../src/server/observability/security-policy.mjs';
import {
  applyEdgeSecurityPolicy,
  CSP_REPORT_PATH as EDGE_REPORT_PATH,
  GA4_INLINE_SOURCE,
  hardenEdgeResponse,
} from '../cloudflare/workers/ga4-injector/index.mjs';

const SIX = [
  'content-security-policy',
  'strict-transport-security',
  'referrer-policy',
  'x-frame-options',
  'permissions-policy',
  'x-content-type-options',
];

function headersFrom(apply) {
  const headers = new Headers();
  apply(headers);
  return Object.fromEntries([...headers].sort(([a], [b]) => a.localeCompare(b)));
}

test('edge and Node emit the identical header set for every surface', () => {
  const variants = [
    { portal: false, confidential: false },
    { portal: true, confidential: false },
    { portal: true, confidential: true },
  ];
  for (const { portal, confidential } of variants) {
    const node = headersFrom(headers => applySecurityPolicy(headers, portal, { confidential, secureTransport: true }));
    const edge = headersFrom(headers => applyEdgeSecurityPolicy(headers, portal, { confidential, secureTransport: true }));
    assert.deepEqual(edge, node, `${portal}/${confidential}`);
  }
  assert.equal(EDGE_REPORT_PATH, NODE_REPORT_PATH);
});

test('the edge CSP hash covers the exact snippet the Worker injects', () => {
  const digest = `'sha256-${createHash('sha256').update(GA4_INLINE_SOURCE).digest('base64')}'`;
  const headers = applyEdgeSecurityPolicy(new Headers(), false);
  assert.ok(headers.get('Content-Security-Policy').includes(digest), digest);
});

test('hardenEdgeResponse puts all six on HTML and leaves non-HTML untouched', () => {
  const html = new Response('<!doctype html><html><head></head><body>ok</body></html>', {
    status: 503,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
  const hardened = hardenEdgeResponse(html, '/404/');
  for (const name of SIX) assert.ok(hardened.headers.get(name), name);
  assert.equal(hardened.status, 503);
  assert.match(hardened.headers.get('content-security-policy'), /^default-src 'self'/);
  assert.match(hardened.headers.get('content-security-policy'), /report-uri \/api\/security\/csp-report\//);

  for (const [type, body] of [['application/json', '{}'], ['text/css', 'body{}'], ['image/svg+xml', '<svg/>']]) {
    const original = new Response(body, { headers: { 'content-type': type } });
    assert.equal(hardenEdgeResponse(original, '/'), original, type);
  }
});

test('public pages allow the built page assets and no unsafe inline scripts', () => {
  const csp = applyEdgeSecurityPolicy(new Headers(), false).get('Content-Security-Policy');
  assert.match(csp, /font-src 'self'/);
  assert.match(csp, /img-src 'self' https:\/\/www\.googletagmanager\.com https:\/\/\*\.google-analytics\.com/);
  assert.match(csp, /script-src 'self' https:\/\/www\.googletagmanager\.com 'sha256-/);
  assert.match(csp, /frame-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-eval|script-src[^;]*unsafe-inline/);
});
