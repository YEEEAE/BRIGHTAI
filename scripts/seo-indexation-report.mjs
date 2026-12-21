#!/usr/bin/env node
// Offline indexation snapshot comparison for BRIGHT AI (SEO-03).
//
// Local and dependency-free. It never calls Google Search Console: it compares
// snapshots exported from local verification (`scripts/seo-verify.mjs`) and from
// Google URL Inspection data saved as CSV/JSON. Use it to see what changed
// between two measurements instead of re-reading every report.
//
// Modes:
//   node scripts/seo-indexation-report.mjs build \
//     --verify Audit/SEO-MASTER/SEO-03/evidence/seo-verify-after.json \
//     [--inspection Audit/SEO-MASTER/SEO-03/GOOGLE-URL-INSPECTION.csv] \
//     --out snapshot.json
//
//   node scripts/seo-indexation-report.mjs diff \
//     --before INDEXATION-BASELINE-BEFORE.json \
//     --after INDEXATION-BASELINE-AFTER.json \
//     [--out diff.json] [--md diff.md]
//
// Snapshot shape: { generatedAt, source, pages: [{ url, path, httpStatus,
//   robots, canonical, inSitemap, depth, inlinks, words, googleState,
//   lastCrawlTime, coverageState, userCanonical, googleCanonical }] }
//
// `inSitemap`/`httpStatus`/`robots`/`canonical`/`depth`/`inlinks`/`words` come
// from local verification. `googleState` comes from URL Inspection and stays
// "NOT INSPECTED" when no inspection row exists: the report never infers a
// Google verdict it was not given.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = name => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
const mode = args[0];
const INSPECTED_INDEXED = /submitted and indexed|^indexed/i;
const INSPECTED_UNKNOWN = /unknown to google|crawled - currently not indexed|discovered - currently not indexed|duplicate|alternate page|excluded by|blocked|not found|soft 404|server error|redirect/i;

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"') { quoted = true; continue; }
    if (char === ',') { row.push(cell); cell = ''; continue; }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(value => value !== '')) rows.push(row);
      row = [];
      continue;
    }
    cell += char;
  }
  row.push(cell);
  if (row.some(value => value !== '')) rows.push(row);
  if (!rows.length) return [];
  const [header, ...body] = rows;
  return body.map(values => Object.fromEntries(header.map((key, index) => [key.trim(), (values[index] ?? '').trim()])));
}

function normalizeInspection(rows) {
  const map = new Map();
  for (const row of rows) {
    const raw = row.url ?? row.path ?? row.inspectionUrl ?? row.target ?? '';
    if (!raw) continue;
    let path;
    try { path = new URL(raw, 'https://brightai.live').pathname; }
    catch { continue; }
    map.set(path, {
      googleState: row.google_state ?? row.coverage_state ?? row.coverageState ?? row.googleState ?? '',
      lastCrawlTime: row.last_google_crawl ?? row.last_crawl_time ?? row.lastCrawlTime ?? '',
      coverageState: row.coverage_state ?? row.coverageState ?? row.google_state ?? '',
      userCanonical: row.declared_canonical ?? row.user_canonical ?? row.userCanonical ?? '',
      googleCanonical: row.google_canonical ?? row.googleCanonical ?? '',
      verdict: row.verdict ?? '',
      indexingState: row.indexing_state ?? row.indexingState ?? '',
    });
  }
  return map;
}

async function buildSnapshot() {
  const verifyPath = flag('verify');
  if (!verifyPath) throw new Error('build requires --verify <seo-verify.json>');
  const verify = JSON.parse(await readFile(verifyPath, 'utf8'));
  const inspectionRows = flag('inspection')
    ? parseCsv(await readFile(flag('inspection'), 'utf8'))
    : [];
  const inspection = normalizeInspection(inspectionRows);
  const sitemapUrls = new Set((verify.sitemap ?? []).map(entry => (typeof entry === 'string' ? entry : entry.url)));
  const pages = (verify.routes ?? []).filter(route => route.eligible).map(route => {
    const url = `https://brightai.live${route.path}`;
    const inspected = inspection.get(route.path);
    return {
      url,
      path: route.path,
      eligible: Boolean(route.eligible),
      httpStatus: route.status,
      robots: Array.isArray(route.robots) ? route.robots.join(' | ') : (route.robots ?? ''),
      canonical: Array.isArray(route.canonical) ? (route.canonical[0] ?? '') : (route.canonical ?? ''),
      inSitemap: sitemapUrls.has(url),
      depth: route.depth,
      inlinks: Array.isArray(route.inlinks) ? route.inlinks.length : 0,
      words: route.words ?? null,
      googleState: inspected?.googleState ?? 'NOT INSPECTED',
      lastCrawlTime: inspected?.lastCrawlTime ?? '',
      coverageState: inspected?.coverageState ?? 'NOT INSPECTED',
      userCanonical: inspected?.userCanonical ?? '',
      googleCanonical: inspected?.googleCanonical ?? '',
      verdict: inspected?.verdict ?? '',
      indexingState: inspected?.indexingState ?? '',
    };
  });
  const snapshot = {
    generatedAt: new Date().toISOString(),
    source: `local:${resolve(verifyPath)}`,
    inspectedAt: null,
    pages,
  };
  const out = flag('out');
  if (out) {
    await mkdir(dirname(resolve(out)), { recursive: true });
    await writeFile(out, JSON.stringify(snapshot, null, 2) + '\n');
  }
  const indexed = pages.filter(page => INSPECTED_INDEXED.test(page.googleState)).length;
  const notInspected = pages.filter(page => page.googleState === 'NOT INSPECTED').length;
  console.log(JSON.stringify({ mode: 'build', pages: pages.length, sitemap: pages.filter(page => page.inSitemap).length, indexed, notInspected, out: out ?? null }));
  return snapshot;
}

const isIndexed = state => INSPECTED_INDEXED.test(state ?? '');
const isExcluded = state => Boolean(state) && !isIndexed(state) && state !== 'NOT INSPECTED' && INSPECTED_UNKNOWN.test(state);
const isNoindex = robots => /\bnoindex\b|\bnone\b/i.test(robots ?? '');

export function compare(before, after) {
  const beforeByUrl = new Map(before.pages.map(page => [page.url, page]));
  const afterByUrl = new Map(after.pages.map(page => [page.url, page]));
  const result = {
    generatedAt: new Date().toISOString(),
    beforeGeneratedAt: before.generatedAt,
    afterGeneratedAt: after.generatedAt,
    counts: {
      before: before.pages.length,
      after: after.pages.length,
      beforeIndexed: before.pages.filter(page => isIndexed(page.googleState)).length,
      afterIndexed: after.pages.filter(page => isIndexed(page.googleState)).length,
    },
    newPublicUrls: [],
    removedPublicUrls: [],
    newlyIndexed: [],
    newlyExcluded: [],
    lostIndexation: [],
    canonicalChanges: [],
    sitemapChanges: { added: [], removed: [] },
    unexpectedNoindex: [],
    httpChanges: [],
    discoveryGaps: [],
    productIndexationStatus: [],
  };
  for (const [url, page] of afterByUrl) {
    if (!beforeByUrl.has(url)) result.newPublicUrls.push(url);
  }
  for (const [url] of beforeByUrl) {
    if (!afterByUrl.has(url)) result.removedPublicUrls.push(url);
  }
  for (const [url, page] of afterByUrl) {
    const previous = beforeByUrl.get(url);
    if (!previous) continue;
    if (!isIndexed(previous.googleState) && isIndexed(page.googleState)) result.newlyIndexed.push(url);
    if (isIndexed(previous.googleState) && !isIndexed(page.googleState)) result.lostIndexation.push(url);
    if (isExcluded(page.googleState) && !isExcluded(previous.googleState)) result.newlyExcluded.push(url);
    if (previous.canonical && page.canonical && previous.canonical !== page.canonical) {
      result.canonicalChanges.push({ url, before: previous.canonical, after: page.canonical });
    }
    if (!previous.inSitemap && page.inSitemap) result.sitemapChanges.added.push(url);
    if (previous.inSitemap && !page.inSitemap) result.sitemapChanges.removed.push(url);
    if (page.inSitemap && isNoindex(page.robots)) result.unexpectedNoindex.push(url);
    if (previous.httpStatus !== page.httpStatus) {
      result.httpChanges.push({ url, before: previous.httpStatus, after: page.httpStatus });
    }
  }
  for (const [url, page] of afterByUrl) {
    if (page.inSitemap && ((page.depth === null || page.depth === undefined) || page.inlinks === 0)) {
      result.discoveryGaps.push({ url, depth: page.depth ?? null, inlinks: page.inlinks ?? 0 });
    }
  }
  result.productIndexationStatus = [...afterByUrl.values()]
    .filter(page => /^\/products\/[^/]+\/$/.test(page.path))
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(page => ({ path: page.path, httpStatus: page.httpStatus, inSitemap: page.inSitemap, googleState: page.googleState, lastCrawlTime: page.lastCrawlTime }));
  return result;
}

function renderMarkdown(diff) {
  const lines = [];
  lines.push('# Indexation snapshot diff', '');
  lines.push(`- Before: ${diff.beforeGeneratedAt ?? 'unknown'} (${diff.counts.before} URLs, ${diff.counts.beforeIndexed} indexed)`);
  lines.push(`- After: ${diff.afterGeneratedAt ?? 'unknown'} (${diff.counts.after} URLs, ${diff.counts.afterIndexed} indexed)`);
  lines.push('');
  const section = (title, items, format = item => `- ${typeof item === 'string' ? item : JSON.stringify(item)}`) => {
    lines.push(`## ${title} (${items.length})`);
    if (items.length) for (const item of items) lines.push(format(item));
    else lines.push('- none');
    lines.push('');
  };
  section('New public URLs', diff.newPublicUrls);
  section('Removed public URLs', diff.removedPublicUrls);
  section('Newly indexed', diff.newlyIndexed);
  section('Newly excluded', diff.newlyExcluded);
  section('Lost indexation', diff.lostIndexation);
  section('Canonical changes', diff.canonicalChanges);
  section('Sitemap added', diff.sitemapChanges.added);
  section('Sitemap removed', diff.sitemapChanges.removed);
  section('Unexpected noindex', diff.unexpectedNoindex);
  section('HTTP changes', diff.httpChanges);
  section('Discovery gaps', diff.discoveryGaps);
  section('Product indexation status', diff.productIndexationStatus);
  return lines.join('\n');
}

async function diffSnapshots() {
  const beforePath = flag('before');
  const afterPath = flag('after');
  if (!beforePath || !afterPath) throw new Error('diff requires --before and --after');
  const before = JSON.parse(await readFile(beforePath, 'utf8'));
  const after = JSON.parse(await readFile(afterPath, 'utf8'));
  const diff = compare(before, after);
  const out = flag('out');
  if (out) {
    await mkdir(dirname(resolve(out)), { recursive: true });
    await writeFile(out, JSON.stringify(diff, null, 2) + '\n');
  }
  const md = flag('md');
  if (md) {
    await mkdir(dirname(resolve(md)), { recursive: true });
    await writeFile(md, renderMarkdown(diff) + '\n');
  }
  console.log(JSON.stringify({
    mode: 'diff',
    counts: diff.counts,
    newPublicUrls: diff.newPublicUrls.length,
    newlyIndexed: diff.newlyIndexed.length,
    lostIndexation: diff.lostIndexation.length,
    canonicalChanges: diff.canonicalChanges.length,
    sitemapAdded: diff.sitemapChanges.added.length,
    unexpectedNoindex: diff.unexpectedNoindex.length,
    discoveryGaps: diff.discoveryGaps.length,
    out: out ?? null,
  }));
  return diff;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    if (mode === 'build') await buildSnapshot();
    else if (mode === 'diff') await diffSnapshots();
    else {
      console.error('Usage: seo-indexation-report.mjs <build|diff> [options]');
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(JSON.stringify({ status: 'FAIL', error: error.message }));
    process.exitCode = 1;
  }
}
