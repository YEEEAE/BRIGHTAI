// URL lifecycle governance validators (SEO-04).
//
// Pure functions shared by `npm run seo:verify` and the unit tests. They read
// the redirect manifest and the public page registry; they never perform I/O.
// A redirect graph must stay acyclic, one hop, sitemap-free and internally
// targeted. Any failure is reported with a stable `type` so the gate and the
// audit reports can group them.

export const PRODUCT_CANONICAL_PATHS = Object.freeze([
  '/products/firewall/',
  '/products/risk-engine/',
  '/products/human-gate/',
  '/products/ledger/',
  '/products/secure-chat/',
]);

const trimSlash = value => (value.length > 1 ? value.replace(/\/+$/, '') : value);
const norm = value => trimSlash(String(value).split('#')[0].split('?')[0]);

/** A permanent redirect may only point at a same-origin absolute path. */
export const isSafeInternalLocation = location =>
  typeof location === 'string' && location.startsWith('/') && !location.startsWith('//') && !location.includes('\\');

/**
 * Validate the redirect table as a graph.
 * @returns {{type: string, source: string, detail: string}[]}
 */
export function validateRedirectGraph({
  redirects = [], gone = [], sitemapPaths = [], publicPaths = [], goneReasonRequired = true, allowedTargets = [],
} = {}) {
  const issues = [];
  const issue = (type, source, detail) => issues.push({ type, source, detail });
  const sitemap = new Set(sitemapPaths.map(norm));
  const publicSet = new Set(publicPaths.map(norm));
  const extraTargets = new Set(allowedTargets.map(norm));
  const goneSet = new Set();

  // gone entries
  const exactGone = new Set();
  for (const entry of gone) {
    const source = typeof entry === 'string' ? { source: entry, reason: '' } : entry;
    if (exactGone.has(source.source)) issue('duplicate-gone-source', source.source, 'duplicate gone entry');
    exactGone.add(source.source);
    if (goneReasonRequired && !source.reason) issue('gone-missing-reason', source.source, 'gone entry requires a reason');
    const key = norm(source.source);
    if (publicSet.has(key)) issue('gone-public-page', source.source, 'gone entry collides with a public page');
    if (sitemap.has(key)) issue('gone-in-sitemap', source.source, 'gone entry is sitemap-listed');
    goneSet.add(key);
  }

  // exact + normalized duplicate detection; both trailing-slash spellings of a
  // legacy alias are allowed only when they share the same destination.
  const byExact = new Map();
  const byNorm = new Map();
  for (const row of redirects) {
    if (!row || typeof row.source !== 'string' || typeof row.destination !== 'string') {
      issue('redirect-shape', String(row?.source ?? '?'), 'source and destination must be strings');
      continue;
    }
    if (byExact.has(row.source)) issue('duplicate-source', row.source, 'duplicate redirect source');
    byExact.set(row.source, row.destination);
    const key = norm(row.source);
    if (byNorm.has(key) && byNorm.get(key) !== row.destination) {
      issue('conflicting-spellings', row.source, `${row.source} and its slash variant point elsewhere`);
    }
    byNorm.set(key, row.destination);
    if (!isSafeInternalLocation(row.destination)) {
      issue('unsafe-destination', row.source, `destination must be an internal path: ${row.destination}`);
    }
    if (row.source === row.destination) issue('self-redirect', row.source, row.destination);
    if (sitemap.has(key)) issue('redirect-source-in-sitemap', row.source, 'redirect source is listed in the sitemap');
    if (goneSet.has(key)) issue('redirect-gone-conflict', row.source, 'source is both redirect and gone');
  }

  // cycle + chain detection on exact source keys (the runtime lookup is
  // exact). Trailing-slash variants that resolve to the same canonical URL are
  // handled by the self-redirect guard, not treated as chains.
  const next = new Map();
  for (const row of redirects) if (typeof row?.source === 'string') next.set(row.source, row.destination);
  for (const row of redirects) {
    const seen = [row.source];
    let current = row.destination;
    let hops = 0;
    while (typeof current === 'string' && hops < 16 && next.has(current)) {
      if (seen.includes(current)) { issue('redirect-loop', row.source, seen.concat(current).join(' -> ')); break; }
      seen.push(current);
      current = next.get(current);
      hops += 1;
    }
    if (hops > 0) issue('redirect-chain', row.source, seen.concat(current).join(' -> '));
  }

  // destination validation: public target, private /app/lab/ target, or a
  // declared known surface (noindex/metadata); never a dead end.
  for (const row of redirects) {
    if (!row || typeof row.destination !== 'string') continue;
    const target = norm(row.destination);
    const isPage = publicSet.has(target) || extraTargets.has(target);
    const isPrivate = target === '/app/lab' || target.startsWith('/app/lab/');
    if (!isPage && !isPrivate) issue('unknown-destination', row.source, `destination is not a recognised public route: ${row.destination}`);
    if (goneSet.has(target)) issue('redirect-to-gone', row.source, row.destination);
  }

  return issues;
}

/** Products keep five stable commercial URLs and one owning keyword each. */
export function validateProductCanonicalProtection(publicPages = [], paths = PRODUCT_CANONICAL_PATHS) {
  const issues = [];
  const byPath = new Map(publicPages.map(page => [norm(page.path), page]));
  const primaries = new Map();
  for (const path of paths) {
    const page = byPath.get(norm(path));
    if (!page) { issues.push({ type: 'product-missing', path, detail: 'product route absent from registry' }); continue; }
    if (!page.index || !page.sitemap) issues.push({ type: 'product-not-indexable', path, detail: 'product route must be index + sitemap' });
    if (page.intent !== 'commercial') issues.push({ type: 'product-intent', path, detail: `expected commercial, got ${page.intent}` });
    if (primaries.has(page.primary)) issues.push({ type: 'duplicate-primary-keyword', path, detail: page.primary });
    primaries.set(page.primary, path);
  }
  // The shared AIGAS Kernel page must remain the only kernel entry and must
  // not become a sixth product page.
  if (!byPath.get(norm('/kernel/'))) issues.push({ type: 'kernel-missing', path: '/kernel/', detail: 'kernel page missing' });
  for (const page of publicPages) {
    if (paths.includes(page.path)) continue;
    if (/^\/products\/[^/]+\/$/.test(page.path) && page.type === 'product') {
      issues.push({ type: 'unexpected-product-page', path: page.path, detail: 'sixth product page duplicates an official product' });
    }
  }
  return issues;
}

/** Sitemap must contain canonical public pages only. */
export function validateSitemapMembership(sitemapUrls = [], { sitemapPaths = [], redirectSources = [], goneSources = [] } = {}) {
  const issues = [];
  const canonical = new Set(sitemapPaths);
  const sources = new Set(redirectSources.map(norm));
  const gone = new Set(goneSources.map(norm));
  const seen = new Set();
  for (const url of sitemapUrls) {
    let parsed;
    try { parsed = new URL(url); } catch { issues.push({ type: 'invalid-url', url, detail: 'unparseable' }); continue; }
    if (parsed.search || parsed.hash) issues.push({ type: 'parameter-in-sitemap', url, detail: 'query or hash in sitemap entry' });
    if (seen.has(url)) issues.push({ type: 'duplicate-sitemap-entry', url, detail: 'duplicate entry' });
    seen.add(url);
    if (!canonical.has(parsed.pathname)) issues.push({ type: 'unregistered-sitemap-entry', url, detail: 'not a registry canonical' });
    if (sources.has(norm(parsed.pathname))) issues.push({ type: 'redirect-in-sitemap', url, detail: 'redirect source in sitemap' });
    if (gone.has(norm(parsed.pathname))) issues.push({ type: 'gone-in-sitemap', url, detail: 'gone URL in sitemap' });
    if (/^\/(?:app|auth|api|demo|private)(\/|$)/.test(parsed.pathname)) issues.push({ type: 'private-in-sitemap', url, detail: 'private surface in sitemap' });
  }
  return issues;
}
