// Organic Growth R1.0 — central SEO registry contract.
//
// These tests make the registry authoritative instead of advisory. A public
// page cannot become discoverable without declaring its intent and keyword, and
// a private surface cannot be excluded silently. Run `npm run build` first.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { existsSync } from 'node:fs';

import { labEntryPaths } from '../src/shared/lab-routes.mjs';

import {
  publicPages,
  gatedSurfaces,
  isPublicIndexPath,
  normalizePathname,
  serverRenderedIndexablePaths,
  sitemapPaths,
} from '../src/server/seo/indexability.mjs';

// Registered pages that are rendered on demand by the server instead of being
// written to dist/client. They are indexable and sitemap-listed, but they have
// no static artifact, so the build-comparison tests must skip them here and
// verify them against the live Node entry point instead.
const SSR_LAB = serverRenderedIndexablePaths;

const client = new URL('../dist/client/', import.meta.url);
const built = existsSync(client);

const INTENTS = new Set(['informational', 'commercial', 'transactional', 'navigational']);
const TYPES = new Set(['home', 'about', 'editorial', 'trust', 'docs-hub', 'topic', 'article', 'pillar',
  'product-index', 'product', 'sector-index', 'sector', 'pricing', 'compliance', 'services', 'contact',
  'resource-index', 'resource', 'lab', 'legal']);
const GOALS = new Set(['contact', 'enterprise_trial', 'pricing_inquiry', 'template_download',
  'guide_read', 'product_exploration', 'lab_open', null]);

// Arabic-safe comparison: drop diacritics, tatweel and punctuation, unify the
// hamza/alef forms and lowercase Latin, so a keyword match is semantic rather
// than byte-exact.
const normalize = value => String(value)
  .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ؤ/g, 'و')
  .replace(/ئ/g, 'ي')
  .replace(/ة/g, 'ه')
  .toLowerCase()
  .replace(/[^a-z0-9\u0621-\u064A]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const plain = html => normalize(html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'"));

async function pages(directory = client, out = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) await pages(url, out);
    else if (entry.name === 'index.html') out.push(url);
  }
  return out;
}

const records = [];
if (built) {
  for (const file of await pages()) {
    const html = await readFile(file, 'utf8');
    const robots = /<meta name="robots" content="([^"]*)"/i.exec(html)?.[1] ?? '';
    const canonical = /<link rel="canonical" href="([^"]+)"/i.exec(html)?.[1] ?? null;
    const title = /<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
    const description = /<meta name="description" content="([^"]*)"/i.exec(html)?.[1] ?? '';
    const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi;
    const headings = [...html.matchAll(h1)].map(match => match[1]).join(' ');
    const opening = html.slice(html.indexOf('<body'));
    records.push({
      file: file.pathname,
      path: canonical ? new URL(canonical).pathname : null,
      indexable: /\bindex\b/.test(robots) && !/\bnoindex\b/.test(robots),
      title, description, heading: headings,
      haystack: normalize(`${title} ${description} ${headings} ${opening}`),
    });
  }
}

test('a registered page must be indexable, or it must not be listed at all', () => {
  for (const entry of publicPages) {
    assert.equal(entry.index, true, `Registered page must be indexable: ${entry.path}`);
    assert.equal(entry.sitemap, true, `Registered page must be in sitemap: ${entry.path}`);
    assert.equal(isPublicIndexPath(entry.path), true, entry.path);
    assert.equal(normalizePathname(entry.path), entry.path.replace(/\/$/, '') || '/', entry.path);
  }
});

test('every registry entry declares a known intent, type, cluster and goal', () => {
  for (const entry of publicPages) {
    assert(INTENTS.has(entry.intent), `Unknown intent "${entry.intent}" on ${entry.path}`);
    assert(TYPES.has(entry.type), `Unknown type "${entry.type}" on ${entry.path}`);
    assert(GOALS.has(entry.goal), `Unknown goal "${entry.goal}" on ${entry.path}`);
    assert(entry.cluster, `Missing cluster on ${entry.path}`);
    assert(entry.primary.trim().length >= 4, `Primary keyword too short on ${entry.path}`);
    assert(entry.keywords.length >= 3, `At least three keywords required on ${entry.path}`);
    assert.equal(new Set(entry.keywords).size, entry.keywords.length, `Duplicate keyword on ${entry.path}`);
    assert(entry.keywords.includes(entry.primary), `Primary keyword must be in keywords on ${entry.path}`);
  }
});

test('no two indexable pages claim the same primary keyword', () => {
  const owners = new Map();
  for (const entry of publicPages) {
    const key = normalize(entry.primary);
    const owner = owners.get(key);
    assert(!owner, `Keyword cannibalization: "${entry.primary}" claimed by ${owner} and ${entry.path}`);
    owners.set(key, entry.path);
  }
});

test('unregistered paths fail closed and recorded exclusions are explicit', () => {
  for (const path of ['/new-launch/', '/knowledge/unwritten/', '/demo/', '/private/x/', '/README/']) {
    assert.equal(isPublicIndexPath(path), false, path);
  }
  for (const surface of gatedSurfaces) {
    assert(surface.path.startsWith('/'), surface.path);
    assert(surface.reason?.length > 10, `Exclusion needs a real reason: ${surface.path}`);
    assert(surface.protection, `Exclusion needs its enforcing mechanism: ${surface.path}`);
    assert.equal(isPublicIndexPath(surface.path.replace(/:[^/]+/g, 'x')), false, surface.path);
  }
  assert.equal(new Set(gatedSurfaces.map(surface => surface.path)).size, gatedSurfaces.length);
});

test('all lab surfaces stay out of discovery', () => {
  for (const path of labEntryPaths) {
    assert.equal(isPublicIndexPath(path), false, path);
    assert(!sitemapPaths().includes(path), path);
    assert(!SSR_LAB.has(path), path);
  }
  // Everything below an entry point stays private: asset detail, trial, account,
  // settings and the lab API are never indexable.
  for (const path of [
    '/app/lab/risk-engine/11111111-1111-4111-8111-111111111111/',
    '/app/lab/firewall/extra/',
    '/app/trial/', '/app/trial/workspace/',
    '/app/profile/', '/app/settings/', '/app/operator/trials/',
    '/app/api/kernel/', '/app/api/trial/workspace/consent/',
  ]) {
    assert.equal(isPublicIndexPath(path), false, path);
    assert(!sitemapPaths().includes(path), path);
  }
});

test('the legacy simulation is retired by redirect, not kept as a second lab', () => {
  for (const path of ['/demo/', '/demo/governance/', '/demo/firewall/', '/demo/kernel/', '/demo/secure-chat/',
    '/products/firewall/complaint/', '/products/ledger/complaint/']) {
    assert.equal(isPublicIndexPath(path), false, path);
  }
  const complaint = gatedSurfaces.find(surface => surface.path === '/products/:product/complaint/');
  assert.match(complaint.reason, /301/);
  const retired = gatedSurfaces.find(surface => surface.path === '/demo/');
  assert.match(retired.reason, /301/);
  const gone = gatedSurfaces.find(surface => surface.path === '/demo/workshop-preview/');
  assert.match(gone.protection, /410/);
});

test('built pages and the registry agree in both directions', { skip: !built && 'run npm run build' }, () => {
  const indexable = records.filter(record => record.indexable);
  const builtRegistered = publicPages.filter(entry => !SSR_LAB.has(entry.path));
  assert.equal(indexable.length, builtRegistered.length,
    `Built ${indexable.length} indexable pages but registered ${builtRegistered.length} prerendered pages`);

  for (const record of indexable) {
    assert(record.path, `Indexable page without canonical: ${record.file}`);
    assert(!SSR_LAB.has(record.path), `Server-rendered lab route must not be a static artifact: ${record.path}`);
    const entry = publicPages.find(page => page.path === record.path);
    assert(entry, `Indexable page missing from registry: ${record.path}`);
    assert(isPublicIndexPath(record.path), `Registry would exclude: ${record.path}`);
  }

  const builtPaths = new Set(indexable.map(record => record.path));
  for (const entry of builtRegistered) {
    assert(builtPaths.has(entry.path), `Registered page was not built indexable: ${entry.path}`);
  }

  for (const record of records.filter(record => !record.indexable)) {
    const covered = gatedSurfaces.some(surface => {
      const pattern = surface.path.replace(/:[^/]+/g, '[^/]+');
      return new RegExp(`^${pattern}`).test(record.path ?? '');
    });
    assert(covered, `Excluded page without a recorded decision: ${record.path ?? record.file}`);
  }
});

test('every indexable page actually renders the keyword it claims', { skip: !built && 'run npm run build' }, () => {
  for (const entry of publicPages) {
    if (SSR_LAB.has(entry.path)) continue; // verified live by tests/sitemap-regression.test.mjs
    const record = records.find(item => item.path === entry.path);
    assert(record, `Missing built page: ${entry.path}`);
    const haystack = record.haystack;
    const matched = entry.keywords.filter(keyword => haystack.includes(normalize(keyword)));
    assert(matched.length >= 2,
      `${entry.path} must render at least two of its keywords; matched ${JSON.stringify(matched)}`);
    assert(haystack.includes(normalize(entry.primary)),
      `${entry.path} does not render its primary keyword "${entry.primary}"`);
  }
});

test('every public page renders one contextual link to a different indexable page', { skip: !built && 'run npm run build' }, async () => {
  for (const entry of publicPages) {
    if (SSR_LAB.has(entry.path)) continue;
    const html = await readFile(new URL(`${entry.path.slice(1)}index.html`, client), 'utf8');
    const links = [...html.matchAll(/<a\b[^>]*data-editorial-next[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
    assert.equal(links.length, 1, entry.path);
    const [, target, anchor] = links[0];
    assert(target !== entry.path && isPublicIndexPath(target), `${entry.path}: ${target}`);
    assert(anchor.trim(), entry.path);
  }
});

test('the sitemap lists exactly the registered sitemap paths', { skip: !built && 'run npm run build' }, async () => {
  const index = await readFile(new URL('sitemap-index.xml', client), 'utf8');
  const children = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname);
  const urls = [];
  for (const child of children) {
    const xml = await readFile(new URL(child.slice(1), client), 'utf8');
    urls.push(...[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url).pathname));
  }
  assert.deepEqual(urls.sort(), sitemapPaths());
  assert.equal(new Set(urls).size, urls.length, 'Duplicate sitemap URL');
});
