import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { contractCatalog, summarizeSchema } from '../src/server/api/contract-catalog.mjs';
import { routes } from '../src/server/api/routes.mjs';
import { cspReportBodySchema, observabilityBodySchema, requestSchemaFor } from '../src/server/api/request-schemas.mjs';
import { responseSchemas } from '../src/server/api/response-schemas.mjs';

const UUID = '11111111-1111-4111-8111-111111111111';
const schemaFor = (path, method) => path === '/api/observability' ? observabilityBodySchema
  : path === '/api/security/csp-report' ? cspReportBodySchema
    : requestSchemaFor(path, method);

test('catalog covers every registered non-HEAD operation exactly once', () => {
  const expected = routes
    .flatMap(({ path, methods }) => methods.filter(method => method !== 'HEAD').map(method => `${method} ${path}`))
    .sort();
  const actual = contractCatalog.operations.map(operation => `${operation.method} ${operation.path}`).sort();
  assert.deepEqual(actual, expected);
  assert.equal(new Set(actual).size, actual.length);
  assert.equal(contractCatalog.counts.operations, actual.length);
  assert.equal(contractCatalog.counts.paths, new Set(contractCatalog.operations.map(o => o.path)).size);
});

test('every operation carries contract metadata and a schema-backed example', () => {
  for (const operation of contractCatalog.operations) {
    const key = `${operation.method} ${operation.path}`;
    assert.ok(operation.anchor.startsWith('op-'), `${key} anchor`);
    assert.ok(operation.family && operation.familyLabel, `${key} family`);
    assert.ok(['public', 'session', 'workspace', 'operator'].includes(operation.auth.type), `${key} auth`);
    assert.ok(operation.auth.label && operation.auth.detail, `${key} auth detail`);
    assert.ok(operation.scope, `${key} scope`);
    assert.ok(operation.success, `${key} success`);
    assert.ok(operation.errors.length >= 3, `${key} errors`);
    assert.ok(operation.errors.every(code => /^\d{3}$/.test(code)), `${key} error codes`);
    assert.ok(operation.rateLimit && operation.idempotency, `${key} limits`);
    assert.equal(operation.version, contractCatalog.contractVersion, `${key} version`);
    assert.ok(operation.examples.curl.startsWith('curl -X '), `${key} curl`);
    assert.ok(operation.examples.node.includes('await fetch('), `${key} node`);
    assert.ok(operation.examples.python.startsWith('import requests'), `${key} python`);
    assert.ok(operation.requestSummary !== undefined, `${key} request summary`);
    assert.ok(operation.responseSummary !== undefined, `${key} response summary`);
    assert.ok(operation.requestJson === null || !operation.requestJson.unsupported, `${key} request JSON schema`);
    assert.ok(operation.responseJson === null || !operation.responseJson.unsupported, `${key} response JSON schema`);
  }
});

test('generated request examples validate against the real Zod request schema', () => {
  let checked = 0;
  for (const operation of contractCatalog.operations) {
    const schema = schemaFor(operation.path, operation.method);
    if (!schema) {
      assert.equal(operation.requestExample, null, `${operation.method} ${operation.path} should not invent a body`);
      continue;
    }
    assert.ok(operation.requestExample, `${operation.method} ${operation.path} needs an example`);
    const parsed = schema.safeParse(operation.requestExample);
    assert.equal(parsed.success, true, `${operation.method} ${operation.path}: ${parsed.success ? '' : JSON.stringify(parsed.error.issues.slice(0, 3))}`);
    checked += 1;
  }
  assert.ok(checked >= 30, `expected a meaningful number of write schemas, checked ${checked}`);
});

test('every success response schema is represented or explicitly absent', () => {
  for (const operation of contractCatalog.operations) {
    const schema = responseSchemas[`${operation.method} ${operation.path}`];
    if (!schema) {
      assert.equal(operation.responseJson, null, `${operation.method} ${operation.path} response`);
      continue;
    }
    if (operation.responseJson === null) {
      assert.equal(operation.responseSummary, null, `${operation.method} ${operation.path} no-body response`);
      continue;
    }
    assert.ok(operation.responseSummary, `${operation.method} ${operation.path} needs a response summary`);
  }
});

test('examples never contain a real bearer token, cookie or invented governance endpoint', () => {
  const serialized = JSON.stringify(contractCatalog);
  assert.doesNotMatch(serialized, /\/api\/governance\/evaluate/);
  for (const operation of contractCatalog.operations) {
    const examples = Object.values(operation.examples).join('\n');
    for (const line of examples.split('\n')) {
      if (/Bearer\s+/i.test(line)) assert.match(line, /Bearer <workspace-session>/, `${operation.method} ${operation.path}`);
      if (/Cookie:/i.test(line)) assert.match(line, /Cookie: <session-cookie>/, `${operation.method} ${operation.path}`);
    }
    assert.doesNotMatch(examples, /eyJ[A-Za-z0-9_-]{10,}\./, `${operation.method} ${operation.path} must not embed a JWT`);
    assert.doesNotMatch(examples, new RegExp(UUID.replace(/-/g, '\\-') + '[^\n]*[a-f0-9]{40}'), 'no fixed secrets');
  }
});

test('page sources derive from the catalog and do not hard-code a fake operation', async () => {
  const source = await readFile(new URL('../src/pages/docs/api-contract.astro', import.meta.url), 'utf8');
  assert.match(source, /contractCatalog/, 'the contract page must use the catalog');
  assert.doesNotMatch(source, /\/api\/governance\/evaluate/, 'the contract page must not contain the invented endpoint');
  // The retired developer workbench is replaced by anchored rows on this page.
  assert.match(source, /id=\{operation\.anchor\}/, 'operation rows must expose stable deep-link anchors');
  assert.doesNotMatch(source, /\/demo\/developer-workbench\//, 'no deep link to the retired workbench');
});

test('summaries describe object fields and required markers', () => {
  const summary = summarizeSchema({
    type: 'object', required: ['workspace'], properties: { workspace: { type: 'string' }, page: { type: 'integer' } },
  });
  assert.match(summary, /workspace: string\*/);
  assert.match(summary, /page: integer/);
});

test('OpenAPI covers the catalog and resolves references within the document', async () => {
  const { buildOpenApi } = await import('../src/server/api/openapi.mjs');
  const spec = buildOpenApi();
  assert.equal(spec.openapi, '3.1.0');
  assert.equal(Object.keys(spec.paths).length, contractCatalog.counts.paths);
  assert.equal(Object.values(spec.paths).flatMap(Object.values).length, contractCatalog.counts.operations);
  const read = spec.paths['/app/api/agents/runs/{runId}/'].get;
  assert.deepEqual(read.security, [{ workspaceBearer: [] }]);
  assert(read.parameters.some(param => param.name === 'runId' && param.in === 'path' && param.required));

  const refs = JSON.stringify(spec).matchAll(/"\$ref":"#\/([^"]+)"/g);
  for (const [, pointer] of refs) {
    const value = pointer.split('/').reduce((node, part) => node?.[part.replaceAll('~1', '/').replaceAll('~0', '~')], spec);
    assert(value, `Missing OpenAPI reference ${pointer}`);
  }
});
