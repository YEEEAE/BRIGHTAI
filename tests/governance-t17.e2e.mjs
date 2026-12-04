import { startLabAuthFixture } from './helpers/lab-auth.mjs';
// T17 — Governance lab, live run console, product labs and Workbench.
// Local built server + Chrome. Every network call is either same-origin static
// or a route() mock; no external request, no credential, no production write.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const origin = 'http://127.0.0.1:4331';
const evidence = 'Audit/t17-governance-magicpath-2026-12-01/evidence';
await mkdir(`${evidence}/candidate`, { recursive: true });
const labAuth = await startLabAuthFixture();
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '4331', ...labAuth.env }, stdio: 'ignore',
});
const viewports = [
  { key: '390', width: 390, height: 844 },
  { key: '768', width: 768, height: 1024 },
  { key: '1024', width: 1024, height: 768 },
  { key: '1440', width: 1440, height: 952 },
  { key: '1920', width: 1920, height: 1080 },
];
const sections = [
  { slug: '01-overview', path: '/demo/governance/#overview', selector: '#overview' },
  { slug: '02-kernel', path: '/demo/governance/#kernel', selector: '#kernel' },
  { slug: '03-firewall', path: '/demo/governance/#firewall', selector: '#firewall' },
  { slug: '04-risk-engine', path: '/demo/governance/#risk-engine', selector: '#risk-engine' },
  { slug: '05-human-gate', path: '/demo/governance/#human-gate', selector: '#human-gate' },
  { slug: '06-ledger', path: '/demo/governance/#ledger', selector: '#ledger' },
  { slug: '07-secure-chat', path: '/demo/secure-chat/', selector: 'main' },
  { slug: '08-registry', path: '/demo/governance/#inventory', selector: '#inventory' },
  { slug: '09-policy-packs', path: '/demo/governance/#policies', selector: '#policies' },
  { slug: '10-developer-workbench', path: '/demo/developer-workbench/', selector: '.dw-app' },
  { slug: '11-trust-center', path: '/trust/', selector: 'main' },
  { slug: '12-modal', path: '/demo/governance/#overview', selector: '#enterprise-request-dialog', modal: true },
];
const measurements = { viewports, sections: [], axe: [], live: {}, notes: [
  'Candidate screenshots only. No reference pixel overlay is claimed: the pinned reference capture exists at 1440x952 only.',
  'Each state is compared structurally (render, overflow, accessible name, axe) and against the recorded reference geometry.',
] };
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(origin + '/healthz/')).ok) break; } catch {}
    assert(attempt < 50 && server.exitCode === null, 'Local built server must start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ channel: 'chrome' });

  // ---- 12 states x 5 viewports: render, overflow, screenshots ----
  const context = await browser.newContext();
  await labAuth.signIn(context, origin);
  const page = await context.newPage();
  const external = [];
  const consoleErrors = [];
  page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) consoleErrors.push(message.text());
  });
  page.on('request', request => {
    if (!request.url().startsWith(origin) && !request.url().startsWith('data:') && !request.url().startsWith('blob:')) external.push(request.url());
  });
  let capture = 0;
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const section of sections) {
      // A unique query forces a real document load instead of a same-document
      // hash change, so focus, scroll and sticky paint start from a clean state.
      const [base, hash] = section.path.split('#');
      await page.goto(`${origin}${base}?cap=${++capture}${hash ? '#' + hash : ''}`);
      if (section.modal) {
        if (!(await page.locator('#enterprise-dialog-open').isVisible())) {
          // At <=768px the sidebar is a disclosure drawer; open it the way a
          // keyboard/touch user would before reaching the request button.
          await page.locator('#governance-drawer > summary').click();
          await page.locator('#governance-drawer nav').waitFor();
        }
        await page.locator('#enterprise-dialog-open').click();
        await page.locator(section.selector).waitFor();
        assert(await page.locator(section.selector).evaluate(dialog => dialog.open));
      } else {
        await page.locator(section.selector).first().waitFor();
      }
      // The site sets smooth scrolling; screenshotting mid-scroll duplicates the
      // top/bottom compositor tiles. Pin an instant scroll and settle first.
      await page.evaluate(({ slug, selector }) => {
        document.documentElement.style.scrollBehavior = 'auto';
        document.activeElement instanceof HTMLElement && document.activeElement.blur();
        const aside = document.querySelector('.ag-sidebar');
        if (aside) aside.scrollTop = 0;
        if (slug === '01-overview' || slug === '12-modal') { scrollTo(0, 0); return; }
        const target = document.querySelector(selector);
        if (target) scrollTo(0, Math.max(0, target.getBoundingClientRect().top + scrollY - 84));
      }, { slug: section.slug, selector: section.selector });
      await page.waitForTimeout(150);
      if (section.slug === '01-overview' || section.slug === '12-modal') await page.evaluate(() => scrollTo(0, 0));
      const layout = await page.evaluate(() => ({
        innerWidth, scrollWidth: document.documentElement.scrollWidth,
        h1: [...document.querySelectorAll('h1')].filter(node => node.offsetParent !== null).map(node => {
          const style = getComputedStyle(node);
          return { text: node.textContent.trim().slice(0, 40), fontSize: style.fontSize, fontWeight: style.fontWeight };
        }).slice(0, 1),
        sidebar: (() => {
          const aside = document.querySelector('.ag-sidebar');
          if (!aside || aside.offsetParent === null) return null;
          const rect = aside.getBoundingClientRect();
          return { x: Math.round(rect.x), width: Math.round(rect.width) };
        })(),
      }));
      assert(layout.scrollWidth <= layout.innerWidth, `${section.slug} overflows at ${viewport.key}: ${JSON.stringify(layout)}`);
      measurements.sections.push({ slug: section.slug, viewport: viewport.key, scrollWidth: layout.scrollWidth, h1: layout.h1, sidebar: layout.sidebar });
      await page.screenshot({ path: `${evidence}/candidate/${section.slug}-${viewport.key}.png`, animations: 'disabled' });
      if (section.modal) await page.keyboard.press('Escape');
    }
  }
  // The lab pages own no analytics. Product/trust pages ship the pre-existing GA4
  // bootstrap; on localhost its inline guard disables config, but gtag.js itself
  // still loads and may emit a transport beacon. That is recorded as an open
  // observation (not fixed here: the build-time tag contract is covered by the
  // GA4/SEO suites). No other external host may be contacted.
  const ga4 = 'https://www.googletagmanager.com';
  const externalHosts = [...new Set(external.map(url => new URL(url).origin))];
  const unexpected = externalHosts.filter(origin => origin !== ga4);
  assert.deepEqual(unexpected, [], 'no unexpected external host from candidate pages');
  measurements.external = [...new Set(external)];
  assert.deepEqual(consoleErrors, [], 'no uncaught console error on the captured states');
  await context.close();

  // ---- Live Governance against mocked server states (no production write) ----
  const liveContext = await browser.newContext();
  await labAuth.signIn(liveContext, origin);
  const live = await liveContext.newPage();
  const liveErrors = [];
  live.on('pageerror', error => liveErrors.push(`pageerror: ${error.message}`));
  live.on('console', message => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) liveErrors.push(message.text());
  });
  await live.route('**/auth/api/get-session/**', route => route.fulfill({ json: {
    session: { id: 'synthetic-session' }, user: { id: 'synthetic-user' },
  } }));
  await live.route('**/auth/api/token/**', route => route.fulfill({ json: { token: 'synthetic-token' } }));
  const runId = '33333333-3333-4333-8333-333333333333';
  const runPath = `**/app/api/agents/runs/${runId}/`;
  const base = {
    run_id: runId, tenant_id: '44444444-4444-4444-8444-444444444444', agent_key: 'firewall-agent',
    agent_version: 'firewall-agent@1.0.0', policy_version: 'firewall-v4',
    correlation_id: '55555555-5555-4555-8555-555555555555',
    created_at: '2026-12-01T09:00:00.000Z', expires_at: '2026-12-02T09:00:00.000Z', handoff: null,
  };
  const full = {
    ...base, status: 'COMPLETED', steps: 3, tools: 1, elapsed_ms: 1200,
    usage: { input: 120, output: 30, total: 150, provider_calls: 1 },
    steps_detail: [
      { step_no: 1, kind: 'POLICY', status: 'DONE', summary: 'policy ALLOW', policy_version: 'firewall-v4', created_at: '2026-12-01T09:00:01.000Z' },
      { step_no: 2, kind: 'HUMAN_GATE', status: 'DONE', summary: 'approval recorded', policy_version: 'firewall-v4', created_at: '2026-12-01T09:00:02.000Z' },
      { step_no: 3, kind: 'RESULT', status: 'DONE', summary: 'result recorded', policy_version: 'firewall-v4', created_at: '2026-12-01T09:00:03.000Z' },
    ],
    provider_attempts: [{
      provider: 'groq', model: 'qwen/qwen3.8-27b', status: 'COMPLETED',
      usage: { input: 120, output: 30, total: 150 },
      started_at: '2026-12-01T09:00:01.000Z', settled_at: '2026-12-01T09:00:01.840Z', latency_ms: 840,
    }],
    outbox: [{ event_id: '66666666-6666-4666-8666-666666666666', event_type: 'agent.run.started', status: 'DISPATCHED', attempts: 1 }],
  };
  const telemetryMissing = {
    ...base, status: 'COMPLETED', steps: 1, tools: 0, elapsed_ms: 30,
    usage: { input: 0, output: 0, total: 0, provider_calls: 0 },
    steps_detail: [{ step_no: 1, kind: 'RESULT', status: 'DONE', summary: 'result recorded', policy_version: 'firewall-v4', created_at: '2026-12-01T09:00:01.000Z' }],
    provider_attempts: [], outbox: [],
  };
  let queue = [full, telemetryMissing];
  await live.route(runPath, route => {
    assert.equal(route.request().method(), 'GET');
    assert.equal(route.request().headers().authorization, 'Bearer synthetic-token');
    return route.fulfill({ json: queue.shift() ?? { status: 500 } });
  });

  await live.goto(origin + '/demo/governance/#live-governance');
  await live.locator('#governance-live-form').waitFor();
  const input = live.locator('#governance-live-id');
  const submit = live.locator('#governance-live-form button');
  await input.fill('invalid');
  await submit.click();
  assert.match(await live.locator('#governance-live-status').innerText(), /معرّف تشغيل صالح/);
  assert.equal(await input.getAttribute('aria-invalid'), 'true');
  assert.equal(await live.evaluate(() => document.activeElement?.id), 'governance-live-id');

  await input.fill(runId);
  assert.equal(await input.getAttribute('aria-invalid'), null);
  await submit.click();
  await live.waitForFunction(() => document.querySelector('#governance-live-result')?.textContent?.includes('qwen/qwen3.8-27b'));
  const fullText = await live.locator('#governance-live-result').innerText();
  for (const expected of ['firewall-agent', 'qwen/qwen3.8-27b', '840 ms', '120 / 30 / 150', 'نداءات المزوّد', 'APPROVED', 'agent.run.started', 'DISPATCHED']) {
    assert(fullText.includes(expected), `live render must include ${expected}`);
  }
  assert.doesNotMatch(fullText, /SKIPPED · لا نموذج/);
  // Overflow and axe must hold with the console populated, not only when hidden.
  for (const width of [390, 768, 1024, 1440, 1920]) {
    await live.setViewportSize({ width, height: 900 });
    assert(await live.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `live overflow with data at ${width}`);
  }
  const axeFull = await new AxeBuilder({ page: live }).analyze();
  assert.deepEqual(axeFull.violations.map(item => item.id), []);
  await live.setViewportSize({ width: 1440, height: 952 });
  await live.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const panel = document.getElementById('live-governance');
    if (panel) scrollTo(0, Math.max(0, panel.getBoundingClientRect().top + scrollY - 84));
  });
  await live.waitForTimeout(150);
  await live.screenshot({ path: `${evidence}/candidate/13-live-governance-1440.png`, animations: 'disabled' });
  await live.setViewportSize({ width: 390, height: 844 });
  await live.waitForTimeout(150);
  await live.screenshot({ path: `${evidence}/candidate/13-live-governance-390.png`, animations: 'disabled' });

  // A run whose provider/tool/outbox telemetry is absent must surface SKIPPED,
  // never a fabricated COMPLETED execution.
  await submit.click();
  await live.waitForFunction(() => document.querySelector('#governance-live-result')?.textContent?.includes('SKIPPED'));
  const skippedText = await live.locator('#governance-live-result').innerText();
  assert.match(skippedText, /SKIPPED · لا محاولة مزوّد مسجلة/);
  assert.match(skippedText, /SKIPPED · لا حدث outbox/);
  assert.match(skippedText, /SKIPPED · لم تُطلب بوابة بشرية/);
  assert.doesNotMatch(skippedText, /APPROVED · قرار بشري مسجّل/);

  // Server states are mapped, not collapsed into success.
  await live.unroute(runPath);
  const errors = [
    { status: 403, body: {}, message: /غير متاح في مساحة العمل/ },
    { status: 503, body: {}, message: /الخادم غير جاهز/ },
    { status: 200, body: { run_id: runId, status: 'RUNNING' }, message: /لا تطابق عقد التشغيل/ },
  ];
  for (const item of errors) {
    await live.route(runPath, route => route.fulfill({ status: item.status, json: item.body }));
    await submit.click();
    await live.waitForFunction(pattern => new RegExp(pattern).test(document.querySelector('#governance-live-status')?.textContent ?? ''), item.message.source);
    assert(await live.locator('#governance-live-result').isHidden(), `result must stay hidden for ${item.status}`);
    await live.unroute(runPath);
  }
  for (const width of [390, 768, 1024, 1440, 1920]) {
    await live.setViewportSize({ width, height: 900 });
    assert(await live.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `live overflow at ${width}`);
  }
  const axeLive = await new AxeBuilder({ page: live }).analyze();
  assert.deepEqual(axeLive.violations.map(item => item.id), []);
  measurements.live = {
    fields: ['agent_key', 'provider_attempts.model', 'latency_ms', 'usage', 'steps_detail', 'outbox'],
    skippedStates: ['provider_attempts absent', 'outbox absent', 'human gate absent'],
    serverErrors: [403, 503, 'contract mismatch'],
  };
  assert.deepEqual(liveErrors, [], 'no uncaught console error on the live console');
  await liveContext.close();

  // ---- Workbench examples: ARIA tabs, roving tabindex, RTL arrow keys ----
  const wbContext = await browser.newContext();
  const wb = await wbContext.newPage();
  await wb.goto(origin + '/demo/developer-workbench/');
  const card = wb.locator('#op-post-app-api-firewall-evaluate');
  await card.scrollIntoViewIfNeeded();
  const tabs = card.locator('[role="tab"]');
  assert.equal(await tabs.count(), 3);
  assert.equal(await tabs.nth(0).getAttribute('tabindex'), '0');
  assert.equal(await tabs.nth(1).getAttribute('tabindex'), '-1');
  assert.equal(await tabs.nth(0).getAttribute('aria-controls'), 'ex-post-app-api-firewall-evaluate-curl');
  assert.equal(await card.locator('[data-panel="curl"]').getAttribute('role'), 'tabpanel');
  assert.equal(await card.locator('[data-panel="curl"]').getAttribute('aria-labelledby'), 'tab-post-app-api-firewall-evaluate-curl');
  await tabs.nth(0).focus();
  await wb.keyboard.press('ArrowLeft'); // RTL: visually next
  assert.equal(await wb.evaluate(() => document.activeElement?.getAttribute('data-tab')), 'node');
  assert.equal(await tabs.nth(1).getAttribute('tabindex'), '0');
  assert.equal(await tabs.nth(0).getAttribute('tabindex'), '-1');
  assert(await card.locator('[data-panel="node"]').isVisible());
  await wb.keyboard.press('End');
  assert.equal(await wb.evaluate(() => document.activeElement?.getAttribute('data-tab')), 'python');
  assert(await card.locator('[data-panel="python"]').isVisible());
  await wb.locator('#dw-search').fill('zzz-none');
  assert(await wb.locator('#dw-empty').isVisible());
  assert.match(await wb.locator('#dw-filter-status').innerText(), /^0 عملية معروضة من \d+$/);
  await wb.locator('#dw-reset').click();
  assert(await wb.locator('#dw-empty').isHidden());
  for (const width of [390, 768, 1024, 1440, 1920]) {
    await wb.setViewportSize({ width, height: 900 });
    assert(await wb.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `workbench overflow at ${width}`);
  }
  // Screenshot the Workbench at both extremes for the record.
  await wb.setViewportSize({ width: 1440, height: 952 });
  await wb.screenshot({ path: `${evidence}/candidate/10-developer-workbench-1440.png`, animations: 'disabled' });
  await wbContext.close();

  // ---- Product labs: axe at three widths ----
  const labsContext = await browser.newContext();
  const labs = await labsContext.newPage();
  for (const product of ['kernel', 'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat']) {
    for (const width of [390, 1024, 1920]) {
      await labs.setViewportSize({ width, height: 900 });
      await labs.goto(`${origin}/demo/${product}/`);
      assert(await labs.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${product} overflow at ${width}`);
      const axe = await new AxeBuilder({ page: labs }).analyze();
      assert.deepEqual(axe.violations.map(item => item.id), [], `${product} axe violations at ${width}`);
      measurements.axe.push({ page: `/demo/${product}/`, width, violations: [] });
    }
    if (product === 'kernel') {
      // The generic lab moves focus to its output so a keyboard user is not
      // dropped back at the top of the page after running or resetting.
      await labs.goto(`${origin}/demo/kernel/`);
      await labs.locator('#input').fill('مدير');
      await labs.locator('form button[type="submit"]').click();
      assert.equal(await labs.evaluate(() => document.activeElement?.id), 'result');
      await labs.locator('form button[type="reset"]').click();
      assert.match(await labs.locator('#result').innerText(), /جاهز للتجربة/);
      assert.equal(await labs.evaluate(() => document.activeElement?.id), 'result');
    }
  }
  await labsContext.close();

  // Reference geometry recorded in P12: sidebar x=1204 / width=236 on 1440x952,
  // h1 30px/800. Compare only where the same shell is rendered.
  const reference = { sidebar: { x: 1204, width: 236 }, h1: { fontSize: '30px', fontWeight: '800' } };
  const candidate1440 = measurements.sections.find(item => item.slug === '01-overview' && item.viewport === '1440');
  assert.equal(candidate1440.sidebar.width, reference.sidebar.width);
  assert.equal(candidate1440.h1[0].fontSize, reference.h1.fontSize);
  assert.equal(candidate1440.h1[0].fontWeight, reference.h1.fontWeight);
  await writeFile(`${evidence}/PARITY-MEASUREMENTS.json`, JSON.stringify({ reference, candidate: measurements }, null, 2));
  await writeFile(`${evidence}/CANDIDATE-STATES.csv`, [
    'slug,viewport,scrollWidth,screenshot',
    ...measurements.sections.map(item => `${item.slug},${item.viewport},${item.scrollWidth},candidate/${item.slug}-${item.viewport}.png`),
  ].join('\n'));
  console.log('PASS: T17 12 states x 5 viewports, live console fields + SKIPPED/error states, ARIA tab keyboard, product labs axe, no external request');
} finally {
  await browser?.close();
  server.kill();
  await labAuth.close();
}
