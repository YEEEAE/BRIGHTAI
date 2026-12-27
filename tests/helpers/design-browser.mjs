// R12.8.2-G browser bridge: opens authenticated lab/product pages in real
// Chromium. The navigation document is fetched server-side with the verified
// harness session, and every other request is relayed to the real local server
// with the same credentials so interactions exercise the real backend.
import AxeBuilder from '@axe-core/playwright';

export async function launchDesignBrowser() {
  const playwright = await import(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
  return playwright.chromium.launch({
    ...(process.env.BRIGHTAI_CHROME_EXECUTABLE ? { executablePath: process.env.BRIGHTAI_CHROME_EXECUTABLE } : {}),
    headless: true,
  });
}

export async function openAuthenticatedPage(browser, ctx, path, {
  width = 1440, height = 1000, as = ctx.userA, hasTouch = false, isMobile = false, reducedMotion,
} = {}) {
  const context = await browser.newContext({
    viewport: { width, height }, locale: 'ar-SA', hasTouch, isMobile,
    ...(reducedMotion ? { reducedMotion } : {}),
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request();
    const target = new URL(request.url());
    if (target.origin !== ctx.origin) return route.abort();
    try {
      if (request.resourceType() === 'document' && request.method() === 'GET') {
        const ssr = await ctx.ssrFetch(target.pathname + target.search, { as });
        const body = await ssr.text();
        return await route.fulfill({
          status: ssr.status,
          contentType: ssr.headers.get('content-type') ?? 'text/html; charset=utf-8',
          body,
        });
      }
      const headers = { ...request.headers() };
      headers.authorization = `Bearer ${ctx.jwtFor(as)}`;
      headers.cookie = ctx.cookieFor(as);
      headers.origin = ctx.origin;
      headers.referer = `${ctx.origin}/`;
      delete headers['content-length'];
      delete headers.host;
      const method = request.method();
      const response = await fetch(`${ctx.origin}${target.pathname}${target.search}`, {
        method, headers, body: ['GET', 'HEAD'].includes(method) ? undefined : request.postData(),
      });
      const responseHeaders = { 'content-type': response.headers.get('content-type') ?? 'application/octet-stream' };
      const cacheControl = response.headers.get('cache-control');
      if (cacheControl) responseHeaders['cache-control'] = cacheControl;
      return await route.fulfill({ status: response.status, headers: responseHeaders, body: Buffer.from(await response.arrayBuffer()) });
    } catch (error) {
      return await route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ code: 'BRIDGE_ERROR', message: String(error?.message ?? error) }) });
    }
  });
  const response = await page.goto(`${ctx.origin}${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('load', { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await page.waitForTimeout(250);
  return { context, page, response, pageErrors };
}

export async function axeScan(page, tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']) {
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  return results.violations.map(violation => ({
    id: violation.id, impact: violation.impact, help: violation.help,
    nodes: violation.nodes.slice(0, 4).map(node => node.target.join(' ')),
    count: violation.nodes.length,
  }));
}

export async function overflowAt(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  return page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
}

export async function pageMetrics(page) {
  return page.evaluate(() => {
    const styleOf = selector => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const s = getComputedStyle(el);
      return {
        bg: s.backgroundColor, color: s.color, font: `${s.fontSize} / ${s.fontWeight} ${s.fontFamily.split(',')[0]}`,
        radius: s.borderRadius, border: s.borderColor,
      };
    };
    const root = document.documentElement;
    return {
      title: document.title,
      lang: root.lang,
      dir: root.dir,
      colorScheme: getComputedStyle(root).colorScheme,
      h1: [...document.querySelectorAll('h1')].map(node => node.textContent.trim().slice(0, 120)),
      headings: [...document.querySelectorAll('h1,h2,h3')].slice(0, 14).map(node => `${node.tagName}: ${node.textContent.trim().replace(/\s+/g, ' ').slice(0, 70)}`),
      counts: {
        links: document.querySelectorAll('a[href]').length,
        buttons: document.querySelectorAll('button').length,
        fields: document.querySelectorAll('input,select,textarea').length,
        forms: document.querySelectorAll('form').length,
        navs: document.querySelectorAll('nav').length,
        dialogs: document.querySelectorAll('dialog').length,
      },
      styles: {
        body: styleOf('body'), main: styleOf('main'), h1: styleOf('h1'),
        heading: styleOf('.lab-app-heading'), card: styleOf('.lab-window, .section-box'),
        primary: styleOf('.ds-button, button[type=submit]'), capability: styleOf('[data-capability-panel]'),
        nav: styleOf('.lab-app-sidebar'),
      },
      navItems: [...document.querySelectorAll('.lab-app-sidebar nav a, .lab-sidebar nav a')].map(node => node.textContent.trim().replace(/\s+/g, ' ')),
      capabilityButtons: [...document.querySelectorAll('[data-capability-actions] button')].map(node => node.textContent.trim().replace(/\s+/g, ' ')),
      overflow: root.scrollWidth - innerWidth,
    };
  });
}
