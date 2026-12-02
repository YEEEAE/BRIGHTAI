import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const client = path.join(root, 'dist', 'client');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === 'index.html' || entry.name === '404.html') out.push(full);
  }
  return out;
}

function text(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

const rows = [];
for (const file of walk(client)) {
  const html = fs.readFileSync(file, 'utf8');
  const robots = /<meta name="robots" content="([^"]*)"/.exec(html)?.[1] ?? '';
  const canonical = /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1] ?? '';
  const title = text(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? '');
  const description = text(/<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '');
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map(m => text(m[1]));
  const h2s = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map(m => text(m[1]));
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const types = [];
  for (const raw of ld) {
    try {
      const json = JSON.parse(raw);
      const graph = json['@graph'] ?? [json];
      for (const item of graph) if (item && item['@type']) types.push(...(Array.isArray(item['@type']) ? item['@type'] : [item['@type']]));
      if (json['@type'] && !json['@graph']) types.push(json['@type']);
    } catch {}
  }
  const links = [...new Set([...html.matchAll(/<a\b[^>]*href="(\/[^"#?]*)"/g)].map(m => m[1]))];
  const rel = path.relative(client, file).replace(/index\.html$/, '').replace(/\.html$/, '');
  rows.push({ url: canonical || 'https://brightai.live/' + rel, file: rel, robots, title, description, h1: h1s.join(' || '), h2count: h2s.length, h2: h2s.slice(0, 8).join(' || '), schema: [...new Set(types)].join(' '), internalLinks: links.length, indexable: robots.includes('index') && !robots.includes('noindex') ? 'yes' : 'no' });
}

rows.sort((a, b) => a.url.localeCompare(b.url));
fs.writeFileSync(path.join(import.meta.dirname, 'inventory.json'), JSON.stringify(rows, null, 2));
console.log('pages', rows.length, 'indexable', rows.filter(r => r.indexable === 'yes').length);
console.log('duplicate titles', rows.filter((r, i) => r.indexable === 'yes' && rows.findIndex(x => x.indexable === 'yes' && x.title === r.title) !== i).map(r => r.url));
console.log('duplicate desc', rows.filter((r, i) => r.indexable === 'yes' && rows.findIndex(x => x.indexable === 'yes' && x.description === r.description) !== i).map(r => r.url));
console.log('missing h1', rows.filter(r => r.indexable === 'yes' && !r.h1).map(r => r.url));
console.log('no schema', rows.filter(r => r.indexable === 'yes' && !r.schema).map(r => r.url));
for (const r of rows.filter(r => r.indexable === 'yes')) console.log([r.url, r.h1.slice(0, 60), r.title.slice(0, 80)].join(' | '));
