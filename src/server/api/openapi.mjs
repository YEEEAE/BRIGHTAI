import { z } from 'zod';
import { contractCatalog } from './contract-catalog.mjs';
import { coverageSummary, OUTSIDE_SCOPE_SURFACES } from './coverage.mjs';
import { queryShape } from './routes.mjs';
import { errorSchema, routeIdSchema } from './schemas.mjs';

function jsonContent(schema) {
  return { 'application/json': { schema } };
}

function parametersFor({ method, path, idempotency }) {
  const parameters = Array.from(path.matchAll(/\[([^\]]+)\]/g), ([, name]) => ({
    name, in: 'path', required: true, schema: z.toJSONSchema(routeIdSchema),
  }));
  for (const [name, rule] of Object.entries(queryShape(path, method) ?? {})) {
    parameters.push({ name, in: 'query', schema: z.toJSONSchema(rule, { io: 'input' }) });
  }
  if (idempotency.startsWith('يقبل Idempotency-Key')) {
    parameters.push({ name: 'Idempotency-Key', in: 'header', schema: { type: 'string', pattern: '^[A-Za-z0-9_.:-]{1,128}$' } });
  }
  return parameters;
}

function registerSchema(schemas, name, schema) {
  // Zod emits document-relative references to its local definitions.
  schemas[name] = JSON.parse(JSON.stringify(schema, (key, value) =>
    key === '$ref' && typeof value === 'string' && value.startsWith('#/')
      ? `#/components/schemas/${name}${value.slice(1)}` : value));
  return { $ref: `#/components/schemas/${name}` };
}

function operationFor(entry, schemas, errorRef) {
  const responses = Object.fromEntries(entry.errors.map(code => [code, {
    description: `HTTP ${code}`,
    ...(entry.path.startsWith('/app/api/') ? { content: jsonContent(errorRef) } : {}),
  }]));
  const responseRef = entry.responseJson && registerSchema(schemas, entry.id + '-response', entry.responseJson);
  for (const code of entry.success.match(/\b2\d\d\b/g) ?? []) {
    const response = { description: `HTTP ${code}` };
    if (responseRef && code !== '204') response.content = jsonContent(responseRef);
    responses[code] = response;
  }
  const operation = {
    operationId: entry.id, tags: [entry.family], description: entry.scope,
    parameters: parametersFor(entry), responses,
    'x-aigas-rate-limit': entry.rateLimit,
    'x-aigas-runtime': entry.runtime,
  };
  if (entry.requestJson) {
    const requestRef = registerSchema(schemas, entry.id + '-request', entry.requestJson);
    operation.requestBody = { content: jsonContent(requestRef) };
  }
  if (entry.auth.type === 'session') operation.security = [{ sessionCookie: [] }];
  if (['workspace', 'operator'].includes(entry.auth.type)) operation.security = [{ workspaceBearer: [] }];
  return operation;
}

export function buildOpenApi() {
  const paths = {};
  const schemas = {};
  const errorRef = registerSchema(schemas, 'AigasError', z.toJSONSchema(errorSchema));
  for (const operation of contractCatalog.operations) {
    const template = operation.path.replace(/\[([^\]]+)\]/g, '{$1}') + '/';
    paths[template] ??= {};
    paths[template][operation.method.toLowerCase()] = operationFor(operation, schemas, errorRef);
  }
  const coverage = coverageSummary();
  return {
    openapi: '3.1.0',
    info: { title: 'BRIGHTAI AIGAS API', version: contractCatalog.contractVersion },
    servers: [{ url: '/' }],
    paths,
    // Registry coverage is published with the document so a consumer can tell a
    // missing path from a deliberately out-of-scope surface (SSO, prerendered docs).
    'x-aigas-coverage': {
      registryPaths: coverage.registry.paths,
      methodBehaviours: coverage.registry.methods,
      publishedOperations: coverage.published.operations,
      headProjections: coverage.registry.headProjections,
      outsideScope: OUTSIDE_SCOPE_SURFACES.map(({ method, path, reason, verification }) => ({ method, path, reason, verification })),
    },
    components: { schemas, securitySchemes: {
      workspaceBearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      sessionCookie: { type: 'apiKey', in: 'cookie', name: '__Host-brightai-auth.session_token' },
    } },
  };
}
