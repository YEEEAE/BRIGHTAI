import { labEntryPaths } from '../../../src/shared/lab-routes.mjs';
export const GA4_ID = 'G-9LMB4PGTWJ';
export const GA4_TAG_SRC = `https://www.googletagmanager.com/gtag/js?id=${GA4_ID}`;

// Keep this bootstrap byte-for-byte equivalent in behavior to
// src/components/GoogleAnalytics.astro. A regression test enforces parity.
export const GA4_INLINE_SOURCE = String.raw`
(function () {
      if (window.__brightaiGa4Initialized) return;
      // Production-only reporting: a dev host must never enter marketing data.
      // The disable flag is set before gtag.js loads; no second tag is added.
      let analyticsHost = '';
      try { analyticsHost = new URL(window.location.href).hostname.toLowerCase(); } catch { analyticsHost = ''; }
      if (!['brightai.live', 'www.brightai.live'].includes(analyticsHost)) {
        window['ga-disable-' + 'G-9LMB4PGTWJ'] = true;
        return;
      }
      window.__brightaiGa4Initialized = true;
      window.dataLayer = window.dataLayer || [];
      function gtag(){window.dataLayer.push(arguments);}
      window.gtag = gtag;
      gtag('js', new Date());
      // Mirrors src/server/observability/url-policy.mjs: allowlist, not a filter
      // that forwards whatever is left. Unknown query keys and the whole
      // fragment are dropped; an unknown referrer host becomes an explicit
      // empty page_referrer instead of falling back to document.referrer.
      const analyticsQueryAllowlist = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
      const analyticsReferrerHosts = ['brightai.live', 'www.brightai.live'];
      // Owner-approved locally 2026-11-17. Exact hosts; no wildcard/subdomains.
      const analyticsAttributionHosts = ['google.com', 'www.google.com', 'bing.com', 'www.bing.com'];
      // Private surfaces collapse to a section root: an auth callback code,
      // invitation token or record id can sit in a path segment, not only in
      // the query string. Public paths are forwarded only while short and plain.
      function analyticsPath(pathname) {
        if (typeof pathname !== 'string' || pathname.charAt(0) !== '/') return '/';
        if (pathname === '/auth' || pathname.indexOf('/auth/') === 0) return '/auth/';
        if (pathname === '/app' || pathname.indexOf('/app/') === 0) return '/app/';
        if (pathname === '/api' || pathname.indexOf('/api/') === 0) return '/api/';
        return pathname.length <= 200 && /^\/[A-Za-z0-9\-._~\/]*$/.test(pathname) ? pathname : '/';
      }
      function analyticsUrl(value, base) {
        try {
          if (typeof value !== 'string' || !value || value.length > 2048) return null;
          const url = new URL(value, base);
          if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
          const out = new URL(url.protocol + '//' + url.host + analyticsPath(url.pathname));
          for (const key of analyticsQueryAllowlist) {
            const candidate = url.searchParams.get(key);
            if (candidate !== null && /^[A-Za-z0-9._~-]{1,64}$/.test(candidate)) out.searchParams.set(key, candidate);
          }
          return out.href;
        } catch {
          return null;
        }
      }
      function analyticsReferrer(value) {
        try {
          if (typeof value !== 'string' || !value || value.length > 2048 || /[\\\s]/.test(value)) return null;
          const url = new URL(value);
          if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
          if (url.port) return null;
          if (analyticsAttributionHosts.includes(url.hostname.toLowerCase())) return url.origin + '/';
          if (url.origin !== window.location.origin && !analyticsReferrerHosts.includes(url.hostname.toLowerCase())) return null;
          return url.protocol + '//' + url.host + analyticsPath(url.pathname);
        } catch {
          return null;
        }
      }
      const analyticsPage = { page_location: analyticsUrl(window.location.href, window.location.href) || (window.location.origin + analyticsPath(window.location.pathname)) };
      // Always set the field. Omitting it lets gtag fall back to
      // document.referrer, which is exactly the unscrubbed value this policy
      // exists to drop. An empty string records "no referrer".
      analyticsPage.page_referrer = (document.referrer ? analyticsReferrer(document.referrer) : null) || '';
      analyticsPage.page_title = /^\/(app|auth)(\/|$)/.test(window.location.pathname) ? 'BRIGHTAI' : document.title;
      // One automatic page_view via config; never add a manual page_view here.
      gtag('config', 'G-9LMB4PGTWJ', analyticsPage);
      })();
`.trim();

const GA4_CONFIG_RE = /gtag\s*\(\s*['"]config['"]\s*,\s*['"]G-9LMB4PGTWJ['"]/;
const HTML_CONTENT_TYPE_RE = /^text\/html(?:\s*;|$)/i;

// The edge is the public origin, so it must emit the same six headers the Node
// service emits. Values are duplicated here to keep this Worker deployable as a
// single file; `tests/security-headers-edge.test.mjs` fails on any drift.
export const CSP_REPORT_PATH = '/api/security/csp-report/';
const GA_SCRIPT = 'https://www.googletagmanager.com';
const GA_COLLECTION = [
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://*.googletagmanager.com',
];
const GA_INIT = "'sha256-rXFghexfQr0YH3VpkNUqc0owijMnd5VBvAIUyE0QhrE='";
const EDGE_GA_INIT = "'sha256-HM/bXAlkHSBPZskZXuzq/Rdy5YIaDPpvI1xmiuS5Ws4='";
const JS_CLASS = "'sha256-/x7W7R75k8Roq0WaVRQX9blP4OufE5xbAdzklGxsgpw='";
const UNAVAILABLE_STYLE = "'sha256-BdNspLynP6vZMI4tacHjKIg8mS2Jnj3CAcxWk92zRKc='";
const PORTAL_PATH_RE = /^\/+(?:app|auth)(?:\/|$|%2f|%5c)/i;

export function applyEdgeSecurityPolicy(headers, portal, { confidential = false, secureTransport = true } = {}) {
  const script = confidential ? "'self'" : `'self' ${GA_SCRIPT} ${GA_INIT} ${EDGE_GA_INIT} ${JS_CLASS}`;
  const connect = confidential ? "'self'" : `'self' ${GA_COLLECTION.join(' ')}`;
  const images = confidential ? "'self'" : `'self' ${GA_SCRIPT} https://*.google-analytics.com`;
  headers.set('Content-Security-Policy', [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    `script-src ${script}`,
    "script-src-attr 'none'",
    portal ? `style-src 'self' ${UNAVAILABLE_STYLE}` : "style-src 'self'",
    // CSS custom properties on existing components still use style attributes.
    confidential ? "style-src-attr 'none'" : "style-src-attr 'unsafe-inline'",
    `img-src ${images}`,
    "font-src 'self'",
    `connect-src ${connect}`,
    "frame-src 'none'",
    `frame-ancestors ${portal ? "'none'" : "'self'"}`,
    `report-uri ${CSP_REPORT_PATH}`,
  ].join('; '));
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', portal ? 'DENY' : 'SAMEORIGIN');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  headers.set('Referrer-Policy', portal ? 'no-referrer' : 'strict-origin-when-cross-origin');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('X-Permitted-Cross-Domain-Policies', 'none');
  if (secureTransport) headers.set('Strict-Transport-Security', 'max-age=15552000');
  return headers;
}

function isConfidentialPath(pathname) {
  try {
    return /^\/+app\/+(?:lab\/+)?secure-chat(?:\/|$)/.test(decodeURI(pathname));
  } catch {
    // An undecodable path cannot be proven public, so keep the strict policy.
    return true;
  }
}

function isLabPath(pathname) {
  const path = decodeURI(pathname).replace(/\/{2,}/g, '/').replace(/\/index\.html$/, '/');
  return /^(?:\/demo|\/lab|\/app\/lab)(?:\/|\.html|$)/i.test(path);
}

function publicLabResponse(response, pathname) {
  return response.status === 200 && labEntryPaths.includes(pathname)
    && response.headers.get('X-BrightAI-Lab-Session') === 'public'
    && response.headers.get('X-Robots-Tag') === 'index, follow'
    && HTML_CONTENT_TYPE_RE.test(response.headers.get('content-type') ?? '');
}

function isPrivatePath(pathname) {
  try { return PORTAL_PATH_RE.test(decodeURI(pathname)) || isLabPath(pathname); }
  catch { return true; }
}

// Every HTML response leaves the edge with the full header set. Private
// responses also need cache protection on non-HTML redirects and API payloads.
export function hardenEdgeResponse(response, pathname) {
  const privateSurface = isPrivatePath(pathname);
  const html = HTML_CONTENT_TYPE_RE.test(response.headers.get('content-type') ?? '');
  if (!html && !privateSurface) return response;
  // Fetch and redirect responses can carry immutable headers.
  const secured = new Response(response.body, response);
  if (privateSurface) {
    secured.headers.set('Cache-Control', 'private, no-store, max-age=0');
    secured.headers.set('CDN-Cache-Control', 'no-store');
    secured.headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
    secured.headers.set('Referrer-Policy', 'no-referrer');
    if (!publicLabResponse(response, pathname)) secured.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (secured.headers.get('Vary') !== '*') secured.headers.append('Vary', 'Cookie, Authorization');
  }
  if (html) {
    const confidential = isConfidentialPath(pathname);
    applyEdgeSecurityPolicy(secured.headers, confidential || privateSurface, { confidential });
  }
  return secured;
}

export function injectGa4(html) {
  const hasConfig = GA4_CONFIG_RE.test(html);
  const hasLoader = html.includes(GA4_TAG_SRC);
  const scripts = [];
  if (!hasConfig) scripts.push(`<script>${GA4_INLINE_SOURCE}</script>`);
  if (!hasLoader) scripts.push(`<script async src="${GA4_TAG_SRC}"></script>`);
  if (scripts.length === 0) return { html, changed: false, reason: 'already-covered' };

  const injection = scripts.join('\n');
  const headEnd = /<\/head\s*>/i;
  if (headEnd.test(html)) {
    return { html: html.replace(headEnd, `${injection}\n</head>`), changed: true, reason: 'head' };
  }

  const htmlOpen = /<html\b[^>]*>/i;
  if (htmlOpen.test(html)) {
    return { html: html.replace(htmlOpen, match => `${match}\n<head>\n${injection}\n</head>`), changed: true, reason: 'created-head' };
  }
  return { html, changed: false, reason: 'no-html-document' };
}

function isHtmlDocument(request, response) {
  return request.method === 'GET'
    && response.status === 200 && !request.headers.has('range')
    && Boolean(response.body)
    && HTML_CONTENT_TYPE_RE.test(response.headers.get('content-type') ?? '');
}

function withoutConditionalValidators(request) {
  const headers = new Headers(request.headers);
  headers.delete('if-none-match');
  headers.delete('if-modified-since');
  return new Request(request, { headers });
}

async function handleOrigin(request, originFetch) {
  const url = new URL(request.url);
  if (!['brightai.live', 'www.brightai.live'].includes(url.hostname.toLowerCase())) return originFetch(request);
  const pathname = url.pathname;
  let lab = false;
  try { lab = isLabPath(pathname); } catch { /* Invalid paths are handled by the origin. */ }
  if (lab) {
    const response = await originFetch(new Request(withoutConditionalValidators(request), { cache: 'no-store' }));
    // Old static builds can still be served during the origin cutover.
    if (response.status === 304 || (response.ok && !publicLabResponse(response, pathname)
      && response.headers.get('X-BrightAI-Lab-Session') !== 'verified')) {
      return new Response(null, { status: 503 });
    }
    return response;
  }
  let response = await originFetch(request);
  if (isPrivatePath(pathname)) return response;
  const acceptsHtml = (request.headers.get('accept') ?? '').toLowerCase().includes('text/html');
  if (response.status === 304 && request.method === 'GET' && acceptsHtml) {
    response = await originFetch(withoutConditionalValidators(request));
  }
  if (!isHtmlDocument(request, response)) return response;

  const result = injectGa4(await response.clone().text());
  if (!result.changed) return response;

  const headers = new Headers(response.headers);
  for (const name of ['content-length', 'content-encoding', 'etag', 'content-md5', 'content-digest', 'accept-ranges']) {
    headers.delete(name);
  }
  return new Response(result.html, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handleRequest(request, originFetch = fetch) {
  const response = await handleOrigin(request, originFetch);
  // Routes only cover the public zone; preview and test hosts stay untouched.
  if (!['brightai.live', 'www.brightai.live'].includes(new URL(request.url).hostname.toLowerCase())) return response;
  return hardenEdgeResponse(response, new URL(request.url).pathname);
}

export default {
  fetch(request) {
    return handleRequest(request);
  },
};
