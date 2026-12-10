import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto('http://127.0.0.1:55999/app/trial/workspace/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  document.querySelector('[data-trial-content]')?.removeAttribute('hidden');
  for (const panel of document.querySelectorAll('[data-lab-panel]')) panel.hidden = panel.id !== 'firewall';
  document.querySelector('#firewall')?.removeAttribute('hidden');
  document.querySelector('[data-consent-card]')?.setAttribute('hidden','');
});
await page.waitForTimeout(300);
console.log(await page.evaluate(() => {
  const rows = [];
  for (const el of document.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') rows.push(['scroll', el.tagName, (el.className||'').toString().slice(0,50), el.scrollWidth, el.clientWidth]);
    if (r.left < -1 || r.right > innerWidth + 1) rows.push(['box', el.tagName, (el.className||'').toString().slice(0,50), Math.round(r.left), Math.round(r.right)]);
  }
  return JSON.stringify({ html: [document.documentElement.scrollWidth, document.documentElement.clientWidth], body: [document.body.scrollWidth, document.body.clientWidth], rows: rows.slice(0,30) }, null, 2);
}));
await browser.close();
