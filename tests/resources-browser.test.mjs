import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';

function staticServer() {
  const root = resolve('dist/client');
  return createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = resolve(root, `.${pathname.endsWith('/') ? `${pathname}index.html` : pathname}`);
    if (!file.startsWith(`${root}${sep}`)) {
      response.writeHead(403).end();
      return;
    }
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[extname(file)];
    if (type) response.setHeader('Content-Type', type);
    const stream = createReadStream(file);
    stream.on('error', () => response.writeHead(404).end());
    stream.pipe(response);
  });
}

async function launch(t) {
  const server = staticServer();
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => server.close());
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.BRIGHTAI_CHROME_PATH ? { executablePath: process.env.BRIGHTAI_CHROME_PATH } : {}),
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    const allowedAnalytics = url.hostname === 'www.googletagmanager.com' || url.hostname === 'www.google-analytics.com';
    if (url.hostname !== '127.0.0.1' && !allowedAnalytics) external.push(request.url());
  });
  return { base: `http://127.0.0.1:${server.address().port}`, page, errors, external };
}

test('security checklist validates and scores a complete answer set in the browser', async t => {
  const { base, page, errors, external } = await launch(t);
  await page.goto(`${base}/resources/ai-security-checklist/`, { waitUntil: 'networkidle' });
  const items = page.locator('[data-item-id]');
  const count = await items.count();
  assert.equal(count, 42, 'checklist renders 42 items');
  await page.locator('[data-check-form] button[type=submit]').click();
  assert.equal(await page.locator('[data-check-result]').isVisible(), false, 'empty submit shows validation error, not result');
  assert.equal(await page.locator('[data-check-error]').isVisible(), true);
  for (let index = 0; index < count; index += 1) {
    await items.nth(index).locator('input[type=radio][value=implemented]').check();
  }
  await page.locator('[data-check-form] button[type=submit]').click();
  await page.locator('[data-check-result]').waitFor({ state: 'visible' });
  assert.equal((await page.locator('[data-check-count]').innerText()).trim(), '42');
  assert.match(await page.locator('[data-check-coverage]').innerText(), /100%/);
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
});

test('RACI matrix cycles cells, validates, and fits mobile and desktop widths', async t => {
  const { base, page, errors, external } = await launch(t);
  await page.goto(`${base}/resources/responsibility-evidence-matrix/`, { waitUntil: 'networkidle' });
  const cells = page.locator('[data-raci-table] td[data-code]');
  const cellCount = await cells.count();
  assert.ok(cellCount >= 20, `RACI renders a matrix (${cellCount} cells)`);
  const first = cells.first();
  const before = await first.getAttribute('data-code');
  await first.click();
  const after = await first.getAttribute('data-code');
  assert.notEqual(after, before, 'clicking a RACI cell cycles its code');
  await page.locator('[data-raci-validate]').click();
  await page.locator('[data-raci-result]').waitFor({ state: 'visible' });
  assert.match(await page.locator('[data-raci-result]').innerText(), /نشاطًا/);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.equal(fits, true, `no horizontal overflow at ${width}px`);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
});
