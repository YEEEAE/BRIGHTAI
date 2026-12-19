// Temporary local verification for R12.8.2-G-D02 — not part of the repository test suite.
import { mkdir, writeFile } from 'node:fs/promises';
import { bootDesignHarness, seedDesignWorkspace } from './tests/helpers/design-harness.mjs';
import {
  openAuthenticatedPage, axeScan, overflowAt, launchDesignBrowser, pageMetrics,
} from './tests/helpers/design-browser.mjs';

const outDir = new URL('./Audit/R12.8.2-G/evidence/gd02/', import.meta.url).pathname;
await mkdir(outDir, { recursive: true });
process.env.PRODUCT_DESIGN_EXCELLENCE_TEST_DATABASE_URL = 'postgresql://bootstrap_admin@127.0.0.1:5455/fx_product_design_excellence_test_database_url';

const ctx = await bootDesignHarness();
if (!ctx) { console.error('SKIP: harness unavailable'); process.exit(2); }
const report = { startedAt: new Date().toISOString(), origin: ctx.origin, checks: {}, console: [], pageErrors: [], network: [] };
let browser;
try {
  const seeded = await seedDesignWorkspace(ctx);
  report.seeded = seeded;
  browser = await launchDesignBrowser();
  const opened = await openAuthenticatedPage(browser, ctx, '/app/lab/kernel/', { width: 1440, height: 1100 });
  const { page, context } = opened;
  report.pageErrors.push(...opened.pageErrors);
  const consoleErrors = [];
  const requests = [];
  const failedResponses = [];
  page.on('response', response => { if (response.status() >= 400) failedResponses.push({ status: response.status(), path: new URL(response.url()).pathname }); });
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300)); });
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/app/api/')) requests.push({ method: request.method(), path: url.pathname, body: request.postData()?.slice(0, 500) ?? null });
  });

  await page.waitForSelector('[data-kernel-workflows]');
  await page.waitForFunction(() => {
    const state = document.querySelector('[data-workflow-list-state]')?.textContent ?? '';
    const detail = document.querySelector('[data-workflow-detail]');
    return state.includes('مسار عمل مسجل') && detail && !detail.hidden;
  }, { timeout: 20000 });
  await page.waitForFunction(() => document.querySelector('[data-workflow-visual]')?.dataset.state === 'ready', { timeout: 10000 }).catch(() => {});
  await page.waitForFunction(() => {
    const m = document.querySelector('[data-ops-metric="active_workflows"] [data-metric-value]');
    return m && m.textContent !== '…';
  }, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);

  report.checks.initial = await page.evaluate(() => ({
    title: document.title,
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
    workflowListState: document.querySelector('[data-workflow-list-state]')?.textContent,
    workflowDetailHeading: document.querySelector('[data-workflow-heading]')?.textContent,
    flowState: document.querySelector('[data-workflow-visual]')?.dataset.state,
    stages: document.querySelectorAll('[data-workflow-stages] [data-flow-step]').length,
    inspectorTitle: document.querySelector('[data-inspector-title]')?.textContent,
    inspectorFacts: document.querySelectorAll('[data-inspector-facts] > div').length,
    evidenceItems: document.querySelectorAll('[data-inspector-evidence] > li').length,
    metrics: [...document.querySelectorAll('[data-ops-metric]')].map(node => ({
      id: node.dataset.opsMetric, state: node.dataset.state,
      value: node.querySelector('[data-metric-value]')?.textContent,
      note: node.querySelector('[data-metric-note]')?.textContent,
    })),
    workflowItems: document.querySelectorAll('[data-workflow-id]').length,
    activityItems: document.querySelectorAll('[data-ops-activity-list] > li').length,
    pendingText: document.querySelector('[data-ops-pending-state]')?.textContent,
    checksText: document.querySelector('[data-ops-checks-state]')?.textContent,
    checksRows: document.querySelectorAll('[data-ops-checks-list] tr').length,
    aiButtons: [...document.querySelectorAll('[data-ai-capability]')].map(node => ({ id: node.dataset.aiCapability, disabled: node.disabled })),
    paletteExists: Boolean(document.querySelector('[data-ops-palette]')),
  }));

  await page.screenshot({ path: `${outDir}kernel-1440.png`, fullPage: true });
  await page.screenshot({ path: `${outDir}kernel-1440-fold.png`, fullPage: false });

  // Reload with request capture to prove loading the page triggers no POST/inference.
  const beforeReload = requests.length;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const state = document.querySelector('[data-workflow-list-state]')?.textContent ?? '';
    const detail = document.querySelector('[data-workflow-detail]');
    return state.includes('مسار عمل مسجل') && detail && !detail.hidden;
  }, { timeout: 20000 });
  await page.waitForTimeout(600);
  report.checks.reloadRequests = requests.slice(beforeReload);
  report.checks.reloadNoPost = !report.checks.reloadRequests.some(item => item.method === 'POST');
  report.checks.reloadPostPaths = report.checks.reloadRequests.filter(item => item.method === 'POST').map(item => item.path);

  // Stage selection → inspector transition.
  const firstStage = page.locator('[data-workflow-stages] [data-flow-step]').first();
  if (await firstStage.count()) {
    await firstStage.click();
    await page.waitForTimeout(200);
    report.checks.stageSelection = await page.evaluate(() => ({
      pressed: document.querySelector('[data-workflow-stages] [data-flow-step][aria-pressed="true"]')?.textContent?.slice(0, 160),
      transitionHidden: document.querySelector('[data-inspector-transition]')?.hidden,
      transitionText: document.querySelector('[data-inspector-transition]')?.textContent?.replace(/\s+/g, ' ').slice(0, 300),
    }));
  }

  // Explicit AI copilot request (fake Groq stand-in, never live).
  const aiButton = page.locator('[data-ai-capability="E-KR-01"]');
  report.checks.aiBefore = await aiButton.isDisabled();
  const postCountBefore = requests.length;
  await aiButton.click();
  await page.waitForFunction(() => {
    const state = document.querySelector('[data-kernel-ai-state]')?.dataset.state;
    return state === 'success' || state === 'error' || state === 'blocked' || state === 'unavailable';
  }, { timeout: 45000 });
  await page.waitForTimeout(500);
  report.checks.ai = await page.evaluate(() => ({
    state: document.querySelector('[data-kernel-ai-state]')?.dataset.state,
    stateText: document.querySelector('[data-kernel-ai-state]')?.textContent,
    resultState: document.querySelector('[data-kernel-ai-result]')?.dataset.state,
    hasGenUi: Boolean(document.querySelector('[data-kernel-ai-result] .ai-gu-root')),
    hasRich: Boolean(document.querySelector('[data-kernel-ai-result] .ai-rich-root')),
    resultText: document.querySelector('[data-kernel-ai-result]')?.textContent?.replace(/\s+/g, ' ').slice(0, 500),
    evidenceLink: Boolean(document.querySelector('[data-kernel-ai-result] .workflow-evidence-link')),
  }));
  report.checks.aiRequest = requests.slice(postCountBefore).filter(item => item.method === 'POST');

  // Verify chain through the toolbar action.
  await page.locator('[data-ops-verify]').click();
  await page.waitForFunction(() => {
    const s = document.querySelector('[data-ops-status]');
    return s && !['loading', 'idle'].includes(s.dataset.state ?? '');
  }, { timeout: 15000 }).catch(() => {});
  report.checks.verify = await page.evaluate(() => ({
    status: document.querySelector('[data-ops-status]')?.dataset.state,
    text: document.querySelector('[data-ops-status]')?.textContent,
    metric: document.querySelector('[data-ops-metric="evidence_integrity"] [data-metric-value]')?.textContent,
    metricNote: document.querySelector('[data-ops-metric="evidence_integrity"] [data-metric-note]')?.textContent,
  }));

  // Command palette open/Escape.
  await page.locator('[data-ops-palette-open]').click();
  report.checks.palette = await page.evaluate(() => ({
    open: document.querySelector('[data-ops-palette]')?.open,
    active: document.activeElement?.textContent?.trim().slice(0, 60),
  }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);

  // Local workflow filter.
  await page.locator('[data-workflow-filter]').fill('no-such-workflow-zz');
  await page.waitForTimeout(150);
  report.checks.filter = await page.evaluate(() => ({
    state: document.querySelector('[data-workflow-list-state]')?.textContent,
    items: document.querySelectorAll('[data-workflow-id]').length,
  }));
  await page.locator('[data-workflow-filter]').fill('');
  await page.waitForTimeout(150);

  // Activity filter.
  await page.locator('[data-ops-activity-filter="security"]').click();
  report.checks.activityFilter = await page.evaluate(() => ({
    pressed: document.querySelector('[data-ops-activity-filter="security"]')?.getAttribute('aria-pressed'),
    state: document.querySelector('[data-ops-activity-state]')?.textContent,
    items: document.querySelectorAll('[data-ops-activity-list] > li').length,
  }));
  await page.locator('[data-ops-activity-filter="ALL"]').click();

  report.checks.metrics = await pageMetrics(page);
  report.checks.axe1440 = await axeScan(page);
  report.checks.overflow = {};
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    report.checks.overflow[width] = await overflowAt(page, width);
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.waitForTimeout(200);

  // Mobile pass: 390 viewport, mobile flow still operable.
  const mobile = await openAuthenticatedPage(browser, ctx, '/app/lab/kernel/', { width: 390, height: 844 });
  await mobile.page.waitForFunction(() => {
    const state = document.querySelector('[data-workflow-list-state]')?.textContent ?? '';
    return state.includes('مسار عمل مسجل');
  }, { timeout: 20000 });
  await mobile.page.waitForTimeout(600);
  await mobile.page.screenshot({ path: `${outDir}kernel-390.png`, fullPage: true });
  await mobile.page.screenshot({ path: `${outDir}kernel-390-fold.png`, fullPage: false });
  report.checks.mobile = await mobile.page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    stageButtons: document.querySelectorAll('[data-flow-step]').length,
    inspectorVisible: Boolean(document.querySelector('[data-kernel-inspector]')),
    aiButtons: document.querySelectorAll('[data-ai-capability]').length,
    summaryDisabled: document.querySelector('[data-workflow-summary]')?.disabled,
  }));
  report.checks.axe390 = await axeScan(mobile.page);
  report.console = consoleErrors;
  report.failedResponses = failedResponses;
  report.pageErrors.push(...mobile.pageErrors);
  report.network = requests;
  await mobile.context.close();
  await context.close();
  report.ok = true;
} catch (error) {
  report.ok = false;
  report.error = String(error?.stack ?? error);
} finally {
  try { await browser?.close(); } catch {}
  try { await ctx.close(); } catch {}
  report.finishedAt = new Date().toISOString();
  await writeFile(`${outDir}verification-run.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: report.ok, error: report.error, checks: report.checks, consoleErrors: report.console, pageErrors: report.pageErrors }, null, 2));
}
