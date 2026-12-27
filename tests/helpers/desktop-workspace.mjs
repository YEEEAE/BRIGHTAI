import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';

const viewports = [[1024, 768], [1280, 720], [1366, 768], [1440, 900], [1536, 864], [1920, 1080], [2560, 1440]];
const products = ['kernel', 'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'];
const scenarios = {
  kernel: ['enterprise-use'],
  firewall: ['sensitive-data'],
  'risk-engine': ['risk-assessment'],
  'human-gate': ['human-review'],
  ledger: ['event-investigation', 'decision-trace'],
  'secure-chat': ['governed-chat'],
};

// DE-F04 — Repeatable local acceptance bounds. These are guardrails against
// regressions in the same synthetic Chrome session, not production budgets.
const PERFORMANCE_LIMITS = {
  cycles: 5,
  heapGrowthBytes: 24 * 1024 * 1024,
  domNodeGrowth: 600,
  listenerGrowth: 60,
  longTaskMaxMs: 250,
  longTaskTotalMs: 1500,
  layoutShiftSum: 0.1,
};

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// POST operations at the trial dispatch boundary and the equivalent product APIs.
const TRIAL_INFERENCE_PATH = /^\/app\/api\/trial\/workspace\/(?:ledger\/advisory|risk-advisory|firewall-advisory|approvals\/[^/]+\/(?:advisory|information-requests)|secure-chat|workflows\/[^/]+\/summary|capabilities)\/?$/;
const PRODUCT_INFERENCE_PATH = /^\/app\/api\/(?:risk-engine\/assist|secure-chat\/messages)\/?$/;
const FIREWALL_CHECK_PATH = '/app/api/trial/workspace/firewall-checks/';

// DE-F06 — Internal overflow is inspected per surface, not just via
// document.scrollWidth. Author-clipped text, tables without a scroll wrapper
// and content leaving the viewport are reported.
export async function collectInternalOverflow(page) {
  return page.evaluate(() => {
    const describe = (el) => {
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.')
        : '';
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };
    const workspace = document.querySelector('.lab-app-workspace') || document.querySelector('main');
    if (!workspace) return { checked: 0, offenders: [] };
    const offenders = [];
    const hidden = (el) => {
      if (el.closest('[hidden]') || el.closest('dialog:not([open])')) return true;
      const s = getComputedStyle(el);
      return s.display === 'none' || s.visibility === 'hidden';
    };
    const srOnly = (el) => {
      if (el.matches('.sr-only, .sc-sr, .kops-sr-only, .aigas-sr-only, .ds-skip, .skip, .ledger-context__identity')) return true;
      const s = getComputedStyle(el);
      return s.position === 'absolute' && parseFloat(s.width || '0') <= 1 && (s.overflow === 'hidden' || s.clipPath !== 'none');
    };
    const horizontalScroller = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX === 'auto' || s.overflowX === 'scroll') return true;
      }
      return false;
    };
    let checked = 0;
    for (const el of workspace.querySelectorAll('*')) {
      if (hidden(el) || srOnly(el)) continue;
      const s = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      checked++;
      const tag = el.tagName.toLowerCase();
      if (['input', 'textarea', 'select', 'option', 'br', 'hr'].includes(tag)) continue;
      if ((s.overflowX === 'hidden' || s.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 2 &&
          !el.matches('.fwi-textarea, .ai-rich-table-wrap, .ledger-context__identity, svg')) {
        offenders.push({ type: 'clipped-x', element: describe(el), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
      }
      if (!s.position.startsWith('fixed') && !horizontalScroller(el) &&
          (rect.left < -1 || rect.right > innerWidth + 1)) {
        // The Kernel architectural connector SVG is aria-hidden decoration.
        if (!(el.closest('[data-kernel-map]') && tag === 'svg') && !el.matches('path, circle, line, polyline, text')) {
          offenders.push({ type: 'outside-viewport', element: describe(el), left: Math.round(rect.left), right: Math.round(rect.right), viewport: innerWidth });
        }
      }
    }
    for (const el of workspace.querySelectorAll('table, pre, [data-sim-comparison], .ai-rich-table-wrap, .risk-drawer, .fwi-inspector, .hg-insp, .hg-ta-detail, .ledger-side')) {
      if (hidden(el) || srOnly(el)) continue;
      const s = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || !horizontalScroller(el) && s.overflowX !== 'auto' && s.overflowX !== 'scroll') {
        const parent = el.parentElement;
        if (!parent) continue;
        const pr = parent.getBoundingClientRect();
        if (rect.width > pr.width + 2) {
          offenders.push({ type: 'wider-than-parent', element: describe(el), width: Math.round(rect.width), parentWidth: Math.round(pr.width) });
        }
      }
    }
    const unique = new Map();
    for (const offender of offenders) unique.set(`${offender.type}:${offender.element}`, offender);
    return { checked, offenders: [...unique.values()].slice(0, 25) };
  });
}

async function readRuntimeCounters(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const byName = Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
  return {
    heap: byName.JSHeapUsedSize ?? 0,
    nodes: byName.Nodes ?? 0,
    listeners: byName.JSEventListeners ?? 0,
    layouts: byName.LayoutCount ?? 0,
    layoutDuration: byName.LayoutDuration ?? 0,
    taskDuration: byName.TaskDuration ?? 0,
  };
}

async function waitSettled(page) {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}

export async function auditDesktopWorkspace(context, origin, directory, { baseline = false } = {}) {
  await mkdir(directory, { recursive: true });
  const page = await context.newPage();
  const results = [];
  const layoutFailures = [];
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.addInitScript(() => {
    window.desktopObservations = { longTasks: [], layoutShifts: [] };
    for (const type of ['longtask', 'layout-shift']) {
      new PerformanceObserver(entries => {
        for (const entry of entries.getEntries()) {
          if (type === 'longtask') window.desktopObservations.longTasks.push(entry.duration);
          else if (!entry.hadRecentInput) window.desktopObservations.layoutShifts.push(entry.value);
        }
      }).observe({ type, buffered: true });
    }
  });

  // DE-F02 — Track every mutating request and AI/capability inference call.
  // Requests are tagged by the phase that triggered them so layout-driven
  // writes can be separated from explicitly authorized journeys.
  let phase = 'load';
  const writeRequests = [];
  const inferenceRequests = [];
  page.on('request', request => {
    const method = request.method();
    const url = new URL(request.url());
    const record = { phase, method, path: url.pathname };
    if (WRITE_METHODS.has(method)) writeRequests.push(record);
    if (method === 'POST' && (TRIAL_INFERENCE_PATH.test(url.pathname) || PRODUCT_INFERENCE_PATH.test(url.pathname))) inferenceRequests.push(record);
  });

  try {
    for (const product of [...products, 'settings']) {
      phase = 'load';
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await page.goto(new URL(product === 'settings' ? '/app/settings/' : `/app/lab/${product}/`, origin).href);
      await page.locator('main h1').waitFor();
      if (product !== 'settings') await page.locator('[data-lab-workspace]').waitFor();
      if (product !== 'settings') {
        // A previous run may have persisted dark; the toggle is the only API used.
        if (await page.evaluate(() => document.body.dataset.aigasTheme === 'dark')) {
          await page.locator('[data-lab-theme-toggle]').click();
        }
      }
      const result = {
        product, layouts: [], stories: [], axe: [], themeToggle: null,
        internalOverflow: [], performanceGate: null,
      };

      // ── DE-F05: Exercise the real theme control and persistence ──────────
      if (product !== 'settings') {
        phase = 'theme';
        const toggle = page.locator('[data-lab-theme-toggle]');
        await toggle.waitFor({ state: 'visible' });
        const initial = {
          theme: await page.evaluate(() => document.body.dataset.aigasTheme),
          pressed: await toggle.getAttribute('aria-pressed'),
        };
        assert.equal(initial.theme, 'light', `${product} starts light`);
        assert.equal(initial.pressed, 'false', `${product} toggle reflects light`);
        await toggle.click();
        await waitSettled(page);
        const dark = await page.evaluate(() => ({
          theme: document.body.dataset.aigasTheme,
          colorScheme: getComputedStyle(document.body).colorScheme,
          chipBackground: getComputedStyle(document.querySelector('[data-lab-connection]')).backgroundColor,
          stored: JSON.parse(localStorage.getItem('brightai:prefs:v1') ?? 'null')?.theme ?? null,
        }));
        assert.equal(dark.theme, 'dark', `${product} toggle switches to dark`);
        assert.match(dark.colorScheme, /dark/, `${product} dark color-scheme`);
        assert.equal(dark.stored, 'dark', `${product} theme stored locally`);
        assert.equal(await toggle.getAttribute('aria-pressed'), 'true', `${product} toggle reflects dark`);
        await page.reload();
        await page.locator('main h1').waitFor();
        if (product !== 'settings') await page.locator('[data-lab-workspace]').waitFor();
        assert.equal(await page.evaluate(() => document.body.dataset.aigasTheme), 'dark', `${product} restores dark after reload`);
        await page.locator('[data-lab-theme-toggle]').click();
        await waitSettled(page);
        assert.equal(await page.evaluate(() => document.body.dataset.aigasTheme), 'light', `${product} returns to light`);
        await page.reload();
        await page.locator('main h1').waitFor();
        if (product !== 'settings') await page.locator('[data-lab-workspace]').waitFor();
        assert.equal(await page.evaluate(() => document.body.dataset.aigasTheme), 'light', `${product} restores light after reload`);
        assert.equal(await page.locator('[data-lab-theme-toggle]').getAttribute('aria-pressed'), 'false');
        result.themeToggle = {
          exercised: true,
          initial, dark, restored: 'light',
          requestsDuringTheme: writeRequests.filter(entry => entry.phase === 'theme').length,
        };
      }

      const countersBefore = await cdp.send('Memory.getDOMCounters');

      // ── Layout matrix + real theme switches + internal overflow ──────────
      for (const theme of ['light', 'dark']) {
        phase = 'theme';
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        if (product !== 'settings') {
          const current = await page.evaluate(() => document.body.dataset.aigasTheme);
          if (current !== theme) await page.locator('[data-lab-theme-toggle]').click();
        } else {
          await page.locator(`input[name="theme"][value="${theme}"]`).check();
        }
        await waitSettled(page);
        phase = 'layout';
        for (const [width, height] of viewports) {
          await page.setViewportSize({ width, height });
          await page.evaluate(() => scrollTo(0, 0));
          await waitSettled(page);
          const layout = await page.evaluate(() => {
            const rect = selector => {
              const box = document.querySelector(selector)?.getBoundingClientRect();
              return box ? { width: Math.round(box.width), top: Math.round(box.top), bottom: Math.round(box.bottom) } : null;
            };
            return {
              overflow: document.documentElement.scrollWidth - innerWidth,
              main: rect('main'),
              sidebar: rect('.lab-app-sidebar'),
              topbar: rect('.lab-app-top'),
              workspace: rect('[data-lab-workspace]'),
              story: rect('[data-governance-stories]'),
            };
          });
          result.layouts.push({ theme, width, height, ...layout });
          if (!baseline) {
            assert.ok(layout.overflow <= 1, `${product} overflow at ${width} ${theme}`);
            if (product !== 'settings' && width === 1024) assert.ok(layout.sidebar.width < 220);
            if (product !== 'settings' && width === 2560) assert.ok(layout.main.width > 1500);
          }
          if (!baseline && (width === 1024 || width === 1440 || (width === 2560 && theme === 'light'))) {
            const report = await collectInternalOverflow(page);
            result.internalOverflow.push({ theme, width, ...report });
            if (report.offenders.length) layoutFailures.push({ product, theme, width, offenders: report.offenders });
          }
          if (!baseline) await page.screenshot({ path: join(directory, `${product}-${width}-${theme}.png`) });
        }
        phase = 'layout';
        await page.setViewportSize({ width: 1440, height: 900 });
        await waitSettled(page);
        const audit = await new AxeBuilder({ page })
          .include(product === 'settings' ? 'body' : '.lab-app')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const violations = audit.violations.map(({ id, impact, nodes }) => ({
          id, impact, targets: nodes.map(({ target }) => target),
        }));
        result.axe.push({ theme, violations });
        if (!baseline) {
          // DE-F01 — Hard gate: no unrestricted exception list. Every new
          // accessibility violation blocks the desktop acceptance run.
          if (violations.length) layoutFailures.push({ product, theme, violations });
        }
      }
      if (product !== 'settings') {
        phase = 'theme';
        if (await page.evaluate(() => document.body.dataset.aigasTheme === 'dark')) {
          await page.locator('[data-lab-theme-toggle]').click();
          await waitSettled(page);
        }
      }
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });

      // ── Keyboard shortcuts from G-D19 (kept intact) ──────────────────────
      if (!baseline && product !== 'settings') {
        phase = 'layout';
        const shortcut = page.getByRole('link', { name: 'انتقل إلى أدوات المنتج' });
        await shortcut.focus();
        await page.keyboard.press('Enter');
        const destination = page.locator('#lab-product-start');
        assert.equal(await destination.evaluate(el => document.activeElement === el), true);
        const contentTop = (await destination.boundingBox()).y;
        const bar = await page.locator('.lab-app-top').boundingBox();
        assert.ok(contentTop >= bar.y + bar.height - 1, `${product} anchor behind topbar`);
        result.jump = { destinationTop: contentTop, topbarBottom: bar.y + bar.height };
        if (product === 'firewall') {
          await page.setViewportSize({ width: 1920, height: 1080 });
          await waitSettled(page);
          const editor = await page.locator('[data-fwi-console]').boundingBox();
          const decision = await page.locator('[data-check-result]').boundingBox();
          assert.ok(Math.abs(editor.y - decision.y) < editor.height && editor.x !== decision.x,
            'Desktop editor and enforcement result should occupy neighboring columns');
          result.inspectionColumns = { editor, decision };
          await page.setViewportSize({ width: 1440, height: 900 });
        }
        if (product === 'ledger') {
          const event = page.locator('[data-ledger-event]').first();
          await event.click();
          const list = await page.getByRole('region', { name: 'أحداث الجلسة' }).boundingBox();
          const side = await page.locator('.ledger-side').boundingBox();
          assert.ok(list.x !== side.x && Math.abs(list.y - side.y) <= 1, 'Event list and context occupy adjacent columns');
          result.ledgerColumns = { list, side };
        }
        await page.setViewportSize({ width: 1440, height: 900 });
        await waitSettled(page);
        const railToggle = page.locator('.lab-toggle');
        await railToggle.focus();
        await page.keyboard.press('Enter');
        assert.equal(await railToggle.getAttribute('aria-expanded'), 'false');
        await page.keyboard.press('Enter');
        assert.equal(await railToggle.getAttribute('aria-expanded'), 'true');
      }

      // ── DE-F03: Complete the seven scenario journeys ─────────────────────
      if (!baseline && product !== 'settings') {
        phase = 'journey';
        await page.setViewportSize({ width: 1440, height: 900 });
        await waitSettled(page);
        for (const id of scenarios[product] ?? []) {
          const story = page.locator(`[data-governance-scenario="${id}"]`);
          const summary = story.locator('summary').first();
          if (!(await story.evaluate(el => el.open))) await summary.click();
          const status = story.locator('[data-story-status]');
          await story.locator('[data-story-start]').click();
          assert.match(await status.innerText(), /1 من 4/, `${id} starts at step 1`);
          assert.equal(await story.locator('[data-story-start]').isHidden(), true);
          await story.locator('[data-story-next]').click();
          assert.match(await status.innerText(), /2 من 4/, `${id} advances to step 2`);
          assert.equal(await story.locator('[data-story-step]:not([hidden])').evaluate(el => document.activeElement === el), true,
            `${id} moves focus to the active step`);
          await story.locator('[data-story-back]').click();
          assert.match(await status.innerText(), /1 من 4/, `${id} returns to step 1`);
          assert.equal(await story.locator('[data-story-next]').isEnabled(), true);
          if (id === 'sensitive-data') await story.locator('input[type=radio][value=pii]').check();
          await story.locator('[data-story-next]').click();
          assert.match(await status.innerText(), /2 من 4/);

          let path = 'skip';
          let resultHref = null;
          if (id === 'sensitive-data') {
            await story.locator('[data-story-transfer]').click();
            const editorText = await page.locator('#check-text').inputValue();
            assert.ok(editorText.length > 0, 'Firewall scenario transfers a synthetic example');
            phase = 'firewall-explicit-check';
            try {
              await page.locator('#inspectBtn').click();
              await story.locator('[data-story-firewall-result]').waitFor({ timeout: 20000 });
            } finally { phase = 'journey'; }
            assert.match(await status.innerText(), /القرار المسجل/, 'Firewall scenario binds the recorded decision');
            resultHref = await story.locator('[data-story-firewall-result]').getAttribute('href');
            assert.match(String(resultHref), /check=/, 'Firewall scenario links to the recorded check');
            await story.locator('[data-story-next]').click();
            assert.match(await status.innerText(), /3 من 4/);
            await story.locator('[data-story-next]').click();
            path = 'full';
          } else {
            // Try to advance using the actual workspace observation; where the
            // prerequisite record does not exist yet, use the explicit skip
            // path and still verify progress, back, restart and exit.
            await story.locator('[data-story-next]').click();
            await waitSettled(page);
            if (/3 من 4/.test(await status.innerText())) {
              path = 'full';
              await story.locator('[data-story-next]').click();
            }
          }
          if (path === 'skip') {
            await story.locator('[data-story-skip]').click();
            assert.match(await status.innerText(), /4 من 4/, `${id} skip reaches the final step`);
            assert.match(await status.innerText(), /تخطيت الإجراء/);
          } else {
            assert.match(await status.innerText(), /4 من 4/, `${id} completes the four-step guide`);
          }
          assert.equal(await story.locator('[data-story-next]').isHidden(), true, `${id} next hidden on final step`);
          assert.equal(await story.locator('[data-story-back]').isEnabled(), true, `${id} back enabled on final step`);
          await story.locator('[data-story-back]').click();
          assert.match(await status.innerText(), /3 من 4/, `${id} back from final step`);
          await story.locator('[data-story-reset]').click();
          assert.match(await status.innerText(), /1 من 4/, `${id} restart returns to step 1`);
          await story.locator('[data-story-next]').click();
          assert.match(await status.innerText(), /2 من 4/, `${id} restarts cleanly`);
          await story.locator('[data-story-exit]').click();
          assert.match(await summary.evaluate(el => el.parentElement.open ? 'open' : 'closed'), /closed/, `${id} exit closes the guide`);
          assert.equal(await story.locator('[data-story-progress]').isHidden(), true);
          assert.equal(await summary.evaluate(el => document.activeElement === el), true, `${id} exit restores focus to summary`);
          result.stories.push({ id, path, steps: 4, resultHref });
        }
      }

      // ── DE-F04: Repeated panel interactions + measurable bounds ──────────
      if (!baseline && product !== 'settings') {
        phase = 'layout';
        await page.evaluate(() => {
          window.desktopObservations.longTasks.length = 0;
          window.desktopObservations.layoutShifts.length = 0;
        });
        const measure = async () => ({
          ...await readRuntimeCounters(cdp),
          observations: await page.evaluate(() => ({
            longTasks: [...window.desktopObservations.longTasks],
            layoutShifts: [...window.desktopObservations.layoutShifts],
          })),
        });
        const samples = [];
        for (let cycle = 0; cycle < PERFORMANCE_LIMITS.cycles; cycle++) {
          const railToggle = page.locator('.lab-toggle');
          await railToggle.click();
          await railToggle.click();
          const account = page.locator('[data-workspace-account]:visible').first();
          if (await account.count()) {
            await account.locator('summary').click();
            await page.keyboard.press('Escape');
          }
          const story = page.locator('[data-governance-scenarios] details').first();
          if (await story.count()) {
            const summary = story.locator('summary').first();
            if (!(await story.evaluate(el => el.open))) await summary.click();
            await story.locator('[data-story-start]').click();
            await story.locator('[data-story-exit]').click();
          }
          await waitSettled(page);
          samples.push(await measure());
        }
        const warm = samples[0];
        const last = samples.at(-1);
        const heapGrowth = Math.max(0, last.heap - warm.heap);
        const nodeGrowth = Math.max(0, last.nodes - warm.nodes);
        const listenerGrowth = Math.max(0, last.listeners - warm.listeners);
        const longTasks = last.observations.longTasks;
        const layoutShiftSum = last.observations.layoutShifts.reduce((sum, value) => sum + value, 0);
        const gate = {
          ...PERFORMANCE_LIMITS,
          samples: samples.map(({ heap, nodes, listeners, layouts, layoutDuration, taskDuration }) => ({
            heap, nodes, listeners, layouts, layoutDuration, taskDuration,
          })),
          heapGrowth, nodeGrowth, listenerGrowth,
          longTaskCount: longTasks.length,
          longTaskMaxMs: longTasks.length ? Math.max(...longTasks) : 0,
          longTaskTotalMs: longTasks.reduce((sum, value) => sum + value, 0),
          layoutShiftSum,
          domCounters: { before: countersBefore, after: await cdp.send('Memory.getDOMCounters') },
          listenersChanged: listenerGrowth !== 0,
        };
        result.performanceGate = gate;
        assert.ok(heapGrowth <= PERFORMANCE_LIMITS.heapGrowthBytes, `${product} heap growth ${heapGrowth}`);
        assert.ok(nodeGrowth <= PERFORMANCE_LIMITS.domNodeGrowth, `${product} DOM node growth ${nodeGrowth}`);
        assert.ok(listenerGrowth <= PERFORMANCE_LIMITS.listenerGrowth, `${product} listener growth ${listenerGrowth}`);
        assert.ok(gate.longTaskMaxMs <= PERFORMANCE_LIMITS.longTaskMaxMs, `${product} long task ${gate.longTaskMaxMs}`);
        assert.ok(gate.longTaskTotalMs <= PERFORMANCE_LIMITS.longTaskTotalMs, `${product} total long tasks ${gate.longTaskTotalMs}`);
        assert.ok(layoutShiftSum <= PERFORMANCE_LIMITS.layoutShiftSum, `${product} layout shifts ${layoutShiftSum}`);
      }

      const { metrics } = await cdp.send('Performance.getMetrics');
      result.performance = {
        ...await page.evaluate(() => window.desktopObservations),
        metrics: Object.fromEntries(metrics.filter(metric => ['JSHeapUsedSize', 'LayoutCount', 'LayoutDuration', 'TaskDuration', 'Nodes', 'JSEventListeners'].includes(metric.name))
          .map(({ name, value }) => [name, value])),
      };
      results.push(result);
      await writeFile(join(directory, 'desktop-results.json'), JSON.stringify({
        results, writeRequests, inferenceRequests, layoutFailures,
      }, null, 2));
    }

    // DE-F02 — Only explicit deterministic Firewall checks may write during a
    // journey; no layout/theme/navigation phase may write or call AI.
    const authorized = writeRequests.filter(entry => entry.phase === 'firewall-explicit-check' && entry.method === 'POST' && entry.path === FIREWALL_CHECK_PATH);
    assert.equal(authorized.length, baseline ? 0 : 1, 'exactly one explicit Firewall check is expected in the active audit');
    assert.deepEqual(writeRequests, authorized, 'unexpected write during the desktop audit');
    assert.deepEqual(inferenceRequests, [], `inference requests detected: ${JSON.stringify(inferenceRequests)}`);
    await writeFile(join(directory, 'desktop-results.json'), JSON.stringify({
      results, writeRequests, inferenceRequests, layoutFailures,
    }, null, 2));
    assert.deepEqual(layoutFailures, [], 'Desktop accessibility or internal overflow gate failed. See desktop-results.json.');
  } finally {
    await cdp.detach();
    await page.close();
  }
}
