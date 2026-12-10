import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto('http://127.0.0.1:55999/app/trial/workspace/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  document.querySelector('[data-trial-content]')?.removeAttribute('hidden');
  for (const panel of document.querySelectorAll('[data-lab-panel]')) panel.hidden = panel.id !== 'firewall';
  document.querySelector('#firewall')?.removeAttribute('hidden');
  document.querySelector('[data-consent-card]')?.setAttribute('hidden','');
  const s=document.createElement('style');
  s.textContent='.trial-workspace #firewall{--firewall-width:min(1200px,100%) !important;inline-size:min(1200px,100%) !important;margin-inline:auto !important;background:yellow !important}';
  document.head.append(s);
});
await page.waitForTimeout(250);
console.log(await page.evaluate(() => {
  const fw=document.querySelector('#firewall'); const cs=getComputedStyle(fw);
  const parent=fw.parentElement; const pcs=getComputedStyle(parent);
  return { fwWidth: cs.width, fwVar: cs.getPropertyValue('--firewall-width'), fwMs: cs.marginInlineStart, parentWidth: pcs.width, parentDisplay: pcs.display, parentClass: parent.className };
}));
await browser.close();
