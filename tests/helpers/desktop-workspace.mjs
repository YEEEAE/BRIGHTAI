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

export async function auditDesktopWorkspace(context, origin, directory, { baseline = false } = {}) {
  await mkdir(directory, { recursive: true });
  const page = await context.newPage();
  const results = [];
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
  let inspectionWrites = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && /\/(?:capabilities|advisory|secure-chat|firewall-checks)\//.test(new URL(request.url()).pathname)) {
      inspectionWrites++;
    }
  });

  try {
    for (const product of [...products, 'settings']) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(new URL(product === 'settings' ? '/app/settings/' : `/app/lab/${product}/`, origin).href);
      await page.locator('main h1').waitFor();
      if (product !== 'settings') await page.locator('[data-lab-workspace]').waitFor();
      const result = { product, layouts: [], stories: [], axe: [] };
      const countersBefore = await cdp.send('Memory.getDOMCounters');

      for (const theme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await page.evaluate(theme => { document.body.dataset.aigasTheme = theme; }, theme);
        for (const [width, height] of viewports) {
          await page.setViewportSize({ width, height });
          await page.evaluate(() => scrollTo(0, 0));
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
          if (!baseline) await page.screenshot({ path: join(directory, `${product}-${width}-${theme}.png`) });
        }
        await page.setViewportSize({ width: 1440, height: 900 });
        const audit = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        result.axe.push({ theme, violations: audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })) });
      }

      if (!baseline && product !== 'settings') {
        const shortcut = page.getByRole('link', { name: 'انتقل إلى أدوات المنتج' });
        await shortcut.focus();
        await page.keyboard.press('Enter');
        const destination = page.locator('#lab-product-start');
        assert.equal(await destination.evaluate(el => document.activeElement === el), true);
        const contentTop = (await destination.boundingBox()).y;
        const bar = await page.locator('.lab-app-top').boundingBox();
        assert.ok(contentTop >= bar.y + bar.height - 1, `${product} anchor behind topbar`);
        if (product === 'firewall') {
          await page.setViewportSize({ width: 1920, height: 1080 });
          const editor = await page.locator('[data-fwi-console]').boundingBox();
          const decision = await page.locator('[data-check-result]').boundingBox();
          assert.ok(Math.abs(editor.y - decision.y) < editor.height && editor.x !== decision.x,
            'Desktop editor and enforcement result should occupy neighboring columns');
          await page.setViewportSize({ width: 1440, height: 900 });
        }
        const railToggle = page.locator('.lab-toggle');
        await railToggle.focus();
        await page.keyboard.press('Enter');
        assert.equal(await railToggle.getAttribute('aria-expanded'), 'false');
        await page.keyboard.press('Enter');
        assert.equal(await railToggle.getAttribute('aria-expanded'), 'true');
      }

      for (const id of scenarios[product] ?? []) {
        const story = page.locator(`[data-governance-scenario="${id}"]`);
        const summary = story.locator('summary').first();
        const observations = [];
        for (let repeat = 0; repeat < 5; repeat++) {
          const started = performance.now();
          await summary.focus();
          await page.keyboard.press('Enter');
          await story.locator('[data-story-start]').click();
          await story.locator('[data-story-next]').click();
          assert.match(await story.locator('[data-story-status]').innerText(), /2 من 4/);
          const elapsed = performance.now() - started;
          if (!baseline && repeat === 0) await story.screenshot({ path: join(directory, `story-${id}.png`) });
          await story.locator('[data-story-back]').click();
          await story.locator('[data-story-exit]').click();
          observations.push(elapsed);
        }
        const sorted = [...observations].sort((a, b) => a - b);
        result.stories.push({ id, samplesMs: observations, min: sorted[0], median: sorted[2], max: sorted[4] });
      }
      result.domCounters = { before: countersBefore, after: await cdp.send('Memory.getDOMCounters') };
      const { metrics } = await cdp.send('Performance.getMetrics');
      result.performance = {
        ...await page.evaluate(() => window.desktopObservations),
        metrics: Object.fromEntries(metrics.filter(metric => ['JSHeapUsedSize', 'LayoutCount', 'LayoutDuration', 'TaskDuration'].includes(metric.name))
          .map(({ name, value }) => [name, value])),
      };
      results.push(result);
      await writeFile(join(directory, 'desktop-results.json'), JSON.stringify({ results, inspectionWrites }, null, 2));
    }
    assert.equal(inspectionWrites, 0);
  } finally {
    await cdp.detach();
    await page.close();
  }
}
