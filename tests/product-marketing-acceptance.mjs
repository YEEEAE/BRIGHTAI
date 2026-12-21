import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const products = [
  { slug: 'firewall', article: '.firewall-guide', demo: '#inspection' },
  { slug: 'risk-engine', article: '.risk-guide', demo: '#risk-sim' },
  { slug: 'human-gate', article: '.human-guide', demo: '#decision-workspace' },
  { slug: 'ledger', article: '.ledger-guide', demo: '#evidence-explorer' },
  { slug: 'secure-chat', article: '.chat-guide', demo: '#chat-lab' },
];

const socket = createServer().listen(0, '127.0.0.1');
await once(socket, 'listening');
const { port } = socket.address();
await new Promise(resolve => socket.close(resolve));

const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: { PATH: process.env.PATH, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), AIGAS_APP_ENABLED: 'true' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
const evidenceDir = process.env.PRODUCT_ACCEPTANCE_EVIDENCE;
const links = new Set();
let browser;

try {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (server.exitCode !== null) throw new Error('The local Node server exited');
    if (await fetch(`${origin}/products/`).then(response => response.ok).catch(() => false)) break;
    await delay(100);
    if (attempt === 39) throw new Error('The local Node server did not become ready');
  }
  if (evidenceDir) await mkdir(evidenceDir, { recursive: true });
  browser = await chromium.launch({ channel: process.env.PRODUCT_ACCEPTANCE_CHROME_CHANNEL || 'chrome' });

  for (const {slug, article, demo} of products) {
    const path = `/products/${slug}/`;
    const lab = `/app/lab/${slug}/`;
    const labResponse = await fetch(origin + lab, { redirect: 'manual' });
    assert.equal(labResponse.status, 302, lab);
    assert.equal(labResponse.headers.get('location'), `/auth/sign-in/?returnTo=${encodeURIComponent(lab)}`);
    assert.match(labResponse.headers.get('x-robots-tag') ?? '', /noindex/);

    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      const response = await page.goto(origin + path);
      assert.equal(response.status(), 200, path);
      assert.equal(await page.locator('h1').count(), 1, path);
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://brightai.live' + path);
      assert.doesNotMatch(await page.locator('meta[name="robots"]').getAttribute('content') ?? '', /noindex/);
      assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
      assert.ok(await page.locator(`main a[href="${lab}"]`).count(), lab);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, path);

      const words = await page.locator(`${article} > :is(h2,h3,p)`).evaluateAll(nodes =>
        nodes.map(el => el.innerText).join(' ').split(/\s+/).filter(word => /[\u0621-\u064a]/u.test(word)).length
      );
      assert.ok(words >= 5000, `${path}: ${words} Arabic words`);
      if (evidenceDir) await page.screenshot({ path: `${evidenceDir}/${slug}-${width}.png` });

      const story = page.locator('[data-product-story]');
      if (await story.count()) {
        assert.equal(await story.isVisible(), width > 760);
        if (width > 760) {
          const step = story.locator('[data-story-step]').last();
          await step.evaluate(el => el.scrollIntoView({ block: 'center' }));
          await story.locator('[data-story-panel]').last().waitFor({ state: 'visible' });
          assert.equal(await story.locator('.product-stage-panel').evaluate(el => getComputedStyle(el).position), 'sticky');
        }
      }

      const radios = page.locator(`${demo} input[type="radio"]`);
      if (await radios.count()) {
        const radio = radios.last();
        await radio.focus();
        await page.keyboard.press('Space');
        const value = await radio.inputValue();
        assert.ok(await radio.isChecked());
        if (slug === 'human-gate') {
          assert.equal(await page.locator('[data-human-state]').textContent(), await radio.getAttribute('data-message'));
        } else {
          const attribute = { firewall: 'data-inspection-panel', ledger: 'data-ledger-event', 'secure-chat': 'data-chat-scenario' }[slug];
          assert.ok(await page.locator(`[${attribute}="${value}"]`).isVisible());
        }
      } else {
        await page.locator(`${demo} input[value="impact"]`).check();
        assert.equal(await page.locator('[data-risk-residual]').textContent(), '١٢');
      }
      assert.deepEqual(errors, [], path);
      if (evidenceDir) {
        await page.locator(demo).evaluate(el => el.scrollIntoView({block:'start'}));
        await page.screenshot({ path: `${evidenceDir}/${slug}-workbench-${width}.png` });
      }
      for (const href of await page.locator('main a[href^="/"]').evaluateAll(anchors => anchors.map(a => a.getAttribute('href')))) {
        links.add(href);
      }
      console.log(`${slug} ${width}px: ${words} Arabic words, route, layout, links and interaction PASS`);
      await page.close();
    }
  }

  for (const href of links) {
    const url = new URL(href, origin);
    if (url.pathname.startsWith('/app/lab/')) continue;
    const response = await fetch(url, { redirect: 'follow' });
    assert.equal(response.status, 200, href);
  }
  console.log(`${links.size} internal hrefs collected, public destinations checked, and all five lab gates verified.`);
} finally {
  await browser?.close();
  server.kill();
}
