// P12 parity capture: same-state screenshots for the pinned MagicPath revision
// (476546341477171201) and the local candidate at 1440×952 and 390×796.
// Read-only against MagicPath; writes only into Audit evidence folders.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const evidence = 'Audit/p12-magicpath-parity-2026-11-30/evidence';
await mkdir(evidence + '/reference', { recursive: true });
await mkdir(evidence + '/candidate', { recursive: true });

const sections = [
  ['01-overview', 'overview', '#overview'],
  ['02-kernel', 'kernel', '#kernel'],
  ['03-firewall', 'firewall', '#firewall'],
  ['04-risk-engine', 'risk-engine', '#risk-engine'],
  ['05-human-gate', 'human-gate', '#human-gate'],
  ['06-ledger', 'ledger', '#ledger'],
  ['07-secure-chat', 'secure', '/demo/secure-chat/'],
  ['08-registry', 'inventory', '#inventory'],
  ['09-policy-packs', 'policies', '#policies'],
  ['10-developer-workbench', 'workbench', '/demo/developer-workbench/'],
  ['11-trust-center', 'trust', '/trust/'],
];

const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '4336' }, stdio: 'ignore',
});
const origin = 'http://127.0.0.1:4336';
const browser = await chromium.launch({ channel: 'chrome' });
const result = { reference: {}, candidate: {}, screenshots: [] };

async function hash(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex');
}

async function measure(page, isReference) {
  return page.evaluate(isRef => {
    const rect = selector => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), width: Math.round(r.width), height: Math.round(r.height) };
    };
    const h1 = document.querySelector('h1');
    return {
      docWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      bodyBg: getComputedStyle(document.body).backgroundColor,
      h1: h1 ? { px: getComputedStyle(h1).fontSize, weight: getComputedStyle(h1).fontWeight, text: h1.textContent.trim() } : null,
      sidebar: rect(isRef ? 'aside.ag-sidebar' : '.ag-sidebar'),
      font: getComputedStyle(document.body).fontFamily,
      focus: document.activeElement?.id || document.activeElement?.tagName,
    };
  }, isReference);
}

try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(origin + '/demo/governance/')).ok) break; } catch { /* starting */ }
    if (attempt > 60) throw Error('local server did not start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  // Reference: 11 nav buttons + the enterprise modal, desktop and mobile.
  for (const [label, width, height, viewportName] of [
    ['reference-desktop', 1440, 952, '1440'],
    ['reference-mobile', 390, 796, '390'],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto('https://designs.magicpath.ai/v1/smartly-home-5770?embed=true', { waitUntil: 'networkidle', timeout: 90000 });
    await page.locator('aside.ag-sidebar').waitFor();
    result.reference[viewportName] = { title: await page.title(), ...(await measure(page, true)) };
    for (const [index, [slug]] of sections.entries()) {
      if (viewportName === '390' && index === 6) continue; // Secure Chat is a separate host page.
      const button = page.locator('aside.ag-sidebar button').nth(index);
      await button.click();
      await page.waitForTimeout(450);
      const path = `${evidence}/reference/${slug}-${viewportName}.png`;
      await page.screenshot({ path, fullPage: false });
      result.screenshots.push({ side: 'reference', viewport: viewportName, section: slug, path, sha256: await hash(path) });
    }
    if (viewportName === '1440') {
      await page.locator('aside.ag-sidebar button').last().click();
      await page.waitForTimeout(300);
      const path = `${evidence}/reference/12-modal-1440.png`;
      await page.screenshot({ path });
      result.screenshots.push({ side: 'reference', viewport: viewportName, section: '12-modal', path, sha256: await hash(path) });
    }
    await context.close();
  }

  // Candidate: same 11 screens + modal, desktop and mobile.
  for (const [width, height, viewportName] of [[1440, 952, '1440'], [390, 796, '390']]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(origin + '/demo/governance/#overview');
    await page.locator('#overview').waitFor();
    result.candidate[viewportName] = { ...(await measure(page, false)) };
    for (const [slug, key, target] of sections) {
      if (target.startsWith('/')) {
        await page.goto(origin + target);
      } else {
        const go = await page.goto(origin + '/demo/governance/' + target);
        if (!go) await page.reload();
        await page.locator(target).waitFor();
      }
      await page.waitForTimeout(150);
      const path = `${evidence}/candidate/${slug}-${viewportName}.png`;
      await page.screenshot({ path });
      result.screenshots.push({ side: 'candidate', viewport: viewportName, section: slug, path, sha256: await hash(path) });
    }
    if (viewportName === '1440') {
      await page.goto(origin + '/demo/governance/#overview');
      await page.locator('#overview').waitFor();
      await page.locator('#enterprise-dialog-open').click();
      await page.waitForTimeout(300);
      const path = `${evidence}/candidate/12-modal-1440.png`;
      await page.screenshot({ path });
      result.screenshots.push({ side: 'candidate', viewport: viewportName, section: '12-modal', path, sha256: await hash(path) });
      await page.keyboard.press('Escape');
    }
    await context.close();
  }

  await (await import('node:fs/promises')).writeFile(`${evidence}/PARITY-MEASUREMENTS.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ reference: result.reference, candidate: result.candidate, screenshots: result.screenshots.length }, null, 2));
} finally {
  await browser.close();
  server.kill();
}
