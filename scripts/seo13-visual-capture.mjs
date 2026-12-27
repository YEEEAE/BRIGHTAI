// SEO-13 — responsive + visual evidence capture for public product pages.
//
// Usage: node scripts/seo13-visual-capture.mjs OUT_DIR [PATH ...]
// Captures full-page and viewport screenshots at 320/390/768/1024/1440/1920,
// records overflow/layout/content metrics from the real DOM, and exercises the
// Ledger evidence explorer. No external request is allowed to leave Chromium.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const [outDir, ...requested] = process.argv.slice(2);
if (!outDir) throw new Error('Usage: node scripts/seo13-visual-capture.mjs OUT_DIR [PATH ...]');
const paths = requested.length ? requested : [
  '/products/firewall/', '/products/risk-engine/', '/products/human-gate/',
  '/products/ledger/', '/products/secure-chat/',
];
const widths = [320, 390, 768, 1024, 1440, 1920];
const socket = createServer().listen(0, '127.0.0.1');
await once(socket, 'listening');
const { port } = socket.address();
await new Promise(resolve => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), AIGAS_APP_ENABLED: 'true' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
const result = { capturedAt: new Date().toISOString(), origin, viewports: widths, pages: [] };
let browser;
try {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error('Local production server exited');
    if (await fetch(origin + paths[0]).then(r => r.ok).catch(() => false)) break;
    await delay(100);
    if (attempt === 59) throw new Error('Local server did not become ready');
  }
  await mkdir(outDir, { recursive: true });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const path of paths) {
    const slug = path.split('/').filter(Boolean).at(-1);
    const page = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    const response = await page.goto(origin + path, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const record = { path, slug, status: response.status(), pageErrors, widths: [] };
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const metrics = await page.evaluate(() => {
        const visible = element => element.checkVisibility?.() ?? true;
        const main = document.querySelector('main');
        const sections = main ? [...main.querySelectorAll('section')].filter(visible).length : 0;
        const text = (main?.innerText ?? '').replace(/\s+/g, ' ').trim();
        const words = text ? text.split(' ').filter(Boolean).length : 0;
        return {
          viewport: innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          overflow: document.documentElement.scrollWidth - innerWidth,
          pageHeight: document.documentElement.scrollHeight,
          direction: document.documentElement.getAttribute('dir'),
          h1: [...document.querySelectorAll('h1')].map(node => node.innerText.trim()),
          sections,
          mainWords: words,
          canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
          robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? null,
          jsonLdCount: document.querySelectorAll('script[type="application/ld+json"]').length,
        };
      });
      await page.screenshot({ path: join(outDir, `${slug}-${width}-full.png`), fullPage: true, animations: 'disabled' });
      await page.screenshot({ path: join(outDir, `${slug}-${width}-viewport.png`), fullPage: false, animations: 'disabled' });
      record.widths.push({ width, ...metrics });
    }
    if (slug === 'ledger') {
      const explorer = page.locator('[data-ledger-explorer]');
      record.explorer = { present: await explorer.count() > 0 };
      if (record.explorer.present) {
        const radios = explorer.locator('input[name="ledger-event"]');
        record.explorer.events = await radios.count();
        await radios.last().check();
        record.explorer.lastVisible = await explorer.locator('[data-ledger-event]').last().isVisible();
        record.explorer.lastDecision = await explorer.locator('[data-ledger-event]').last().locator('pre code').innerText().catch(() => '');
        await radios.first().check();
        record.explorer.firstVisible = await explorer.locator('[data-ledger-event]').first().isVisible();
      }
    }
    await page.close();
    result.pages.push(record);
    console.log(JSON.stringify({ path, widths: record.widths.length, maxOverflow: Math.max(...record.widths.map(w => w.overflow)), explorer: record.explorer ?? null, pageErrors }));
  }
  await writeFile(join(outDir, 'capture.json'), JSON.stringify(result, null, 2) + '\n');
} finally {
  await browser?.close();
  server.kill('SIGTERM');
  await new Promise(resolve => server.once('exit', resolve));
}
