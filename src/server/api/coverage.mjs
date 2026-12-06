// T05 — explicit coverage register for the HTTP/API surface.
//
// The registry in `routes.mjs` is the single source of truth: 71 paths and 118
// method behaviours (GET/HEAD included). `contract-catalog.mjs` publishes 90
// operations (HEAD is projected from GET and never a separate published
// operation). This module derives the register instead of hand-listing it, so a
// route added to the registry cannot silently drop out of the coverage evidence.
//
// Browser authentication and build artifacts deliberately sit outside the /api boundary and
// therefore outside the 118 denominator. They are listed with a reason and an
// owner so the exclusion is auditable rather than implicit.
import { contractCatalog } from './contract-catalog.mjs';
import { routes } from './routes.mjs';

export const OUTSIDE_SCOPE_SURFACES = Object.freeze([
  Object.freeze({
    method: 'POST',
    path: '/auth/google/start',
    handler: 'src/pages/auth/google/start.ts',
    boundary: 'astro-route',
    reason: 'Browser OAuth bootstrap uses a same-origin request and host-only challenge cookies; it is outside the public API catalog.',
    verification: 'oauth-bootstrap',
    evidence: 'tests/google-auth.test.mjs',
  }),
  Object.freeze({
    method: 'GET',
    path: '/auth/google/callback',
    handler: 'src/pages/auth/google/callback.ts',
    boundary: 'astro-route',
    reason: 'Browser OAuth callback exchanges a Neon session verifier and returns a private, validated navigation redirect.',
    verification: 'oauth-session-exchange',
    evidence: 'tests/google-auth.test.mjs',
  }),
  Object.freeze({
    method: 'GET',
    path: '/auth/sso/start',
    handler: 'src/pages/auth/sso/start.ts',
    boundary: 'astro-route',
    reason: 'OIDC entry point redirects to an external IdP; it is not a first-party JSON API and must not be wrapped by the API error envelope.',
    verification: 'static-contract',
    evidence: 'src/server/kernel/sso.mjs#oidcRoute',
  }),
  Object.freeze({
    method: 'GET',
    path: '/auth/sso/callback',
    handler: 'src/pages/auth/sso/callback.ts',
    boundary: 'astro-route',
    reason: 'OIDC callback consumes IdP query parameters and redirects; no JSON contract is published for it.',
    verification: 'static-contract',
    evidence: 'src/server/kernel/sso.mjs#oidcRoute',
  }),
  Object.freeze({
    method: 'POST',
    path: '/auth/trial/api/request',
    handler: 'src/pages/auth/trial/api/[...operation].ts',
    boundary: 'astro-route',
    reason: 'Trial one-time-code request is a browser bootstrap with its own challenge, rate limit and domain policy; it is deliberately outside the workspace API catalog.',
    verification: 'trial-auth-fixture',
    evidence: 'tests/trial-workspace.e2e.mjs',
  }),
  Object.freeze({
    method: 'POST',
    path: '/auth/trial/api/verify',
    handler: 'src/pages/auth/trial/api/[...operation].ts',
    boundary: 'astro-route',
    reason: 'Trial code verification exchanges a provider session and is not a workspace JSON API; it is covered by the trial end-to-end fixture.',
    verification: 'trial-auth-fixture',
    evidence: 'tests/trial-workspace.e2e.mjs',
  }),
  Object.freeze({
    method: 'GET',
    path: '/docs/openapi.json',
    handler: 'src/pages/docs/openapi.json.ts',
    boundary: 'prerendered-artifact',
    reason: 'The OpenAPI document is prerendered from the same registry and catalog; it is a build artifact, not a runtime endpoint.',
    verification: 'generated-artifact',
    evidence: 'tests/api-contract-catalog.test.mjs#OpenAPI covers the catalog',
  }),
]);

const AUTH_CATCH_ALL = 'src/pages/auth/api/[...operation].ts';
const SYSTEM_HANDLERS = Object.freeze({ '/healthz': 'src/pages/healthz.ts', '/readyz': 'src/pages/readyz.ts' });
const TRIAL_WORKSPACE_HANDLER = 'src/pages/app/api/trial/workspace/[...resource].ts';

// A route path maps either to `path.ts` or to `path/index.ts`. Both candidates
// are returned so the verifier asserts exactly one exists instead of guessing.
export function handlerCandidates(path) {
  if (SYSTEM_HANDLERS[path]) return [SYSTEM_HANDLERS[path]];
  if (path.startsWith('/app/api/trial/workspace/')) return [TRIAL_WORKSPACE_HANDLER];
  if (path.startsWith('/auth/api/')) return [AUTH_CATCH_ALL];
  return [`src/pages${path}.ts`, `src/pages${path}/index.ts`];
}

function operationFor(method, path) {
  if (method === 'HEAD') {
    return contractCatalog.operations.find(operation => operation.method === 'GET' && operation.path === path) ?? null;
  }
  return contractCatalog.operations.find(operation => operation.method === method && operation.path === path) ?? null;
}

export function buildMethodRegister() {
  const register = [];
  for (const route of routes) {
    for (const method of route.methods) {
      const published = operationFor(method, route.path);
      register.push({
        method,
        path: route.path,
        // HEAD is answered by projecting the GET handler through the boundary;
        // it is a method behaviour but not a separate published operation.
        published: method !== 'HEAD',
        handlerCandidates: handlerCandidates(route.path),
        auth: published?.auth.type ?? (method === 'HEAD' ? operationFor('HEAD', route.path)?.auth.type : null),
        requestSchemaExpected: published ? published.requestJson !== null : false,
        responseSchemaExpected: Boolean(published?.responseJson),
        idempotency: published?.idempotency ?? null,
        verification: method === 'HEAD' ? 'head-projection' : 'http',
        evidence: 'tests/api-contract.test.mjs',
      });
    }
  }
  return register;
}

export function coverageSummary() {
  const register = buildMethodRegister();
  const published = contractCatalog.operations.map(operation => `${operation.method} ${operation.path}`);
  return {
    contractVersion: contractCatalog.contractVersion,
    registry: {
      paths: routes.length,
      methods: register.length,
      headProjections: register.filter(entry => entry.method === 'HEAD').length,
    },
    published: {
      operations: published.length,
      paths: contractCatalog.counts.paths,
    },
    outsideScope: OUTSIDE_SCOPE_SURFACES.length,
    register,
  };
}
