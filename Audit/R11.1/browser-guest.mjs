// Supplementary browser check (outside the 49-case matrix).
//
// The matrix cases that need an authorised account are reported as BLOCKED.
// This script covers what a guest journey can still prove on a real engine, at
// the two viewports the round names: the homepage → lab entry → a product entry
// → the approved sign-in entry with its returnTo → back → refresh. It records
// console errors, failed requests and horizontal overflow instead of asserting
// them away.
//
//   node Audit/R11.1/browser-guest.mjs local|candidate|production
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const bases = {
  local: 'http://127.0.0.1:4385',
  candidate: 'https://brightai-r51-audit.onrender.com',
  production: 'https://brightai.live',
};
const target = process.argv[2] ?? 'candidate';
const base = bases[target] ?? target;
const viewports = [
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'desktop-1440', width: 1440, height: 900 },
];

const results = [];
const browser = await chromium.launch();
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport, locale: 'ar-SA', isMobile: viewport.width < 500 });
    const page = await context.newPage();
    const consoleErrors = [];
    const failedRequests = [];
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200)); });
    page.on('requestfailed', request => {
      const reason = request.failure()?.errorText ?? 'unknown';
      // A navigation cancels in-flight media and polling requests; that is an
      // abort, not a broken target. Only a real failure is counted below.
      if (reason.includes('ERR_ABORTED')) return;
      failedRequests.push(`${request.method()} ${new URL(request.url()).pathname} (${reason})`);
    });

    const step = async (name, run) => {
      const before = { errors: consoleErrors.length, failed: failedRequests.length };
      try {
        const value = await run();
        results.push({ viewport: viewport.name, step: name, status: 'pass', value,
          consoleDelta: consoleErrors.length - before.errors,
          requestDelta: failedRequests.slice(before.failed) });
      } catch (error) {
        results.push({ viewport: viewport.name, step: name, status: 'fail', value: String(error.message).slice(0, 200),
          consoleDelta: consoleErrors.length - before.errors, requestDelta: failedRequests.slice(before.failed) });
      }
    };

    const overflow = async () => page.evaluate(() =>
      Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth));
    const heading = async () => (await page.locator('h1').first().innerText()).trim().slice(0, 80);

    await step('homepage opens', async () => {
      const response = await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      return `${response.status()} overflow=${await overflow()}`;
    });
    await step('homepage leads to the lab entry', async () => {
      await page.locator('a[href="/app/lab/"]').first().click();
      await page.waitForURL('**/app/lab/', { timeout: 20000 });
      const response = await page.waitForLoadState('domcontentloaded').then(() => null);
      return `${new URL(page.url()).pathname} h1="${await heading()}" overflow=${await overflow()}`;
    });
    await step('lab entry leads to a product entry', async () => {
      await page.locator('a[href="/app/lab/firewall/"]').first().click();
      await page.waitForURL('**/app/lab/firewall/', { timeout: 20000 });
      await page.waitForLoadState('domcontentloaded');
      return `${new URL(page.url()).pathname} h1="${await heading()}" overflow=${await overflow()}`;
    });
    await step('product entry offers the approved sign-in with returnTo', async () => {
      const link = page.locator('a[href*="mode=sign-in"]').first();
      await link.waitFor({ timeout: 20000 });
      const href = await link.getAttribute('href');
      if (!href || !href.includes(encodeURIComponent('/app/lab/firewall/'))) throw new Error(`returnTo missing in ${href}`);
      await link.click();
      await page.waitForURL('**/auth/sign-up/**', { timeout: 20000 });
      await page.waitForLoadState('domcontentloaded');
      return `${new URL(page.url()).pathname}${new URL(page.url()).search.slice(0, 60)}`;
    });
    await step('browser back returns to the product entry', async () => {
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.waitForURL('**/app/lab/firewall/', { timeout: 20000 });
      return `${new URL(page.url()).pathname} h1="${await heading()}"`;
    });
    await step('refresh keeps the public entry and its canonical', async () => {
      const response = await page.reload({ waitUntil: 'domcontentloaded' });
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      if (response.status() !== 200) throw new Error(`status ${response.status()}`);
      if (canonical !== 'https://brightai.live/app/lab/firewall/') throw new Error(`canonical ${canonical}`);
      return `200 canonical=${canonical} overflow=${await overflow()}`;
    });
    await step('nothing spills horizontally', async () => {
      const value = await overflow();
      if (value > 1) throw new Error(`horizontal overflow ${value}px`);
      return `${value}px`;
    });

    results.push({ viewport: viewport.name, step: 'console', status: consoleErrors.length ? 'fail' : 'pass',
      value: consoleErrors.slice(0, 4), consoleDelta: 0, requestDelta: [] });
    results.push({ viewport: viewport.name, step: 'failed requests', status: failedRequests.length ? 'fail' : 'pass',
      value: failedRequests.slice(0, 4), consoleDelta: 0, requestDelta: [] });
    await context.close();
  }
} finally {
  await browser.close();
}

const summary = {
  target,
  base,
  generatedAt: new Date().toISOString(),
  steps: results.length,
  passed: results.filter(row => row.status === 'pass').length,
  failed: results.filter(row => row.status === 'fail').length,
  results,
};
writeFileSync(new URL(`./browser-guest-${target}.json`, import.meta.url), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, results: summary.results.filter(row => row.status === 'fail') }, null, 2));
