// P12 parity probe: read the pinned MagicPath preview in a real browser.
// Read-only: it never edits the MagicPath revision.
import { chromium } from 'playwright';

const url = 'https://designs.magicpath.ai/v1/smartly-home-5770?embed=true';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 952 } })).newPage();
try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  const revision = await page.locator('meta[name="magicpath-published-revision"]').getAttribute('content');
  const info = await page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const h1 = document.querySelector('h1');
    const buttons = [...document.querySelectorAll('button')].map(button => button.textContent?.trim()).filter(Boolean);
    const sidebar = [...document.querySelectorAll('aside, nav')].map(node => {
      const rect = node.getBoundingClientRect();
      return { tag: node.tagName, cls: node.className, x: Math.round(rect.x), width: Math.round(rect.width), text: node.textContent?.trim().slice(0, 60) };
    });
    return {
      title: document.title,
      bodyBg: body.backgroundColor,
      font: body.fontFamily,
      docWidth: document.documentElement.clientWidth,
      h1: h1 ? { size: getComputedStyle(h1).fontSize, weight: getComputedStyle(h1).fontWeight, text: h1.textContent } : null,
      buttons: buttons.slice(0, 30),
      sidebar,
      headings: [...document.querySelectorAll('h1,h2,h3')].slice(0, 20).map(node => node.textContent?.trim()),
    };
  });
  console.log(JSON.stringify({ revision, info }, null, 2));
  await page.screenshot({ path: 'Audit/p12-magicpath-parity-2026-11-30/evidence/reference-overview-1440x952.png' });
} finally {
  await browser.close();
}
