import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { labReturnPath } from '../src/shared/auth-navigation.mjs';
import { PRODUCT_SLUGS } from '../src/data/commercial-offer.mjs';
import { productReadiness, publicLaunchDescription, scopeInquiry } from '../src/server/product-readiness.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
const origin = new URL(process.env.T01_ORIGIN ?? 'http://127.0.0.1:4387').origin;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const screenshots = process.env.T01_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });
const paths = [
  '/', '/kernel/', '/pricing/', '/trust/', '/products/',
  ...PRODUCT_SLUGS.flatMap(slug => [`/products/${slug}/`, `/products/${slug}/complaint/`]),
  '/demo/governance/', '/demo/developer-workbench/', '/demo/kernel/',
  ...PRODUCT_SLUGS.map(slug => `/demo/${slug}/`),
  '/request-access/', '/status/',
];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobile', { width: 390, height: 844 }],
  ]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const availability = await context.request.get(origin + '/api/trial-availability/', { maxRedirects: 0 });
    assert.equal(availability.status(), 200);
    assert.deepEqual(await availability.json(), { available: false });
    const page = await context.newPage();
    for (const path of paths) {
      if (labReturnPath(path)) {
        const gated = await context.request.get(origin + path, { maxRedirects: 0 });
        assert.ok([303, 503].includes(gated.status()), path);
        assert.match(gated.headers()['cache-control'], /private.*no-store/, path);
        if (gated.status() === 303) assert.equal(new URL(gated.headers().location, origin).searchParams.get('returnTo'), path);
        continue;
      }
      const response = await page.goto(origin + path, { waitUntil: 'load' });
      assert.equal(response?.status(), 200, path);
      const material = await page.evaluate(() => ({
        text: document.querySelector('main')?.textContent ?? '',
        metadata: [...document.querySelectorAll('meta[content]')].map(node => node.content),
        schema: [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap(node => JSON.parse(node.textContent)['@graph']),
      }));
      assert.doesNotMatch(JSON.stringify(material), /\b86\s*B\b|مدرب سعودي|تدريب سعودي|99\.9\s*%/iu, path);
      const needsFaq = /^\/products\/[^/]+\/$/.test(path) || ['/products/', '/pricing/', '/kernel/'].includes(path);
      assert.equal(material.schema.filter(entity => entity['@type'] === 'FAQPage').length, Number(needsFaq), path);
      for (const entity of material.schema) {
        assert.doesNotMatch(JSON.stringify(entity), /"@type":"(?:Offer|AggregateOffer)"|"price":|"priceCurrency":/);
        if (entity['@type'] === 'FAQPage') {
          for (const faq of entity.mainEntity) {
            const details = page.locator('details').filter({ has: page.locator('summary').getByText(faq.name, { exact: true }) });
            const section = page.locator('.faq-answer').filter({ has: page.getByRole('heading', { name: faq.name, exact: true }) });
            const answer = details.locator('p').or(section.locator('p').first());
            assert.equal(await answer.count(), 1, faq.name);
            assert.equal(await answer.textContent(), faq.acceptedAnswer.text);
          }
        }
      }
      const segment = path.match(/^\/products\/([^/]+)\/$/)?.[1];
      const expected = path === '/trust/' || path === '/products/' ? PRODUCT_SLUGS
        : path === '/kernel/' ? ['kernel'] : segment ? [segment] : [];
      assert.equal(await page.locator('[data-product-readiness]').count(), expected.length, path);
      for (const slug of expected) {
        const block = page.locator(`[data-product-readiness="${slug}"]`);
        for (const row of productReadiness(slug)) {
          const item = block.locator(`[data-launch-stage="${row.stage}"]`);
          assert.equal(await item.getAttribute('data-verified'), String(row.current));
          assert.ok((await item.textContent()).includes(row.text));
        }
        const inquiry = scopeInquiry(slug);
        assert.equal(await block.getByRole('link', { name: inquiry.label }).getAttribute('href'), inquiry.href);
      }
      if (path === '/') {
        assert.ok(material.text.includes(publicLaunchDescription()));
        assert.equal(await page.getByRole('link', { name: 'جرّب مختبر الحوكمة', exact: true }).getAttribute('href'), '/demo/governance/');
      }
      if (path === '/trust/') assert.match(material.text, /qwen3\.5:4b.*محليًا/);
      const suitePrice = /تبدأ الأسعار من ٥٠٠ ريال سعودي شهريًا/;
      if (path === '/pricing/') {
        assert.match(material.text, suitePrice);
        assert.ok(material.metadata.some(value => suitePrice.test(value)));
        assert.doesNotMatch(await page.getByRole('table').textContent(), /٥٠٠|500/);
      } else {
        assert.doesNotMatch(material.text, suitePrice);
      }
      if (screenshots && paths.indexOf(path) < paths.indexOf('/demo/governance/')) {
        await page.screenshot({ path: join(screenshots, `${label}-${path.split('/').filter(Boolean).join('-') || 'home'}.png`), fullPage: true });
      }
      console.log(`${label} HTTP + claims PASS ${path}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
