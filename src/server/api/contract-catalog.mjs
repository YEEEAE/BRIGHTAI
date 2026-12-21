import { z } from 'zod';
import { routes, queryShape } from './routes.mjs';
import { responseSchemas } from './response-schemas.mjs';
import { cspReportBodySchema, observabilityBodySchema, requestSchemaFor } from './request-schemas.mjs';

// One contract label per release. Bump only with a documented migration note so
// generated examples and deep links never silently describe an older surface.
export const API_CONTRACT_VERSION = '2026-11-30.1';
export const ERROR_CONTRACT = 'aigas-error-v2';
export const SYNTHETIC_WORKSPACE = '11111111-1111-4111-8111-111111111111';
const SYNTHETIC_ID = '22222222-2222-4222-8222-222222222222';

const FAMILY_ORDER = ['system', 'public', 'auth', 'kernel', 'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'agents', 'operator', 'trial'];
const FAMILY_LABELS = {
  system: 'فحص المنصة',
  public: 'واجهات عامة',
  auth: 'المصادقة والجلسة',
  kernel: 'Kernel',
  firewall: 'Firewall',
  'risk-engine': 'Risk Engine',
  'human-gate': 'Human Gate',
  ledger: 'Ledger',
  'secure-chat': 'Secure Chat',
  agents: 'الوكلاء',
  operator: 'المشغّل',
  trial: 'التجربة',
};

const PUBLIC_AUTH_OPERATIONS = new Set([
  'sign-up/email', 'sign-in/email', 'sign-in/email-otp',
  'email-otp/send-verification-otp', 'email-otp/verify-email',
  'email-otp/request-password-reset', 'email-otp/reset-password',
  'organization/accept-invitation', 'organization/cancel-invitation',
]);
const KEYED_CREATES = new Set([
  '/app/api/trial/workspace/assets', '/app/api/trial/workspace/assessments', '/app/api/trial/workspace/approvals',
  '/app/api/trial/workspace/approvals/[approvalId]/information-requests',
  '/app/api/agents/orchestrations', '/app/api/agents/runs', '/app/api/kernel',
  '/app/api/human-gate/requests', '/app/api/risk-engine/assets', '/app/api/risk-engine/assist',
]);
const CREATED = new Set([
  'POST /app/api/firewall/rules', 'POST /app/api/human-gate/requests',
  'POST /app/api/ledger/events', 'POST /app/api/risk-engine/assets',
  'POST /app/api/risk-engine/assets/[assetId]/assessments',
  'POST /app/api/risk-engine/assets/[assetId]/treatments',
]);
const ACCEPTED = new Map([
  ['POST /app/api/firewall/guarded-executions', '200 أو 202'],
  ['GET /readyz', '200 أو 503'],
  ['POST /api/public-demo/groq-sandbox', '503 (معطّل)'],
]);
const NO_CONTENT = new Set(['POST /api/observability', 'POST /api/security/csp-report']);

const DEFAULT_TEXT = 'نص اصطناعي للاختبار فقط';
const PATTERN_SAMPLES = [
  'E-FW-01',
  '11111111-1111-4111-8111-111111111111',
  'synthetic@example.test',
  'synthetic-key',
  'synthetic_agent',
  'synthetic-agent',
  'synthetic:action',
  'SYNTHETIC_CODE',
  'SYNTHETIC_REASON',
  'synthetic-slug',
  '1700000000000.' + '0'.repeat(64),
  '0'.repeat(64),
  '123456',
  'synthetic',
  '1',
];

function familyOf(path) {
  if (path === '/healthz' || path === '/readyz') return 'system';
  if (path.startsWith('/auth/api/')) return 'auth';
  if (path.startsWith('/app/api/operator/')) return 'operator';
  if (path.startsWith('/app/api/kernel')) return 'kernel';
  if (path.startsWith('/app/api/firewall')) return 'firewall';
  if (path.startsWith('/app/api/risk-engine')) return 'risk-engine';
  if (path.startsWith('/app/api/human-gate')) return 'human-gate';
  if (path.startsWith('/app/api/ledger')) return 'ledger';
  if (path.startsWith('/app/api/secure-chat')) return 'secure-chat';
  if (path.startsWith('/app/api/agents')) return 'agents';
  if (path.startsWith('/app/api/trial')) return 'trial';
  if (path.startsWith('/app/api/')) return 'kernel';
  return 'public';
}

function authFor(path, method) {
  if (path === '/healthz' || path === '/readyz') {
    return { type: 'public', label: 'عام', detail: 'فحص منصة بلا جلسة. لا يكشف اعتمادًا.' };
  }
  if (path.startsWith('/auth/api/')) {
    const operation = path.slice('/auth/api/'.length);
    if (PUBLIC_AUTH_OPERATIONS.has(operation)) {
      return { type: 'public', label: 'عام', detail: 'نقطة دخول عامة عبر /auth/api؛ تخضع لحد الطلبات وOrigin.' };
    }
    if (method === 'GET') {
      return { type: 'session', label: 'جلسة', detail: 'كوكي جلسة __Host- صادر من نفس النطاق.' };
    }
    return { type: 'session', label: 'جلسة', detail: 'كوكي جلسة __Host-؛ قد تتطلب عضوية مؤسسة أو دورًا.' };
  }
  if (path.startsWith('/app/api/account/')) {
    return { type: 'session', label: 'حساب', detail: 'Bearer JWT للهوية فقط؛ لا يتطلب اختيار مؤسسة.' };
  }
  if (path.startsWith('/app/api/operator/')) {
    return { type: 'operator', label: 'مشغّل', detail: 'صلاحية مشغّل منفصلة عن عضو المؤسسة.' };
  }
  if (path.startsWith('/app/api/')) {
    return { type: 'workspace', label: 'مساحة', detail: 'Bearer JWT + workspace من العضويات + صلاحية المنتج/الدور المخزّنة.' };
  }
  return { type: 'public', label: 'عام', detail: 'واجهة عامة محدودة؛ لا تتطلب جلسة.' };
}

function bodyLimitFor(path) {
  if (path.startsWith('/auth/api/')) return 8192;
  if (path.startsWith('/app/api/firewall/')) return 18000;
  if (path.startsWith('/app/api/secure-chat/')) return 131072;
  if (path.startsWith('/app/api/risk-engine/') || path.startsWith('/app/api/human-gate/') || path.startsWith('/app/api/ledger/')) return 8192;
  if (path.startsWith('/app/api/')) return 4096;
  if (path === '/api/enterprise-inquiry') return 9000;
  if (path === '/api/observability') return 256;
  if (path === '/api/security/csp-report') return 8192;
  return null;
}

function scopeFor(path) {
  if (path.startsWith('/app/api/operator/')) return 'المشغّل فقط؛ لا workspace من العميل.';
  if (path.startsWith('/app/api/')) return 'workspace مصرّح به من الجلسة؛ لا يقبل tenantId/role من الجسم.';
  if (path.startsWith('/auth/api/')) return 'حساب/مؤسسة الجلسة؛ دعوات محصورة بالعضوية.';
  return 'عالمي/محدود؛ لا بيانات مساحة.';
}

function errorsFor(path, method) {
  const common = ['400', '405', '500', '503'];
  if (path === '/api/public-demo/groq-sandbox') return ['400', '405', '503'];
  if (path === '/healthz' || path === '/readyz') return ['400', '405', '500'];
  if (path.startsWith('/api/')) return [...common, '403', '413', '415', '429'];
  if (path.startsWith('/auth/api/')) return ['400', '401', '403', '409', '413', '415', '422', '429', '500', '503'];
  const list = [...common, '401', '403', '409'];
  if (['POST', 'PATCH', 'DELETE'].includes(method)) list.push('413', '415', '422');
  if (path.startsWith('/app/api/secure-chat/')) list.push('410', '429');
  if (path.startsWith('/app/api/human-gate/')) list.push('410');
  if (path.startsWith('/app/api/trial/workspace/approvals/[approvalId]/information-requests')) {
    list.push('404');
    // An expired approval blocks creation (410). A closed or expired
    // information request rejects a response with a conflict (409).
    if (!path.endsWith('/response')) list.push('410');
  }
  if (path.startsWith('/app/api/operator/')) list.push('429');
  return [...new Set(list)];
}

function successFor(path, method) {
  const key = `${method} ${path}`;
  if (NO_CONTENT.has(key)) return '204';
  if (ACCEPTED.has(key)) return ACCEPTED.get(key);
  if (CREATED.has(key)) return '201';
  if (method === 'HEAD') return '200';
  return '200';
}

function idempotencyFor(path, method) {
  if (path === '/app/api/operator/contracts') return 'معرّف eventId داخل العقد. التكرار المطابق يعيد الإيصال، والتعارض مرفوض.';
  if (KEYED_CREATES.has(path) && method === 'POST') return 'يقبل Idempotency-Key [A-Za-z0-9_.:-]{1,128}.';
  if (path === '/app/api/ledger/events' && method === 'POST') return 'idempotency_key داخل العقد.';
  if (path === '/app/api/secure-chat/messages') return 'requestId داخل العقد؛ الإلغاء عبر DELETE.';
  if (path === '/app/api/kernel' && method === 'POST') return 'يقبل Idempotency-Key؛ الربط بالحساب والبصمة.';
  return 'لا عقد إعادة عام لهذه العملية.';
}

function rateLimitFor(path, method) {
  if (path.startsWith('/api/')) return 'حد الطلبات وOrigin على مستوى الواجهة العامة.';
  if (path.startsWith('/auth/api/')) return 'حد طلبات Auth على مستوى المنصة.';
  if (path.startsWith('/app/api/') && ['POST', 'PATCH', 'DELETE'].includes(method)) {
    return 'كتابة Kernel: 60/دقيقة لكل مستخدم وعملية (حارس إساءة، ليس حصة).';
  }
  return 'لا حارس معدّل خاص موثق لهذه القراءة.';
}

function requestSchemaForOperation(path, method) {
  if (path === '/api/observability') return observabilityBodySchema;
  if (path === '/api/security/csp-report') return cspReportBodySchema;
  return requestSchemaFor(path, method);
}

function jsonSchemaOf(schema, io) {
  if (!schema) return null;
  try {
    const result = z.toJSONSchema(schema, { io });
    delete result.$schema;
    return result;
  } catch (error) {
    if (/Undefined cannot be represented/i.test(error?.message ?? '')) return null;
    return { unsupported: 'custom-refinement', note: 'مخطط Zod موجود لكن لا يمكن تمثيل كل قيود refine في JSON Schema.' };
  }
}

function matchesPattern(value, pattern) {
  try { return new RegExp(pattern).test(value); } catch { return false; }
}

function sampleString(schema) {
  if (schema.format === 'uuid') return SYNTHETIC_ID;
  if (schema.format === 'email') return 'synthetic@example.test';
  if (schema.format === 'date-time') return '2026-11-30T00:00:00.000Z';
  if (schema.format === 'date') return '2026-11-30';
  if (schema.format === 'uri' || schema.format === 'url') return 'https://example.test/';
  if (schema.pattern) {
    const match = PATTERN_SAMPLES.find(candidate => matchesPattern(candidate, schema.pattern));
    if (match) return match;
  }
  const min = Number.isInteger(schema.minLength) ? schema.minLength : 0;
  const max = Number.isInteger(schema.maxLength) ? schema.maxLength : Infinity;
  let value = DEFAULT_TEXT;
  if (value.length < min) value = value.padEnd(min, 'ا');
  if (value.length > max) value = value.slice(0, max);
  return value;
}

function sampleNumber(schema) {
  if (typeof schema.exclusiveMinimum === 'number') return Math.floor(schema.exclusiveMinimum) + 1;
  if (typeof schema.minimum === 'number' && schema.minimum > -1e15) return Math.ceil(schema.minimum);
  return 1;
}

function sampleFromSchema(schema, { requiredOnly = false, depth = 0 } = {}) {
  if (!schema || depth > 8) return null;
  if (schema.const !== undefined) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  const branch = schema.oneOf?.[0] ?? schema.anyOf?.[0] ?? schema.allOf?.[0];
  if (branch) return sampleFromSchema(branch, { requiredOnly, depth: depth + 1 });
  const type = Array.isArray(schema.type) ? schema.type.find(value => value !== 'null') : schema.type;
  if (type === 'object' || schema.properties) {
    const required = new Set(schema.required ?? []);
    const output = {};
    for (const [key, value] of Object.entries(schema.properties ?? {})) {
      if (requiredOnly && !required.has(key)) continue;
      output[key] = sampleFromSchema(value, { requiredOnly, depth: depth + 1 });
    }
    return output;
  }
  if (type === 'array') {
    const count = Math.min(Math.max(schema.minItems ?? 1, 1), 3);
    return Array.from({ length: count }, () => sampleFromSchema(schema.items ?? {}, { requiredOnly, depth: depth + 1 }));
  }
  if (type === 'string') return sampleString(schema);
  if (type === 'integer' || type === 'number') return sampleNumber(schema);
  if (type === 'boolean') return true;
  if (type === 'null') return null;
  return {};
}

function typeLabel(schema) {
  if (!schema || typeof schema !== 'object') return 'any';
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (Array.isArray(schema.enum)) return `enum(${schema.enum.slice(0, 4).join('|')})`;
  if (schema.oneOf || schema.anyOf) return 'variant';
  if (schema.type === 'array') return `array<${typeLabel(schema.items ?? {})}>`;
  return schema.type ?? 'any';
}

export function summarizeSchema(schema) {
  if (!schema) return null;
  if (schema.unsupported) return schema.note;
  const branch = schema.oneOf?.[0] ?? schema.anyOf?.[0];
  if (branch) return `variant: ${summarizeSchema(branch)}`;
  if (schema.type === 'object' || schema.properties) {
    const required = new Set(schema.required ?? []);
    const properties = Object.entries(schema.properties ?? {});
    if (!properties.length) return 'كائن فارغ {}';
    return properties.map(([key, value]) => `${key}: ${typeLabel(value)}${required.has(key) ? '*' : ''}`).join(' · ');
  }
  return typeLabel(schema);
}

function syntheticPath(path) {
  return path.replace(/\[[^\]]+\]/g, SYNTHETIC_ID);
}

function queryFor(path, method) {
  const shape = queryShape(path, method);
  if (!shape || !Object.keys(shape).length) return null;
  const schema = jsonSchemaOf(z.strictObject(shape).partial(), 'input');
  const values = sampleFromSchema(schema, { requiredOnly: false }) ?? {};
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined) continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : null;
}

function examplesFor(operation) {
  const url = `https://brightai.live${syntheticPath(operation.path)}${operation.query ?? ''}`;
  const body = operation.requestExample && Object.keys(operation.requestExample).length
    ? JSON.stringify(operation.requestExample, null, 2)
    : null;
  const authHeader = operation.path.startsWith('/app/api/account/') || operation.auth.type === 'workspace' || operation.auth.type === 'operator'
    ? 'Authorization: Bearer <workspace-session>'
    : operation.auth.type === 'session' ? 'Cookie: <session-cookie>' : null;
  const headerLines = ['Content-Type: application/json', authHeader].filter(Boolean);
  const curl = [
    `curl -X ${operation.method} '${url}'`,
    ...headerLines.map(line => `  -H '${line}'`),
    body ? `  --data '${body.replace(/'/g, "'\\''")}'` : null,
  ].filter(Boolean).join(' \\\n');
  const nodeHeaders = Object.fromEntries(headerLines.map(line => {
    const index = line.indexOf(':');
    return [line.slice(0, index), line.slice(index + 1).trim()];
  }));
  const node = `const response = await fetch('${url}', {\n  method: '${operation.method}',\n  headers: ${JSON.stringify(nodeHeaders)},\n  credentials: 'same-origin',${body ? `\n  body: JSON.stringify(${body.replace(/\n/g, '\n  ')}),` : ''}\n});\nconst data = await response.json();`;
  const pythonHeaders = Object.keys(nodeHeaders).length ? `headers=${JSON.stringify(nodeHeaders)}` : '';
  const python = `import requests\n\nresponse = requests.request(\n  '${operation.method}',\n  '${url}'${pythonHeaders ? `,\n  ${pythonHeaders}` : ''}${body ? `,\n  data=${JSON.stringify(body)}` : ''}\n)\ndata = response.json()`;
  return { curl, node, python };
}

function buildOperation(route, method) {
  const path = route.path;
  const requestSchema = requestSchemaForOperation(path, method);
  const requestJson = jsonSchemaOf(requestSchema, 'input');
  const responseSchema = responseSchemas[`${method} ${path}`];
  const responseJson = jsonSchemaOf(responseSchema, 'output');
  const requestExample = requestJson ? sampleFromSchema(requestJson, { requiredOnly: true }) : null;
  const responseExample = responseJson ? sampleFromSchema(responseJson) : null;
  const family = familyOf(path);
  const auth = authFor(path, method);
  const operation = {
    id: `${method.toLowerCase()}-${path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}`,
    family,
    familyLabel: FAMILY_LABELS[family],
    method,
    path,
    anchor: `op-${method.toLowerCase()}-${path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}`,
    auth,
    scope: scopeFor(path),
    success: successFor(path, method),
    errors: errorsFor(path, method),
    idempotency: idempotencyFor(path, method),
    rateLimit: rateLimitFor(path, method),
    bodyLimit: bodyLimitFor(path),
    version: API_CONTRACT_VERSION,
    runtime: path === '/api/public-demo/groq-sandbox' ? 'disabled' : 'implemented',
    execution: 'authenticated-client',
    demo: 'simulation',
    requestJson,
    responseJson,
    requestSummary: summarizeSchema(requestJson),
    responseSummary: summarizeSchema(responseJson),
    requestExample,
    responseExample,
    query: queryFor(path, method),
  };
  operation.examples = examplesFor(operation);
  return operation;
}

export const contractCatalog = {
  contractVersion: API_CONTRACT_VERSION,
  errorContract: ERROR_CONTRACT,
  families: FAMILY_ORDER.map(id => ({ id, label: FAMILY_LABELS[id] })),
  operations: /** @type {any[]} */ ([]),
  counts: /** @type {Record<string, number>} */ ({}),
};

for (const family of FAMILY_ORDER) {
  for (const route of routes) {
    if (familyOf(route.path) !== family) continue;
    for (const method of route.methods) {
      if (method === 'HEAD') continue;
      contractCatalog.operations.push(buildOperation(route, method));
    }
  }
}

contractCatalog.counts = {
  operations: contractCatalog.operations.length,
  paths: new Set(contractCatalog.operations.map(operation => operation.path)).size,
  families: FAMILY_ORDER.length,
  publicOperations: contractCatalog.operations.filter(operation => operation.auth.type === 'public').length,
  authenticatedOperations: contractCatalog.operations.filter(operation => ['workspace', 'operator', 'session'].includes(operation.auth.type)).length,
  disabled: contractCatalog.operations.filter(operation => operation.runtime === 'disabled').length,
};

export function operationByAnchor(anchor) {
  return contractCatalog.operations.find(operation => operation.anchor === anchor) ?? null;
}
