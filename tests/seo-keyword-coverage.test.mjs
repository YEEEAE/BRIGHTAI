import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const client = new URL('../dist/client/', import.meta.url);
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

async function pages(directory = client, out = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) await pages(url, out);
    else if (entry.name === 'index.html') out.push({ url, html: await readFile(url, 'utf8') });
  }
  return out;
}

const built = await pages();
const indexable = built.filter(({ html }) => {
  const robots = /<meta name="robots" content="([^"]*)"/i.exec(html)?.[1] ?? '';
  return robots.includes('index') && !robots.includes('noindex');
}).map(page => ({
  ...page,
  path: new URL(/<link rel="canonical" href="([^"]+)"/i.exec(page.html)?.[1] ?? 'https://brightai.live/').pathname,
}));

test('every indexable built page declares exactly one non-empty H1', () => {
  for (const { url, html } of indexable) {
    const h1 = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(match => text(match[1]));
    assert.equal(h1.length, 1, `Exactly one H1 required: ${url.pathname}`);
    assert(h1[0], `Empty H1: ${url.pathname}`);
  }
});

test('high-intent pages carry their Arabic query in the H1', () => {
  const expected = {
    '/products/': 'حوكمة وأمان الذكاء الاصطناعي',
    '/products/firewall/': 'جدار حماية الذكاء الاصطناعي',
    '/products/risk-engine/': 'مخاطر الذكاء الاصطناعي',
    '/products/human-gate/': 'الرقابة البشرية',
    '/products/ledger/': 'سجل تدقيق الذكاء الاصطناعي',
    '/products/secure-chat/': 'محادثة ذكاء اصطناعي',
    '/solutions/government/': 'حوكمة الذكاء الاصطناعي',
    '/solutions/finance/': 'حوكمة الذكاء الاصطناعي',
    '/solutions/healthcare/': 'حوكمة الذكاء الاصطناعي',
    '/solutions/enterprise/': 'حوكمة الذكاء الاصطناعي',
    '/solutions/': 'حوكمة الذكاء الاصطناعي',
    '/compliance/': 'حوكمة الذكاء الاصطناعي',
    '/pricing/': 'حوكمة الذكاء الاصطناعي',
    '/trust/': 'حوكمة الذكاء الاصطناعي',
    '/resources/': 'حوكمة الذكاء الاصطناعي',
  };
  for (const [path, phrase] of Object.entries(expected)) {
    const page = indexable.find(page => page.path === path);
    assert(page, `Missing built page: ${path}`);
    const h1 = text(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(page.html)?.[1] ?? '');
    assert(h1.includes(phrase), `${path} H1 must include "${phrase}", got "${h1}"`);
  }
});

test('product, product index and sector pages expose a visible FAQPage with answers', () => {
  const paths = ['/products/', ...['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'].map(slug => `/products/${slug}/`),
    ...['government', 'finance', 'healthcare', 'enterprise'].map(sector => `/solutions/${sector}/`)];
  for (const path of paths) {
    const page = indexable.find(page => page.path === path);
    assert(page, `Missing built page: ${path}`);
    const graphs = [...page.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)]
      .map(match => JSON.parse(match[1]));
    const faq = graphs.flatMap(json => json['@graph'] ?? [json]).find(node => node['@type'] === 'FAQPage');
    assert(faq, `FAQPage schema required: ${path}`);
    assert(faq.mainEntity.length >= 2, `At least two FAQ entries required: ${path}`);
    assert(faq.mainEntity.every(item => item.acceptedAnswer?.text), `Every FAQ entry needs an answer: ${path}`);
  }
});

test('publisher entity advertises a supported service area without unverified legal claims', () => {
  const home = indexable.find(page => page.path === '/');
  assert(home);
  const graph = JSON.parse([...home.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)][0][1])['@graph'];
  const organization = graph.find(node => node['@type'] === 'Organization');
  assert.equal(organization.areaServed?.name, 'المملكة العربية السعودية');
  for (const key of ['sameAs', 'address', 'legalName', 'taxID', 'hasCredential']) {
    assert.equal(organization[key], undefined, `Unverified organization claim must stay absent: ${key}`);
  }
});
