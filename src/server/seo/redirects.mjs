import manifest from '../../../redirects.json' with { type: 'json' };

const destinations = new Map(manifest.redirects.map(({ source, destination }) => [source, destination]));

export function publicRedirect(pathname) {
  let decoded = pathname;
  try { decoded = decodeURIComponent(pathname); } catch { return undefined; }
  return destinations.get(pathname) ?? destinations.get(decoded) ?? destinations.get(decoded.replace(/\/$/, ''));
}

export function publicRedirectForRequest(method, pathname, search = '', normalizedPath = pathname) {
  if (!['GET', 'HEAD'].includes(method)) return undefined;
  const destination = publicRedirect(pathname) ?? publicRedirect(normalizedPath);
  // A trailing-slash fallback can resolve a canonical URL back to its own bare
  // alias. Never emit a self-redirect (that would be an infinite loop).
  if (!destination || destination === pathname || destination === normalizedPath) return undefined;
  return { status: 301, location: `${destination}${search}` };
}
