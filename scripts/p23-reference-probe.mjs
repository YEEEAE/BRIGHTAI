// P23 reference probe: read the pinned MagicPath revision 476546341477171201
// only. Captures the rendered app (no MagicPath wrapper) at 1440x900 and
// 390x844, one screenshot per nav section plus the enterprise modal, and dumps
// the overview DOM/computed styles used to implement the shell.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const out = 'Audit/p23-magicpath-shell-2026-11-30/evidence/reference';
await mkdir(out, { recursive: true });
const url = 'https://designs.magicpath.ai/v1/smartly-home-5770?embed=true';
const browser = await chromium.launch({ channel: 'chrome' });
const report = { url, viewports: {}, screens: [] };

for (const [vp, width, height] of [['1440', 1440, 900], ['390', 390, 844]]) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 120000 });
  await page.locator('aside.ag-sidebar').waitFor({ timeout: 60000 });
  await page.waitForTimeout(600);

  const navs = await page.locator('aside.ag-sidebar button').evaluateAll(buttons =>
    buttons.map((button, index) => ({
      index,
      label: button.textContent.replace(/\s+/g, ' ').trim(),
      cls: button.className,
    })));
  report.viewports[vp] = {
    status: response?.status(),
    navs,
    metaRevision: await page.locator('meta[name="magicpath-published-revision"]').getAttribute('content').catch(() => null),
    docTitle: await page.title(),
  };

  const measure = () => page.evaluate(() => {
    const rect = element => {
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    };
    const style = (element, props) => element ? Object.fromEntries(props.map(p => [p, getComputedStyle(element)[p]])) : null;
    return {
      viewport: { width: innerWidth, height: innerHeight },
      scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      sidebar: rect(document.querySelector('.ag-sidebar')),
      top: rect(document.querySelector('.ag-top')),
      content: rect(document.querySelector('.ag-content')),
      h1: { text: document.querySelector('h1')?.textContent.trim(), ...rect(document.querySelector('h1')), ...style(document.querySelector('h1'), ['fontSize', 'fontWeight', 'lineHeight', 'fontFamily']) },
      body: style(document.body, ['backgroundColor', 'color', 'fontFamily', 'fontSize', 'lineHeight']),
      app: style(document.querySelector('.ag-app'), ['backgroundColor', 'fontFamily', 'fontSize', 'color']),
      sidebarStyle: style(document.querySelector('.ag-sidebar'), ['backgroundColor', 'borderLeftColor', 'borderRightColor', 'width']),
      panelStyle: style(document.querySelector('.ag-panel'), ['backgroundColor', 'borderColor', 'borderRadius', 'padding']),
      metricStyle: style(document.querySelector('.ag-metric'), ['backgroundImage', 'borderColor', 'borderRadius', 'padding', 'minHeight']),
      topStyle: style(document.querySelector('.ag-top'), ['backgroundColor', 'borderBottomColor', 'height']),
      controls: [...document.querySelectorAll('.ag-app :is(button,select,input,textarea,a)')].slice(0, 80).map(element => ({
        tag: element.tagName,
        text: (element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70),
        cls: element.className?.baseVal ?? element.className,
        rect: rect(element),
        style: style(element, ['fontSize', 'minHeight', 'height', 'color', 'backgroundColor', 'borderRadius']),
      })),
    };
  });

  report.viewports[vp].initial = await measure();
  const overviewHtml = await page.locator('.ag-app').evaluate(element => element.outerHTML);
  await writeFile(`${out}/overview-${vp}.html`, overviewHtml);
  await page.screenshot({ path: `${out}/01-overview-${vp}.png` });
  report.screens.push({ viewport: vp, section: '01-overview', file: `01-overview-${vp}.png` });

  const order = ['02-kernel', '03-firewall', '04-risk-engine', '05-human-gate', '06-ledger', '07-secure-chat', '08-registry', '09-policy-packs', '10-developer-workbench', '11-trust-center'];
  for (let index = 1; index < navs.length - 1; index++) {
    const button = page.locator('aside.ag-sidebar button').nth(index);
    await button.click();
    await page.waitForTimeout(500);
    const slug = order[index - 1] ?? `nav-${index}`;
    const state = await page.evaluate(() => ({
      heading: document.querySelector('h1')?.textContent.trim(),
      h2: [...document.querySelectorAll('h2')].slice(0, 5).map(item => item.textContent.trim()),
      bodyText: document.querySelector('.ag-content')?.innerText.slice(0, 600),
    }));
    report.screens.push({ viewport: vp, section: slug, file: `${slug}-${vp}.png`, state });
    await page.screenshot({ path: `${out}/${slug}-${vp}.png` });
  }

  // The enterprise modal is the last sidebar button; capture it after returning
  // to the overview so the state matches the other screens.
  await page.keyboard.press('Escape');
  await page.locator('aside.ag-sidebar button').first().click();
  await page.waitForTimeout(400);
  const trigger = page.locator('button:visible', { hasText: 'طلب تجربة مؤسسية' }).last();
  await trigger.click();
  await page.waitForTimeout(500);
  const modalOpen = await page.evaluate(() => Boolean(document.querySelector('dialog[open]')));
  report.screens.push({ viewport: vp, section: '12-modal', file: `12-modal-${vp}.png`, state: { modalOpen } });
  await page.screenshot({ path: `${out}/12-modal-${vp}.png` });
  await page.keyboard.press('Escape');
  await context.close();
}

await writeFile(`${out}/REFERENCE-PROBE.json`, JSON.stringify(report, null, 2));
await browser.close();
console.log(JSON.stringify({ viewports: report.viewports, screens: report.screens.length }, null, 2));
