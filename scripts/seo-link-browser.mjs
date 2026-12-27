import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { publicPages } from '../src/server/seo/indexability.mjs';

const [origin, output, mode, reportPath] = process.argv.slice(2);
assert(origin && output && ['baseline', 'current', 'report'].includes(mode),
  'Usage: seo-link-browser.mjs LOOPBACK_ORIGIN OUTPUT baseline|current|report [reportPath]');
assert.equal(new URL(origin).hostname, '127.0.0.1');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const changed = publicPages.filter(({ path }) => [
  '/contact/', '/data-handling/', '/docs/', '/privacy/', '/trust/',
  '/', '/pricing/', '/resources/', '/knowledge/ai-hallucinations-controls/',
  '/docs/topics/ai-governance/', '/docs/topics/ai-data-security/', '/docs/topics/ai-risk/',
].includes(path) || /^\/(?:solutions|resources|pillars)\/.+\/$/u.test(path)).map(page => page.path);

async function visibleLinks(page) {
  return page.locator('a[href], area[href]').evaluateAll(links => links.map(link => {
    const style = getComputedStyle(link);
    const visible = link.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) &&
      style.display !== 'none' && link.getClientRects().length > 0;
    return {
      href: link.getAttribute('href'), visible,
      main: Boolean(link.closest('main')),
      region: link.closest('main') ? 'main' : link.closest('header') ? 'header' : link.closest('footer') ? 'footer' : 'other',
    };
  }));
}

const results = [];
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 960 }, reducedMotion: 'reduce' });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return ['127.0.0.1', ''].includes(url.hostname) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    if (mode === 'report') {
      await page.goto(new URL('file://' + resolve(reportPath)).href);
      await page.locator('#search').fill('/products/firewall/');
      await page.locator('#view').selectOption('contextual');
      await page.locator('#product').selectOption('firewall');
      await page.locator('#scope').selectOption('options');
      await page.locator('#priority').selectOption('HIGH');
      const snapshot = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > innerWidth,
        direction: document.documentElement.dir,
        rows: document.querySelectorAll('#rows tr').length,
      }));
      assert(!snapshot.overflow && snapshot.direction === 'rtl');
      await page.locator('#scope').selectOption('links');
      assert((await page.locator('#rows tr').count()) > 0);
      await page.screenshot({ path: resolve(output, `report-${width}.png`) });
      results.push({ width, ...snapshot, status: 'PASS' });
      await context.close();
      continue;
    }
    for (const { path } of publicPages) {
      const errors = [];
      const onError = error => errors.push(error.message);
      page.on('pageerror', onError);
      const response = await page.goto(new URL(path, origin).href);
      assert.equal(response.status(), 200, path);
      const initial = await visibleLinks(page);
      const stages = { initial };
      const menu = page.locator('[data-primary-navigation] summary').first();
      if (await menu.isVisible() && await menu.getAttribute('aria-expanded') === 'false') {
        await menu.click();
        await page.waitForFunction(() => document.querySelector('[data-primary-navigation]')?.open);
        stages.menu = await visibleLinks(page);
        await menu.press('Escape');
      }
      const disclosures = page.locator('main details > summary:visible');
      const opened = [];
      for (const summary of await disclosures.all()) {
        if (await summary.evaluate(node => node.parentElement.open)) continue;
        await summary.click();
        opened.push(summary);
      }
      if (opened.length) {
        stages.disclosures = await visibleLinks(page);
        for (const summary of opened.reverse()) await summary.click();
      }
      const layout = await page.evaluate(() => ({
        direction: document.documentElement.dir,
        overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        domContentLoadedMs: performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd,
      }));
      const row = { path, width, layout, errors, stages };
      if (mode === 'current' && changed.includes(path)) {
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        row.accessibility = axe.violations.map(({ id, impact, nodes }) => ({ id, impact, nodes: nodes.map(node => node.target) }));
        const screenshot = `${path === '/' ? 'home' : path.slice(1, -1).replaceAll('/', '--')}-${width}.png`;
        await page.screenshot({ path: resolve(output, screenshot) });
        row.screenshot = screenshot;
        if (path === '/knowledge/ai-hallucinations-controls/') {
          for (const target of ['/products/secure-chat/', '/governance-lab/chat-response-review/']) {
            const link = page.locator(`main p a[href="${target}"]`).first();
            await link.click();
            assert.equal(new URL(page.url()).pathname, target);
            await page.goBack();
          }
          row.newLinksClicked = 2;
        }
      }
      page.off('pageerror', onError);
      results.push(row);
      console.log(mode, width, path, layout.overflow, errors.length);
    }
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(resolve(output, `${mode}.json`), JSON.stringify({
    browser: browser.version(), capturedAt: new Date().toISOString(), results,
  }) + '\n');
}
