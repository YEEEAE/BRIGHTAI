import { startLabAuthFixture } from './helpers/lab-auth.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { contractCatalog } from '../src/server/api/contract-catalog.mjs';

const origin = 'http://127.0.0.1:4329';
const labAuth = await startLabAuthFixture();
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '4329', ...labAuth.env }, stdio: 'ignore',
});
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(origin + '/healthz/')).ok) break; } catch {}
    assert(attempt < 50 && server.exitCode === null, 'Local built server must start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const openApiResponse = await fetch(origin + '/docs/openapi.json');
  assert.equal(openApiResponse.status, 200);
  assert.equal((await openApiResponse.json()).openapi, '3.1.0');
  browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext();
  await labAuth.signIn(context, origin);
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
  assert.match(await page.locator('#step-firewall-status').innerText(), /ALLOW/);
  assert(await page.locator('#step-firewall').evaluate(step => step.classList.contains('done')));
  assert.equal(await page.locator('#overview-events li').count(), 1);
  assert.equal(await page.locator('#overview-output-title-copy').innerText(), 'ملخص أحدث تشغيل');
  await visit('#risk-engine');
  assert.equal(await page.locator('#metric-events').innerText(), '0');
  await submit('assess');
  assert.match(await page.locator('#risk-result').innerText(), /منخفض/);
  assert.equal(await page.locator('#metric-events').innerText(), '1');
  assert.equal(await page.locator('#metric-risks').innerText(), '1/9');
  assert.match(await page.locator('#step-risk-status').innerText(), /1\/9/);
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

  // Tamper simulation must be detected on a copy and must not alter the saved
  // session; the following clean verification still succeeds.
  await page.locator('#governance-tamper').check();
  await page.locator('#governance-verify').click();
  await page.waitForFunction(() => document.getElementById('governance-status')?.textContent?.includes('كُشف العبث'));
  assert.equal(await page.locator('#governance-tamper').isChecked(), false);
  assert.equal(await page.locator('#governance-evidence li').count(), 1);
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
  assert.equal(await page.locator('#metric-risks').innerText(), '0/9');
  assert.equal(await page.locator('#metric-pending').innerText(), '0');
  assert.equal(await page.locator('#overview-events li').count(), 4);
  assert.equal(await page.locator('#overview-output-title-copy').innerText(), 'ملخص أحدث تشغيل');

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
  if (process.env.BRIGHTAI_R62_CAPTURE_DIR) {
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({ path: `${process.env.BRIGHTAI_R62_CAPTURE_DIR}/governance-${width}.png` });
    }
  }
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

  // Developer Workbench is a real route generated from the registry. Copy,
  // tabs, filters and the local simulation must work without a network request.
  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { window.__copied.push(text); } },
    });
  });
  const workbench = await page.goto(origin + '/demo/developer-workbench/');
  assert.equal(workbench?.status(), 200);
  assert.match(await page.locator('.dw-lead').innerText(), /عقود API/);
  await page.locator('.dw-contract summary').press('Space');
  assert.match(await page.locator('.dw-contract .dw-caption').first().innerText(), /routes\.mjs/);
  await page.locator('.dw-contract summary').press('Space');
  await page.locator('.dw-skip').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'dw-search');
  const families = page.locator('.dw-jump');
  assert.equal(await families.evaluate(details => details.open), false);
  await families.locator('summary').press('Space');
  await families.locator('nav a').first().waitFor();
  await families.locator('summary').press('Space');
  assert.equal(await page.locator('.dw-op').count(), contractCatalog.counts.operations);
  const firewallCard = page.locator('#op-post-app-api-firewall-evaluate');
  await firewallCard.scrollIntoViewIfNeeded();
  assert.match(await firewallCard.locator('.dw-op-path').innerText(), /\/app\/api\/firewall\/evaluate/);
  await firewallCard.locator('[data-copy]').click();
  assert.match((await page.evaluate(() => window.__copied.at(-1))) ?? '', /curl -X POST/);
  assert.match((await page.evaluate(() => window.__copied.at(-1))) ?? '', /Bearer <workspace-session>/);
  await firewallCard.locator('[role="tab"][data-tab="node"]').click();
  assert(await firewallCard.locator('[data-panel="node"]').isVisible());
  assert(await firewallCard.locator('[data-panel="curl"]').isHidden());
  await firewallCard.locator('[data-copy]').click();
  assert.match((await page.evaluate(() => window.__copied.at(-1))) ?? '', /await fetch\(/);
  await firewallCard.locator('[data-simulate]').click();
  assert(await firewallCard.locator('.dw-sim').isVisible());
  assert.match(await firewallCard.locator('.dw-sim').innerText(), /محاكاة اصطناعية/);

  await page.locator('#dw-search').fill('secure-chat');
  const visiblePaths = await page.locator('.dw-op:visible .dw-op-path').allInnerTexts();
  assert(visiblePaths.length > 0);
  assert(visiblePaths.some(path => path.includes('/app/api/secure-chat/')));
  assert(visiblePaths.length < contractCatalog.counts.operations, 'search must narrow the list');
  const searchIndex = await page.locator('.dw-op:visible').evaluateAll(cards => cards.map(card => card.dataset.search));
  assert(searchIndex.every(value => value.includes('secure-chat')), 'each visible operation must match the query');
  await page.locator('#dw-reset').click();
  assert.equal(await page.locator('.dw-op:visible').count(), contractCatalog.counts.operations);

  const contract = await page.goto(origin + '/docs/api-contract/');
  assert.equal(contract?.status(), 200);
  assert.equal(await page.locator('.ac-table tbody tr').count(), contractCatalog.counts.operations);
  assert.equal(await page.locator('a[href^="/demo/developer-workbench/#"]').count(), contractCatalog.counts.operations);

  await page.goto(origin + '/demo/developer-workbench/');
  for (const width of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
    assert(layout.scrollWidth <= layout.width, `Workbench overflow at ${width}px: ${JSON.stringify(layout)}`);
    if (process.env.BRIGHTAI_R62_CAPTURE_DIR && [390, 768, 1440].includes(width)) {
      await page.screenshot({ path: `${process.env.BRIGHTAI_R62_CAPTURE_DIR}/developer-workbench-${width}.png` });
    }
    if (![390, 768, 1440].includes(width)) continue;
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
  for (const [metric, expected] of [['#metric-assets', '0'], ['#metric-events', '0'], ['#metric-risks', '0/9'], ['#metric-pending', '0']]) {
    assert.equal(await page.locator(metric).innerText(), expected, `reset must zero ${metric}`);
  }
  assert(await page.locator('#governance-evidence-empty').isHidden());
  assert.equal(await page.locator('#overview-events li').count(), 0);
  await page.clock.install();
  await page.locator('#governance-start').click();
  await page.clock.fastForward(30 * 60 * 1000);
  assert(await page.locator('#governance-lab').isHidden());
  assert.match(await page.getByRole('status').innerText(), /انتهت مدة الجلسة/);

  const liveContext = await browser.newContext();
  await labAuth.signIn(liveContext, origin);
  const live = await liveContext.newPage();
  const liveUrl = origin + '/demo/governance/#live-governance';
  await live.goto(liveUrl);
  const liveForm = live.locator('#governance-live-form');
  const liveInput = liveForm.locator('input');
  const liveStatus = live.locator('#governance-live-status');
  await liveInput.fill('invalid');
  await liveForm.locator('button').click();
  assert.match(await liveStatus.innerText(), /معرّف تشغيل صالح/);
  const runId = '22222222-2222-4222-8222-222222222222';
  let reads = 0;
  await live.route('**/auth/api/get-session/**', route => route.fulfill({ json: {
    session: { id: 'synthetic-session' }, user: { id: 'synthetic-user' },
  } }));
  await live.route('**/auth/api/token/**', route => route.fulfill({ json: { token: 'synthetic-token' } }));
  await live.route(`**/app/api/agents/runs/${runId}/`, route => {
    assert.equal(route.request().method(), 'GET');
    assert.equal(route.request().headers().authorization, 'Bearer synthetic-token');
    reads++;
    return reads === 1
      ? route.fulfill({ json: { run_id: runId, status: 'PAUSED', agent_key: 'firewall-agent', policy_version: 'v1', steps: 2 } })
      : route.fulfill({ status: 403, json: {} });
  });
  await liveInput.fill(runId);
  await liveForm.locator('button').click();
  await live.waitForFunction(() => document.querySelector('#governance-live-result')?.textContent?.includes('PAUSED'));
  assert.equal(reads, 1);
  await liveForm.locator('button').click();
  await live.waitForFunction(() => document.querySelector('#governance-live-status')?.textContent?.includes('غير متاح'));
  assert(await live.locator('#governance-live-result').isHidden());
  assert.equal(reads, 2);
  for (const width of [390, 768, 1024, 1440, 1920]) {
    await live.setViewportSize({ width, height: 900 });
    assert(await live.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `live overflow at ${width}`);
  }
  const liveAccessibility = await new AxeBuilder({ page: live }).analyze();
  assert.deepEqual(liveAccessibility.violations.map(item => item.id), []);
  const captureDir = process.env.BRIGHTAI_R62_CAPTURE_DIR;
  if (captureDir) {
    await live.setViewportSize({ width: 1440, height: 900 });
    const comparison = await liveContext.newPage();
    await comparison.setViewportSize({ width: 1440, height: 900 });
    await comparison.goto(origin + '/demo/governance/');
    await comparison.locator('nav a[href="#overview"][aria-current="location"]').waitFor();
    await comparison.screenshot({ path: `${captureDir}/application-overview-1440.png`, animations: 'disabled' });
    await comparison.close();
  }
  await liveContext.close();

  // Fail closed when WebCrypto is missing: export and verification must report
  // BLOCKED and must not create a placeholder hash or a download.
  const noCrypto = await browser.newContext();
  await labAuth.signIn(noCrypto, origin);
  const blocked = await noCrypto.newPage();
  await blocked.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'subtle', { configurable: true, get: () => undefined });
  });
  await blocked.goto(origin + '/demo/governance/#ledger');
  await blocked.locator('#ledger').waitFor();
  assert.match(await blocked.locator('#governance-status').innerText(), /WebCrypto غير متاح/);
  await blocked.locator('form[data-action="record"] button').click();
  await blocked.locator('#governance-consent').check();
  let blockedDownload = false;
  blocked.on('download', () => { blockedDownload = true; });
  await blocked.locator('#governance-export').click();
  assert.match(await blocked.locator('#governance-status').innerText(), /BLOCKED/);
  await blocked.locator('#governance-verify').click();
  assert.match(await blocked.locator('#governance-status').innerText(), /BLOCKED/);
  assert.equal(blockedDownload, false);
  assert.equal(await blocked.locator('#governance-evidence li').count(), 1);
  await noCrypto.close();
  assert.deepEqual(requests.filter(r => !r.url().startsWith(origin + '/')).map(r => r.url()), []);
  assert.deepEqual(requests.filter(r => !['GET', 'HEAD'].includes(r.method())).map(r => `${r.method()} ${r.url()}`), []);
  console.log('PASS: four direct products, integration, isolation, consent, reset, expiry, no external or mutating network operations, keyboard, five firewall fixtures, workbench route, modal, 320/768/1440 and axe');
} finally {
  await browser?.close();
  server.kill();
  await labAuth.close();
}
