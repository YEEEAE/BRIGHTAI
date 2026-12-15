import { apiBoundary } from './server/api/boundary.mjs';
import { hasTrustedApiOrigin } from './server/api/origin.mjs';
import { encodedPathRejection, isApiSurface, normalizePath } from './server/api/routes.mjs';
import { applySecurityPolicy } from './server/observability/security-policy.mjs';
import { defineMiddleware } from 'astro:middleware';
import { publicRedirectForRequest } from './server/seo/redirects.mjs';
import { env, isPortalEnabled } from './server/kernel/env.mjs';
import { portalUnavailableJson, portalUnavailablePage } from './server/kernel/unavailable.mjs';
import { captureServerFailure } from './server/observability/index.mjs';
import { hasVerifiedLabSession, labSessionState } from './server/kernel/auth-proxy.mjs';
import { isLabEntryPath, isLabPath, labSignInFor } from './shared/lab-routes.mjs';

function addVary(headers: Headers, value: string) {
  if (headers.get('Vary') === '*') return;
  const tokens = new Set((headers.get('Vary') ?? '').split(',').map(token => token.trim()).filter(Boolean));
  for (const token of value.split(',')) tokens.add(token.trim());
  headers.set('Vary', [...tokens].join(', '));
}

// `/app` and everything below it is the private workspace surface.
const isPortalPath = (pathname: string) => pathname === '/app' || pathname.startsWith('/app/');
const isApiPath = (pathname: string) => pathname === '/app/api' || pathname.startsWith('/app/api/');

function harden(response: Response, options: { portal: boolean; secureTransport: boolean; confidential?: boolean; publicEntry?: boolean }) {
  const headers = response.headers;
  applySecurityPolicy(headers, options.portal, options);

  if (options.portal) {
    // Private workspace responses must not be stored by a browser, proxy or CDN.
    headers.set('Cache-Control', 'private, no-store, max-age=0');
    headers.set('CDN-Cache-Control', 'no-store');
    headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    addVary(headers, 'Authorization, Cookie');
  }

  if (options.publicEntry) {
    // The anonymous lab entry is public and indexable, but it is served by the
    // same URL as the signed-in workspace. Keep it out of every shared cache so
    // a CDN can never hand a workspace response to the next visitor, and key
    // any residual caching on the session cookie.
    headers.set('Cache-Control', 'no-store, max-age=0');
    headers.set('CDN-Cache-Control', 'no-store');
    headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
    headers.set('X-BrightAI-Lab-Session', 'public');
    headers.set('X-Robots-Tag', 'index, follow');
    addVary(headers, 'Authorization, Cookie');
  }

  return response;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const path = context.url.pathname;
  const normalizedPath = normalizePath(path);
  const forwardedProto = context.isPrerendered
    ? undefined
    : context.request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const secureTransport = forwardedProto === 'https' || context.url.protocol === 'https:';

  // An escape that decodes into a path separator or a parent segment is refused
  // before any surface decision, so it can never skip the API boundary or the
  // private-cache gate by looking like a different path to a later matcher.
  const rejection = encodedPathRejection(path);
  if (rejection) {
    const apiShaped = /^\/(?:app|auth|api)(?:%2f|%5c|$)/i.test(path);
    const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
      'Content-Type': apiShaped ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8' };
    const body = apiShaped
      ? JSON.stringify({ code: 'INVALID_PATH', message: 'مسار الطلب غير صالح.', requestId: crypto.randomUUID() })
      : 'Invalid request path.';
    return harden(new Response(body, { status: 400, headers }), {
      portal: isPortalPath(normalizedPath) || normalizedPath.startsWith('/auth/'), secureTransport,
    });
  }

  if (isApiSurface(normalizedPath)) {
    const portal = isPortalPath(normalizedPath) || normalizedPath.startsWith('/auth/');
    const response = await apiBoundary(context.request, normalizedPath, () =>
      isApiPath(normalizedPath) && !isPortalEnabled() ? portalUnavailableJson() : next());
    return harden(response, { portal, secureTransport });
  }

  const method = context.request.method;
  const mediaType = context.isPrerendered
    ? undefined
    : context.request.headers.get('content-type')?.toLowerCase();
  if (!context.isPrerendered && !['GET', 'HEAD', 'OPTIONS'].includes(method)
    && (!mediaType || ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain'].some(type => mediaType.includes(type)))
    && !hasTrustedApiOrigin(context.request)) {
    return harden(new Response('Cross-site form submissions are forbidden.', { status: 403 }), {
      portal: isPortalPath(normalizedPath) || normalizedPath.startsWith('/auth/'), secureTransport,
    });
  }

  // Public permanent redirects run before any surface decision so that legacy
  // aliases (including /app/lab.html) never fall into the private portal gate
  // or a 404. API surfaces and non-GET/HEAD requests are excluded by the helper.
  const earlySearch = new URL(context.request.url).search;
  const earlyRedirect = publicRedirectForRequest(context.request.method, path, earlySearch, normalizedPath);
  if (earlyRedirect) {
    return harden(new Response(null, { status: earlyRedirect.status, headers: { Location: earlyRedirect.location } }),
      { portal: false, secureTransport });
  }

  // One lab, three states, same URL.
  //   - verified session  -> the real workspace (private, no-store, noindex)
  //   - pending verification -> OTP screen with a safe return path
  //   - anonymous/crawler -> the server-rendered public entry (200, indexable)
  // Deep links that point into private data (asset detail) stay private and
  // redirect to sign-in. No product content is ever rendered from a session.
  if (isLabPath(normalizedPath)) {
    const enabled = isPortalEnabled();
    if (!enabled && !isLabEntryPath(normalizedPath)) {
      const confidential = /^\/app\/lab\/secure-chat(?:\/|$)/.test(normalizedPath);
      return harden(portalUnavailablePage(context.request, { confidential }), { portal: true, secureTransport, confidential });
    }
    let sessionState = 'guest';
    try {
      if (enabled) sessionState = await labSessionState(context.request);
    } catch {
      context.locals.labUnavailable = true;
    }
    const confidential = /^\/app\/lab\/secure-chat(?:\/|$)/.test(normalizedPath);

    if (sessionState !== 'verified') {
      if (sessionState === 'verify' || !isLabEntryPath(normalizedPath)) {
        const headers = {
          Location: labSignInFor(normalizedPath),
          'Cache-Control': 'private, no-store, max-age=0',
          'CDN-Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        };
        return harden(new Response(null, { status: 302, headers }), { portal: true, secureTransport });
      }
      context.locals.labAuthenticated = false;
      context.locals.labUnavailable ||= !enabled || !process.env.DATABASE_URL?.trim();
      const response = await next();
      return harden(response, { portal: response.status !== 200, secureTransport, publicEntry: response.status === 200 });
    }

    context.locals.labAuthenticated = true;
    const response = await next();
    if (response.status === 200) response.headers.set('X-BrightAI-Lab-Session', 'verified');
    return harden(response, { portal: true, secureTransport, confidential });
  }

  // Account pages inside the private portal are session-guarded by the server
  // exactly like the lab routes. Without this, the shell would render and only
  // the browser would notice the missing session.
  const accountPath = ['/app/profile/', '/app/settings/'].find(prefix =>
    normalizedPath === prefix.slice(0, -1) || normalizedPath.startsWith(prefix)) ?? null;
  if (accountPath) {
    if (!isPortalEnabled()) {
      return harden(portalUnavailablePage(context.request), { portal: true, secureTransport });
    }
    let authenticated = false;
    try {
      authenticated = await hasVerifiedLabSession(context.request);
    } catch {
      authenticated = false;
    }
    if (!authenticated) {
      const headers = {
        Location: `/auth/sign-in/?returnTo=${encodeURIComponent(accountPath)}`,
        'Cache-Control': 'private, no-store, max-age=0',
        'CDN-Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      };
      // portal: true applies the whole private-surface policy, including the
      // Cloudflare-CDN-Cache-Control no-store that a redirect to sign-in needs
      // as much as a rendered page does. portal: false left that header out.
      return harden(new Response(null, { status: 302, headers }), { portal: true, secureTransport });
    }
    const response = await next();
    return harden(response, { portal: true, secureTransport });
  }

  if (isPortalPath(path) || isPortalPath(normalizedPath)) {
    const confidential = /^\/app\/secure-chat(?:\/|$)/.test(normalizedPath);
    let response: Response;
    try {
      response = isPortalEnabled() ? await next() : portalUnavailablePage(context.request, { confidential });
      if (response.status >= 500 && isPortalEnabled()) {
        void captureServerFailure(null, { status: response.status, surface: 'server', pathname: normalizedPath, operation: context.request.method });
      }
    } catch (error) {
      void captureServerFailure(null, { status: 500, surface: 'server', pathname: normalizedPath, operation: context.request.method });
      throw error;
    }
    return harden(response, { portal: true, secureTransport, confidential });
  }

  const response = await next();
  const authPage = normalizedPath === '/auth' || normalizedPath.startsWith('/auth/');
  if (['/404', '/404/', '/404.html'].includes(normalizedPath)) {
    return harden(new Response(response.body, { status: 404, headers: response.headers }), { portal: authPage, secureTransport });
  }
  return harden(response, { portal: authPage, secureTransport });
});
