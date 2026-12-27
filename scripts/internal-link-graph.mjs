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
// Same-origin URLs are resolved against the document base.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { publicSite } from '../src/server/seo/indexability.mjs';
import { readLinkDocument } from './seo-link-document.mjs';

export const DEFAULT_DIST = 'dist/client';
export const DEFAULT_ENTRY = 'dist/server/entry.mjs';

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
    const document = readLinkDocument(html, route, publicSite);
    pages.set(route, { file, ids: document.ids, links: document.links });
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
    for (const { href, resolved, hidden } of page.links) {
      if (!resolved || hidden || !href.trim()) continue;
      const { rawPath: pathname, hash, search, malformedEncoding } = resolved;
      const key = pathname + search + hash;
      if (!targets.has(key)) targets.set(key, { href, pathname, fragment: hash.slice(1), malformedEncoding, sources: new Set() });
      targets.get(key).sources.add(route);
    }
  }

  const broken = [];
  const brokenAnchors = [];
  for (const target of targets.values()) {
    const { href } = target;
    if (target.malformedEncoding) {
      broken.push({ href, reason: 'malformed-encoding', sources: [...target.sources] });
      continue;
    }
    const decoded = target.pathname;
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
      if (page && fragment.toLowerCase() !== 'top' && !fragment.startsWith(':~:text=') && !page.ids.has(fragment.split(':~:')[0])) {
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
