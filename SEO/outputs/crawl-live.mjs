import fs from 'node:fs';
import path from 'node:path';

const sitemap = await (await fetch('https://brightai.live/sitemap-index.xml')).text();
const child = /<loc>([^<]+)<\/loc>/.exec(sitemap)?.[1];
if (!child) throw new Error('No child sitemap');
const xml = await (await fetch(child)).text();
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const rows = [];
let cursor = 0;
async function worker() {
  while (cursor < urls.length) {
    const url = urls[cursor++];
    try {
      const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
      const html = await response.text();
      const robots = /<meta name="robots" content="([^"]*)"/i.exec(html)?.[1] ?? '';
      const canonical = /<link rel="canonical" href="([^"]+)"/i.exec(html)?.[1] ?? '';
      const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m => text(m[1]));
      const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)].map(m => m[1]);
      const types = [];
      for (const raw of ld) {
        try {
          const json = JSON.parse(raw);
          for (const node of json['@graph'] ?? [json]) if (node['@type']) types.push(...(Array.isArray(node['@type']) ? node['@type'] : [node['@type']]));
        } catch {}
      }
      rows.push({
        url, status: response.status, finalUrl: response.url,
        robots,
        canonical,
        title: text(/<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? ''),
        description: text(/<meta name="description" content="([^"]*)"/i.exec(html)?.[1] ?? ''),
        h1: h1s.join(' || '), h1Count: h1s.length,
        schema: [...new Set(types)].join(' '),
        internalLinks: [...html.matchAll(/<a\b[^>]*href="(\/[^"#?]*)"/g)].length,
      });
    } catch (error) {
      rows.push({ url, status: 0, finalUrl: '', robots: '', canonical: '', title: '', description: '', h1: '', h1Count: 0, schema: '', internalLinks: 0, error: String(error) });
    }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
rows.sort((a, b) => a.url.localeCompare(b.url));
fs.writeFileSync(path.join(import.meta.dirname, 'live-crawl.json'), JSON.stringify({ generatedAt: new Date().toISOString(), sitemapCount: urls.length, pages: rows }, null, 2));

const titles = new Map();
const cans = [];
for (const r of rows) {
  if (r.status !== 200) console.log('NON200', r.status, r.url);
  if (r.h1Count !== 1) console.log('H1COUNT', r.h1Count, r.url);
  if (r.canonical !== r.url) cans.push([r.url, r.canonical]);
  const key = r.title.trim().toLowerCase();
  if (titles.has(key)) console.log('DUP TITLE', r.url, titles.get(key));
  titles.set(key, r.url);
}
console.log(JSON.stringify({ sitemap: urls.length, crawled: rows.length, non200: rows.filter(r => r.status !== 200).length, h1Issues: rows.filter(r => r.h1Count !== 1).length, canonicalMismatch: cans.length }, null, 2));
console.log('canonical mismatches', cans.slice(0, 10));
