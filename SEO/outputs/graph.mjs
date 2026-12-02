import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const client = path.join(root, 'dist', 'client');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === 'index.html') out.push(full);
  }
  return out;
}

const pages = new Map();
const allPages = new Set();
for (const file of walk(client)) {
  const html = fs.readFileSync(file, 'utf8');
  const canonicalPath = new URL(/<link rel="canonical" href="([^"]+)"/i.exec(html)?.[1] ?? 'https://brightai.live/').pathname;
  allPages.add(canonicalPath);
  const robots = /<meta name="robots" content="([^"]*)"/i.exec(html)?.[1] ?? '';
  if (!robots.includes('index') || robots.includes('noindex')) continue;
  const canonical = new URL(/<link rel="canonical" href="([^"]+)"/i.exec(html)?.[1] ?? 'https://brightai.live/');
  const title = /<title>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/<[^>]+>/g, '') ?? '';
  pages.set(canonical.pathname, { url: canonical.href, title: title.trim(), out: new Set(), in: new Set() });
}

const ignored = /^\/(?:fonts|images|assets|_astro)\/|\.(?:png|jpe?g|svg|webp|woff2?|ico|xml|json|txt|pdf|zip|css|js|csv|md|docx|xlsx)$/i;
const broken = new Set();
const excludedTargets = new Set();

for (const [pathname, page] of pages) {
  const html = fs.readFileSync(path.join(client, pathname === '/' ? 'index.html' : path.join(pathname.slice(1), 'index.html')), 'utf8');
  for (const match of html.matchAll(/<a\b[^>]*href="(\/[^"#?]*)"/gi)) {
    let target = match[1];
    if (ignored.test(target)) continue;
    if (!target.endsWith('/')) target += '/';
    if (!pages.has(target)) {
      if (allPages.has(target) || /^\/(?:app|auth|api|private|demo|healthz|readyz|request-access|status|404)(?:\/|$)/.test(target)) excludedTargets.add(target);
      else broken.add(`${pathname} -> ${match[1]}`);
      continue;
    }
    if (target === pathname) continue;
    page.out.add(target);
    pages.get(target).in.add(pathname);
  }
}

const depth = new Map([['/', 0]]);
const queue = ['/'];
while (queue.length) {
  const current = queue.shift();
  for (const next of pages.get(current).out) {
    if (!depth.has(next)) { depth.set(next, depth.get(current) + 1); queue.push(next); }
  }
}

const nodes = [...pages.entries()].map(([pathname, page]) => ({
  path: pathname,
  url: page.url,
  title: page.title,
  depth: depth.get(pathname) ?? null,
  inbound: page.in.size,
  outbound: page.out.size,
  inboundFrom: [...page.in].sort(),
  outboundTo: [...page.out].sort(),
  orphan: pathname !== '/' && page.in.size === 0,
}));

const graph = {
  generatedAt: new Date().toISOString(),
  source: 'dist/client built HTML',
  indexablePages: nodes.length,
  edges: nodes.reduce((sum, node) => sum + node.outbound, 0),
  maxDepth: Math.max(...nodes.map(node => node.depth ?? 0)),
  orphans: nodes.filter(node => node.orphan).map(node => node.path),
  deepPages: nodes.filter(node => (node.depth ?? 99) > 4).map(node => ({ path: node.path, depth: node.depth })),
  excludedButLinked: [...excludedTargets].sort(),
  brokenInternalLinks: [...broken].sort(),
  nodes: nodes.sort((a, b) => a.path.localeCompare(b.path)),
};
fs.writeFileSync(path.join(import.meta.dirname, 'internal-link-graph.json'), JSON.stringify(graph, null, 2));
console.log(JSON.stringify({ pages: graph.indexablePages, edges: graph.edges, maxDepth: graph.maxDepth, orphans: graph.orphans.length, deep: graph.deepPages.length, broken: graph.brokenInternalLinks.length }, null, 2));
console.log('orphans', graph.orphans);
console.log('broken sample', graph.brokenInternalLinks.slice(0, 15));
