import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyBuiltHtmlMetadata } from '../scripts/seo-build.mjs';

const page = (robots = 'index, follow', title = 'A page', description = 'A useful description') =>
  `<html><head><meta content="${robots}" name="robots"><title>${title}</title><meta name="description" content="${description}"></head></html>`;

test('valid indexable and excluded HTML are both checked', () => {
  assert.deepEqual(verifyBuiltHtmlMetadata(page(), 'public'), { indexable: true });
  assert.deepEqual(verifyBuiltHtmlMetadata(page('noindex, follow'), 'demo'), { indexable: false });
});
test('an accidental empty Markdown artifact fails', () => {
  assert.throws(() => verifyBuiltHtmlMetadata('', 'README'), /robots directive/);
});
test('ambiguous indexing directives fail', () => {
  for (const directive of ['follow', 'index, noindex']) {
    assert.throws(() => verifyBuiltHtmlMetadata(page(directive), 'page'), /Explicit index or noindex/);
  }
  assert.throws(() => verifyBuiltHtmlMetadata(page().replace('</head>', '<meta name="robots" content="noindex"></head>'), 'page'), /Exactly one robots/);
});
test('Googlebot-specific exclusion cannot silently override an indexable page', () => {
  for (const directive of ['noindex, follow', 'none']) {
    const html = page().replace('</head>', `<meta name="googlebot" content="${directive}"></head>`);
    assert.throws(() => verifyBuiltHtmlMetadata(html, 'public'), /Googlebot excluded/);
  }
  assert.equal(verifyBuiltHtmlMetadata(page('noindex').replace('</head>', '<meta name="googlebot" content="noindex"></head>'), 'private').indexable, false);
});
test('missing metadata fails even on noindex pages', () => {
  assert.throws(() => verifyBuiltHtmlMetadata(page('noindex', ''), 'demo'), /Missing title/);
  assert.throws(() => verifyBuiltHtmlMetadata(page().replace('</head>', '<title>Duplicate</title></head>'), 'page'), /multiple title tags/);
  assert.throws(() => verifyBuiltHtmlMetadata(page('noindex', 'Demo', ''), 'demo'), /Missing description/);
});

test('shared public path policy excludes private, demo and error surfaces', async () => {
  const { isPublicIndexPath } = await import('../src/server/seo/indexability.mjs');
  for (const path of ['/app/', '/auth/login/', '/private/a/', '/demo/', '/demo/risk/', '/404/', '/healthz/', '/api/x/', '/README/', '/docs/design-system/', '/docs/design-system']) assert.equal(isPublicIndexPath(path), false, path);
  for (const path of ['/', '/docs/', '/knowledge/ai-risk-assessment/']) assert.equal(isPublicIndexPath(path), true, path);
});

test('discovery rejects empty URLs, titles and descriptions and private routes', async () => {
  const { validateDiscoveryPage } = await import('../scripts/seo-build.mjs');
  const page = { url: 'https://brightai.live/products/', title: 'مختبر', description: 'حوكمة' };
  validateDiscoveryPage(page);
  assert.throws(() => validateDiscoveryPage({ ...page, url: 'https://brightai.live/app/lab/' }));
  for (const key of Object.keys(page)) {
    for (const value of [undefined, '', '  ']) assert.throws(() => validateDiscoveryPage({ ...page, [key]: value }));
  }
});
