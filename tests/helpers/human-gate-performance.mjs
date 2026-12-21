// Local Chromium measurements. Heap values include the entire page and are
// observations, not a leak verdict. Run only against the synthetic fixture.
export async function measureHumanGate(page, receiptKey) {
  const session = await page.context().newCDPSession(page);
  await session.send('Performance.enable');
  const snapshot = async () => {
    await session.send('HeapProfiler.collectGarbage');
    const metrics = Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    const dom = await session.send('Memory.getDOMCounters');
    return { heapBytes: metrics.JSHeapUsedSize, nodes: dom.nodes, listeners: dom.jsEventListeners };
  };
  const summary = samples => {
    const sorted = [...samples].sort((a, b) => a - b);
    return { samples, min: sorted[0], median: sorted[Math.floor(sorted.length / 2)], max: sorted.at(-1) };
  };
  try {
    const before = await snapshot();
    await page.evaluate(() => {
      window.__hgPerf = { longTasks: [], shifts: [], observers: [] };
      for (const type of ['longtask', 'layout-shift']) {
        if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
        const observer = new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (type === 'longtask') window.__hgPerf.longTasks.push(entry.duration);
            else if (!entry.hadRecentInput) window.__hgPerf.shifts.push(entry.value);
          }
        });
        observer.observe({ type });
        window.__hgPerf.observers.push(observer);
      }
    });
    const ui = await page.evaluate(async () => {
      const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const samples = {};
      const run = async (name, action) => {
        samples[name] = [];
        for (let i = 0; i < 5; i++) {
          const start = performance.now();
          action(i);
          await frame();
          samples[name].push(performance.now() - start);
        }
      };
      const click = selector => {
        const el = document.querySelector(selector);
        if (!el) throw new Error('Missing performance target ' + selector);
        el.click();
      };
      await run('levelSwitch', () => { click('[data-hg-level-btn="3"]'); click('[data-hg-level-btn="4"]'); });
      await run('metadataDisclosure', () => { click('[data-hg-ta-metadata-toggle]'); click('[data-hg-ta-metadata-toggle]'); });
      await run('metadataSearch', i => {
        const input = document.querySelector('[data-hg-ta-metadata-search]');
        input.value = i % 2 ? '' : 'approval_id';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await run('eventSelection', () => click('[data-hg-ta-verify-list] [data-hg-ta-event]'));
      await run('inspectorCycle', () => { click('[data-hg-level-btn="3"]'); click('[data-hg-level-btn="4"]'); });
      for (let i = 0; i < 20; i++) {
        click('[data-hg-level-btn="3"]');
        click('[data-hg-level-btn="4"]');
      }
      await frame();
      return samples;
    });
    const receipt = [];
    let reads = 0;
    const onRequest = request => { if (request.url().includes('/workspace/receipts/')) reads++; };
    page.on('request', onRequest);
    try {
      for (let i = 0; i < 5; i++) {
        await page.locator('[data-hg-ta-receipt-key]').fill(receiptKey);
        const start = performance.now();
        const response = page.waitForResponse(r => r.url().includes('/workspace/receipts/' + receiptKey));
        await page.locator('[data-hg-ta-receipt-check]').click();
        await response;
        await page.locator('[data-hg-ta-receipt-result][data-state="DONE"]').waitFor();
        receipt.push(performance.now() - start);
      }
    } finally { page.off('request', onRequest); }
    const checkpoints = [];
    for (let round = 0; round < 3; round++) {
      await page.evaluate(async () => {
        for (let i = 0; i < 10; i++) {
          document.querySelector('[data-hg-level-btn="3"]').click();
          document.querySelector('[data-hg-level-btn="4"]').click();
        }
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      checkpoints.push(await snapshot());
    }
    await page.locator('[data-hg-ta-metadata-search]').fill('');
    const observed = await page.evaluate(() => {
      const data = window.__hgPerf;
      data.observers.forEach(observer => observer.disconnect());
      delete window.__hgPerf;
      return { longTasks: data.longTasks, layoutShifts: data.shifts };
    });
    const after = await snapshot();
    const navigation = await measureLedgerNavigation(page);
    return {
      uiMs: Object.fromEntries(Object.entries(ui).map(([key, values]) => [key, summary(values)])),
      receiptMs: summary(receipt), receiptRequests: reads, ledgerNavigationMs: summary(navigation),
      before, checkpoints, after, ...observed,
      scope: 'Local Chromium fixture, five samples per operation. Heap and listener counts include the whole page.',
    };
  } finally { await session.detach(); }
}

async function measureLedgerNavigation(source) {
  const page = await source.context().newPage();
  const samples = [];
  try {
    await page.goto(source.url());
    for (let i = 0; i < 5; i++) {
      const level = page.locator('[data-hg-level-btn="4"]');
      await level.waitFor({ state: 'visible' });
      await level.click();
      const link = page.locator('[data-hg-ta-links] a[href*="/app/lab/ledger/"]').first();
      await link.waitFor({ state: 'visible' });
      const start = performance.now();
      await link.click();
      await page.waitForURL('**/app/lab/ledger/**', { waitUntil: 'domcontentloaded' });
      await page.locator('main').waitFor({ state: 'visible' });
      samples.push(performance.now() - start);
      await page.goBack({ waitUntil: 'domcontentloaded' });
    }
    return samples;
  } finally { await page.close(); }
}

// Inspect Chromium's accessibility tree and exercise the keyboard at narrow
// widths. This complements axe and still requires a human screen reader review.
export async function inspectHumanGateAccessibility(page) {
  const session = await page.context().newCDPSession(page);
  const original = page.viewportSize();
  try {
    await session.send('DOM.enable');
    await session.send('Accessibility.enable');
    const { root } = await session.send('DOM.getDocument');
    const targets = [
      ['[data-hg-ta-heading]', 'heading'],
      ['[data-hg-ta-metadata-toggle]', 'button'],
      ['[data-hg-ta-metadata-search]', 'searchbox'],
      ['[data-hg-ta-receipt-key]', 'textbox'],
      ['[data-hg-ta-copy-status]', 'status'],
    ];
    const semantics = [];
    for (const [selector, role] of targets) {
      const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector });
      if (!nodeId) throw new Error('Missing accessibility target ' + selector);
      const { nodes } = await session.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
      const node = nodes.find(item => !item.ignored);
      if (node?.role?.value !== role) throw new Error('Unexpected accessibility role for ' + selector);
      if (role !== 'status' && !node.name?.value) throw new Error('Missing accessible name for ' + selector);
      semantics.push({ selector, role, name: node.name?.value ?? null });
    }
    const toggle = page.locator('[data-hg-ta-metadata-toggle]');
    const search = page.locator('[data-hg-ta-metadata-search]');
    await toggle.focus();
    await page.keyboard.press('Space');
    if (await toggle.getAttribute('aria-expanded') !== 'false') throw new Error('Disclosure did not close');
    await page.keyboard.press('Enter');
    await search.focus();
    await page.keyboard.type('approval_id');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Backspace');
    await toggle.focus();
    if (!await toggle.evaluate(el => el === document.activeElement)) throw new Error('Focus was lost');
    const reflow = [];
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [320, 375, 640]) {
      await page.setViewportSize({ width, height: 900 });
      const result = await page.evaluate(() => ({
        rtl: document.documentElement.dir === 'rtl',
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        noOverflow: document.documentElement.scrollWidth <= innerWidth,
      }));
      if (!result.rtl || !result.reducedMotion || !result.noOverflow) throw new Error('Reflow failed at ' + width);
      reflow.push({ width, ...result });
    }
    return { semantics, reflow, keyboard: 'PASS', screenReader: 'AX tree inspected, human screen reader session not run' };
  } finally {
    if (original) await page.setViewportSize(original);
    await session.detach();
  }
}
