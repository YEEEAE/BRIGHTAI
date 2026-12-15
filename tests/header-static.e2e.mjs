// Run after npm run build. Only the built static site is served, with no auth backend.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { once } from 'node:events';
import { chromium } from 'playwright';

const root = resolve('dist/client');
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const file = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
  const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
  if (path.startsWith('/auth/') || !file.startsWith(root + sep)) return response.writeHead(404).end();
  try {
    const bytes = await readFile(file);
    response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream' }).end(bytes);
  } catch { response.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  for (const width of [375, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    page.setDefaultTimeout(5000);
    await page.goto(origin);
    const cta = page.locator('[data-google-cta]');
    await cta.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.equal(page.url(), origin + '/');
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal((await page.request.get(origin + '/contact/')).status(), 200);
    await dialog.getByRole('button',{name:'إعادة المحاولة'}).click();
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state:'hidden' });
    assert.ok(await cta.evaluate(el => el === document.activeElement));
    console.log(width, 'PASS static 404 handled, retry, contact, escape, focus');
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}
