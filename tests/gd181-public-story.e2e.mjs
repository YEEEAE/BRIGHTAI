import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { governanceScenarios } from '../src/data/governance-scenarios.mjs';

const origin = new URL(process.env.BASE_URL);
assert.ok(['127.0.0.1', 'localhost'].includes(origin.hostname), 'Use a local build');
const evidence = process.env.GD181_EVIDENCE_DIR;
if (evidence) await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const widths = [320, 360, 375, 390, 768, 1024, 1440, 1920];
const measurements = {};
let checks = 0;
try {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  const privateRequests = [];
  const errors = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/app/api/')) privateRequests.push(request.method());
  });
  page.on('pageerror', error => errors.push(error.message));

  for (const scenario of governanceScenarios) {
    const path = scenario.product === 'kernel' ? '/kernel/' : `/products/${scenario.product}/`;
    await page.goto(new URL(path, origin).href);
    const story = page.locator(`[data-governance-scenario="${scenario.id}"]`);
    await story.locator('summary').focus();
    await page.keyboard.press('Enter');
    const start = story.locator('[data-story-start]');
    await start.focus();
    await page.keyboard.press('Enter');
    const next = story.locator('[data-story-next]');
    const status = story.locator('[data-story-status]');
    assert.match(await status.innerText(), /1 من 4/);
    if (scenario.id === 'sensitive-data') {
      await story.getByRole('radio', { name: 'بيانات شخصية اصطناعية' }).check();
      await next.click();
      assert.equal(await story.locator('[data-story-branch=pii]').isVisible(), true);
      await story.locator('[data-story-back]').click();
    }
    await next.click();
    await next.click();
    assert.match(await status.innerText(), /3 من 4/);
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        assert.equal(await story.evaluate(el => el.scrollWidth <= el.clientWidth + 1),
          true, `${scenario.id} ${width} ${colorScheme}`);
        checks++;
        if (evidence && scenario.id === 'sensitive-data' && [390, 768, 1440].includes(width)) {
          await story.screenshot({ path: join(evidence, `public-firewall-${width}-${colorScheme}.png`) });
        }
      }
    }
    const audit = await new AxeBuilder({ page }).include('[data-governance-stories]').analyze();
    assert.deepEqual(audit.violations.map(({ id }) => id), []);
    await next.click();
    assert.match(await status.innerText(), /4 من 4/);
    await story.locator('[data-story-reset]').click();
    assert.match(await status.innerText(), /1 من 4/);
    measurements[scenario.id] = await story.evaluate(async element => {
      const operations = [
        ['progression', '[data-story-next]'],
        ['evidenceStep', '[data-story-next]'],
        ['completion', '[data-story-next]'],
        ['reset', '[data-story-reset]'],
        ['exit', '[data-story-exit]'],
        ['opening', 'summary'],
        ['start', '[data-story-start]'],
      ];
      const values = Object.fromEntries(operations.map(([operation]) => [operation, []]));
      if (element.querySelector('input[type=radio]')) values.exampleSwitch = [];
      for (let index = 0; index < 5; index++) {
        const examples = element.querySelectorAll('input[type=radio]');
        if (examples.length) {
          const start = performance.now();
          examples[(index + 1) % examples.length].click();
          await new Promise(resolve => requestAnimationFrame(resolve));
          values.exampleSwitch.push(performance.now() - start);
        }
        for (const [operation, selector] of operations) {
          const start = performance.now();
          element.querySelector(selector).click();
          await new Promise(resolve => requestAnimationFrame(resolve));
          values[operation].push(performance.now() - start);
        }
      }
      return Object.fromEntries(Object.entries(values).map(([key, samples]) => {
        const sorted = [...samples].sort((a, b) => a - b);
        return [key, { samples, min: sorted[0], median: sorted[2], max: sorted[4] }];
      }));
    });
    await story.locator('[data-story-exit]').click();
    assert.equal(await story.getAttribute('open'), null);
    assert.equal(await story.locator('summary').evaluate(el => document.activeElement === el), true);
  }

  const ledger = page.locator('[data-governance-scenario="event-investigation"]');
  await page.goto(new URL('/products/ledger/', origin).href);
  await ledger.locator('summary').click();
  await page.locator('[data-governance-scenario="decision-trace"] summary').click();
  await ledger.locator('summary').evaluate(el => el.focus());
  assert.equal(await ledger.getAttribute('open'), null);
  assert.deepEqual(privateRequests, []);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ scenarios: governanceScenarios.length, responsiveChecks: checks, privateRequests: 0, axeViolations: 0 }));
  if (process.env.GD181_PERFORMANCE_FILE) {
    await writeFile(process.env.GD181_PERFORMANCE_FILE, JSON.stringify({
      environment: 'Local Chromium, reduced motion, 1920px viewport, dark scheme',
      unit: 'milliseconds through next animation frame',
      measurements,
    }, null, 2) + '\n');
  }
} finally {
  await browser.close();
}
