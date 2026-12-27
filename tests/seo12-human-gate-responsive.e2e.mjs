import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const socket = createServer().listen(0, '127.0.0.1');
await once(socket, 'listening');
const { port } = socket.address();
await new Promise(resolve => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), AIGAS_APP_ENABLED: 'true' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
let browser;
try {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (server.exitCode !== null) throw new Error('Local production server exited');
    if (await fetch(origin + '/products/human-gate/').then(r => r.ok).catch(() => false)) break;
    await delay(100);
    if (attempt === 49) throw new Error('Local server did not become ready');
  }
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  const response = await page.goto(origin + '/products/human-gate/');
  assert.equal(response.status(), 200);
  assert.equal(await page.locator('h1').count(), 1);
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  const evidence = process.env.SEO12_RESPONSIVE_EVIDENCE;
  if (evidence) await mkdir(evidence, { recursive: true });
  const widths = [320, 390, 768, 1024, 1440, 1920];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const metrics = await page.evaluate(() => ({
      viewport: innerWidth,
      document: document.documentElement.scrollWidth,
      authority: Boolean(document.querySelector('#decision-authority')),
      hidden: document.querySelector('#decision-authority')?.checkVisibility(),
      anchors: [...document.querySelectorAll('#decision-authority a')].map(a => a.getAttribute('href')),
      title: document.title,
    }));
    assert.ok(metrics.document <= width + 1, `horizontal overflow at ${width}px: ${metrics.document}`);
    assert.equal(metrics.authority, true);
    assert.equal(metrics.hidden, true);
    assert.ok(metrics.anchors.includes('/resources/human-review-checklist.md'));
    if (evidence) {
      await page.screenshot({ path: `${evidence}/human-gate-${width}-full.png`, fullPage: true, animations: 'disabled' });
      await page.screenshot({ path: `${evidence}/human-gate-${width}-viewport.png`, fullPage: false, animations: 'disabled' });
    }
    console.log(`human-gate ${width}px: no horizontal overflow; authority section visible; checklist link present`);
  }
  await page.locator('#decision-workspace input[type=radio]').first().check();
  assert.match(await page.locator('[data-human-state]').innerText(), /يُستأنف الطلب/);
  assert.deepEqual(pageErrors, []);
  console.log('decision demo interaction and browser console errors: PASS');
} finally {
  await browser?.close();
  server.kill('SIGTERM');
  await new Promise(resolve => server.once('exit', resolve));
}
