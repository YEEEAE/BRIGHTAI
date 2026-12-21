import manifest from '../../../redirects.json' with { type: 'json' };
import { pageFor } from './indexability.mjs';
import { isCampaignParameter, isWorkspaceSelector } from './parameter-policy.mjs';

const destinations = new Map(manifest.redirects.map(({ source, destination }) => [source, destination]));
const gone = new Set((manifest.gone ?? []).map(({ source }) => source));
const trimSlash = value => (value.length > 1 ? value.replace(/\/+$/, '') : value);

function knownPublicDestination(destination) {
  // The redirect table is server-controlled. Still fail closed on anything that
  // is not an internal path, so a bad manifest row can never become an open
  // redirect or a protocol-relative Location.
  return typeof destination === 'string' && destination.startsWith('/') && !destination.startsWith('//');
}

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

function isGonePath(pathname) {
  if (!gone.size) return false;
  let decoded = pathname;
  try { decoded = decodeURIComponent(pathname); } catch { return false; }
  return gone.has(pathname) || gone.has(decoded) || gone.has(trimSlash(decoded));
}

export function publicRedirectForRequest(method, pathname, search = '', normalizedPath = pathname) {
  if (!['GET', 'HEAD'].includes(method)) return undefined;
  if (isGonePath(pathname) || isGonePath(normalizedPath)) return { status: 410 };
  const destination = publicRedirect(pathname) ?? publicRedirect(normalizedPath);
  if (!knownPublicDestination(destination)) return undefined;
  if (destination?.startsWith('/app/lab/') || /^\/(demo|lab)\//i.test(pathname)) {
    // Keep only selectors consumed by the workspace. They never grant access.
    const campaign = new URLSearchParams();
    for (const [key, value] of new URLSearchParams(search)) {
      if (isWorkspaceSelector(destination, key, value) || isCampaignParameter(key, value)) campaign.set(key, value);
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
