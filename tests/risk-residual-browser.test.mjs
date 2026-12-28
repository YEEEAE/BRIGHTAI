import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';

test('risk calculator computes residual risk from its selected values', async t => {
  const root = resolve('dist/client');
  const server = createServer((request, response) => {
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
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => server.close());
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.BRIGHTAI_CHROME_PATH ? { executablePath: process.env.BRIGHTAI_CHROME_PATH } : {}),
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/resources/ai-risk-calculator/`, { waitUntil: 'networkidle' });
  await page.locator('[data-risk-form] button[type=submit]').click();
  await page.locator('[data-risk-result]').waitFor({ state: 'visible' });
  assert.deepEqual(errors, []);
  await page.locator('#res-likelihood').selectOption('2');
  await page.locator('#res-impact').selectOption('3');
  await page.locator('[data-risk-residual]').click();
  assert.match(await page.locator('[data-risk-residual-result]').innerText(), /6 من 25/);
  assert.deepEqual(errors, []);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await page.locator('.risk-matrix').evaluate(table => {
      const header = [...table.querySelectorAll('thead th')].map(cell => cell.getBoundingClientRect());
      const row = [...table.querySelectorAll('tbody tr:first-child > *')].map(cell => cell.getBoundingClientRect());
      return {
        display: getComputedStyle(table).display,
        fits: document.documentElement.scrollWidth <= window.innerWidth,
        aligned: header.length === 6 && row.length === 6 && header.every((cell, index) => Math.abs(cell.left - row[index].left) < 1),
      };
    });
    assert.deepEqual(layout, { display: 'table', fits: true, aligned: true }, `matrix layout at ${width}px`);
  }
});
