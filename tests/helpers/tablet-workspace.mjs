import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { collectInternalOverflow } from './desktop-workspace.mjs';

export const TABLET_PORTRAIT = [[600, 960], [768, 1024], [800, 1280], [820, 1180], [834, 1194], [1024, 1366]];
export const TABLET_LANDSCAPE = [[960, 600], [1024, 768], [1180, 820], [1194, 834], [1280, 800], [1366, 1024]];
export const TABLET_VIEWPORTS = [...TABLET_PORTRAIT, ...TABLET_LANDSCAPE];
export const BREAKPOINT_EDGES = [[767, 1024], [768, 1024], [769, 1024], [999, 900], [1000, 900], [1001, 900], [1023, 900], [1024, 900], [1025, 900]];
export const TABLET_PRODUCTS = ['', 'kernel', 'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'settings'];

export const tabletPath = (product) => product === 'settings' ? '/app/settings/' : `/app/lab/${product ? product + '/' : ''}`;

export function expectedMode(width) {
  if (width <= 999) return 'drawer';
  if (width <= 1199) return 'rail';
  return 'expanded';
}

export async function settle(page) {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}

export async function waitWorkspace(page, product) {
  await page.locator('main h1').waitFor({ timeout: 15000 });
  if (product !== 'settings') await page.locator('[data-lab-workspace]').waitFor({ timeout: 15000 });
}

export async function setTheme(page, theme, { touch = false } = {}) {
  const current = await page.evaluate(() => document.body.dataset.aigasTheme);
  if (current === theme) return;
  const toggle = page.locator('[data-lab-theme-toggle]');
  const target = await toggle.count() ? toggle : page.locator(`label:has(input[name="theme"][value="${theme}"])`);
  if (touch) await target.tap();
  else await target.click();
  await settle(page);
  assert.equal(await page.evaluate(() => document.body.dataset.aigasTheme), theme);
}

// One consolidated measurement of the adaptive shell and page surfaces.
export async function measureTablet(page) {
  return page.evaluate(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) };
    };
    const sidebar = document.querySelector('.lab-app-sidebar');
    const inDrawer = Boolean(sidebar?.closest('#lab-drawer'));
    const sidebarBox = sidebar?.getBoundingClientRect();
    const mode = inDrawer ? 'drawer'
      : (!sidebar || sidebar.hidden || !sidebarBox || sidebarBox.width === 0 ? 'collapsed'
        : (sidebarBox.width <= 80 ? 'rail' : 'expanded'));
    const topbar = document.querySelector('.lab-app-top');
    const topbarPosition = topbar ? getComputedStyle(topbar).position : null;
    const navLink = sidebar?.querySelector('.lab-app-nav-link > span + span');
    const navText = navLink ? getComputedStyle(navLink) : null;
    const active = sidebar?.querySelector('.lab-app-nav-link[aria-current="page"]');
    const drawer = document.querySelector('#lab-drawer');
    const toggle = document.querySelector('.lab-toggle');
    return {
      viewport: { width: innerWidth, height: innerHeight },
      overflow: document.documentElement.scrollWidth - innerWidth,
      mode,
      sidebar: sidebarBox ? { width: Math.round(sidebarBox.width), height: Math.round(sidebarBox.height) } : null,
      topbar: { ...box('.lab-app-top'), position: topbarPosition },
      main: box('main'),
      workspace: box('[data-lab-workspace]'),
      toggle: toggle ? {
        visible: Boolean(toggle.getClientRects().length),
        expanded: toggle.getAttribute('aria-expanded'),
        controls: toggle.getAttribute('aria-controls'),
        haspopup: toggle.getAttribute('aria-haspopup'),
      } : null,
      drawerOpen: Boolean(drawer?.open),
      currentProduct: active?.textContent?.trim() ?? null,
      breadcrumb: document.querySelector('.lab-app-breadcrumb')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
      navLabelsVisualHidden: Boolean(navText && (navText.position === 'absolute' || (navText.clipPath && navText.clipPath !== 'none'))),
      safeArea: getComputedStyle(document.querySelector('.lab-app') ?? document.body).getPropertyValue('--lab-topbar-height').trim(),
      textDirection: document.documentElement.dir,
      theme: document.body.dataset.aigasTheme ?? null,
    };
  });
}

// Primary interactive controls must expose a 44x44 CSS px target on tablet
// layouts and coarse-pointer devices.
export async function collectTouchTargets(page) {
  return page.evaluate(() => {
    const selector = [
      '.lab-app-nav-link', '.lab-app-top button', '.lab-app-top summary', '.lab-app-top a.lab-app-chip',
      'main button', 'main select', 'main textarea', 'main summary',
      'main input:not([type=checkbox]):not([type=radio])',
      'main a[class*="btn"], main .kops-evidence-link, main .fwi-context-link, main .hg-inline-link',
      'main .ledger-context__link, main .risk-links a, main #risk-product-links a',
      '.sc-icon-btn', '.header-action-btn', '.send-btn', '.sc-topic', '.sc-cap', '.sc-jump',
    ].join(',');
    const describe = (el) => {
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };
    const small = [];
    for (const el of document.querySelectorAll(selector)) {
      if (el.closest('[hidden]') || el.closest('dialog:not([open])')) continue;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (el.matches('.sr-only, .sc-sr, .kops-sr-only')) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        small.push({ element: describe(el), width: Math.round(r.width), height: Math.round(r.height), text: (el.textContent ?? '').trim().slice(0, 35) });
      }
    }
    const unique = new Map();
    for (const item of small) unique.set(`${item.element}:${item.width}x${item.height}`, item);
    return [...unique.values()].slice(0, 30);
  });
}

export async function axeScan(page, include, tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']) {
  const result = await new AxeBuilder({ page }).include(include).withTags(tags).analyze();
  return result.violations.map(({ id, impact, nodes }) => ({
    id, impact, targets: nodes.slice(0, 4).map(({ target }) => target), count: nodes.length,
  }));
}

export function summarizeSamples(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    samples: samples.map(value => Math.round(value * 100) / 100),
    min: Math.round(sorted[0] * 100) / 100,
    median: Math.round(sorted[Math.floor(sorted.length / 2)] * 100) / 100,
    max: Math.round(sorted.at(-1) * 100) / 100,
  };
}

export async function auditTabletWorkspace(authenticatedContext, origin, directory, { baseline = false } = {}) {
  await mkdir(directory, { recursive: true });
  const browser = authenticatedContext.browser();
  const storageState = await authenticatedContext.storageState();
  const report = { layouts: [], accessibility: [], touchTargets: [], continuity: [], performance: [], images: [], explicitRequests: [], unexpectedRequests: [], errors: [] };
  const viewports = [...new Map([...TABLET_VIEWPORTS, ...BREAKPOINT_EDGES].map(size => [size.join('x'), size])).values()];
  const check = async (label, action) => {
    try { await action(); }
    catch (error) { report.errors.push({ label, message: error.message }); }
  };

  for (const input of ['touch', 'pointer']) {
    const touch = input === 'touch';
    const context = await browser.newContext({ storageState, hasTouch: touch, isMobile: touch, ignoreHTTPSErrors: true,
      viewport: { width: 820, height: 1180 }, reducedMotion: 'reduce', locale: 'ar-SA' });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    await page.addInitScript(() => {
      window.tabletObservations = { longTasks: [], layoutShifts: [] };
      for (const type of ['longtask', 'layout-shift']) {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (type === 'longtask') window.tabletObservations.longTasks.push(entry.duration);
            else if (!entry.hadRecentInput) window.tabletObservations.layoutShifts.push(entry.value);
          }
        }).observe({ type });
      }
    });
    let product = '';
    let explicitSimulation = false;
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/app/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
        const record = { input, product, path, method: request.method() };
        if (explicitSimulation && record.method === 'POST' && path === '/app/api/trial/workspace/capabilities/' && request.postDataJSON()?.capability_id === 'E-RE-03') {
          report.explicitRequests.push({ ...record, capabilityId: 'E-RE-03' });
        } else report.unexpectedRequests.push(record);
      }
    });
    const resize = async (width, height) => {
      await page.setViewportSize({ width, height });
      await settle(page);
    };
    const tap = locator => touch ? locator.tap() : locator.click();
    const capture = async (kind, theme, width, height, target = page) => {
      const filename = `${input}-${product || 'lab'}-${kind}-${theme}-${width}x${height}.png`;
      await settle(page);
      await target.screenshot({ path: join(directory, filename), animations: 'disabled' });
      report.images.push({ input, product: product || 'lab', kind, theme, width, height, filename, framing: target === page ? 'viewport' : 'component' });
    };

    try {
      for (product of TABLET_PRODUCTS) {
        await check(`${input}/${product || 'lab'}`, async () => {
          await resize(820, 1180);
          const response = await page.goto(new URL(tabletPath(product), origin).href);
          assert.equal(response.status(), 200);
          assert.equal(new URL(page.url()).pathname, tabletPath(product));
          await waitWorkspace(page, product);
          assert.equal(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), touch);
          for (const theme of ['light', 'dark']) {
            await setTheme(page, theme, { touch });
            for (const [width, height] of viewports) {
              await resize(width, height);
              const layout = await measureTablet(page);
              report.layouts.push({ input, product, theme, width, height, ...layout });
              await check(`${input}/${product}/${theme}/${width}x${height}`, async () => {
                assert.equal(layout.viewport.width, width);
                assert.equal(layout.textDirection, 'rtl');
                assert.ok(layout.overflow <= 1, `document overflow ${layout.overflow}`);
                if (product !== 'settings') {
                  assert.equal(layout.mode, expectedMode(width));
                  assert.equal(layout.topbar.position, 'sticky');
                  assert.ok(layout.currentProduct, 'current product has a navigation label');
                }
              });
            }
            for (const [width, height] of [[820, 1180], [1180, 820], [1366, 1024]]) {
              await resize(width, height);
              await page.evaluate(() => scrollTo(0, 0));
              const overflow = await collectInternalOverflow(page);
              await check(`${input}/${product}/${theme}/${width}x${height} internal`, async () => {
                assert.deepEqual(overflow.offenders, []);
              });
              if (touch) {
                report.touchTargets.push({ product, theme, width, height, small: await collectTouchTargets(page) });
                await capture('overview', theme, width, height);
              }
            }
            await resize(820, 1180);
            if (touch) {
              const violations = await axeScan(page, product === 'settings' ? 'body' : '.lab-app');
              report.accessibility.push({ product, theme, state: 'overview', violations });
              await check(`${product}/${theme} axe`, async () => assert.deepEqual(violations, []));
            }
          }
          if (product === 'settings') return;

          const toggle = page.locator('.lab-toggle');
          const drawer = page.locator('#lab-drawer');
          const close = drawer.locator('.lab-close');
          const samples = [];
          const counters = [];
          await page.evaluate(() => {
            window.tabletObservations.longTasks.length = 0;
            window.tabletObservations.layoutShifts.length = 0;
          });
          for (let cycle = 0; cycle < 5; cycle++) {
            const started = performance.now();
            await resize(820, 1180);
            if (touch) await tap(toggle);
            else { await toggle.focus(); await page.keyboard.press('Enter'); }
            await drawer.waitFor();
            assert.equal(await close.evaluate(el => el === document.activeElement), true);
            assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
            if (touch && cycle === 0) await capture('navigation-drawer', 'dark', 820, 1180);
            await resize(1180, 820);
            assert.equal(await drawer.evaluate(el => el.open), true, 'open drawer survives rail transition');
            assert.equal(await close.evaluate(el => el === document.activeElement), true);
            if (touch) await tap(close);
            else await page.keyboard.press('Escape');
            await drawer.waitFor({ state: 'hidden' });
            await settle(page);
            assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
            assert.equal(await toggle.evaluate(el => el === document.activeElement), true);
            samples.push(performance.now() - started);
            const { metrics } = await cdp.send('Performance.getMetrics');
            counters.push(Object.fromEntries(metrics.filter(({ name }) => ['JSHeapUsedSize', 'Nodes', 'JSEventListeners'].includes(name))
              .map(({ name, value }) => [name, value])));
          }
          const observations = await page.evaluate(() => window.tabletObservations);
          report.performance.push({ product, input, operation: 'open, resize, close navigation', milliseconds: summarizeSamples(samples), counters, ...observations });
          report.continuity.push({ product, input, subject: 'navigation', cycles: samples.length });

          for (const story of await page.locator('details[data-governance-scenario]').all()) {
            const id = await story.getAttribute('data-governance-scenario');
            await resize(820, 1180);
            const summary = story.locator('summary').first();
            await tap(summary);
            await tap(story.locator('[data-story-start]'));
            await tap(story.locator('[data-story-next]'));
            const status = story.locator('[data-story-status]');
            assert.match(await status.innerText(), /2 من 4/);
            await resize(1180, 820);
            assert.match(await status.innerText(), /2 من 4/);
            assert.equal(await story.locator('[data-story-step]:not([hidden])').evaluate(el => el === document.activeElement), true);
            if (touch) await capture(`scenario-${id}`, 'dark', 1180, 820);
            await tap(story.locator('[data-story-exit]'));
            assert.equal(await summary.evaluate(el => el === document.activeElement), true);
            report.continuity.push({ product, input, subject: 'story step and focus', id });
          }

          await resize(820, 1180);
          if (product === 'firewall' || product === 'secure-chat') {
            const firewall = product === 'firewall';
            const editor = page.locator(firewall ? '#check-text' : '#composerInput');
            const draft = 'هذا نص عربي اصطناعي لاختبار بقاء المسودة أثناء تغيير اتجاه الشاشة. '.repeat(7).trim();
            await editor.fill(draft);
            const retained = await editor.inputValue();
            assert.ok(retained.length >= 250, 'a long Arabic draft was entered');
            await resize(1024, 768);
            assert.equal(await editor.inputValue(), retained);
            assert.equal(await editor.evaluate(el => el === document.activeElement), true);
            await resize(1024, 420);
            await editor.scrollIntoViewIfNeeded();
            const visible = await editor.boundingBox();
            assert.ok(visible.y < 420 && visible.y + visible.height > 0, 'focused editor stays reachable in the short viewport');
            await resize(820, 1180);
            const trigger = page.locator(firewall ? '[data-fwi-inspector-open]' : '#toggleEvidenceBtn');
            const inspector = page.locator(firewall ? '#fwi-inspector-dialog' : '#evidenceDrawer');
            await tap(trigger);
            await inspector.waitFor();
            if (touch) await capture('inspector', 'dark', 820, 1180);
            await resize(1180, 820);
            assert.equal(await inspector.evaluate(el => el.open && el.contains(document.activeElement)), true);
            await page.keyboard.press('Escape');
            await inspector.waitFor({ state: 'hidden' });
            assert.equal(await editor.inputValue(), retained);
            report.continuity.push({ product, input, subject: 'long Arabic draft, short viewport, inspector focus and dismissal' });
          }
          if (product === 'risk-engine') {
            const cell = page.locator('[data-explore-cell="2-2"]');
            await tap(cell);
            assert.equal(await cell.getAttribute('aria-pressed'), 'true');
            await resize(1180, 820);
            assert.equal(await cell.getAttribute('aria-pressed'), 'true');
            report.continuity.push({ product, input, subject: 'matrix cell' });
            await tap(page.locator('[data-risk-register] [data-assessment-id]').first());
            await tap(page.locator('[data-sim-toggle]'));
            const form = page.locator('[data-sim-form]');
            await form.locator('[name="impact"]').selectOption('3');
            const comparison = page.locator('[data-sim-comparison]');
            explicitSimulation = true;
            try {
              await tap(form.locator('button[type="submit"]'));
              await comparison.locator('table').waitFor();
            } finally { explicitSimulation = false; }
            const before = await comparison.innerText();
            await resize(820, 1180);
            assert.equal(await comparison.innerText(), before);
            const matrix = page.locator('[data-sim-output] .ai-rich-matrix-grid').first();
            await matrix.waitFor();
            const cellSizes = await matrix.locator('button').evaluateAll(buttons => buttons.map(button => {
              const { width, height } = button.getBoundingClientRect();
              return { width, height };
            }));
            assert.ok(cellSizes.length && cellSizes.every(({ width, height }) => width >= 44 && height >= 44), 'structured matrix keeps usable cell targets');
            await comparison.scrollIntoViewIfNeeded();
            if (touch) await capture('risk-comparison', 'dark', 820, 1180);
            report.continuity.push({ product, input, subject: 'deterministic simulation and comparison table' });
            if (touch) {
              const assessments = /\/app\/api\/trial\/workspace\/assessments\/(?:\?.*)?$/;
              for (const [status, state] of [[403, 'restricted'], [503, 'failed']]) {
                const loaded = Promise.withResolvers();
                const release = Promise.withResolvers();
                const intercept = async route => {
                  loaded.resolve();
                  await release.promise;
                  await route.fulfill({ status, json: { error: 'GD20_FIXTURE_READ_FAILURE' } });
                };
                await page.route(assessments, intercept, { times: 1 });
                try {
                  const requested = page.waitForRequest(assessments);
                  await page.reload({ waitUntil: 'domcontentloaded' });
                  await requested;
                  await loaded.promise;
                  if (status === 403) await capture('loading', 'dark', 820, 1180);
                  await resize(1180, 820);
                  release.resolve();
                  const recovery = page.locator(`[data-risk-resource-recovery] [data-presentation-state="${state}"]`).filter({ hasText: 'التقييمات' });
                  await recovery.first().waitFor();
                  await recovery.first().scrollIntoViewIfNeeded();
                  await capture(state, 'dark', 1180, 820, recovery.first());
                } finally {
                  release.resolve();
                  await page.unroute(assessments, intercept);
                }
                await resize(820, 1180);
                await page.reload();
                await page.locator('[data-risk-register] [data-assessment-id]').first().waitFor();
                report.continuity.push({ product, input, subject: `delayed read, rotation, ${status}, and recovery` });
              }
            }
          }
          if (product === 'human-gate') {
            await tap(page.locator('[data-approval-select]').first());
            const resource = page.locator('[data-hg-case-id]');
            const id = await resource.innerText();
            assert.ok(id.trim());
            await tap(page.locator('[data-hg-level-btn="2"]'));
            await resize(1180, 820);
            const contextView = page.locator('[data-hg-level-view="2"]');
            await contextView.waitFor();
            assert.equal(await resource.innerText(), id);
            await contextView.scrollIntoViewIfNeeded();
            if (touch) await capture('decision-context', 'dark', 1180, 820);
            for (const level of [3, 4, 1]) {
              await tap(page.locator(`[data-hg-level-btn="${level}"]`));
              await page.locator(`[data-hg-level-view="${level}"]`).waitFor();
              assert.equal(await resource.innerText(), id);
            }
            report.continuity.push({ product, input, subject: 'case identity across the four review levels' });
          }
          if (product === 'kernel') {
            const relation = page.locator('[data-kernel-map] [aria-controls="relation-ledger"]');
            await tap(relation);
            await resize(1180, 820);
            assert.equal(await relation.getAttribute('aria-pressed'), 'true');
            await page.locator('#relation-ledger').waitFor();
            report.continuity.push({ product, input, subject: 'selected relationship' });
          }
          if (product === 'ledger') {
            const event = page.locator('[data-ledger-event]').first();
            await tap(event);
            const id = await event.getAttribute('data-ledger-event');
            const body = page.locator('[data-ledger-context-body]');
            assert.equal(await body.getAttribute('data-event-id'), id);
            if (!baseline) {
              await tap(page.locator('.ledger-context-jump:visible'));
              assert.equal(await page.locator('#ledger-context-title').evaluate(el => el === document.activeElement), true);
            }
            if (touch) await capture('selected-event', 'dark', 820, 1180);
            await resize(1180, 820);
            assert.equal(await body.getAttribute('data-event-id'), id);
            await page.reload();
            await body.waitFor();
            assert.equal(await body.getAttribute('data-event-id'), id);
            report.continuity.push({ product, input, subject: 'selected event across rotation and reload' });
          }
        });
        await writeFile(join(directory, 'tablet-results.json'), JSON.stringify(report, null, 2) + '\n');
      }
    } finally {
      await cdp.detach();
      await context.close();
    }
  }
  assert.deepEqual(report.unexpectedRequests, [], 'Tablet layout and navigation generated an unexpected write');
  if (!baseline) assert.equal(report.explicitRequests.length, 2, 'Only the two explicit deterministic simulations may write');
  if (!baseline) assert.deepEqual(report.errors, [], 'Tablet browser acceptance failed. See tablet-results.json.');
  return report;
}
