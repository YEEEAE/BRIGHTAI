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
await page.waitForTimeout(250);
console.log(await page.evaluate(() => {
  const shell = document.querySelector('#firewall .shell') || document.querySelector('.shell');
  const chain = [];
  let el = shell;
  while (el) { const r = el.getBoundingClientRect(); chain.push([el.tagName, (el.id||'')+'.'+(el.className||'').toString().slice(0,40), Math.round(r.left), Math.round(r.width), getComputedStyle(el).minWidth, getComputedStyle(el).maxWidth, getComputedStyle(el).marginInlineStart, getComputedStyle(el).marginInlineEnd, getComputedStyle(el).display, getComputedStyle(el).gridTemplateColumns.slice(0,60)]); el = el.parentElement; }
  return JSON.stringify(chain, null, 2);
}));
await browser.close();
