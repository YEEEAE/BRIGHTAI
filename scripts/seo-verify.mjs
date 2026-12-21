import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright';
import manifest from '../redirects.json' with { type: 'json' };
import { declaredNoindex, gatedSurfaces, publicPages, publicSite, sitemapPaths } from '../src/server/seo/indexability.mjs';
import { validateRedirectGraph, validateProductCanonicalProtection, PRODUCT_CANONICAL_PATHS } from '../src/server/seo/url-governance.mjs';
import { productNavigation } from '../src/shared/product-navigation.mjs';
import { indexStaticFiles } from './internal-link-graph.mjs';

const output = process.argv[2];
const localHost = '127.0.0.1';
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: { PATH: process.env.PATH, NODE_ENV: 'production', HOST: localHost, PORT: '0', AIGAS_APP_ENABLED: 'true' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const redirectCodes = [301, 302, 303, 307, 308];
const issues = [];
const report = (type, url, detail, severity = 'Blocking Error') => issues.push({ severity, type, url, detail });
const canonicalPaths = new Set(sitemapPaths());
const publicOrigin = new URL(publicSite);
const localNames = new Set([publicOrigin.hostname, 'www.' + publicOrigin.hostname, localHost]);
const errors = /\b(noindex|none)\b/i;
const isPrivate = path => /^\/(app|auth|api)(\/|$)/i.test(path);
const supportedBots = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Claude-SearchBot', 'Claude-User'];
const trainingBots = ['GPTBot', 'Google-Extended', 'ClaudeBot', 'CCBot', 'Bytespider'];
let origin;
let browser;

async function launchPort() {
  const lines = createInterface({ input: server.stdout });
  try {
    for await (const line of lines) {
      const port = line.match(/^BRIGHTAI listening on 127\.0\.0\.1:(\d+)/)?.[1];
      if (port) return port;
    }
  } finally {
    lines.close();
  }
  throw new Error('Local production server exited during startup. Run npm run build first.');
}

async function pool(values, task) {
  const items = [...values];
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]);
    }
  }));
  return results;
}

const requests = new Map();
function request(path, method = 'GET') {
  const key = method + ' ' + path;
  if (!requests.has(key)) requests.set(key, (async () => {
    const url = new URL(origin + path);
    const response = await fetch(url, { method, redirect: 'manual', signal: AbortSignal.timeout(12000) });
    const headers = Object.fromEntries(response.headers);
    const text = /html|xml|text\/plain/i.test(headers['content-type'] ?? '');
    if (!text) await response.body?.cancel();
    return { path, method, status: response.status, headers, body: text ? await response.text() : '' };
  })().catch(error => {
    report('transport', path, error.message);
    return { path, method, status: 0, headers: {}, body: '' };
  }));
  return requests.get(key);
}

function internalHref(raw, from) {
  if (!raw.trim() || raw === '#') return null;
  const target = new URL(raw, publicSite + from);
  if (!['https:', 'http:'].includes(target.protocol) || !localNames.has(target.hostname)) return null;
  decodeURIComponent(target.pathname);
  decodeURIComponent(target.hash);
  return target;
}

async function follow(start, { stopAtPrivate = false } = {}) {
  const chain = [];
  let path = start;
  const seen = new Set();
  for (let hop = 0; hop < 8; hop++) {
    if (seen.has(path)) {
      report('redirect-loop', start, chain);
      break;
    }
    seen.add(path);
    const { status, headers } = await request(path);
    chain.push({ path, status, location: headers.location ?? null });
    if (!redirectCodes.includes(status)) return chain;
    let target;
    try {
      target = headers.location && internalHref(headers.location, path);
    } catch {
      report('redirect-encoding', start, headers.location);
      return chain;
    }
    if (!target) {
      report('redirect-location', start, headers.location);
      return chain;
    }
    path = target.pathname + target.search;
    if (stopAtPrivate && isPrivate(target.pathname)) return chain;
  }
  report('redirect-limit', start, chain);
  return chain;
}

// Chromium parses the actual HTML and XML syntax. The detached HTML document
// also exposes the noscript fallback and never executes production scripts.
function pageFacts(html) {
  const doc = typeof html === 'string' ? new DOMParser().parseFromString(html, 'text/html') : document;
  const pick = (selector, attribute) => [...doc.querySelectorAll(selector)]
    .map(node => attribute ? node.getAttribute(attribute) : node.textContent.trim());
  const main = doc.querySelector('main');
  const clone = main?.cloneNode(true);
  clone?.querySelectorAll('script,style,template').forEach(node => node.remove());
  return {
    title: pick('head title'),
    description: pick('head meta[name="description" i]', 'content'),
    canonical: pick('head link[rel~="canonical" i]', 'href'),
    robots: pick('head meta[name="robots" i]', 'content'),
    agentRobots: [...doc.querySelectorAll('head meta[name]')]
      .filter(node => /^(?:googlebot(?:-news)?|bingbot|oai-searchbot|perplexitybot)$/i.test(node.name))
      .map(node => node.content),
    social: Object.fromEntries(['og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'twitter:card',
      'twitter:title', 'twitter:description', 'twitter:image'].map(key =>
      [key, pick(`head meta[property="${key}"],head meta[name="${key}"]`, 'content')])),
    lang: doc.documentElement.lang,
    dir: doc.documentElement.dir,
    mains: doc.querySelectorAll('main').length,
    headings: [...doc.querySelectorAll('main :is(h1,h2,h3,h4,h5,h6)')].map(node => [node.tagName, node.textContent.trim()]),
    text: clone?.textContent.replace(/\s+/g, ' ').trim() ?? '',
    ids: pick('[id]', 'id'),
    names: pick('a[name]', 'name'),
    hrefs: pick('a[href],area[href]', 'href'),
    mainHrefs: pick('main a[href]', 'href'),
    breadcrumbs: [...doc.querySelectorAll('nav[aria-label]')].filter(node => /التنقل|مسار|breadcrumb/i.test(node.ariaLabel))
      .map(node => ({ label: node.ariaLabel, links: [...node.querySelectorAll('a')].map(a => a.getAttribute('href')) })),
    schema: [...doc.querySelectorAll('script[type="application/ld+json"]')].map(node => {
      try { return { data: JSON.parse(node.textContent) }; }
      catch (error) { return { error: error.message }; }
    }),
  };
}

function parseRobots(text) {
  const groups = new Map();
  let agents = [], readingRules = false;
  const sitemaps = [];
  for (const line of text.split(/\r?\n/)) {
    const [, field, value] = line.split('#')[0].match(/^\s*([a-z-]+):\s*(.*?)\s*$/i) ?? [];
    if (!field) continue;
    switch (field.toLowerCase()) {
      case 'sitemap': sitemaps.push(value); break;
      case 'user-agent':
        if (readingRules) agents = [];
        readingRules = false;
        agents.push(value.toLowerCase());
        if (!groups.has(value.toLowerCase())) groups.set(value.toLowerCase(), []);
        break;
      case 'allow':
      case 'disallow':
        readingRules = true;
        if (value) for (const agent of agents) groups.get(agent).push({ rule: value, allow: field.toLowerCase() === 'allow' });
        break;
    }
  }
  return { groups, sitemaps };
}

function allowed(groups, agent, path) {
  const rules = groups.get(agent.toLowerCase()) ?? groups.get('*') ?? [];
  const matching = rules.filter(({ rule }) => {
    const end = rule.endsWith('$');
    const pattern = (end ? rule.slice(0, -1) : rule).split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    return new RegExp('^' + pattern + (end ? '$' : '')).test(path);
  });
  matching.sort((a, b) => b.rule.length - a.rule.length || Number(b.allow) - Number(a.allow));
  return matching[0]?.allow ?? true;
}

function validateSchema(path, facts) {
  const canonical = publicSite + path;
  const nodes = [];
  const references = new Set();
  const declared = new Map();
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (value['@type']) {
      nodes.push(value);
      const id = value['@id'];
      if (id && declared.has(id) && JSON.stringify(declared.get(id)) !== JSON.stringify(value))
        report('schema-identity', path, id);
      if (id) declared.set(id, value);
    }
    for (const [key, field] of Object.entries(value)) {
      if (['@id', 'url', 'item'].includes(key) && typeof field === 'string' && field.startsWith(publicSite + '/'))
        references.add(field);
      visit(field);
    }
  }
  for (const block of facts.schema) {
    if (block.error || block.data?.['@context'] !== 'https://schema.org') report('schema', path, block.error ?? 'Missing Schema.org context');
    visit(block.data);
  }
  if (!nodes.some(node => node['@id'] === canonical && node.url === canonical)) report('schema-page', path, canonical);
  for (const node of nodes.filter(node => node['@type'] === 'BreadcrumbList')) {
    const crumbs = node.itemListElement;
    if (!Array.isArray(crumbs) || crumbs.length < 2 || crumbs.some((crumb, index) => !crumb.name || crumb.position !== index + 1 || !crumb.item)
      || crumbs.at(-1).item !== canonical) report('schema-breadcrumb', path, crumbs);
    else {
      const visible = facts.breadcrumbs.find(crumb => crumb.label === 'مسار التنقل');
      const parents = crumbs.slice(0, -1).map(crumb => crumb.item);
      if (visible && JSON.stringify(visible.links.map(href => new URL(href, publicSite).href)) !== JSON.stringify(parents))
        report('schema-breadcrumb-links', path, { visible: visible.links, parents });
    }
  }
  return { types: [...new Set(nodes.map(node => node['@type']))], references: [...references] };
}

try {
  origin = `http://${localHost}:${await launchPort()}`;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const parser = await browser.newPage();
  await parser.route('**/*', route => route.abort());

  const robotsResponse = await request('/robots.txt');
  const { groups, sitemaps } = parseRobots(robotsResponse.body);
  if (robotsResponse.status !== 200 || !sitemaps.includes(publicSite + '/sitemap-index.xml')) report('robots-sitemap', '/robots.txt', sitemaps);
  const robots = [];
  for (const agent of [...supportedBots, ...trainingBots]) {
    const blockedPublic = [...canonicalPaths].filter(path => !allowed(groups, agent, path));
    const openPrivate = ['/app/', '/auth/', '/api/', '/demo/workshop-preview/'].filter(path => allowed(groups, agent, path));
    const expectedBlocked = trainingBots.includes(agent) ? canonicalPaths.size : 0;
    const assets = allowed(groups, agent, '/_astro/example.css');
    if (blockedPublic.length !== expectedBlocked || openPrivate.length || assets === trainingBots.includes(agent))
      report('robots-policy', '/robots.txt', { agent, blockedPublic, openPrivate, assets });
    robots.push({ agent, blockedPublic: blockedPublic.length, openPrivate, assets });
  }

  const sitemap = [];
  const found = new Set();
  const sitemapDocuments = new Set();
  async function walkSitemap(url) {
    if (!URL.canParse(url)) {
      report('sitemap-document', url, 'Invalid absolute sitemap location');
      return;
    }
    const value = new URL(url);
    if (value.origin !== publicSite || value.search || value.hash || sitemapDocuments.has(url)) {
      report('sitemap-document', url, 'Invalid, duplicate or cyclical sitemap document');
      return;
    }
    sitemapDocuments.add(url);
    const response = await request(value.pathname);
    const xml = await parser.evaluate(source => {
      const doc = new DOMParser().parseFromString(source, 'application/xml');
      const root = doc.documentElement;
      return { root: root.localName, namespace: root.namespaceURI, error: doc.querySelector('parsererror')?.textContent,
        entries: [...root.children].map(el => ({ url: el.querySelector('loc')?.textContent, lastmod: el.querySelector('lastmod')?.textContent })) };
    }, response.body);
    if (response.status !== 200 || xml.error || xml.namespace !== 'http://www.sitemaps.org/schemas/sitemap/0.9'
      || !['sitemapindex', 'urlset'].includes(xml.root) || !/xml/.test(response.headers['content-type'] ?? '')) {
      report('sitemap-xml', url, { status: response.status, root: xml.root, error: xml.error });
      return;
    }
    if (xml.root === 'sitemapindex') {
      for (const entry of xml.entries) await walkSitemap(entry.url);
    } else {
      for (const entry of xml.entries) {
        sitemap.push(entry);
        const path = URL.canParse(entry.url) ? new URL(entry.url).pathname : null;
        if (!canonicalPaths.has(path) || entry.url !== publicSite + path || found.has(entry.url))
          report('sitemap-membership', entry.url, 'Unexpected or duplicate entry');
        if (entry.lastmod && (!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(entry.lastmod) || !Number.isFinite(Date.parse(entry.lastmod))))
          report('sitemap-lastmod', entry.url, entry.lastmod);
        found.add(entry.url);
      }
    }
  }
  await walkSitemap(publicSite + '/sitemap-index.xml');
  for (const path of canonicalPaths) if (!found.has(publicSite + path)) report('sitemap-missing', path, 'Registry entry missing');

  const paths = new Set([...canonicalPaths, ...indexStaticFiles().pages.keys()]);
  paths.delete('/404.html');
  for (const surface of gatedSurfaces) if (!surface.path.includes(':') && !isPrivate(surface.path) && !/^\/(?:404|demo|healthz|readyz)\//.test(surface.path)) paths.add(surface.path);
  const pages = new Map(await pool(paths, async path => {
    const [response, head] = await Promise.all([request(path), request(path, 'HEAD')]);
    const facts = await parser.evaluate(pageFacts, response.body);
    const eligible = canonicalPaths.has(path);
    const robotsHeader = response.headers['x-robots-tag'] ?? '';
    const row = { ...facts, status: response.status, headStatus: head.status, robotsHeader,
      contentType: response.headers['content-type'], eligible, inlinks: [], depth: null };
    if (response.status !== 200 || head.status !== 200 || !/text\/html/.test(row.contentType ?? '')) report('page-http', path, { get: row.status, head: row.headStatus });
    if (!eligible) {
      const declared = declaredNoindex(path);
      if (!declared) report('unregistered-page', path, row.robots);
      else if (row.robots.length !== 1 || row.robots[0] !== declared || robotsHeader !== declared
        || head.headers['x-robots-tag'] !== declared)
        report('noindex-policy', path, { meta: row.robots, get: robotsHeader, head: head.headers['x-robots-tag'] });
      return [path, row];
    }
    const clean = publicSite + path;
    if (row.canonical.length !== 1 || row.canonical[0] !== clean || /rel\s*=\s*["']?canonical/i.test(response.headers.link ?? ''))
      report('canonical', path, { html: row.canonical, http: response.headers.link });
    if (row.robots.length !== 1 || [...row.robots, ...row.agentRobots, robotsHeader, head.headers['x-robots-tag'] ?? ''].some(value => errors.test(value ?? '')))
      report('noindex', path, { meta: row.robots, header: robotsHeader });
    if (row.title.length !== 1 || !row.title[0] || row.description.length !== 1 || !row.description[0]
      || !/^ar(?:-SA)?$/i.test(row.lang) || row.dir !== 'rtl'
      || Object.values(row.social).some(values => values.length !== 1 || !values[0])
      || row.social['og:url'][0] !== clean
      || ['og:title', 'twitter:title'].some(key => row.social[key][0] !== row.title[0])
      || ['og:description', 'twitter:description'].some(key => row.social[key][0] !== row.description[0]))
      report('metadata', path, { title: row.title, description: row.description, lang: row.lang, dir: row.dir, social: row.social });
    if (row.mains !== 1 || !row.text || !row.headings.some(([tag, text]) => tag === 'H1' && text))
      report('main-content', path, { mains: row.mains, headings: row.headings.length });
    const duplicateIds = row.ids.filter((id, index) => row.ids.indexOf(id) !== index);
    if (duplicateIds.length) report('duplicate-id', path, [...new Set(duplicateIds)]);
    row.structured = validateSchema(path, row);
    return [path, row];
  }));

  const unique = { title: new Map(), description: new Map() };
  for (const [path, row] of pages) if (row.eligible) for (const [key, seen] of Object.entries(unique)) {
    const value = row[key][0]?.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    if (seen.has(value)) report('duplicate-' + key, path, seen.get(value));
    seen.set(value, path);
  }

  const links = new Map();
  const normalizeLinks = (hrefs, path) => hrefs.flatMap(href => {
    try {
      if (/^javascript:/i.test(href.trim())) report('link-href', path, href);
      const target = internalHref(href, path);
      return target ? [target] : [];
    } catch {
      report('link-encoding', path, href);
      return [];
    }
  });
  const adjacency = new Map();
  function addLinks(path, targets) {
    for (const target of targets) {
      const address = target.pathname + target.search + target.hash;
      if (!links.has(address)) links.set(address, new Set());
      links.get(address).add(path);
    }
  }
  for (const [path, page] of pages) {
    const targets = normalizeLinks(page.hrefs, path);
    addLinks(path, [...targets, ...normalizeLinks(page.structured?.references ?? [], path),
      ...normalizeLinks([page.social['og:image'][0], page.social['twitter:image'][0]].filter(Boolean), path)]);
    adjacency.set(path, [...new Set(targets.map(target => target.pathname).filter(target => canonicalPaths.has(target) && target !== path))]);
    for (const target of adjacency.get(path)) pages.get(target).inlinks.push(path);
  }
  const queue = ['/'];
  for (const path of queue) {
    const row = pages.get(path);
    row.depth ??= 0;
    for (const target of adjacency.get(path) ?? []) {
      if (pages.get(target).depth === null) {
        pages.get(target).depth = row.depth + 1;
        queue.push(target);
      }
    }
  }
  for (const path of canonicalPaths) if (pages.get(path).depth === null) report('orphan-url', path, 'No crawl path from homepage');

  // Public routes are tested without credentials. These checks exercise the
  // handoff to the existing auth boundary without following external sign-in.
  const privatePaths = [...productNavigation.map(product => product.workspacePath), '/app/', '/app/lab/',
    '/app/trial/', '/app/settings/', '/app/api/trial/', '/auth/sign-up/'];
  const privateChecks = await pool(privatePaths, async path => {
    const { status, headers } = await request(path);
    const api = path.startsWith('/app/api/');
    const authPage = path.startsWith('/auth/');
    const journey = !api && !authPage && redirectCodes.includes(status) ? await follow(path) : [];
    const signIn = ['/auth/sign-up/', '/auth/sign-in/'].includes(journey.at(-1)?.path.split('?')[0]);
    for (const step of journey) {
      const { headers: hopHeaders } = await request(step.path);
      if (!isPrivate(step.path) || !errors.test(hopHeaders['x-robots-tag'] ?? '')
        || !/no-store/.test(hopHeaders['cache-control'] ?? '')) report('private-redirect', path, step);
    }
    if (!(api ? [401, 403, 503].includes(status) : authPage ? status === 200 : redirectCodes.includes(status) && signIn)
      || !errors.test(headers['x-robots-tag'] ?? '') || !/no-store/.test(headers['cache-control'] ?? ''))
      report('private-boundary', path, { status, location: headers.location });
    return { path, status, location: headers.location, journey, robots: headers['x-robots-tag'], cache: headers['cache-control'] };
  });

  const llms = await request('/llms.txt');
  const llmsLinks = [...llms.body.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map(([, url]) => url);
  if (llms.status !== 200 || llmsLinks.length !== canonicalPaths.size || new Set(llmsLinks).size !== llmsLinks.length
    || llmsLinks.some(url => !found.has(url))) report('llms-links', '/llms.txt', { count: llmsLinks.length });

  // Fixtures cover alias spellings with real routing regressions and negative
  // paths. Permanent redirects from the manifest are exercised over HTTP.
  const productCases = productNavigation.flatMap(({ publicPath }) => [
    [publicPath.toUpperCase(), publicPath],
    [publicPath.toUpperCase().slice(0, -1) + '?utm_source=fixture&from=%2Fdocs%2F', publicPath],
  ]);
  const expectedRedirects = new Map([...manifest.redirects.map(({ source, destination }) => [new URL(source, publicSite).pathname, destination]), ...productCases]);
  const redirectGraphIssues = validateRedirectGraph({
    redirects: manifest.redirects,
    gone: manifest.gone ?? [],
    sitemapPaths: sitemapPaths(),
    publicPaths: publicPages.map(page => page.path),
    allowedTargets: gatedSurfaces.map(surface => surface.path.replace(':product', 'firewall'))
      .concat(['/sitemap-index.xml', '/request-access/', '/docs/design-system/', '/docs/api-contract/']),
  });
  for (const issue of redirectGraphIssues) report('redirect-graph', issue.source, issue);
  const productProtectionIssues = validateProductCanonicalProtection(publicPages);
  for (const issue of productProtectionIssues) report('product-canonical', issue.path, issue);
  const goneResults = await pool((manifest.gone ?? []).map(row => new URL(row.source, publicSite).pathname), async path => {
    const [get, head] = await Promise.all([request(path), request(path, 'HEAD')]);
    if (get.status !== 410 || head.status !== 410) report('gone-status', path, { get: get.status, head: head.status });
    return { path, get: get.status, head: head.status };
  });
  const securityNegatives = await pool([
    '/PRODUCTS/FIREWALL/?next=https://evil.example/',
    '/demo/governance/?returnTo=https://evil.example&token=secret',
    '/%2F%2Fevil.example/',
  ], async path => {
    const response = await request(path);
    const location = response.headers.location;
    const expected = path.startsWith('/PRODUCTS/FIREWALL/') ? '/products/firewall/' : path.startsWith('/demo/governance/') ? '/app/lab/' : null;
    const parsed = location ? new URL(location, origin) : null;
    const safe = expected
      ? response.status === 301 && parsed?.origin === origin && parsed.pathname === expected
        && !(path.startsWith('/demo/') && /returnTo=|token=/.test(location))
      : !redirectCodes.includes(response.status) || (parsed?.origin === origin && location?.startsWith('/') && !location.startsWith('//'));
    if (!safe) report('url-security', path, { status: response.status, location });
    return { path, status: response.status, location: location ?? null };
  });
  const historical404s = ['/404', '/404/', '/404.html', '/products/seo-verify-missing/',
    '/knowledge/seo-verify-missing/', '/governance-lab/seo-verify-missing/',
    '/governance-lab/%D8%BA%D9%8A%D8%B1-%D9%85%D9%88%D8%AC%D9%88%D8%AF/'];
  const errorPage = await request('/404/');
  const errorFacts = await parser.evaluate(pageFacts, errorPage.body);
  for (const [path, row] of pages) {
    if (row.eligible && row.status === 200 && row.text === errorFacts.text)
      report('soft-404', path, 'Main content matches the real 404 template');
  }
  const negatives = await pool(historical404s, async path => {
    const [get, head] = await Promise.all([request(path), request(path, 'HEAD')]);
    if (get.status !== 404 || head.status !== 404) report('missing-route', path, { get: get.status, head: head.status });
    return { path, get: get.status, head: head.status };
  });
  const redirects = await pool(expectedRedirects, async ([source, destination]) => {
    const chain = await follow(source, { stopAtPrivate: true });
    const first = chain[0];
    const status = chain.at(-1).status;
    if (first.status !== 301 || first.location !== destination + new URL(source, publicSite).search || (canonicalPaths.has(destination) && (chain.length !== 2 || status !== 200)))
      report('redirect-contract', source, { expected: destination, chain });
    return { source, destination, chain };
  });
  const variants = await pool([...productNavigation.flatMap(({ publicPath }) => [
    `${publicPath}?from=%2Fdocs%2F&scenario=demo-v1-summary-redact`,
    `${publicPath}?scenario=demo-v1-summary-redact&from=%2Fdocs%2F`,
    `${publicPath}?utm_source=fixture&utm_medium=referral&utm_campaign=seo`,
    `${publicPath}?scenario=unknown-value-xyz&ref=unknown`,
  ]), '/docs/?q=' + encodeURIComponent('حوكمة'), '/products/risk-engine/?scenario=legacy-scenario'], async path => {
    const response = await request(path);
    const canonical = await parser.evaluate(html => [...new DOMParser().parseFromString(html, 'text/html')
      .querySelectorAll('link[rel="canonical"]')].map(link => link.getAttribute('href')), response.body);
    if (response.status !== 200 || canonical.length !== 1 || canonical[0] !== publicSite + path.split('?')[0])
      report('parameter-canonical', path, { status: response.status, canonical });
    return { path, status: response.status, canonical };
  });

  const render = [];
  const runContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const noJsContext = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false, reducedMotion: 'reduce' });
  for (const context of [runContext, noJsContext]) await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === origin ? route.continue() : route.abort();
  });
  const page = await runContext.newPage();
  const noJsPage = await noJsContext.newPage();
  let jsErrors = [];
  page.on('pageerror', error => jsErrors.push(error.message));
  const products = new Map(productNavigation.map(product => [product.publicPath, product]));
  for (const path of canonicalPaths) {
    jsErrors = [];
    const response = await page.goto(origin + path, { waitUntil: 'load', timeout: 12000 });
    const live = await page.evaluate(pageFacts);
    const raw = pages.get(path);
    const addedLinks = live.hrefs.filter(href => !raw.hrefs.includes(href));
    addLinks(path, normalizeLinks(addedLinks, path));
    if (response.status() !== 200 || raw.canonical.join() !== live.canonical.join() || raw.title.join() !== live.title.join()
      || raw.robots.join() !== live.robots.join() || !live.text || jsErrors.length)
      report('render', path, { status: response.status(), canonical: live.canonical, errors: jsErrors });
    const row = { path, addedLinks: [...new Set(addedLinks)], removedLinks: [...new Set(raw.hrefs.filter(href => !live.hrefs.includes(href)))],
      headingsUnchanged: JSON.stringify(raw.headings) === JSON.stringify(live.headings),
      mainTextUnchanged: raw.text === live.text, jsErrors };
    if (products.has(path)) {
      const product = products.get(path);
      row.product = product.slug;
      row.schema = raw.structured.types;
      row.headings = raw.headings;
      row.cta = raw.mainHrefs.filter(href => href.includes('/app/lab/') || href.includes('/contact/'));
      row.arabicWords = raw.text.match(/[\p{Script=Arabic}]+/gu)?.length ?? 0;
      row.contentDigest = createHash('sha256').update(raw.text).digest('hex');
      row.links = raw.mainHrefs;
      row.views = [];
      for (const combination of [{ browserPage: page, width: 1440, js: true, motion: 'reduce' },
        { browserPage: page, width: 390, js: true, motion: 'no-preference' },
        { browserPage: noJsPage, width: 390, js: false, motion: 'reduce' }]) {
        const { browserPage, width, js, motion } = combination;
        await browserPage.setViewportSize({ width, height: 900 });
        await browserPage.emulateMedia({ reducedMotion: motion });
        if (width === 390) await browserPage.goto(origin + path, { waitUntil: 'load' });
        const view = await browserPage.evaluate(() => {
          const main = document.querySelector('main');
          const heading = main?.querySelector('h1');
          return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, rtl: getComputedStyle(document.documentElement).direction === 'rtl',
            h1: heading?.innerText, h1Visible: Boolean(heading?.checkVisibility({ opacityProperty: true, visibilityProperty: true })), words: main?.innerText.match(/[\p{Script=Arabic}]+/gu)?.length ?? 0,
            motion: matchMedia('(prefers-reduced-motion: reduce)').matches };
        });
        row.views.push({ js, ...view });
        if (view.scrollWidth > width + 1 || !view.rtl || !view.h1Visible || !view.h1 || !view.words || view.motion !== (motion === 'reduce'))
          report('product-view', path, view);
      }
      row.faq = raw.schema.flatMap(block => (block.data?.['@graph'] ?? []).filter(node => node['@type'] === 'FAQPage')
        .flatMap(node => node.mainEntity ?? []));
      if (!row.cta.includes(product.workspacePath) || !row.cta.includes('/contact/')
        || !row.schema.includes('SoftwareApplication') || !row.schema.includes('BreadcrumbList'))
        report('product-contract', path, { schema: row.schema, cta: row.cta });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
    render.push(row);
  }

  const docsQuery = '/docs/?q=حوكمة';
  await page.goto(origin + docsQuery, { waitUntil: 'load' });
  const contextLink = await page.locator('main a[data-article-link][href^="/knowledge/"][href*="?from="]').first().getAttribute('href', { timeout: 5000 });
  const returnPath = new URL(contextLink, origin).searchParams.get('from');
  await page.goto(origin + contextLink, { waitUntil: 'load' });
  const returnHref = await page.locator('[data-back-center]').getAttribute('href', { timeout: 5000 });
  const contextCheck = { docsQuery, contextLink, returnPath, returnHref, passed: Boolean(returnPath)
    && returnPath === returnHref && new URL(returnHref, origin).searchParams.get('q') === 'حوكمة' };
  if (!contextCheck.passed) report('knowledge-return', '/docs/', contextCheck);

  const checkedLinks = await pool(links, async ([address, sources]) => {
    const url = new URL(address, origin);
    const { pathname: path, hash } = url;
    const chain = await follow(path + url.search, { stopAtPrivate: true });
    const final = chain.at(-1);
    const privateTarget = isPrivate(path) || (final.location?.startsWith('/') && isPrivate(new URL(final.location, origin).pathname));
    if (!privateTarget && final.status !== 200) report('link-http', address, { sources: [...sources], status: final.status });
    if (hash && !privateTarget && pages.has(final.path.split('?')[0])) {
      const target = pages.get(final.path.split('?')[0]);
      if (![...target.ids, ...target.names].includes(decodeURIComponent(hash.slice(1)))) {
        // Entity identifiers are graph IRIs, not HTML anchors.
        const linkedInHtml = [...sources].some(source => normalizeLinks(pages.get(source).hrefs, source)
          .some(value => value.pathname + value.search + value.hash === address));
        if (linkedInHtml) report('broken-fragment', address, [...sources]);
      }
    }
    if (redirectCodes.includes(chain[0].status) && !privateTarget && chain.length > 2)
      report('link-redirect-chain', address, chain);
    return { address, sources: [...sources], chain };
  });

  const result = { checkedAt: new Date().toISOString(), origin, issues,
    summary: { routes: canonicalPaths.size, served200: [...pages.values()].filter(row => row.eligible && row.status === 200).length,
      sitemap: sitemap.length, robots: robots.length, links: links.size, redirects: redirects.length, gone: goneResults.length,
      rendered: render.length, products: products.size, blocking: issues.filter(issue => issue.severity === 'Blocking Error').length },
    notAssessed: ['Actual crawler passage through production WAF', 'Google soft 404 verdicts and indexation', 'External links and field CWV', 'Authenticated product operations'],
    sitemap, robots, contextCheck, sitemapDocuments: [...sitemapDocuments], privateChecks, negatives, redirects, gone: goneResults,
    redirectGraph: { rows: manifest.redirects.length, gone: goneResults.length, issues: redirectGraphIssues },
    productCanonical: { products: PRODUCT_CANONICAL_PATHS, issues: productProtectionIssues }, securityNegatives, variants,
    routes: [...pages].map(([path, { text, hrefs, ids, names, mainHrefs, schema, ...facts }]) =>
      ({ path, ...facts, words: text.split(/\s+/).filter(Boolean).length, hrefCount: hrefs.length, schemaCount: schema.length })),
    links: checkedLinks, render,
  };
  if (output) {
    await mkdir(new URL('.', new URL(output, `file://${process.cwd()}/`)), { recursive: true });
    await writeFile(output, JSON.stringify(result, null, 2) + '\n');
  }
  console.log(JSON.stringify({ ...result.summary, issueTypes: Object.fromEntries(Object.entries(Object.groupBy(issues, issue => issue.type)).map(([type, matching]) => [type, matching.length])), evidence: output }));
  if (result.summary.blocking) process.exitCode = 1;
} catch (error) {
  report('verification-execution', '/', error.message);
  console.error(JSON.stringify({ status: 'FAIL', issues, notAssessed: ['Unfinished verification checks'] }));
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
}
