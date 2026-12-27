// SEO-08 — sitewide on-page audit collector & quality gate.
//
// Reads the built HTML (dist/client) as the source of truth, joins it with the
// public-page registry and the recorded GSC baseline, and emits one normalized
// record per page. `--check` turns the on-page rules into a blocking gate.
//
// Usage:
//   node scripts/seo-onpage-audit.mjs --out Audit/SEO-MASTER/SEO-08/BASELINE-FREEZE.json
//   node scripts/seo-onpage-audit.mjs --check
//
// Severity model (SEO-08 §48): Blocking Error | Warning | Manual Review | External.
// External verification (ranking, CTR, CWV) is never inferred from local HTML.

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { publicPages, gatedSurfaces, publicSite, sitemapPaths } from '../src/server/seo/indexability.mjs';

const client = new URL('../dist/client/', import.meta.url);
const origin = publicSite;
const productPaths = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'].map(s => `/products/${s}/`);
const PRODUCT_MIN_WORDS = 5000;
const TITLE_SOFT_MAX = 62;
const TITLE_SOFT_MIN = 30;
const DESC_SOFT_MAX = 160;
const DESC_SOFT_MIN = 120;

const normalize = value => String(value ?? '')
  .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ة/g, 'ه')
  .toLowerCase().replace(/[^a-z0-9\u0621-\u064A]+/g, ' ').replace(/\s+/g, ' ').trim();

const plain = html => html
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim();

function attr(tag, name) {
  return tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1];
}

async function htmlFiles(dir = client, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
    if (entry.isDirectory()) await htmlFiles(url, out);
    else if (entry.name === 'index.html') out.push(url);
  }
  return out;
}

async function readGsc() {
  const map = new Map();
  for (const file of ['Audit/SEO-MASTER/SEO-07/gsc-global-90-pages.json', 'Audit/SEO-MASTER/SEO-06/GSC-MASTER-BASELINE.csv']) {
    const full = new URL('../../' + file, import.meta.url);
    if (!existsSync(full)) continue;
    if (file.endsWith('.json')) {
      try {
        const data = JSON.parse(await readFile(full, 'utf8'));
        for (const row of data.rows ?? []) {
          const url = row.keys?.[0];
          if (url) map.set(url, { source: 'gsc-global-90d (SEO-07)', clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position });
        }
      } catch { /* recorded data stays absent rather than fabricated */ }
    }
  }
  return map;
}

function schemaFromHtml(html) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  const types = new Set();
  const ids = new Set();
  const issues = [];
  let faqCount = 0;
  let faqQuestions = [];
  for (const [, raw] of blocks) {
    let data;
    try { data = JSON.parse(raw); } catch (error) { issues.push(`parse: ${error.message}`); continue; }
    const walk = value => {
      if (!value || typeof value !== 'object') return;
      if (Array.isArray(value)) { value.forEach(walk); return; }
      if (value['@type']) {
        for (const type of Array.isArray(value['@type']) ? value['@type'] : [value['@type']]) types.add(type);
      }
      if (typeof value['@id'] === 'string') ids.add(value['@id']);
      if (value['@type'] === 'FAQPage' && Array.isArray(value.mainEntity)) {
        faqCount += value.mainEntity.length;
        faqQuestions = value.mainEntity.map(item => item.name);
        for (const item of value.mainEntity) {
          if (!item.acceptedAnswer?.text) issues.push('FAQ answer missing');
        }
      }
      Object.values(value).forEach(walk);
    };
    walk(data);
  }
  return { types: [...types].sort(), ids: [...ids], issues, faqCount, faqQuestions };
}

function metadataFromHtml(html) {
  const title = plain(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');
  const descTag = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0])
    .find(tag => (attr(tag, 'name') ?? '').toLowerCase() === 'description') ?? '';
  const description = plain(attr(descTag, 'content') ?? '');
  const robots = plain(attr([...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0])
    .find(tag => (attr(tag, 'name') ?? '').toLowerCase() === 'robots') ?? '', 'content') ?? '');
  const canonical = attr([...html.matchAll(/<link\b[^>]*>/gi)].map(m => m[0])
    .find(tag => /\bcanonical\b/i.test(attr(tag, 'rel') ?? '')) ?? '', 'href') ?? '';
  const camp = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
  const social = Object.fromEntries(['og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']
    .map(key => [key, plain(attr(camp.find(tag => (attr(tag, 'property') ?? attr(tag, 'name')) === key) ?? '', 'content') ?? '')]));
  const htmlTag = /<html\b[^>]*>/i.exec(html)?.[0] ?? '';
  return { title, description, robots, canonical, social, lang: attr(htmlTag, 'lang') ?? '', dir: attr(htmlTag, 'dir') ?? '' };
}

function contentFromHtml(html) {
  const main = /<main\b[\s\S]*?<\/main>/i.exec(html)?.[0] ?? '';
  const cleaned = main
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<template\b[\s\S]*?<\/template>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ');
  const headings = [...cleaned.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)]
    .map(match => ({ level: Number(match[1]), text: plain(match[2]) }));
  const h1 = headings.filter(h => h.level === 1).map(h => h.text);
  const h1Raw = [...main.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m => plain(m[1]));
  let headingSequenceValid = h1.length === 1;
  let lastLevel = 0;
  for (const heading of headings) {
    if (lastLevel && heading.level > lastLevel + 1) headingSequenceValid = false;
    lastLevel = heading.level;
  }
  const noNav = cleaned.replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ').replace(/<details\b[^>]*class="section-compass"[^>]*>[\s\S]*?<\/details>/gi, ' ');
  const text = plain(noNav);
  const words = text.split(/\s+/).filter(token => /[\p{L}\p{N}]/u.test(token)).length;
  const hrefs = [...cleaned.matchAll(/<a\b[^>]*href="([^"]*)"/gi)].map(m => m[1]);
  const internal = hrefs.filter(href => href.startsWith('/') || href.startsWith(origin));
  const external = hrefs.filter(href => /^https?:\/\//i.test(href) && !href.startsWith(origin));
  const images = [...cleaned.matchAll(/<img\b[^>]*>/gi)].map(m => ({
    src: attr(m[0], 'src') ?? '', alt: attr(m[0], 'alt'), loading: attr(m[0], 'loading') ?? null,
  }));
  const ctas = [...cleaned.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)]
    .filter(m => /\bclass="[^"]*(?:button|primary|quickstart|hub-card|action)[^"]*"/i.test(m[0]))
    .map(m => ({ href: attr(m[0], 'href') ?? '', text: plain(m[1]) })).slice(0, 8);
  return {
    headings, h1: h1Raw, h1Count: h1Raw.length, headingSequenceValid, words,
    opening: text.slice(0, 600), fullText: text, textHash: createHash('sha256').update(text).digest('hex'),
    internalLinks: internal.length, internalLinkTargets: [...new Set(internal)].slice(0, 80),
    externalReferences: [...new Set(external)], images,
    imagesMissingAlt: images.filter(img => img.alt == null).length,
    ctas,
  };
}

async function collect() {
  const registry = new Map(publicPages.map(entry => [entry.path, entry]));
  const sitemap = new Set(sitemapPaths());
  const gsc = await readGsc();
  const rows = [];
  for (const file of await htmlFiles()) {
    const raw = await readFile(file, 'utf8');
    const path = '/' + file.pathname.slice(client.pathname.length).replace(/index\.html$/, '');
    const meta = metadataFromHtml(raw);
    const content = contentFromHtml(raw);
    const schema = schemaFromHtml(raw);
    const entry = registry.get(path);
    const robots = meta.robots.toLowerCase();
    const indexable = robots.includes('index') && !robots.includes('noindex');
    const canonicalPath = meta.canonical ? new URL(meta.canonical).pathname : null;
    const gscMetrics = gsc.get(origin + path) ?? (meta.canonical ? gsc.get(meta.canonical) : undefined) ?? null;
    const haystack = normalize(`${meta.title} ${meta.description} ${content.h1.join(' ')} ${content.fullText}`);
    const primary = entry?.primary ?? null;
    rows.push({
      url: origin + path, path, file: file.pathname, status: '200 (built static artifact)',
      canonical: meta.canonical, canonicalMatchesPath: meta.canonical === origin + path,
      robots: meta.robots, indexable, sitemapInclusion: sitemap.has(path),
      lang: meta.lang, dir: meta.dir,
      title: meta.title, titleLength: meta.title.length,
      description: meta.description, descriptionLength: meta.description.length,
      descriptionOpening: meta.description.split(/\s+/).slice(0, 2).join(' '),
      social: meta.social,
      h1: content.h1, h1Count: content.h1Count, headings: content.headings,
      headingSequenceValid: content.headingSequenceValid,
      mainWordCount: content.words, openingText: content.opening,
      primaryKeyword: primary, intent: entry?.intent ?? null, cluster: entry?.cluster ?? null,
      type: entry?.type ?? null, goal: entry?.goal ?? null,
      keywordInTitle: primary ? normalize(meta.title).includes(normalize(primary)) : null,
      keywordInDescription: primary ? normalize(meta.description).includes(normalize(primary)) : null,
      keywordInH1: primary ? normalize(content.h1.join(' ')).includes(normalize(primary)) : null,
      keywordInOpening: primary ? normalize(content.opening).includes(normalize(primary)) : null,
      keywordMatchesInPage: primary && entry
        ? entry.keywords.filter(k => haystack.includes(normalize(k))).length : null,
      schemaTypes: schema.types, schemaIds: schema.ids, schemaIssues: schema.issues,
      faqCount: schema.faqCount, faqQuestions: schema.faqQuestions,
      internalLinks: content.internalLinks, internalLinkTargets: content.internalLinkTargets,
      externalReferences: content.externalReferences, images: content.images,
      imagesMissingAlt: content.imagesMissingAlt, ctas: content.ctas,
      contentHash: createHash('sha256').update(raw).digest('hex'), textHash: content.textHash,
      gscGlobal90: gscMetrics,
      performance: 'local build only; field CWV not measured in this run',
    });
  }
  rows.sort((a, b) => a.path.localeCompare(b.path));
  return rows;
}

export async function auditOnPage() {
  const rows = await collect();
  const indexable = rows.filter(row => row.indexable && row.sitemapInclusion);
  const issues = [];
  const add = (severity, rule, path, detail) => issues.push({ severity, rule, path, detail });

  const titles = new Map();
  const descriptions = new Map();
  for (const row of indexable) {
    if (!row.title) add('Blocking Error', 'missing-title', row.path, 'Title is empty');
    if (!row.description) add('Blocking Error', 'missing-description', row.path, 'Meta description is empty');
    if (titles.has(row.title)) add('Blocking Error', 'duplicate-title', row.path, `Also used by ${titles.get(row.title)}`);
    if (descriptions.has(row.description)) add('Blocking Error', 'duplicate-description', row.path, `Also used by ${descriptions.get(row.description)}`);
    titles.set(row.title, row.path);
    descriptions.set(row.description, row.path);
    if (!row.canonicalMatchesPath) add('Blocking Error', 'canonical', row.path, `canonical=${row.canonical}`);
    if (row.robots !== 'index, follow') add('Blocking Error', 'robots', row.path, `robots=${row.robots}`);
    if (row.h1Count !== 1) add('Blocking Error', 'h1-count', row.path, `h1=${row.h1Count}`);
    if (!row.headingSequenceValid) add('Blocking Error', 'heading-sequence', row.path, 'Heading level jumps by more than one');
    if (!row.lang || row.dir !== 'rtl') add('Warning', 'language', row.path, `lang=${row.lang} dir=${row.dir}`);
    if (row.schemaIssues.length) add('Blocking Error', 'schema-parse', row.path, row.schemaIssues.join('; '));
    if (!row.schemaIds.includes(row.url)) add('Blocking Error', 'schema-page-id', row.path, 'WebPage @id missing');
    if (row.titleLength > TITLE_SOFT_MAX) add('Warning', 'title-length', row.path, `${row.titleLength} chars (soft max ${TITLE_SOFT_MAX})`);
    if (row.titleLength < TITLE_SOFT_MIN) add('Warning', 'title-length', row.path, `${row.titleLength} chars (soft min ${TITLE_SOFT_MIN})`);
    if (row.descriptionLength > DESC_SOFT_MAX) add('Warning', 'description-length', row.path, `${row.descriptionLength} chars (soft max ${DESC_SOFT_MAX})`);
    if (row.descriptionLength < DESC_SOFT_MIN) add('Warning', 'description-length', row.path, `${row.descriptionLength} chars (soft min ${DESC_SOFT_MIN})`);
    if (row.keywordInTitle === false) add('Warning', 'primary-keyword-title', row.path, `"${row.primaryKeyword}" absent from title`);
    if (row.keywordInH1 === false) add('Warning', 'primary-keyword-h1', row.path, `"${row.primaryKeyword}" absent from H1`);
    if (row.imagesMissingAlt > 0) add('Blocking Error', 'image-alt', row.path, `${row.imagesMissingAlt} image(s) without alt`);
    if (row.primaryKeyword && row.keywordMatchesInPage < 2) add('Blocking Error', 'keyword-coverage', row.path, `matched ${row.keywordMatchesInPage} keywords`);
    if (productPaths.includes(row.path) && row.mainWordCount < PRODUCT_MIN_WORDS) {
      add('Blocking Error', 'product-depth', row.path, `${row.mainWordCount} words < ${PRODUCT_MIN_WORDS}`);
    }
    if ((row.type === 'product' || row.type === 'product-index' || row.type === 'sector') && row.faqCount < 2) {
      add('Blocking Error', 'faq-schema', row.path, `FAQ entries=${row.faqCount}`);
    }
  }
  // Boilerplate openings across product descriptions must differ.
  const productOpenings = new Map();
  for (const row of indexable.filter(r => productPaths.slice(1).includes(r.path))) {
    if (productOpenings.has(row.descriptionOpening)) {
      add('Warning', 'product-description-opening', row.path, `Same opening as ${productOpenings.get(row.descriptionOpening)}`);
    }
    productOpenings.set(row.descriptionOpening, row.path);
  }
  // Repeated "تعرّف على" openings across the indexable set.
  const tae = indexable.filter(r => r.description.startsWith('تعرّف على'));
  if (tae.length > 4) add('Warning', 'description-boilerplate', '(sitewide)', `${tae.length} descriptions start with "تعرّف على"`);
  // Registry vs built parity.
  const sitemap = new Set(sitemapPaths());
  const builtIndexable = new Set(indexable.map(r => r.path));
  for (const entry of publicPages) {
    if (!builtIndexable.has(entry.path)) add('Blocking Error', 'missing-built-page', entry.path, 'Registered page not built indexable');
  }
  for (const path of sitemap) if (!builtIndexable.has(path)) add('Blocking Error', 'sitemap-missing-page', path, 'Sitemap path not built');
  // Private surfaces must stay out of the sitemap and noindex.
  for (const surface of gatedSurfaces) {
    if (surface.path.includes(':')) continue;
    if (sitemap.has(surface.path)) add('Blocking Error', 'private-in-sitemap', surface.path, 'Gated surface listed in sitemap');
    const row = rows.find(r => r.path === surface.path);
    if (row && row.indexable && surface.robots?.includes('noindex')) add('Blocking Error', 'private-indexable', surface.path, 'Gated surface rendered indexable');
  }
  return { rows, issues };
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const args = process.argv.slice(2);
  const { rows, issues } = await auditOnPage();
  const outIndex = args.indexOf('--out');
  const labelIndex = args.indexOf('--label');
  const payload = {
    phase: 'SEO-08',
    label: labelIndex !== -1 ? args[labelIndex + 1] : null,
    generatedAt: new Date().toISOString(),
    source: 'dist/client built HTML (local); registry; recorded GSC global 90d baseline',
    limitations: [
      'Local pre-deployment HTML only; not production CDN or Google index state.',
      'GSC metrics are the recorded SEO-07 global 90d values (26 Sep–24 Dec 2026), not freshly fetched this run.',
      'Search volume, CPC, KD, field CWV, backlinks and conversions remain UNKNOWN/not measured here.',
    ],
    summary: {
      htmlArtifacts: rows.length,
      indexablePages: rows.filter(r => r.indexable && r.sitemapInclusion).length,
      noindexPages: rows.filter(r => !r.indexable).length,
      blockingErrors: issues.filter(i => i.severity === 'Blocking Error').length,
      warnings: issues.filter(i => i.severity === 'Warning').length,
    },
    pages: rows,
    issues,
  };
  if (outIndex !== -1 && args[outIndex + 1]) await writeFile(args[outIndex + 1], JSON.stringify(payload, null, 2) + '\n');
  if (args.includes('--check')) {
    console.log(`on-page quality gate: ${payload.summary.indexablePages} indexable pages, ${payload.summary.blockingErrors} blocking, ${payload.summary.warnings} warnings`);
    for (const issue of issues.filter(i => i.severity === 'Blocking Error')) console.error(`BLOCKING [${issue.rule}] ${issue.path}: ${issue.detail}`);
    for (const issue of issues.filter(i => i.severity === 'Warning')) console.warn(`WARNING [${issue.rule}] ${issue.path}: ${issue.detail}`);
    if (payload.summary.blockingErrors > 0) process.exitCode = 1;
  } else {
    console.log(`on-page audit: ${rows.length} HTML artifacts, ${payload.summary.indexablePages} indexable, ${issues.length} issues (${payload.summary.blockingErrors} blocking)`);
  }
}
