// T05 — static traceability for the whole HTTP surface.
//
// Proves, per registered method behaviour, that the chain
// method → handler → request schema → authorization → service → DB layer is
// present in source. Runtime behaviour (status codes, envelopes, HEAD, 405) is
// proven by tests/api-contract.test.mjs and tests/api-contract-status.test.mjs;
// this file proves the wiring covers all 129 behaviours and that a route cannot
// be registered without its handler, schemas and authorization class.
import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { buildMethodRegister, coverageSummary, OUTSIDE_SCOPE_SURFACES } from '../src/server/api/coverage.mjs';
import { contractCatalog } from '../src/server/api/contract-catalog.mjs';
import { cspReportBodySchema, observabilityBodySchema, requestSchemaFor } from '../src/server/api/request-schemas.mjs';
import { responseSchemas } from '../src/server/api/response-schemas.mjs';
import { routes } from '../src/server/api/routes.mjs';

const ROOT = new URL('../', import.meta.url);
const file = relative => new URL(relative, ROOT);
const exists = async relative => access(file(relative)).then(() => true, () => false);

async function sourceOf(relative) {
  for (const candidate of relative) {
    try { return await readFile(file(candidate), 'utf8'); } catch { /* try the next candidate */ }
  }
  return null;
}

function schemaFor(path, method) {
  if (path === '/api/observability') return observabilityBodySchema;
  if (path === '/api/security/csp-report') return cspReportBodySchema;
  return requestSchemaFor(path, method);
}

// GET/HEAD/POST/PATCH/DELETE are the only methods the registry publishes.
// HEAD is answered by projecting GET, so either export satisfies it.
function exportsMethod(source, method) {
  const declared = new Set([...source.matchAll(/export const (GET|POST|PATCH|PUT|DELETE|HEAD|ALL)\b/g)].map(match => match[1]));
  if (declared.has('ALL')) return true;
  if (method === 'HEAD') return declared.has('GET') || declared.has('HEAD');
  return declared.has(method);
}

const DB_LAYER = /(?:db\.query\(|db\.transaction\(|withTransaction\(|pool\.query\(|import\(.*db\/)/;
const AUTHORIZATION_LAYER = /(?:authenticate\(|kernelHandler\(|proxyAuth\(|requireWorkspace|requireRole|authorize\()/;

function resolveRelative(from, specifier) {
  const parts = from.split('/').slice(0, -1);
  for (const segment of specifier.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return parts.join('/');
}

async function reachesDb(relative, depth, seen = new Set()) {
  if (depth < 0 || seen.has(relative)) return false;
  seen.add(relative);
  let source;
  try { source = await readFile(file(relative), 'utf8'); } catch { return false; }
  if (DB_LAYER.test(source)) return true;
  const specifiers = [...source.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map(match => match[1]);
  for (const specifier of specifiers) {
    const next = resolveRelative(relative, specifier);
    if (await reachesDb(next, depth - 1, seen)) return true;
  }
  return false;
}

async function reachesAuthorization(relative, depth, seen = new Set()) {
  if (depth < 0 || seen.has(relative)) return false;
  seen.add(relative);
  let source;
  try { source = await readFile(file(relative), 'utf8'); } catch { return false; }
  if (AUTHORIZATION_LAYER.test(source)) return true;
  const specifiers = [...source.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map(match => match[1]);
  for (const specifier of specifiers) {
    const next = resolveRelative(relative, specifier);
    if (await reachesAuthorization(next, depth - 1, seen)) return true;
  }
  return false;
}

test('registry, published catalog and coverage register agree on 104 paths / 171 methods / 129 operations', () => {
  const summary = coverageSummary();
  assert.equal(summary.registry.paths, 104);
  assert.equal(summary.registry.methods, 171);
  assert.equal(summary.published.operations, 129);
  assert.equal(summary.published.paths, 104);
  assert.equal(summary.register.length, 171);
  assert.equal(new Set(summary.register.map(entry => `${entry.method} ${entry.path}`)).size, 171);

  const published = contractCatalog.operations.map(operation => `${operation.method} ${operation.path}`).sort();
  const nonHead = summary.register.filter(entry => entry.method !== 'HEAD').map(entry => `${entry.method} ${entry.path}`).sort();
  assert.deepEqual(nonHead, published, 'every published operation has exactly one non-HEAD register entry');

  // HEAD is a method behaviour, never a separately published operation.
  for (const entry of summary.register.filter(entry => entry.method === 'HEAD')) {
    assert.equal(entry.published, false);
    assert.equal(entry.verification, 'head-projection');
    assert.equal(entry.auth, contractCatalog.operations.find(operation => operation.method === 'GET' && operation.path === entry.path)?.auth.type);
  }
});

test('every method behaviour resolves to exactly one handler file that exports the method', async () => {
  for (const entry of buildMethodRegister()) {
    const present = [];
    for (const candidate of entry.handlerCandidates) if (await exists(candidate)) present.push(candidate);
    assert.equal(present.length, 1, `${entry.method} ${entry.path} must map to exactly one handler (${entry.handlerCandidates.join(' | ')})`);
    const source = await readFile(file(present[0]), 'utf8');
    assert.equal(exportsMethod(source, entry.method), true, `${entry.method} ${entry.path} handler ${present[0]} must export the method`);
    assert.ok(['public', 'session', 'workspace', 'operator'].includes(entry.auth), `${entry.method} ${entry.path} needs an authorization class`);
  }
});

test('request schemas exist for every mutating method and never for reads', () => {
  // The public sandbox answers a fixed 503 before reading any body: there is no
  // input contract to validate and no reachable write path.
  const intentionalNoBody = new Set(['POST /api/public-demo/groq-sandbox']);
  for (const entry of buildMethodRegister()) {
    const key = `${entry.method} ${entry.path}`;
    const schema = schemaFor(entry.path, entry.method);
    if (['GET', 'HEAD'].includes(entry.method)) {
      assert.equal(schema, undefined, `${key} must not accept a body schema`);
      assert.equal(entry.requestSchemaExpected, false, `${key} must not publish a request body`);
      continue;
    }
    if (intentionalNoBody.has(key)) {
      assert.equal(schema, undefined, `${key} is disabled before parsing any body`);
      assert.equal(entry.requestSchemaExpected, false);
      continue;
    }
    assert.ok(schema, `${key} must validate its body`);
    assert.equal(entry.requestSchemaExpected, true, `${key} catalog must publish the request schema`);
  }
});

test('every non-HEAD method has a success response schema', () => {
  const NO_BODY = new Set(['POST /api/observability', 'POST /api/security/csp-report']);
  for (const entry of buildMethodRegister().filter(item => item.method !== 'HEAD')) {
    const key = `${entry.method} ${entry.path}`;
    assert.ok(responseSchemas[key], `${key} needs a response schema`);
    if (NO_BODY.has(key)) {
      // 204 responses have a declared schema but no JSON body to publish.
      assert.equal(entry.responseSchemaExpected, false, `${key} must not publish a response body`);
      const operation = contractCatalog.operations.find(item => `${item.method} ${item.path}` === key);
      assert.equal(operation.success, '204');
      assert.equal(operation.responseSummary, null);
      continue;
    }
    assert.equal(entry.responseSchemaExpected, true, `${key} catalog must publish the response schema`);
  }
});

test('no request schema accepts a caller-supplied tenant or workspace identity', async () => {
  const forbidden = ['tenantId', 'tenant_id', 'workspaceId', 'workspace_id', 'principalId', 'actorId', 'actor_id'];
  let checked = 0;
  for (const operation of contractCatalog.operations) {
    const schema = schemaFor(operation.path, operation.method);
    if (!schema || !operation.requestExample) continue;
    for (const field of forbidden) {
      const injected = { ...operation.requestExample, [field]: '11111111-1111-4111-8111-111111111111' };
      assert.equal(schema.safeParse(injected).success, false,
        `${operation.method} ${operation.path} must reject body field ${field} as identity`);
    }
    checked += 1;
  }
  assert.ok(checked >= 30, `expected a meaningful number of write schemas, checked ${checked}`);

  // Handlers must never read an identity field from the parsed body.
  const pages = new URL('src/pages/', ROOT);
  for (const path of await readdir(pages, { recursive: true })) {
    if (!path.endsWith('.ts')) continue;
    const source = await readFile(new URL(path, pages), 'utf8');
    assert.doesNotMatch(source, /\bbody\.(?:tenantId|tenant_id|workspaceId|workspace_id)\b/,
      `src/pages/${path} must not take tenant/workspace identity from the body`);
    assert.doesNotMatch(source, /\bbody\[['"](?:tenantId|tenant_id|workspaceId|workspace_id)['"]\]/,
      `src/pages/${path} must not take tenant/workspace identity from the body`);
  }
});

test('every /app/api handler reaches an authorization-aware service and the DB layer in source', async () => {
  for (const entry of buildMethodRegister().filter(item => item.method !== 'HEAD' && item.path.startsWith('/app/api/'))) {
    const present = [];
    for (const candidate of entry.handlerCandidates) if (await exists(candidate)) present.push(candidate);
    assert.equal(present.length, 1, `${entry.path} handler`);
    const handlerFile = present[0];
    const source = await readFile(file(handlerFile), 'utf8');
    const imported = [...source.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map(match => match[1]);
    assert.ok(imported.some(specifier => resolveRelative(handlerFile, specifier).includes('/server/')),
      `${handlerFile} must delegate to a server module`);
    assert.equal(await reachesAuthorization(handlerFile, 3), true,
      `${handlerFile} must reach an authorization primitive (authenticate/kernelHandler/proxyAuth) through its service imports`);
    assert.equal(await reachesDb(handlerFile, 3), true,
      `${handlerFile} must reach the DB layer through its service imports (authorization is applied by that layer)`);
  }
});

test('browser authentication and the prerendered OpenAPI document are covered outside the 129 denominator', async () => {
  assert.deepEqual(OUTSIDE_SCOPE_SURFACES.map(item => item.path).sort(),
    ['/auth/google/callback', '/auth/google/start', '/auth/sso/callback', '/auth/sso/start', '/auth/trial/api/request', '/auth/trial/api/verify', '/docs/openapi.json']);
  for (const surface of OUTSIDE_SCOPE_SURFACES) {
    assert.equal(await exists(surface.handler), true, `${surface.handler} must exist`);
    const source = await readFile(file(surface.handler), 'utf8');
    assert.equal(exportsMethod(source, surface.method), true, `${surface.handler} must export ${surface.method}`);
    assert.ok(surface.reason.length > 20, `${surface.path} needs a documented exclusion reason`);
    assert.ok(surface.verification, `${surface.path} needs a verification method`);
    assert.ok(surface.evidence, `${surface.path} needs evidence`);
    assert.equal(routes.some(route => route.path === surface.path), false, `${surface.path} must stay out of the API registry`);
  }
  const openapi = await readFile(file('src/pages/docs/openapi.json.ts'), 'utf8');
  assert.match(openapi, /export const prerender = true/);
});

test('all 68 TS wrappers are claimed once by the register or the outside-scope list', async () => {
  const claimed = new Set();
  for (const entry of buildMethodRegister()) {
    for (const candidate of entry.handlerCandidates) if (await exists(candidate)) claimed.add(candidate);
  }
  for (const surface of OUTSIDE_SCOPE_SURFACES) claimed.add(surface.handler);

  const pages = new URL('src/pages/', ROOT);
  const wrappers = [];
  for (const path of await readdir(pages, { recursive: true })) {
    if (!path.endsWith('.ts')) continue;
    const source = await readFile(new URL(path, pages), 'utf8');
    if (!/export const (GET|POST|PATCH|PUT|DELETE|HEAD|ALL)\b/.test(source)) continue;
    if (!/^(?:app\/api|api|auth|docs)\//.test(path) && !/^(?:healthz|readyz)\.ts$/.test(path)) continue;
    wrappers.push(`src/pages/${path}`);
  }
  assert.equal(wrappers.length, 68, `expected 68 TS wrappers, found ${wrappers.length}`);
  assert.deepEqual(wrappers.sort(), [...claimed].sort(), 'every wrapper must be claimed exactly once');
});

test('409 and 422 are published for writes and produced by a real source path', async () => {
  const writes = contractCatalog.operations.filter(operation =>
    ['POST', 'PATCH', 'DELETE'].includes(operation.method) && operation.path.startsWith('/app/api/'));
  assert.ok(writes.length >= 30);
  for (const operation of writes) {
    assert.ok(operation.errors.includes('409'), `${operation.method} ${operation.path} must declare 409`);
    assert.ok(operation.errors.includes('422'), `${operation.method} ${operation.path} must declare 422`);
  }

  const produced = { 409: [], 422: [] };
  const server = new URL('src/server/', ROOT);
  for (const path of await readdir(server, { recursive: true })) {
    if (!path.endsWith('.mjs')) continue;
    const source = await readFile(new URL(path, server), 'utf8');
    for (const status of ['409', '422']) {
      if (new RegExp(`KernelError\\(\\s*${status}\\b`).test(source)) produced[status].push(`src/server/${path}`);
    }
  }
  // The envelope mapping for these statuses is proven in
  // tests/api-contract-status.test.mjs; here we prove a handler can really emit them.
  assert.ok(produced[409].some(file => file.includes('kernel/')), 'no Kernel 409 source path');
  assert.ok(produced[422].some(file => file.includes('risk-engine/')), 'no Risk Engine 422 source path');
  assert.ok(produced[422].some(file => file.includes('secure-chat/')), 'no Secure Chat 422 source path');
});

test('the published OpenAPI document carries the registry coverage block', async () => {
  const { buildOpenApi } = await import('../src/server/api/openapi.mjs');
  const coverage = buildOpenApi()['x-aigas-coverage'];
  assert.equal(coverage.registryPaths, 104);
  assert.equal(coverage.methodBehaviours, 171);
  assert.equal(coverage.publishedOperations, 129);
  assert.equal(coverage.headProjections, 42);
  assert.deepEqual(coverage.outsideScope.map(item => item.path).sort(),
    ['/auth/google/callback', '/auth/google/start', '/auth/sso/callback', '/auth/sso/start', '/auth/trial/api/request', '/auth/trial/api/verify', '/docs/openapi.json']);
  assert.ok(coverage.outsideScope.every(item => item.reason && item.verification));
});
