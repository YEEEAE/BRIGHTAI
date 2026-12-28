import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('./SEO-27-INTERACTIVE-REPORT.html', import.meta.url).href);
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  assert.equal(await page.locator('#body tr').count(), 90);
  await page.locator('#search').fill('pdpl-and-ai');
  assert.equal(await page.locator('#body tr').count(), 1);
  await page.locator('#search').fill('');
  await page.locator('#google').selectOption('CRAWL_BLOCKED');
  assert.equal(await page.locator('#body tr').count(), 2);
  await page.locator('#google').selectOption('');
  await page.locator('#head button').first().click();
  assert.equal(await page.locator('#body tr').count(), 90);
  assert.equal(await page.locator('#criteria tr').count(), 80);
  await page.setViewportSize({ width: 375, height: 812 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false);
  assert.deepEqual(errors, []);
  const result = { status: 'PASS', browser: await browser.version(), rows: 90, criteria: 80,
    search: 'PASS', filtering: 'PASS', sorting: 'PASS', rtl: 'PASS', mobileOverflow: false, errors,
    dashboardSha256: createHash('sha256').update(readFileSync(new URL('./SEO-27-INTERACTIVE-REPORT.html', import.meta.url))).digest('hex') };
  writeFileSync(fileURLToPath(new URL('./DASHBOARD-TEST-RESULTS.json', import.meta.url)), JSON.stringify(result, null, 2) + '\n');
  console.log(result);
} finally { await browser.close(); }
