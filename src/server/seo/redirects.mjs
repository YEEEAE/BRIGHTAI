import { productForReturnTo } from '../../shared/product-navigation.mjs';
import manifest from '../../../redirects.json' with { type: 'json' };
import { pageFor } from './indexability.mjs';

const destinations = new Map(manifest.redirects.map(({ source, destination }) => [source, destination]));

export function publicRedirect(pathname) {
  let decoded = pathname;
  try { decoded = decodeURIComponent(pathname); } catch { return undefined; }
  const lower = decoded.toLowerCase();
  if (/^\/(?:demo|lab|app\/lab)(?:[/.]|$)/.test(lower)) {
    const alias = lower.replace(/\/+$/, '');
    return destinations.get(alias) ?? destinations.get(alias.replace(/^\/lab\/(governance|developer-workbench)\b/, '/demo/$1'));
  }
  const alias = destinations.get(pathname) ?? destinations.get(decoded) ?? destinations.get(decoded.replace(/\/$/, ''));
  if (alias || decoded === lower) return alias;
  // Route matching for prerendered files can be case-insensitive on the host.
  // Normalize only known public pages so unknown and private paths retain
  // their normal routing and authorization semantics.
  const publicPage = pageFor(lower);
  return publicPage?.index && publicPage.sitemap ? publicPage.path : undefined;
}

export function publicRedirectForRequest(method, pathname, search = '', normalizedPath = pathname) {
  if (!['GET', 'HEAD'].includes(method)) return undefined;
  const destination = publicRedirect(pathname) ?? publicRedirect(normalizedPath);
  if (destination?.startsWith('/app/lab/') || /^\/(demo|lab)\//i.test(pathname)) {
    // Keep only selectors consumed by the workspace. They never grant access.
    const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    const campaign = new URLSearchParams();
    for (const [key, value] of new URLSearchParams(search)) {
      if (destination?.startsWith('/app/lab/') && ((key === 'workspace' && uuid.test(value))
        || (destination === '/app/lab/kernel/' && key === 'returnTo' && productForReturnTo(value))
        || (destination === '/app/lab/human-gate/' && key === 'request' && uuid.test(value))
        || (destination === '/app/lab/ledger/' && key === 'event' && /^[a-zA-Z0-9:_-]{1,128}$/.test(value)))) {
        campaign.set(key, value);
      }
      if (/^(utm_(source|medium|campaign|content|term|id)|gclid|fbclid|msclkid)$/.test(key) && value && value.length <= 256) {
        campaign.set(key, value);
      }
    }
    const clean = campaign.size ? '?' + campaign : '';
    if (destination && (destination !== pathname || search !== clean)) {
      return { status: 301, location: destination + clean };
    }
  }
  // A trailing-slash fallback can resolve a canonical URL back to its own bare
  // alias. Never emit a self-redirect (that would be an infinite loop).
  if (!destination || destination === pathname || destination === normalizedPath) return undefined;
  return { status: 301, location: `${destination}${search}` };
}
