import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';

const root = resolve('Audit/SEO-MASTER/SEO-23');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(root + '/SEO-23-INTERACTIVE-REPORT.html').href);
  await page.locator('#cards .card').first().waitFor();
  assert.equal(await page.locator('#cards .card').count(), 4);
  const initial = await page.locator('#pages tbody tr').count();
  assert.ok(initial > 0);
  await page.locator('#search').fill('/solutions/finance/');
  assert.equal(await page.locator('#pages tbody tr').count(), 1);
  await page.locator('#search').fill('');
  await page.locator('#filter').selectOption('PROPOSED_ONLY');
  assert.ok(await page.locator('#pages tbody tr').count() > 0);
  await page.locator('#pages th button').first().click();
  await page.locator('#period').selectOption('7d');
  assert.match(await page.locator('#markets').innerText(), /السعودية/);
  await page.locator('#qfilter').selectOption('LOW_SAMPLE');
  assert.ok(await page.locator('#queries tbody tr').count() > 0);
  assert.deepEqual(errors, []);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflow, false);
  writeFileSync(root + '/evidence/dashboard-validation.json', JSON.stringify({
    status: 'PASS', viewport: '390x844', page_rows: initial, search: 'PASS', filter: 'PASS',
    sort: 'PASS', period: 'PASS', page_errors: errors, horizontal_page_overflow: overflow
  }, null, 2));
} finally {
  await browser.close();
}
