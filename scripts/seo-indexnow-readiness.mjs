import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const origin = 'https://brightai.live';

export function validateIndexNowUrls(urls, canonicalUrls) {
  const seen = new Set();
  return urls.map(value => {
    const errors = [];
    let parsed;
    try { parsed = new URL(value); } catch { errors.push('INVALID_URL'); }
    if (parsed) {
      if (parsed.origin !== origin) errors.push('WRONG_ORIGIN');
      if (parsed.search || parsed.hash || parsed.username || parsed.password) errors.push('NON_CANONICAL_COMPONENTS');
      if (seen.has(value)) errors.push('DUPLICATE');
      if (!canonicalUrls.has(value)) errors.push('NOT_PUBLIC_CANONICAL');
    }
    seen.add(value);
    return { url: value, valid: errors.length === 0, errors };
  });
}

export function checkLocalOwnership(directory) {
  const files = readdirSync(directory).filter(name => /^[a-f0-9]{8,128}\.txt$/.test(name));
  const valid = files.filter(name => readFileSync(join(directory, name), 'utf8').trim() === name.slice(0, -4));
  return { candidateCount: files.length, validCount: valid.length, publicVerified: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const xml = readFileSync('dist/client/sitemap-0.xml', 'utf8');
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  const results = validateIndexNowUrls(urls, new Set(urls));
  const ownership = checkLocalOwnership('public');
  const canonicalErrors = urls.filter(value => {
    const path = new URL(value).pathname;
    const html = readFileSync(join('dist/client', path, 'index.html'), 'utf8');
    return !html.includes('rel="canonical" href="' + value + '"') || /<meta[^>]+name="robots"[^>]+noindex/i.test(html);
  });
  console.log(JSON.stringify({ count: urls.length, invalid: results.filter(r => !r.valid), canonicalErrors, ownership,
    submission: 'NOT_PERFORMED' }, null, 2));
  if (!urls.length || results.some(r => !r.valid) || canonicalErrors.length || ownership.validCount !== 1) process.exitCode = 1;
}
