// Read-only smoke test. No cookies, simulated sessions or automatic redirects.
import { createHash } from 'node:crypto';
import { labEntryPaths, labEntryForPath } from '../../src/shared/lab-routes.mjs';
import aliases from '../R10.4/LEGACY-REDIRECT-MATRIX.json' with { type: 'json' };

const origins = {
  local: 'http://127.0.0.1:4381',
  candidate: 'https://brightai-r51-audit.onrender.com',
  production: 'https://brightai.live',
};
const target = process.argv[2] ?? 'local';
const base = origins[target];
if (!Object.hasOwn(origins, target)) throw Error('Use local, candidate or production');
const results = [];
async function check(path, matches) {
  try {
    const response = await fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    const html = await response.text();
    const { headers, status } = response;
    results.push({ path, status, sha256: createHash('sha256').update(html).digest('hex'),
      cache: headers.get('cache-control'), robots: headers.get('x-robots-tag'),
      pass: Boolean(matches(status, html, headers)) });
  } catch (error) {
    results.push({ path, error: error.cause?.code ?? error.name, pass: false });
  }
}
const commit = process.argv[3];
await check('/healthz/', (status, body) => status === 200 && (!commit || JSON.parse(body).commit === commit));
for (const path of labEntryPaths) {
  const entry = labEntryForPath(path);
  await check(path, (status, html, headers) => status === 200 &&
    html.includes('data-lab-public') && !html.includes('data-lab-app') &&
    html.includes('<title>' + entry.title + '</title>') && html.includes(entry.metaDescription) &&
    html.includes('rel="canonical" href="https://brightai.live' + path + '"') &&
    html.includes('mode=sign-in&amp;returnTo=' + encodeURIComponent(path)) &&
    headers.get('cache-control')?.includes('no-store') &&
    headers.get('x-robots-tag') === 'index, follow');
}
await check('/auth/sign-up/?mode=sign-in&returnTo=%2Fapp%2Flab%2Ffirewall%2F',
  (status, html, headers) => status === 200 && html.includes('تسجيل الدخول') &&
    headers.get('cache-control')?.includes('no-store'));
await check('/docs/api-contract/', status => status === 200);
const sample = ['/demo/', '/demo/governance/', '/lab/', '/demo/developer-workbench/',
  '/lab/firewall/', '/lab/ledger/', '/demo/governance.html', '/lab/firewall.html', '/demo.html'];
for (const {source, destination} of aliases) {
  if (target !== 'local' && !sample.includes(source)) continue;
  await check(source, (status, _, headers) => status === 301 && headers.get('location') === destination);
}
if (results.length !== 10 + (target === 'local' ? aliases.length : sample.length)) throw Error('Incomplete matrix');
console.log(JSON.stringify({target, results}, null, 2));
if (results.some(row => !row.pass)) process.exitCode = 1;
