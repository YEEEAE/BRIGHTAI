import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = resolve('dist/client');
const origin = 'https://brightai.live';
const budgets = JSON.parse(readFileSync('src/data/performance-budgets.json', 'utf8'));
const sitemap = readFileSync(join(root, 'sitemap-0.xml'), 'utf8');
const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname);
const family = path => path === '/' ? 'home' : path.startsWith('/products/') && path !== '/products/' ? 'product'
  : path === '/pricing/' ? 'pricing' : path === '/contact/' ? 'contact'
  : path.startsWith('/governance-lab/') ? 'lab-guide' : path.startsWith('/docs/') ? 'docs'
  : path.startsWith('/knowledge/') ? 'knowledge' : path.startsWith('/solutions/') || path.startsWith('/pillars/') ? 'sector' : 'other';
const asset = path => {
  const url = new URL(path, origin);
  if (url.origin !== origin || !url.pathname.startsWith('/_astro/')) return null;
  return readFileSync(join(root, url.pathname));
};
const failures = [];
const rows = paths.map(path => {
  const html = readFileSync(join(root, path, 'index.html'));
  const text = html.toString();
  const urls = [...text.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1]);
  const unique = [...new Set(urls.filter(url => url.startsWith('/_astro/')))];
  const sizes = { js: 0, css: 0 };
  for (const url of unique) {
    const kind = url.endsWith('.js') ? 'js' : url.endsWith('.css') ? 'css' : null;
    if (kind) sizes[kind] += gzipSync(asset(url)).length;
  }
  const type = family(path);
  const row = { path, type, htmlBytes: html.length, htmlGzipBytes: gzipSync(html).length,
    referencedJsGzipBytes: sizes.js, referencedCssGzipBytes: sizes.css };
  const canonical = text.includes(`rel="canonical" href="${origin}${path}"`);
  if (!text.includes('<main') || !/<h1[ >]/.test(text) || !canonical) failures.push(`${path}: missing main, h1 or canonical`);
  for (const key of ['htmlGzipBytes', 'referencedJsGzipBytes', 'referencedCssGzipBytes']) {
    if (row[key] > budgets[type][key]) failures.push(`${path}: ${key} ${row[key]} > ${budgets[type][key]}`);
  }
  return row;
});
if (!paths.length || new Set(paths).size !== paths.length) failures.push('Invalid sitemap inventory');
const result = { source: 'build artifacts; gzip estimates for directly referenced assets only', rows, failures };
const output = process.argv.indexOf('--out');
if (output !== -1 && process.argv[output + 1]) writeFileSync(process.argv[output + 1], JSON.stringify(result, null, 2));
console.log(`Performance budget: ${rows.length} pages, ${failures.length} failures`);
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
