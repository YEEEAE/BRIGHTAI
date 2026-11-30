// P23 capture: same-state screenshots for the pinned MagicPath revision
// (476546341477171201) and the local governance lab, at 1440x900 and 390x844.
// Read-only against MagicPath; writes only into the P23 audit evidence folder.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const out = 'Audit/p23-magicpath-shell-2026-11-30/evidence';
await mkdir(`${out}/reference`, { recursive: true });
await mkdir(`${out}/candidate`, { recursive: true });
await mkdir(`${out}/states`, { recursive: true });

const referenceUrl = 'https://designs.magicpath.ai/v1/smartly-home-5770?embed=true';
const screens = [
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
const viewports = [['1440', 1440, 900], ['390', 390, 844]];
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '4341' }, stdio: 'ignore',
});
const origin = 'http://127.0.0.1:4341';
const browser = await chromium.launch({ channel: 'chrome' });
const result = { reference: {}, candidate: {}, candidateRoutes: {}, screens: [], states: [] };

const hash = async path => createHash('sha256').update(await (await import('node:fs/promises')).readFile(path)).digest('hex');

const measure = page => page.evaluate(() => {
  const rect = selector => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
  };
  const style = (selector, props) => {
    const el = document.querySelector(selector);
    return el ? Object.fromEntries(props.map(prop => [prop, getComputedStyle(el)[prop]])) : null;
  };
  return {
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth,
    visibleHeading: document.querySelector('h1')?.textContent.trim() ?? null,
    visibleSectionHeading: [...document.querySelectorAll('h2')].find(el => el.offsetParent)?.textContent.trim() ?? null,
    sidebar: rect('.ag-sidebar'),
    topbar: rect('.ag-top'),
    content: rect('.ag-content'),
    h1: { ...rect('h1'), ...style('h1', ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing']) },
    metrics: rect('.ag-metrics'),
    metricCount: document.querySelectorAll('.ag-metric').length,
    firstPanel: rect('.ag-panel'),
    surfaces: {
      body: style('body', ['backgroundColor', 'color', 'fontFamily']),
      sidebar: style('.ag-sidebar', ['backgroundColor', 'borderInlineEndColor', 'borderLeftColor']),
      topbar: style('.ag-top', ['backgroundColor', 'borderBottomColor', 'height']),
      panel: style('.ag-panel', ['backgroundColor', 'borderColor', 'borderRadius', 'padding']),
      metric: style('.ag-metric', ['borderRadius', 'minHeight', 'padding']),
    },
    navCurrent: document.querySelector('.ag-sidebar [aria-current], .ag-sidebar .active')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
  };
});

try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(origin + '/demo/governance/')).ok) break; } catch { /* starting */ }
    if (attempt > 60) throw Error('local server did not start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  // Reference: nav 0..10 in order plus the enterprise modal. Capture nav 0 a
  // second time to measure rendering noise for the pixel-diff baseline.
  for (const [name, width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(referenceUrl, { waitUntil: 'networkidle', timeout: 120000 });
    await page.locator('aside.ag-sidebar').waitFor({ timeout: 60000 });
    await page.waitForTimeout(500);
    for (let index = 0; index < screens.length; index++) {
      await page.locator('aside.ag-sidebar button').nth(index).click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(450);
      const path = `${out}/reference/${screens[index][0]}-${name}.png`;
      await page.screenshot({ path });
      result.screens.push({ side: 'reference', viewport: name, section: screens[index][0], action: `sidebar nav ${index}`, path, sha256: await hash(path) });
    }
    await page.locator('aside.ag-sidebar button').first().click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(450);
    const repeat = `${out}/reference/01-overview-${name}-repeat.png`;
    await page.screenshot({ path: repeat });
    result.screens.push({ side: 'reference', viewport: name, section: '01-overview-repeat', action: 'sidebar nav 0 (repeat)', path: repeat, sha256: await hash(repeat) });
    const modalTrigger = page.locator('button:visible', { hasText: 'طلب تجربة مؤسسية' }).last();
    await modalTrigger.click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(450);
    const modalPath = `${out}/reference/12-modal-${name}.png`;
    await page.screenshot({ path: modalPath });
    result.screens.push({ side: 'reference', viewport: name, section: '12-modal', action: 'enterprise trigger', path: modalPath, sha256: await hash(modalPath) });
    await context.close();
  }

  // Candidate: the same 11 sections plus the modal. External sections are real
  // routes opened from the same shell.
  for (const [name, width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(origin + '/demo/governance/', { waitUntil: 'networkidle' });
    await page.locator('#overview').waitFor();
    await page.waitForTimeout(400);
    for (const [slug, key, target] of screens) {
      if (target.startsWith('/')) {
        const response = await page.goto(origin + target, { waitUntil: 'networkidle' });
        result.candidateRoutes[`${slug}-${name}`] = { status: response?.status(), url: page.url() };
      } else {
        await page.goto(origin + '/demo/governance/' + target, { waitUntil: 'networkidle' });
        await page.locator(target).waitFor();
        await page.waitForTimeout(250);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
      const path = `${out}/candidate/${slug}-${name}.png`;
      await page.screenshot({ path });
      result.screens.push({ side: 'candidate', viewport: name, section: slug, action: target.startsWith('/') ? `open ${target}` : `nav ${target}`, path, sha256: await hash(path) });
    }
    await page.goto(origin + '/demo/governance/#overview', { waitUntil: 'networkidle' });
    await page.locator('#overview').waitFor();
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    const repeat = `${out}/candidate/01-overview-${name}-repeat.png`;
    await page.screenshot({ path: repeat });
    result.screens.push({ side: 'candidate', viewport: name, section: '01-overview-repeat', action: 'reload overview (determinism)', path: repeat, sha256: await hash(repeat) });
    if (name === '390') await page.evaluate(() => { document.getElementById('governance-drawer').open = true; });
    await page.locator('#enterprise-dialog-open').click();
    if (name === '390') await page.evaluate(() => { document.getElementById('governance-drawer').open = false; });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(350);
    const modalPath = `${out}/candidate/12-modal-${name}.png`;
    await page.screenshot({ path: modalPath });
    result.screens.push({ side: 'candidate', viewport: name, section: '12-modal', action: 'enterprise trigger', path: modalPath, sha256: await hash(modalPath) });
    await page.keyboard.press('Escape');
    await context.close();
  }

  // Candidate measurements per section (fresh page per section keeps state equal).
  for (const [name, width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const measurements = {};
    for (const [slug, key, target] of screens) {
      await page.goto(origin + (target.startsWith('/') ? target : '/demo/governance/' + target), { waitUntil: 'networkidle' });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(250);
      measurements[slug] = await measure(page);
    }
    await page.goto(origin + '/demo/governance/#overview', { waitUntil: 'networkidle' });
    if (name === '390') await page.evaluate(() => { document.getElementById('governance-drawer').open = true; });
    await page.locator('#enterprise-dialog-open').click();
    if (name === '390') await page.evaluate(() => { document.getElementById('governance-drawer').open = false; });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    measurements['12-modal'] = await measure(page);
    result.candidate[name] = measurements;
    await context.close();
  }

  // Reference measurements for the overview and the dashboard states.
  for (const [name, width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(referenceUrl, { waitUntil: 'networkidle', timeout: 120000 });
    await page.locator('aside.ag-sidebar').waitFor();
    await page.waitForTimeout(400);
    result.reference[name] = { dashboard: await measure(page) };
    await page.locator('aside.ag-sidebar button').first().click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(350);
    result.reference[name].overview = await measure(page);
    await context.close();
  }

  // Action states: five firewall fixtures, approval, rejection, tamper, reset,
  // clean verification and the no-WebCrypto failure. All desktop for legibility.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const record = async (id, slug, action, expected) => {
    const status = await page.locator('#governance-status').innerText();
    const path = `${out}/states/${id}-${slug}.png`;
    await page.screenshot({ path });
    result.states.push({ id, action, expected, actual: status, path });
  };

  await page.goto(origin + '/demo/governance/#firewall', { waitUntil: 'networkidle' });
  for (const [slug, expected] of [['allow', 'ALLOW'], ['warn', 'WARN'], ['redact', 'REDACT'], ['escalate', 'ESCALATE'], ['block', 'BLOCK']]) {
    await page.locator('#firewall-sample').selectOption(slug);
    await page.locator('form[data-action="check"] button').click();
    await page.waitForTimeout(200);
    assertText(await page.locator('#firewall-result').innerText(), expected);
    await record(`firewall-${slug}`, slug, `select ${slug} + check`, expected);
  }

  await page.goto(origin + '/demo/governance/#policies', { waitUntil: 'networkidle' });
  await page.locator('#policy-pack').selectOption('supervision');
  await page.locator('form[data-action="policy"] button').click();
  await page.locator('nav a[href="#firewall"]').first().click();
  await page.locator('#firewall-sample').selectOption('allow');
  await page.locator('form[data-action="check"] button').click();
  await page.locator('nav a[href="#human-gate"]').first().click();
  await page.locator('#review-source').selectOption({ index: 1 });
  await page.locator('#review-decision').selectOption('APPROVED');
  await page.locator('form[data-action="review"] button').click();
  await page.waitForTimeout(250);
  assertText(await page.locator('#review-result').innerText(), 'APPROVED');
  await record('review-approved', 'approve', 'supervision check + APPROVED', 'APPROVED');

  await page.goto(origin + '/demo/governance/#policies', { waitUntil: 'networkidle' });
  await page.locator('#policy-pack').selectOption('supervision');
  await page.locator('form[data-action="policy"] button').click();
  await page.locator('nav a[href="#firewall"]').first().click();
  await page.locator('#firewall-sample').selectOption('allow');
  await page.locator('form[data-action="check"] button').click();
  await page.locator('nav a[href="#human-gate"]').first().click();
  await page.locator('#review-source').selectOption({ index: 1 });
  await page.locator('#review-decision').selectOption('REJECTED');
  await page.locator('form[data-action="review"] button').click();
  await page.waitForTimeout(250);
  const rejected = await page.locator('#review-result').innerText();
  assertText(rejected, 'REJECTED');
  assertText(rejected, 'مرفوض');
  await record('review-rejected', 'reject', 'supervision check + REJECTED', 'REJECTED (never APPROVED)');

  await page.goto(origin + '/demo/governance/#ledger', { waitUntil: 'networkidle' });
  await page.locator('form[data-action="record"] button').click();
  await page.locator('#governance-tamper').check();
  await page.locator('#governance-verify').click();
  await page.waitForFunction(() => document.getElementById('governance-status')?.textContent?.includes('كُشف العبث'));
  await record('ledger-tamper', 'tamper', 'record + tamper + verify', 'FAILED tamper detected');
  await page.locator('#governance-verify').click();
  await page.waitForFunction(() => document.getElementById('governance-status')?.textContent?.includes('متسقة وغير موقّعة'));
  await record('ledger-clean', 'verify-clean', 'verify after tamper reset', 'consistent unsigned copy');
  await page.locator('#governance-clear').click();
  await page.waitForTimeout(200);
  await record('ledger-reset', 'reset', 'clear session', 'lab hidden, start visible, zero metrics');
  await context.close();

  const noCrypto = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const blocked = await noCrypto.newPage();
  await blocked.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'subtle', { configurable: true, get: () => undefined });
  });
  await blocked.goto(origin + '/demo/governance/#ledger', { waitUntil: 'networkidle' });
  await blocked.locator('form[data-action="record"] button').click();
  await blocked.locator('#governance-consent').check();
  await blocked.locator('#governance-verify').click();
  await blocked.waitForTimeout(250);
  const blockedPath = `${out}/states/no-webcrypto-blocked.png`;
  await blocked.screenshot({ path: blockedPath });
  result.states.push({ id: 'no-webcrypto', action: 'record + verify with crypto.subtle removed', expected: 'BLOCKED, no digest, no download', actual: await blocked.locator('#governance-status').innerText(), path: blockedPath });
  await noCrypto.close();

  await writeFile(`${out}/CAPTURE.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ screens: result.screens.length, states: result.states.length, reference: result.reference, candidateStatus: result.candidate }, null, 2));
} finally {
  await browser.close();
  server.kill();
}

function assertText(value, expected) {
  if (!value.includes(expected)) throw Error(`Expected "${expected}" in "${value}"`);
}
