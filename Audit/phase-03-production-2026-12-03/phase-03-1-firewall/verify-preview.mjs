import { chromium } from 'playwright';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve('Audit/phase-03-production-2026-12-03/phase-03-1-firewall');
const url = pathToFileURL(path.join(root, 'preview/index.html')).href;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

try {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__phase031?.gsapVersion === '3.13.0');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const cdpLayout = await cdp.send('Page.getLayoutMetrics');
  const viewports = [];

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(120);
    const result = await page.evaluate(() => ({
      innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      sourceImageWidth: document.querySelector('[data-scene]').naturalWidth,
      conceptCount: document.querySelectorAll('.concept-card').length,
      gsapVersion: window.__phase031.gsapVersion,
    }));
    viewports.push({ width, ...result, overflow: result.scrollWidth > result.innerWidth });
    if (result.scrollWidth > result.innerWidth) throw new Error(`Horizontal overflow at ${width}px`);
    if (result.sourceImageWidth < 1000) throw new Error(`Scene image not loaded at ${width}px`);
    await page.screenshot({
      path: path.join(root, 'evidence', `preview-${width}.png`),
      fullPage: width === 390,
    });
  }

  await page.locator('[data-concept="civic"]').click();
  await page.waitForFunction(() => window.__phase031.currentConcept() === 'civic');
  const selectedSource = await page.locator('[data-scene]').getAttribute('src');
  await page.locator('[data-concept="canyon"]').click();
  await page.locator('[data-scan-button]').click();
  await page.waitForFunction(
    () => document.querySelector('[data-state]').textContent === 'اكتمل الاختبار',
    null,
    { timeout: 4000 },
  );
  const scanState = await page.locator('[data-state]').textContent();
  const signalActive = await page.locator('[data-lamp]').evaluate(element => element.classList.contains('is-active'));

  await page.locator('[data-parallax]').click();
  await page.locator('[data-stage]').hover({ position: { x: 200, y: 150 } });
  await page.waitForTimeout(200);
  const parallax = await page.evaluate(() => ({
    enabled: window.__phase031.parallaxEnabled(),
    x: Number(gsap.getProperty(document.querySelector('[data-scene]'), 'x')),
  }));
  const performanceMetrics = await cdp.send('Performance.getMetrics');

  const reducedPage = await context.newPage();
  await reducedPage.emulateMedia({ reducedMotion: 'reduce' });
  await reducedPage.goto(url, { waitUntil: 'load' });
  await reducedPage.waitForFunction(() => window.__phase031?.reducedMotion());
  await reducedPage.locator('[data-scan-button]').click();
  const reducedMotion = await reducedPage.evaluate(() => ({
    preference: window.__phase031.reducedMotion(),
    state: document.querySelector('[data-state]').textContent,
    width: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  await reducedPage.screenshot({ path: path.join(root, 'evidence', 'preview-reduced-motion.png') });

  if (scanState !== 'اكتمل الاختبار' || !signalActive) throw new Error('Signal motion/state assertion failed');
  if (!parallax.enabled || Math.abs(parallax.x) < 0.1) throw new Error('Parallax did not move the scene');
  if (!reducedMotion.preference || reducedMotion.state !== 'اكتمل الاختبار') throw new Error('Reduced-motion assertion failed');
  if (errors.length) throw new Error(`Browser console errors: ${errors.join(' | ')}`);

  console.log(JSON.stringify({
    result: 'PASS',
    viewports,
    selectedSource,
    scanState,
    signalActive,
    parallax,
    reducedMotion,
    cdp: { layoutMetrics: Boolean(cdpLayout.cssContentSize), performanceMetricCount: performanceMetrics.metrics.length },
    browserErrors: errors,
  }, null, 2));
} finally {
  await browser.close();
}
