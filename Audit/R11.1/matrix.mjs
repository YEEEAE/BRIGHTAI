// R11.1 — 49-case acceptance matrix (reconstructed).
//
// The R11.0 report was delivered in the conversation only and never committed,
// so its matrix file is absent from the repository. This script rebuilds the
// same shape from the artefacts that do exist (R10.4 LAB-ROUTE-MATRIX,
// LEGACY-REDIRECT-MATRIX, SEO-INDEXABILITY-MATRIX) using the R11.0 weights:
//
//   access & indexing 15%   (7 official entries + 9 legacy redirects = 16)
//   authentication   20%   (10)
//   products         40%   (5 products x 3 = 15)
//   kernel           10%   (2)
//   privacy/storage  10%   (4)
//   mobile+desktop    5%   (2)
//                        = 49 cases
//
// A case that cannot be executed without an authorised account is BLOCKED. It
// stays in the denominator and earns no points; coverage counts only executed
// cases. Read-only: no cookies are fabricated and no account is created.
//
//   node Audit/R11.1/matrix.mjs local|https://host
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { labEntryPaths, labEntryForPath } from '../../src/shared/lab-routes.mjs';
import aliases from '../R10.4/LEGACY-REDIRECT-MATRIX.json' with { type: 'json' };

const bases = {
  local: 'http://127.0.0.1:4381',
  candidate: 'https://brightai-r51-audit.onrender.com',
  production: 'https://brightai.live',
};
const target = process.argv[2] ?? 'local';
const base = bases[target] ?? target;
const origin = 'https://brightai.live';

const sample = ['/demo/', '/demo/governance/', '/lab/', '/demo/developer-workbench/',
  '/lab/firewall/', '/lab/ledger/', '/demo/governance.html', '/lab/firewall.html', '/demo.html'];
const expected = new Map(aliases.map(row => [row.source, row.destination]));

const categories = {
  access: { weight: 15, cases: [] },
  auth: { weight: 20, cases: [] },
  products: { weight: 40, cases: [] },
  kernel: { weight: 10, cases: [] },
  privacy: { weight: 10, cases: [] },
  device: { weight: 5, cases: [] },
};

const record = (category, id, title, state, detail) => {
  categories[category].cases.push({ id, title, state, detail });
};

async function read(path, options = {}) {
  const response = await fetch(base + path, {
    redirect: 'manual', signal: AbortSignal.timeout(25000), ...options,
  });
  const body = await response.text();
  return { response, status: response.status, headers: response.headers, body };
}

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

// ---------------------------------------------------------------- access 16
for (const [index, path] of labEntryPaths.entries()) {
  const entry = labEntryForPath(path);
  const id = `A${index + 1}`;
  try {
    const { status, headers, body } = await read(path);
    const checks = {
      status: status === 200,
      publicMarkup: body.includes('data-lab-public') && !body.includes('data-lab-app'),
      arabicOwnContent: body.includes('<title>' + entry.title + '</title>') && text(body).includes(entry.primary),
      canonical: body.includes(`rel="canonical" href="${origin}${path}"`),
      indexable: headers.get('x-robots-tag') === 'index, follow',
      notSharedCached: /no-store/.test(headers.get('cache-control') ?? ''),
      signInEntry: body.includes('mode=sign-in&amp;returnTo=' + encodeURIComponent(path)),
    };
    const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
    record('access', id, `entry ${path}`, failed.length ? 'fail' : 'pass', failed.join(',') || 'all checks');
  } catch (error) {
    record('access', id, `entry ${path}`, 'fail', error.cause?.code ?? error.name);
  }
}

for (const [index, source] of sample.entries()) {
  const id = `A${index + 8}`;
  const destination = expected.get(source);
  try {
    const { status, headers } = await read(source);
    const location = headers.get('location');
    const absolute = location?.startsWith('http') ? new URL(location) : null;
    const resolvedPath = absolute ? absolute.pathname : location;
    const single = status === 301 && resolvedPath === destination
      && (!absolute || absolute.hostname === new URL(base).hostname);
    let finalStatus = null;
    if (single) finalStatus = (await read(destination)).status;
    const ok = single && finalStatus === 200;
    record('access', id, `legacy ${source}`, ok ? 'pass' : 'fail',
      `${status} -> ${resolvedPath ?? 'none'} -> ${finalStatus ?? 'not followed'}`);
  } catch (error) {
    record('access', id, `legacy ${source}`, 'fail', error.cause?.code ?? error.name);
  }
}

// ------------------------------------------------------------------ auth 10
try {
  const { status, body } = await read('/auth/trial/');
  record('auth', 'B1', '/auth/trial/ is served', status === 200 ? 'pass' : 'fail', `status ${status}`);
} catch (error) { record('auth', 'B1', '/auth/trial/ is served', 'fail', error.cause?.code ?? error.name); }

try {
  const { status, body } = await read('/auth/trial/');
  const links = [...body.matchAll(/href="(\/auth\/[^"]+)"/g)].map(match => match[1].replaceAll('&amp;', '&'));
  const approved = links.find(link => link.startsWith('/auth/sign-up/')) ?? links.find(link => link.startsWith('/auth/sign-in/'));
  let entryStatus = null;
  if (status === 200 && approved) entryStatus = (await read(approved)).status;
  record('auth', 'B2', 'trial CTA opens the approved entry', approved && entryStatus === 200 ? 'pass' : 'fail',
    `cta ${approved ?? 'missing'} -> ${entryStatus ?? 'not followed'}`);
} catch (error) { record('auth', 'B2', 'trial CTA opens the approved entry', 'fail', error.cause?.code ?? error.name); }

try {
  // A deep link into private data is the case that must carry returnTo: an
  // exact public entry is served to the visitor instead of being redirected.
  const deepLink = '/app/lab/risk-engine/00000000-0000-4000-8000-000000000000/';
  const guarded = await read(deepLink);
  const location = guarded.headers.get('location');
  let reached = null;
  let kept = false;
  if (location) {
    let next = await read(location);
    for (let hop = 0; hop < 3 && next.status >= 300 && next.status < 400 && next.headers.get('location'); hop += 1) {
      next = await read(next.headers.get('location'));
    }
    reached = next.status;
    kept = decodeURIComponent(next.body).includes(deepLink);
  }
  const ok = guarded.status === 302 && /returnTo=/.test(location ?? '') && reached === 200 && kept;
  record('auth', 'B3', 'deep link keeps an allowlisted returnTo', ok ? 'pass' : 'fail',
    `${guarded.status} -> ${location ?? 'none'} -> ${reached ?? 'not followed'} keep=${kept}`);
} catch (error) { record('auth', 'B3', 'deep link keeps an allowlisted returnTo', 'fail', error.cause?.code ?? error.name); }

for (const [id, title] of [
  ['B4', 'sign-in returns to the originating product'],
  ['B5', 'refresh keeps the session'],
  ['B6', 'direct links to all seven entries work with a session'],
  ['B7', 'navigation between products keeps the session'],
  ['B8', 'sign-out ends the session'],
  ['B9', 'back/refresh after sign-out shows no account data'],
]) record('auth', id, title, 'blocked', 'needs an authorised test account on an isolated environment');

try {
  const { status, headers } = await read('/app/profile/');
  // Both engine states are legitimate refusals: a verified-portal guard answers
  // 302 to sign-in, and a closed portal answers the fixed closed-gate page. The
  // invariant under test is that neither is a 200 and neither may be stored.
  const refused = status === 302 || status === 503;
  const ok = refused && /private/.test(headers.get('cache-control') ?? '')
    && /no-store/.test(headers.get('cache-control') ?? '') && headers.get('x-robots-tag') === 'noindex, nofollow';
  record('auth', 'B10', 'unauthenticated private path is refused, never shared', ok ? 'pass' : 'fail',
    `${status} cache=${headers.get('cache-control')} robots=${headers.get('x-robots-tag')}`);
} catch (error) { record('auth', 'B10', 'unauthenticated private path is refused, never shared', 'fail', error.cause?.code ?? error.name); }

// -------------------------------------------------------------- products 15
const products = [
  ['Firewall', ['allowed request decided and logged', 'artificial request matches a denied rule with the reason shown', 'decision and reason are visible in the UI']],
  ['Human Gate', ['an approval request is accepted', 'an independent request is rejected', 'each decision matches its request and authority']],
  ['Risk Engine', ['an artificial asset is assessed', 'score and factors are shown', 'the saved result can be reopened']],
  ['Ledger', ['an authorised event matches its decision and time', 'filtering works', 'export works when the feature is available']],
  ['Secure Chat', ['an Arabic reply appears in the right conversation', 'conversations stay separate', 'history is restored when the feature is available']],
];
let productIndex = 0;
for (const [name, behaviours] of products) {
  for (const behaviour of behaviours) {
    productIndex += 1;
    record('products', `C${productIndex}`, `${name}: ${behaviour}`, 'blocked',
      'needs an authorised test account and a runnable product surface');
  }
}

// ---------------------------------------------------------------- kernel 2
record('kernel', 'D1', 'a shared policy or permission is visibly enforced', 'blocked',
  'needs an authorised test account');
record('kernel', 'D2', 'an event is traced to the Ledger', 'blocked', 'needs an authorised test account');

// --------------------------------------------------------------- privacy 4
try {
  const { status, headers } = await read('/app/profile/');
  const ok = ['cdn-cache-control', 'cloudflare-cdn-cache-control']
    .every(name => headers.get(name) === 'no-store');
  record('privacy', 'E1', 'private responses are excluded from shared caches', ok ? 'pass' : 'fail',
    `status ${status} cdn=${headers.get('cdn-cache-control')} cf=${headers.get('cloudflare-cdn-cache-control')}`);
} catch (error) { record('privacy', 'E1', 'private responses are excluded from shared caches', 'fail', error.cause?.code ?? error.name); }

try {
  const sitemap = await read('/sitemap-index.xml');
  const sitemapChild = sitemap.body.match(/<loc>([^<]*sitemap-0\.xml)<\/loc>/)?.[1] ?? '/sitemap-0.xml';
  const urls = await read(new URL(sitemapChild, base).pathname);
  const llms = await read('/llms.txt');
  const listed = [urls.body, llms.body];
  const leaked = ['/app/profile/', '/app/settings/', '/app/trial/', '/auth/']
    .filter(path => listed.some(document => document.includes(path)));
  record('privacy', 'E2', 'private paths stay out of sitemap and llms.txt', leaked.length ? 'fail' : 'pass',
    leaked.length ? `listed: ${leaked.join(',')}` : 'not listed');
} catch (error) { record('privacy', 'E2', 'private paths stay out of sitemap and llms.txt', 'fail', error.cause?.code ?? error.name); }

record('privacy', 'E3', 'no account data remains after sign-out', 'blocked',
  'needs an authorised test account');

try {
  const { status, headers } = await read('/app/lab/');
  const cache = headers.get('cache-control') ?? '';
  const ok = status === 200 && /no-store/.test(cache) && !/s-maxage|public/.test(cache)
    && headers.get('x-robots-tag') === 'index, follow';
  record('privacy', 'E4', 'public entry is indexable but never shared-cached', ok ? 'pass' : 'fail',
    `${status} cache=${cache} robots=${headers.get('x-robots-tag')}`);
} catch (error) { record('privacy', 'E4', 'public entry is indexable but never shared-cached', 'fail', error.cause?.code ?? error.name); }

// --------------------------------------------------------------- device 2
record('device', 'F1', 'mobile 390 lab journey inside the lab', 'blocked', 'needs an authorised test account');
record('device', 'F2', 'desktop 1440 lab journey inside the lab', 'blocked', 'needs an authorised test account');

// -------------------------------------------------------------- scoring
const points = Object.values(categories).reduce((total, category) => {
  const per = category.weight / category.cases.length;
  return total + category.cases.reduce((sum, item) => sum + (item.state === 'pass' ? per : 0), 0);
}, 0);
const all = Object.values(categories).flatMap(category => category.cases);
const executed = all.filter(item => item.state !== 'blocked').length;
const summary = {
  target,
  base,
  generatedAt: new Date().toISOString(),
  cases: all.length,
  passed: all.filter(item => item.state === 'pass').length,
  failed: all.filter(item => item.state === 'fail').length,
  blocked: all.filter(item => item.state === 'blocked').length,
  coveragePct: Number(((executed / all.length) * 100).toFixed(2)),
  readinessPct: Number(points.toFixed(2)),
  categories: Object.fromEntries(Object.entries(categories).map(([name, category]) => {
    const per = category.weight / category.cases.length;
    return [name, {
      weight: category.weight,
      cases: category.cases.length,
      passed: category.cases.filter(item => item.state === 'pass').length,
      blocked: category.cases.filter(item => item.state === 'blocked').length,
      points: Number((category.cases.filter(item => item.state === 'pass').length * per).toFixed(2)),
    }];
  })),
  matrix: categories,
  digest: createHash('sha256').update(JSON.stringify(all)).digest('hex'),
};
writeFileSync(new URL(`./matrix-${target.replace(/[^a-z0-9]+/gi, '-')}.json`, import.meta.url),
  JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, matrix: undefined }, null, 2));
