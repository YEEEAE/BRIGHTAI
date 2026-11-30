import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:4329';
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '4329' }, stdio: 'ignore',
});
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(origin + '/demo/governance/')).ok) break; } catch {}
    assert(attempt < 50 && server.exitCode === null, 'Local built server must start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext();
  const page = await context.newPage();
  const requests = [];
  page.on('request', request => requests.push(request));
  const visit = async fragment => {
    const response = await page.goto(origin + '/demo/governance/' + fragment) ?? await page.reload();
    assert.equal(response?.status(), 200);
    await page.locator(fragment).waitFor();
  };
  const nav = key => page.locator(`nav a[href="#${key}"]`);
  const submit = action => page.locator(`form[data-action="${action}"] button`).click();

  await visit('#firewall');
  assert.equal(await page.locator('#metric-assets').innerText(), '1');
  assert.equal(await page.locator('#metric-events').innerText(), '0');
  await submit('check');
  assert.match(await page.locator('#firewall-result').innerText(), /مسموح/);
  assert.equal(await page.locator('#metric-events').innerText(), '1');
  await visit('#risk-engine');
  assert.equal(await page.locator('#metric-events').innerText(), '0');
  await submit('assess');
  assert.match(await page.locator('#risk-result').innerText(), /منخفض/);
  assert.equal(await page.locator('#metric-events').innerText(), '1');
  assert.equal(await page.locator('#metric-risks').innerText(), '1');
  await visit('#human-gate');
  await submit('review');
  assert.match(await page.locator('#review-result').innerText(), /معتمد/);
  await visit('#ledger');
  assert(await page.locator('#governance-evidence-empty').isVisible());
  await submit('record');
  assert.equal(await page.locator('#governance-evidence li').count(), 1);
  assert(await page.locator('#governance-evidence-empty').isHidden());
  await page.locator('#governance-verify').click();
  await page.waitForFunction(() => document.getElementById('governance-status')?.textContent?.includes('متسقة وغير موقّعة'));

  await nav('inventory').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.closest('section')?.id === 'inventory');
  await page.locator('#asset-template').selectOption('intake');
  await submit('add');
  assert.match(await page.locator('#governance-detail').innerText(), /مصنّف الطلبات/);
  await nav('policies').click();
  await page.locator('#policy-pack').selectOption('supervision');
  await submit('policy');
  await nav('firewall').click();
  await submit('check');
  assert.match(await page.locator('#firewall-result').innerText(), /يتطلب مراجعة/);
  await nav('human-gate').click();
  await page.locator('#review-source').selectOption('4');
  await submit('review');
  await nav('firewall').click();
  assert.match(await page.locator('#firewall-result').innerText(), /معتمد افتراضيًا/);
  await nav('ledger').click();
  assert.equal(await page.locator('#governance-evidence li').count(), 4);
  assert.match(await page.locator('#governance-evidence li').last().innerText(), /مرجع #4/);
  await nav('overview').click();
  assert.equal(await page.locator('#metric-assets').innerText(), '2');
  assert.equal(await page.locator('#metric-events').innerText(), '5');
  assert.equal(await page.locator('#metric-risks').innerText(), '0');
  assert.equal(await page.locator('#metric-pending').innerText(), '0');

  const other = await context.newPage();
  await other.goto(origin + '/demo/governance/#ledger');
  await other.locator('#ledger').waitFor();
  assert.equal(await other.locator('#governance-asset option').count(), 1);
  assert.equal(await other.locator('#governance-evidence li').count(), 0);
  await other.close();

  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => ({
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      overflow: [...document.querySelectorAll('body *')].map(element => {
        const rect = element.getBoundingClientRect();
        return { tag: element.tagName, id: element.id, className: String(element.className), left: Math.round(rect.left), right: Math.round(rect.right) };
      }).filter(element => element.right > innerWidth + 1 || element.left < -1).slice(0, 12),
    }));
    assert(layout.scrollWidth <= layout.width, `Horizontal overflow at ${width}px: ${JSON.stringify(layout)}`);
    const results = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(results.violations.map(item => item.id), []);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'Audit/magicpath-p10-2026-11-26/candidate-overview-1440x900.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'Audit/magicpath-p10-2026-11-26/candidate-overview-390x844.png' });
  assert(await page.locator('#governance-export').isDisabled());
  await page.locator('#governance-consent').check();
  const saved = page.waitForEvent('download');
  await page.locator('#governance-export').click();
  assert.equal((await saved).suggestedFilename(), 'brightai-governance-demo.json');
  // Five fixtures, each on a fresh session: deterministic text rules must
  // produce the same five actions as the pinned reference.
  const expectations = [
    ['allow', /ALLOW/], ['warn', /WARN/], ['redact', /REDACT/], ['escalate', /ESCALATE/], ['block', /BLOCK/],
  ];
  for (const [sample, expected] of expectations) {
    await visit('#firewall');
    await page.locator('#firewall-sample').selectOption(sample);
    await submit('check');
    assert.match(await page.locator('#firewall-result').innerText(), expected);
  }

  // Rejection must never surface an APPROVED badge (reference defect).
  await visit('#human-gate');
  await page.locator('#review-decision').selectOption('REJECTED');
  await submit('review');
  const rejected = await page.locator('#review-result').innerText();
  assert.match(rejected, /REJECTED/);
  assert.doesNotMatch(rejected, /APPROVED/);

  // Developer Workbench is a real route and every example names a registered path.
  const workbench = await page.goto(origin + '/demo/developer-workbench/');
  assert.equal(workbench?.status(), 200);
  assert.match(await page.locator('.dw-lead').innerText(), /routes\.mjs/);
  assert.match(await page.locator('.dw-code').innerText(), /\/app\/api\/firewall\/evaluate/);
  assert.equal(await page.locator('.dw-table tbody tr').count(), 12);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
    assert(layout.scrollWidth <= layout.width, `Workbench overflow at ${width}px: ${JSON.stringify(layout)}`);
    const results = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(results.violations.map(item => item.id), []);
  }

  // Reference modal opened and closed without submission; keyboard Escape must
  // do the same and return focus to the opener.
  await page.setViewportSize({ width: 1440, height: 952 });
  await page.goto(origin + '/demo/governance/#overview');
  await page.locator('#overview').waitFor();
  await page.locator('#enterprise-dialog-open').click();
  assert(await page.locator('#enterprise-request-dialog').evaluate(dialog => dialog.open));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#enterprise-request-dialog').evaluate(dialog => dialog.open), false);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'enterprise-dialog-open');

  await page.locator('#governance-clear').click();
  assert(await page.locator('#governance-lab').isHidden());
  assert.equal(await page.locator('#governance-evidence li').count(), 0);
  for (const metric of ['#metric-assets', '#metric-events', '#metric-risks', '#metric-pending']) {
    assert.equal(await page.locator(metric).innerText(), '0', `reset must zero ${metric}`);
  }
  assert(await page.locator('#governance-evidence-empty').isHidden());
  await page.clock.install();
  await page.locator('#governance-start').click();
  await page.clock.fastForward(30 * 60 * 1000);
  assert(await page.locator('#governance-lab').isHidden());
  assert.match(await page.getByRole('status').innerText(), /انتهت مدة الجلسة/);
  assert.deepEqual(requests.filter(r => !r.url().startsWith(origin + '/')).map(r => r.url()), []);
  assert.deepEqual(requests.filter(r => !['GET', 'HEAD'].includes(r.method())).map(r => `${r.method()} ${r.url()}`), []);
  console.log('PASS: four direct products, integration, isolation, consent, reset, expiry, no external or mutating network operations, keyboard, five firewall fixtures, workbench route, modal, 320/768/1440 and axe');
} finally {
  await browser?.close();
  server.kill();
}
