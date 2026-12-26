import { requiresPinnedRelease, verifyReleaseArtifact } from './build-version.mjs';
import { isolatedStagingOrigin } from '../src/shared/origin-contract.mjs';
import { enforceCanonicalOrigin } from '../src/server/deployment/origin.mjs';
import { encodedPathRejection, isApiSurface, normalizePath, resolveRoute } from '../src/server/api/routes.mjs';
import { apiBoundary } from '../src/server/api/boundary.mjs';
import { createServer as httpServer } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { readFileSync } from 'node:fs';
import { applySecurityPolicy } from '../src/server/observability/security-policy.mjs';
import { publicRedirectForRequest } from '../src/server/seo/redirects.mjs';
import { declaredNoindex, publicSite } from '../src/server/seo/indexability.mjs';
import { pageFor } from '../src/server/seo/indexability.mjs';
import { publicPerformanceEvent } from '../src/server/observability/public-performance.mjs';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { liveResponse } from '../src/server/kernel/liveness.mjs';
import { probeResponse } from '../src/server/kernel/probe-response.mjs';
import { readyResponse, failureReport } from '../src/server/kernel/health-endpoint.mjs';
import { measurementStatusResponse } from '../src/server/observability/measurement-status.mjs';

// One Node origin: a second Node service must not answer traffic for the same
// domain. Inert off-platform (no RENDER_SERVICE_NAME) and opt-in on-platform
// through AIGAS_REQUIRE_CANONICAL_ORIGIN, which render.yaml sets for the
// canonical service. It runs before the artifact check so a mis-bound process
// fails with an origin reason instead of a generic release failure.
const stagingOrigin = isolatedStagingOrigin(process.env);
const originIdentity = stagingOrigin ? { canonical: null } : enforceCanonicalOrigin();

if (requiresPinnedRelease()) {
  try {
    verifyReleaseArtifact();
  } catch (error) {
    // The verifier's reason code carries only SHAs and check names, and it is
    // what makes a failed start diagnosable: a bare constant leaves the operator
    // unable to tell a wrong release claim from a stale artifact. Anything that
    // is not that shape is dropped rather than echoed into logs.
    const message = typeof error?.message === 'string' ? error.message : '';
    const reason = /^RELEASE_ARTIFACT_UNVERIFIED:[a-z0-9_(),=.-]{1,200}$/i.test(message)
      ? `:${message.slice('RELEASE_ARTIFACT_UNVERIFIED:'.length)}`
      : '';
    console.error(`RELEASE_ARTIFACT_UNVERIFIED${reason}`);
    process.exit(1);
  }
}

// The standalone adapter serves /page/index.html from disk before Astro
// middleware. Apply only the explicit public redirect table before that handler.
const previousAutostart = process.env.ASTRO_NODE_AUTOSTART;
process.env.ASTRO_NODE_AUTOSTART = 'disabled';
const { handler, options } = await import('../dist/server/entry.mjs');
if (previousAutostart === undefined) delete process.env.ASTRO_NODE_AUTOSTART;
else process.env.ASTRO_NODE_AUTOSTART = previousAutostart;

// CVE-2026-102984 (@astrojs/node <= 11.1.2): the adapter builds the request URL
// from the Host header and throws `TypeError: Invalid URL` for a malformed port
// (for example `example.com:65536`), answering 500 before any route runs. Reject
// a Host that is not a single hostname[:port] with a valid port. The upstream fix
// is @astrojs/node >= 11.1.3; see docs/DEPENDENCY-SECURITY-2026-11-10.md.
const HOST_HEADER = /^(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9._-]+)(?::(\d{1,5}))?$/;

function hostHeaderIsWellFormed(value) {
  if (typeof value !== 'string') return false;
  const match = HOST_HEADER.exec(value);
  if (match === null) return false;
  return match[2] === undefined || Number(match[2]) <= 65535;
}

const badRequest = response => {
  response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
  response.end('Bad request.');
};

// Preview/staging origins serve the same HTML as the public site. Mark those
// copies noindex so they cannot compete with the canonical pages; the canonical
// links built from publicSite stay unchanged on the main pages.
const PUBLIC_HOSTS = new Set([
  new URL(publicSite).hostname,
  `www.${new URL(publicSite).hostname}`,
  'localhost', '127.0.0.1', '::1',
]);

function requestHostname(value) {
  const raw = (value ?? '').split(',')[0].trim().toLowerCase();
  if (raw.startsWith('[')) return raw.slice(1, raw.indexOf(']'));
  return raw.replace(/:\d+$/, '');
}

// GHSA-r557-wffq-wvrc (@astrojs/node >= 8.1.0 < 11.0.2): the trailing-slash
// redirect echoes the request path, so a raw backslash reaches the client as
// `Location: /\evil.example/x/`, which a browser resolves protocol-relative to
// `//evil.example/x/`. No valid path contains a raw backslash; reject it.
const hasUnsafeRequestPath = target => (target.split('?')[0] ?? '').includes('\\');

const listener = (request, response) => {
  if (!hostHeaderIsWellFormed(request.headers.host) || hasUnsafeRequestPath(request.url ?? '/')) {
    badRequest(response);
    return;
  }
  if (stagingOrigin && requestHostname(request.headers.host) !== stagingOrigin.host) {
    response.writeHead(421, { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    response.end();
    return;
  }
  let url;
  try {
    // Keep the request target as a path, including double leading slashes.
    const target = request.url ?? '/';
    url = new URL(`http://localhost${target.startsWith('/') ? target : `/${target}`}`);
    decodeURI(url.pathname);
  } catch {
    badRequest(response);
    return;
  }
  const publicPage = pageFor(url.pathname);
  if (publicPage?.index && publicPage.sitemap && ['GET', 'HEAD'].includes(request.method)) {
    const started = performance.now();
    const requestId = randomUUID();
    response.setHeader('X-Request-ID', requestId);
    response.once('finish', () => {
      const event = publicPerformanceEvent({
        path: publicPage.path, status: response.statusCode,
        durationMs: performance.now() - started, requestId, rayId: request.headers['cf-ray'],
      });
      if (event) console.warn(JSON.stringify(event));
    });
  }
  // The adapter answers its trailing-slash redirect before Astro middleware, so
  // an encoded traversal under a private surface would get a 301 carrying no
  // cache policy at all - the one private response shape the D1 header gate
  // cannot reach. Refuse it here, using the same reason test the middleware
  // applies, and stamp the private cache policy on the refusal. The reason test
  // must run on the raw target: the WHATWG URL parser resolves `%2e%2e` before
  // `url.pathname` is read, which would hide the traversal entirely.
  const rawTarget = (request.url ?? '/').split('?')[0];
  if (encodedPathRejection(rawTarget)) {
    const decodedPath = (() => { try { return decodeURIComponent(rawTarget); } catch { return rawTarget; } })();
    const privateShaped = /^\/+(?:app|auth)(?:\/|$)/i.test(decodedPath);
    const apiShaped = /^\/+(?:app|auth|api)(?:\/|$)/i.test(decodedPath);
    const refusal = {
      'Content-Type': apiShaped ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...(privateShaped ? {
        'Cache-Control': 'private, no-store, max-age=0',
        'CDN-Cache-Control': 'no-store',
        'Cloudflare-CDN-Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      } : { 'Cache-Control': 'no-store' }),
    };
    response.writeHead(400, refusal);
    response.end(apiShaped
      ? JSON.stringify({ code: 'INVALID_PATH', message: 'مسار الطلب غير صالح.', requestId: crypto.randomUUID() })
      : 'Invalid request path.');
    return;
  }
  // Prerendered HTML bypasses Astro middleware. Apply the same runtime policy
  // before the adapter writes headers, including redirects and error responses.
  const security = new Headers();
  const privateSurface = /^\/+(?:app|auth)(?:\/|$)/.test(decodeURI(url.pathname))
    // Classify from the raw request target as well: the parser resolves `%2e`
    // before `pathname` is read, so a raw `%2f`/`%5c` escape could otherwise
    // present a private request as a public one and receive the public policy.
    || /^\/+(?:app|auth)(?:\/|$)/i.test(rawTarget.replace(/%2f/gi, '/').replace(/%5c/gi, '/'));
  const forwardedProto = request.headers['x-forwarded-proto']?.split(',')[0]?.trim();
  applySecurityPolicy(security, privateSurface, {
    secureTransport: Boolean(request.socket.encrypted || forwardedProto === 'https'),
    confidential: /^\/+app\/secure-chat(?:\/|$)/.test(decodeURI(url.pathname)),
  });
  for (const [name, value] of security) response.setHeader(name, value);
  if (privateSurface) {
    // The adapter answers an unmatched path from the prerendered 404 before
    // Astro middleware runs, so the private-surface cache policy has to be set
    // here as well. Without it a 404 under /app or /auth is written with no
    // Cache-Control at all, which lets a browser or proxy keep a response meant
    // for an authenticated surface. Headers set by the handler take precedence
    // (Node merges writeHead() over setHeader()) so mounted routes are unchanged.
    response.setHeader('Cache-Control', 'private, no-store, max-age=0');
    response.setHeader('CDN-Cache-Control', 'no-store');
    response.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  if (!PUBLIC_HOSTS.has(requestHostname(request.headers.host))) {
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
  } else if (!privateSurface) {
    const robots = declaredNoindex(url.pathname);
    if (robots) response.setHeader('X-Robots-Tag', robots);
  }
  // The adapter serves prerendered 404.html as a normal file on explicit access.
  // Serve that artifact with its real status, including the directory-style URL.
  if (['/404', '/404/', '/404.html'].includes(url.pathname) && ['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, follow' });
    response.end(request.method === 'HEAD' ? undefined : readFileSync(new URL('../dist/client/404.html', import.meta.url)));
    return;
  }
  const redirect = publicRedirectForRequest(request.method, url.pathname, url.search);
  if (redirect?.status === 410) {
    response.writeHead(410, {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=0, must-revalidate',
    });
    response.end(request.method === 'HEAD' ? undefined : 'Gone');
    return;
  }
  if (redirect) {
    response.writeHead(redirect.status, { Location: redirect.location, 'X-Content-Type-Options': 'nosniff' });
    response.end();
    return;
  }
  const apiPath = normalizePath(url.pathname);
  // The status contract is an API document, not a page: answer the bare and the
  // trailing-slash spelling from the same handler so `curl` receives JSON rather
  // than the adapter's canonical 301. It stays inside apiBoundary so the request
  // id, cache policy and error envelope are identical to every other API answer.
  if (/^\/api\/measurement-status\/?$/.test(apiPath)) {
    apiBoundary({ url: url.href, method: request.method }, apiPath, async () => measurementStatusResponse())
      .then(async result => {
        const body = await result.text();
        response.writeHead(result.status, Object.fromEntries(result.headers));
        response.end(body);
      })
      .catch(() => response.destroy());
    return;
  }
  if (isApiSurface(apiPath) && !resolveRoute(apiPath)) {
    apiBoundary({ url: url.href, method: request.method }, apiPath, () => {
      throw new Error('Unregistered API route');
    }).then(async result => {
      const body = await result.text();
      response.writeHead(result.status, Object.fromEntries(result.headers));
      response.end(body);
    }).catch(() => response.destroy());
    return;
  }
  // Bypass Astro's canonical redirect for both spellings of each probe.
  if (/^\/(?:healthz|readyz)\/?$/.test(url.pathname)) {
    const method = request.method;
    const probe = url.pathname.startsWith('/healthz') ? liveResponse : readyResponse;
    const send = async result => {
      const resolved = await result;
      const body = await resolved.text();
      const headers = Object.fromEntries(resolved.headers);
      // Keep the probe cache/index contract even on boundary-generated 405/503
      // error envelopes, which otherwise omit the CDN and robots headers.
      headers['Cache-Control'] ??= 'no-store, max-age=0';
      headers['CDN-Cache-Control'] ??= 'no-store';
      headers['Cloudflare-CDN-Cache-Control'] ??= 'no-store';
      headers['X-Robots-Tag'] ??= 'noindex, nofollow';
      response.writeHead(resolved.status, headers);
      response.end(body);
    };
    const boundaryRequest = { url: url.href, method };
    apiBoundary(boundaryRequest, url.pathname, async () => {
      try { return await probe(method); }
      catch { return probeResponse(method, 503, failureReport('HEALTH_RESPONSE_FAILED')); }
    }).then(send).catch(() => response.destroy());
    return;
  }
  // A rejected render must not become an unhandled rejection: that terminates
  // the process (CWE-248) instead of failing this one request.
  const handled = handler(request, response);
  if (handled && typeof handled.then === 'function') {
    handled.catch(() => {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      response.end('Internal Error.');
    });
  }
};

const server = process.env.SERVER_CERT_PATH && process.env.SERVER_KEY_PATH
  ? httpsServer({ key: readFileSync(process.env.SERVER_KEY_PATH), cert: readFileSync(process.env.SERVER_CERT_PATH) }, listener)
  : httpServer(listener);
const port = Number(process.env.PORT ?? options.port ?? 8080);
// A hosting container reaches the process over its network interface, so the
// default must be all interfaces: binding loopback makes the platform report
// "no open ports" while the process looks healthy in its own logs.
// HOST=127.0.0.1 opts back in to loopback for local-only use.
const host = process.env.HOST || '0.0.0.0';
server.listen(port, host, () => console.log(`BRIGHTAI listening on ${host}:${server.address().port} origin=${stagingOrigin?.host ?? originIdentity.canonical ?? 'unknown'}`));
server.on('error', error => { console.error(error); process.exitCode = 1; });

// Every hosting platform stops a process with SIGTERM before replacing it. Drain
// in-flight requests instead of dropping them, then force-exit if the platform
// keeps the old instance alive. A second signal exits immediately.
let draining = false;
const shutdown = () => {
  if (draining) process.exit(0);
  draining = true;
  server.close(() => process.exit(0));
  server.closeIdleConnections?.();
  setTimeout(() => { server.closeAllConnections?.(); process.exit(0); }, 10_000).unref();
};
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, shutdown);
