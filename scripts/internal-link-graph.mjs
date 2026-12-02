// Internal link graph for the built site.
//
// Walks the prerendered HTML in `dist/client`, collects every same-origin
// `<a href>` target, and resolves it against either:
//   1. a file in `dist/client` (static page or asset), or
//   2. a route in the built Node server manifest (`dist/server/entry.mjs`).
//
// Server-rendered routes (`/status/`, `/app/*`, `/auth/*`, `/api/*`, …) have no
// HTML file in `dist/client` by design. Treating them as missing is a scanner
// bug, not a broken link: the production origin serves them from the Node app.
//
// External schemes (https:, mailto:, tel:, …) and protocol-relative URLs are
// out of scope and never counted.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_DIST = 'dist/client';
export const DEFAULT_ENTRY = 'dist/server/entry.mjs';

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu;
const ANCHOR = /<(?:a|area)\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/giu;
const ID = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/giu;
const ANCHOR_NAME = /<a\b[^>]*?\bname\s*=\s*(?:"([^"]+)"|'([^']+)')/giu;

// Vite can emit a duplicate asset whose name carries a Finder-style " 2"
// suffix. Those are not routes and must never be scanned as pages.
const duplicated = name => / \d+(?:\.\w+)?$/u.test(name);

function walk(directory, prefix = '') {
  const out = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (duplicated(entry.name)) continue;
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(join(directory, entry.name), relative));
    else out.push(relative);
  }
  return out;
}

function collectIds(html) {
  const ids = new Set();
  for (const match of html.matchAll(ID)) ids.add(match[1] ?? match[2]);
  for (const match of html.matchAll(ANCHOR_NAME)) ids.add(match[1] ?? match[2]);
  return ids;
}

/**
 * Index the built client output once so resolution is identical on
 * case-sensitive (Linux CI) and case-insensitive (macOS) file systems.
 */
export function indexStaticFiles(dist = DEFAULT_DIST) {
  const files = new Set(walk(dist));
  const pages = new Map();
  for (const file of files) {
    if (!file.endsWith('.html')) continue;
    const route = `/${file.replace(/index\.html$/u, '')}`;
    const html = readFileSync(join(dist, file), 'utf8');
    pages.set(route, { file, ids: collectIds(html) });
  }
  return { files, pages };
}

/**
 * Read the route table the Node adapter serialized into its entry point.
 * Patterns are exact regexes, so `/status/` and `/status` are tested as-is.
 */
export function loadServerRouteIndex(entry = DEFAULT_ENTRY) {
  const source = readFileSync(entry, 'utf8');
  const routes = new Set();
  for (const match of source.matchAll(/"route":\s*"([^"]+)"/gu)) routes.add(match[1]);
  const patterns = [];
  for (const match of source.matchAll(/"pattern":\s*"((?:[^"\\]|\\.)*)"/gu)) {
    try {
      patterns.push(new RegExp(JSON.parse(`"${match[1]}"`)));
    } catch {
      // A pattern we cannot compile cannot validate a link; skipping it makes
      // the graph stricter (a target may stay unresolved), never looser.
    }
  }
  return { routes, patterns };
}

export function resolveStaticPath(index, pathname) {
  const relative = pathname.replace(/^\/+/u, '');
  if (!relative) return index.files.has('index.html') ? 'index.html' : null;
  const candidates = relative.endsWith('/')
    ? [`${relative}index.html`, `${relative.slice(0, -1)}.html`]
    : [relative, `${relative}.html`, `${relative}/index.html`];
  return candidates.find(candidate => index.files.has(candidate)) ?? null;
}

export function isServerRoute(server, pathname) {
  const base = pathname || '/';
  const variants = base === '/' ? ['/'] : [base, base.endsWith('/') ? base.slice(0, -1) : `${base}/`];
  if (variants.some(variant => server.routes.has(variant))) return true;
  return server.patterns.some(pattern => variants.some(variant => pattern.test(variant)));
}

function splitHref(href) {
  const fragment = href.includes('#') ? href.slice(href.indexOf('#') + 1) : '';
  const withoutFragment = href.split('#')[0];
  const query = withoutFragment.includes('?') ? withoutFragment.slice(withoutFragment.indexOf('?') + 1) : '';
  const pathname = withoutFragment.split('?')[0];
  return { pathname, query, fragment };
}

/**
 * Scan every internal link target. `broken` holds targets with no static file
 * and no server route; `brokenAnchors` holds `#fragments` absent from the
 * destination page. Server-rendered destinations are not anchor-checked.
 */
export function scanInternalLinks({ dist = DEFAULT_DIST, entry = DEFAULT_ENTRY } = {}) {
  if (!existsSync(dist)) throw new Error(`missing build output: ${dist} (run \`npm run build\`)`);
  if (!existsSync(entry)) throw new Error(`missing server entry: ${entry} (run \`npm run build\`)`);

  const index = indexStaticFiles(dist);
  const server = loadServerRouteIndex(entry);
  const targets = new Map();

  for (const [route, page] of index.pages) {
    const html = readFileSync(join(dist, page.file), 'utf8')
      .replace(/<!--[\s\S]*?-->/gu, '')
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/giu, '');
    for (const match of html.matchAll(ANCHOR)) {
      const href = (match[1] ?? match[2] ?? '').trim();
      if (!href || href.startsWith('#')) continue;
      if (EXTERNAL.test(href)) continue;
      if (!href.startsWith('/')) continue; // relative links are resolved by the browser per page
      const target = splitHref(href);
      if (!targets.has(href)) targets.set(href, { ...target, sources: new Set() });
      targets.get(href).sources.add(route);
    }
  }

  const broken = [];
  const brokenAnchors = [];
  for (const [href, target] of targets) {
    let decoded;
    try {
      decoded = decodeURIComponent(target.pathname);
    } catch {
      broken.push({ href, reason: 'malformed-encoding', sources: [...target.sources] });
      continue;
    }
    const file = resolveStaticPath(index, decoded);
    if (!file) {
      if (!isServerRoute(server, decoded)) {
        broken.push({ href, reason: 'no-static-file-and-no-server-route', sources: [...target.sources] });
      }
      continue;
    }
    if (target.fragment && file.endsWith('.html')) {
      const page = [...index.pages.values()].find(candidate => candidate.file === file);
      let fragment;
      try {
        fragment = decodeURIComponent(target.fragment);
      } catch {
        brokenAnchors.push({ href, reason: 'malformed-fragment', sources: [...target.sources] });
        continue;
      }
      if (page && !page.ids.has(fragment)) {
        brokenAnchors.push({ href, reason: 'missing-anchor', sources: [...target.sources] });
      }
    }
  }

  return {
    pages: index.pages.size,
    serverRoutes: server.routes.size,
    serverPatterns: server.patterns.length,
    uniqueTargets: targets.size,
    broken,
    brokenAnchors,
  };
}
