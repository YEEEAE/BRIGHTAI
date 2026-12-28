import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const run = process.argv[2];
if (!/^[123]$/.test(run ?? '')) throw new Error('Expected run 1, 2 or 3');
const dir = 'Audit/SEO-MASTER/SEO-22/accessibility-controlled';
async function fingerprint(dirPath) {
  const hash = createHash('sha256');
  async function walk(path) {
    for (const entry of (await readdir(path, { withFileTypes: true })).sort((a,b) => a.name.localeCompare(b.name))) {
      const file = join(path, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile()) { hash.update(file + '\0'); hash.update(await readFile(file)); }
    }
  }
  await walk(dirPath);
  return hash.digest('hex');
}
const report = { run: Number(run), started: new Date().toISOString(), buildBefore: await fingerprint('dist'), cases: [], errors: [] };
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  report.browser = browser.version();
  for (const config of [
    { name: 'desktop', viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false },
    { name: 'mobile', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
  ]) {
    const context = await browser.newContext({ ...config, colorScheme: 'dark', reducedMotion: 'reduce', locale: 'ar-SA', timezoneId: 'Asia/Riyadh', deviceScaleFactor: 1, storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' && url.port === '43922' ? route.continue() : route.abort();
    });
    const response = await page.goto('http://127.0.0.1:43922/auth/sign-up/', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1000);
    const state = await page.evaluate(() => ({
      readyState: document.readyState, fonts: document.fonts.status,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      darkPreference: matchMedia('(prefers-color-scheme: dark)').matches,
      computedColorScheme: getComputedStyle(document.documentElement).colorScheme,
      activeMotion: document.getAnimations().filter(a => a.playState === 'running' && (a.effect?.getTiming().duration === 'auto' || a.effect?.getTiming().duration > 10)).length,
      unavailable: !!document.querySelector('.auth-unavailable'),
      form: !!document.querySelector('.auth-card'),
      cookies: document.cookie.length,
      links: [...document.querySelectorAll('.auth-unavailable-links a')].map(a => { const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), x:r.x, y:r.y, width:r.width, height:r.height }; }),
    }));
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
    const target = await new AxeBuilder({ page }).withRules('target-size').analyze();
    const failures = [];
    if (response?.status() !== 200) failures.push(`unexpected status ${response?.status()}`);
    if (!state.unavailable || state.form) failures.push('auth unavailable fixture not observed');
    if (state.readyState !== 'complete' || state.fonts !== 'loaded' || !state.reducedMotion || !state.darkPreference || state.activeMotion) failures.push('controlled state mismatch');
    if (errors.length) failures.push('page errors');
    if (axe.violations.some(v => ['serious','critical'].includes(v.impact))) failures.push('serious/critical axe violations');
    if (target.violations.length) failures.push('target-size violation');
    if (state.links.length !== 3 || state.links.some(b => b.width < 44 || b.height < 44)) failures.push('unavailable link size');
    for (let i=0; i<state.links.length; i++) for (let j=i+1; j<state.links.length; j++) {
      const a=state.links[i],b=state.links[j];
      if (Math.hypot(Math.max(b.x-a.x-a.width,a.x-b.x-b.width,0),Math.max(b.y-a.y-a.height,a.y-b.y-b.height,0)) < 8) failures.push('unavailable link spacing');
    }
    await page.screenshot({ path: `${dir}/run-${run}-${config.name}.png`, fullPage: true, animations: 'disabled' });
    report.cases.push({ config, status: response?.status(), url: page.url(), state, errors, axe, target, failures });
    await context.close();
  }
} catch (error) { report.errors.push(error.stack ?? String(error)); }
finally {
  await browser?.close();
  report.buildAfter = await fingerprint('dist');
  report.finished = new Date().toISOString();
  if (report.buildBefore !== report.buildAfter) report.errors.push('Build changed during run');
  await writeFile(`${dir}/run-${run}.json`, JSON.stringify(report, null, 2) + '\n');
}
if (report.errors.length || report.cases.length !== 2 || report.cases.some(c => c.failures.length)) process.exitCode = 1;
