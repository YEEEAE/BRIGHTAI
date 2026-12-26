import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'Audit/SEO-MASTER/SEO-05';
const read = path => JSON.parse(readFileSync(join(dir, path), 'utf8'));
const write = (path, data) => writeFileSync(join(dir, path), data);
const csv = (path, rows) => {
  if (!rows.length) throw new Error(`No rows for ${path}`);
  const keys = Object.keys(rows[0]);
  const quote = value => '"' + String(value ?? 'NOT AVAILABLE').replaceAll('"', '""') + '"';
  write(path, [keys.map(quote).join(','), ...rows.map(row => keys.map(key => quote(row[key])).join(','))].join('\n') + '\n');
};
const before = read('PERFORMANCE-BASELINE-BEFORE.json');
const after = read('PERFORMANCE-BASELINE-AFTER.json');
const production = read('evidence/PRODUCTION-HTTP.json');
const build = read('evidence/BUILD-ARTIFACTS.json');
const percentile = (values, p) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(sorted.length * p) - 1] : null;
};
const metrics = ['ttfb', 'fcp', 'lcp', 'cls', 'approximateBlockingMs', 'requests', 'js', 'css', 'image', 'video', 'font', 'other'];
const value = (sample, key) => ['js', 'css', 'image', 'video', 'font', 'other'].includes(key)
  ? sample.transfer?.[key] : sample[key];
const lab = [];
for (const path of new Set(after.samples.map(row => row.path))) for (const device of ['mobile', 'desktop']) {
  for (const metric of metrics) {
    const select = data => data.samples.filter(row => row.path === path && row.device === device).map(row => value(row, metric));
    const a = select(before), b = select(after);
    const first = percentile(a, .5), last = percentile(b, .5);
    lab.push({ path, device, metric, beforeMedian: first, afterMedian: last,
      beforeP75: percentile(a, .75), afterP75: percentile(b, .75),
      changePercent: first && last !== null ? Math.round((last - first) / first * 1000) / 10 : null,
      samples: b.filter(Number.isFinite).length, source: 'local Chromium; unthrottled; 3 cold contexts' });
  }
}
csv('CORE-WEB-VITALS-LAB-REPORT.csv', lab);
const inventory = build.rows.map(row => {
  const prod = production.rows.find(item => item.path === row.path) ?? {};
  return { url: 'https://brightai.live' + row.path, pageType: row.type, renderingMode: 'prerendered HTML',
    productionStatus: prod.status, redirectHops: prod.status === 200 ? 0 : null,
    productionTtfbMs: prod.ttfbMs, htmlDecodedBytes: prod.htmlBytes, htmlTransferBytes: prod.transferBytes,
    cache: prod.headers?.['cf-cache-status'], compression: prod.headers?.['content-encoding'],
    localHtmlGzipBytes: row.htmlGzipBytes, localReferencedJsGzipBytes: row.referencedJsGzipBytes,
    localReferencedCssGzipBytes: row.referencedCssGzipBytes, fcp: null, lcp: null, cls: null, tbt: null, inp: null,
    imageTransfer: null, videoTransfer: null, fontTransfer: null, totalTransfer: null, requests: null,
    thirdPartyRequests: null, mainThreadWork: null, longTasks: null, lcpElement: null,
    device: 'HTTP runner', network: 'NOT AVAILABLE', source: 'production HTTP + local build',
    date: production.date, confidence: 'single HTTP sample', priority: ['home','product','docs'].includes(row.type) ? 'P1' : 'P2' };
});
csv('MASTER-PERFORMANCE-INVENTORY.csv', inventory);
const products = ['firewall','risk-engine','human-gate','ledger','secure-chat'].map(slug => {
  const path = `/products/${slug}/`;
  return { product: slug, path, production: production.rows.find(row => row.path === path),
    localMobile: lab.filter(row => row.path === path && row.device === 'mobile'),
    localDesktop: lab.filter(row => row.path === path && row.device === 'desktop') };
});
write('PRODUCT-PERFORMANCE-SCORECARD.json', JSON.stringify(products, null, 2) + '\n');
write('PERFORMANCE-BUDGETS.json', readFileSync('src/data/performance-budgets.json', 'utf8'));
