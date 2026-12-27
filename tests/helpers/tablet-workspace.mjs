import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { collectInternalOverflow } from './desktop-workspace.mjs';

export const TABLET_PORTRAIT = [[600, 960], [768, 1024], [800, 1280], [820, 1180], [834, 1194], [1024, 1366]];
export const TABLET_LANDSCAPE = [[960, 600], [1024, 768], [1180, 820], [1194, 834], [1280, 800], [1366, 1024]];
export const TABLET_VIEWPORTS = [...TABLET_PORTRAIT, ...TABLET_LANDSCAPE];
export const BREAKPOINT_EDGES = [[767, 1024], [768, 1024], [769, 1024], [999, 900], [1000, 900], [1001, 900], [1023, 900], [1024, 900], [1025, 900]];
export const TABLET_PRODUCTS = ['', 'kernel', 'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'settings'];
export const WORKSPACE_PRODUCTS = ['', 'kernel', 'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'];

export const tabletPath = (product) => product === 'settings' ? '/app/settings/' : `/app/lab/${product ? product + '/' : ''}`;

export function expectedMode(width) {
  if (width <= 999) return 'drawer';
  if (width <= 1199) return 'rail';
  return 'expanded';
}

export async function settle(page) {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}

export async function waitWorkspace(page, product) {
  await page.locator('main h1').waitFor({ timeout: 15000 });
  if (product !== 'settings') await page.locator('[data-lab-workspace]').waitFor({ timeout: 15000 });
}

export async function setTheme(page, theme) {
  const current = await page.evaluate(() => document.body.dataset.aigasTheme);
  if (current === theme) return;
  if (await page.locator('[data-lab-theme-toggle]').count()) {
    await page.locator('[data-lab-theme-toggle]').click();
  } else {
    await page.evaluate(next => { document.body.dataset.aigasTheme = next; }, theme);
  }
  await settle(page);
}

// One consolidated measurement of the adaptive shell and page surfaces.
export async function measureTablet(page) {
  return page.evaluate(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) };
    };
    const sidebar = document.querySelector('.lab-app-sidebar');
    const inDrawer = Boolean(sidebar?.closest('#lab-drawer'));
    const sidebarBox = sidebar?.getBoundingClientRect();
    const mode = inDrawer ? 'drawer'
      : (!sidebar || sidebar.hidden || !sidebarBox || sidebarBox.width === 0 ? 'collapsed'
        : (sidebarBox.width <= 80 ? 'rail' : 'expanded'));
    const topbar = document.querySelector('.lab-app-top');
    const topbarPosition = topbar ? getComputedStyle(topbar).position : null;
    const navLink = sidebar?.querySelector('.lab-app-nav-link > span + span');
    const navText = navLink ? getComputedStyle(navLink) : null;
    const active = sidebar?.querySelector('.lab-app-nav-link[aria-current="page"]');
    const drawer = document.querySelector('#lab-drawer');
    const toggle = document.querySelector('.lab-toggle');
    return {
      viewport: { width: innerWidth, height: innerHeight },
      overflow: document.documentElement.scrollWidth - innerWidth,
      mode,
      sidebar: sidebarBox ? { width: Math.round(sidebarBox.width), height: Math.round(sidebarBox.height) } : null,
      topbar: { ...box('.lab-app-top'), position: topbarPosition },
      main: box('main'),
      workspace: box('[data-lab-workspace]'),
      toggle: toggle ? {
        visible: Boolean(toggle.getClientRects().length),
        expanded: toggle.getAttribute('aria-expanded'),
        controls: toggle.getAttribute('aria-controls'),
        haspopup: toggle.getAttribute('aria-haspopup'),
      } : null,
      drawerOpen: Boolean(drawer?.open),
      currentProduct: active?.textContent?.trim() ?? null,
      breadcrumb: document.querySelector('.lab-app-breadcrumb')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
      navLabelsVisualHidden: Boolean(navText && (navText.position === 'absolute' || (navText.clipPath && navText.clipPath !== 'none'))),
      safeArea: getComputedStyle(document.querySelector('.lab-app') ?? document.body).getPropertyValue('--lab-topbar-height').trim(),
      textDirection: document.documentElement.dir,
      theme: document.body.dataset.aigasTheme ?? null,
    };
  });
}

// Primary interactive controls must expose a 44x44 CSS px target on tablet
// layouts and coarse-pointer devices.
export async function collectTouchTargets(page) {
  return page.evaluate(() => {
    const selector = [
      '.lab-app-nav-link', '.lab-app-top button', '.lab-app-top summary', '.lab-app-top a.lab-app-chip',
      'main button', 'main select', 'main textarea', 'main summary',
      'main input:not([type=checkbox]):not([type=radio])',
      'main a[class*="btn"], main .kops-evidence-link, main .fwi-context-link, main .hg-inline-link',
      'main .ledger-context__link, main .risk-links a, main #risk-product-links a',
      '.sc-icon-btn', '.header-action-btn', '.send-btn', '.sc-topic', '.sc-cap', '.sc-jump',
    ].join(',');
    const describe = (el) => {
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };
    const small = [];
    for (const el of document.querySelectorAll(selector)) {
      if (el.closest('[hidden]') || el.closest('dialog:not([open])')) continue;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (el.matches('.sr-only, .sc-sr, .kops-sr-only')) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        small.push({ element: describe(el), width: Math.round(r.width), height: Math.round(r.height), text: (el.textContent ?? '').trim().slice(0, 35) });
      }
    }
    const unique = new Map();
    for (const item of small) unique.set(`${item.element}:${item.width}x${item.height}`, item);
    return [...unique.values()].slice(0, 30);
  });
}

export async function axeScan(page, include, tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']) {
  const result = await new AxeBuilder({ page }).include(include).withTags(tags).analyze();
  return result.violations.map(({ id, impact, nodes }) => ({
    id, impact, targets: nodes.slice(0, 4).map(({ target }) => target), count: nodes.length,
  }));
}

export async function assertNoInternalOverflow(page, label) {
  const report = await collectInternalOverflow(page);
  assert.deepEqual(report.offenders, [], `${label} internal overflow: ${JSON.stringify(report.offenders)}`);
  return report;
}

export function summarizeSamples(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    samples: samples.map(value => Math.round(value * 100) / 100),
    min: Math.round(sorted[0] * 100) / 100,
    median: Math.round(sorted[Math.floor(sorted.length / 2)] * 100) / 100,
    max: Math.round(sorted.at(-1) * 100) / 100,
  };
}
