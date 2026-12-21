import { randomUUID } from 'node:crypto';
import { errorSchema, firewallErrorEvidence, idempotencyKeySchema, queryMatches } from './schemas.mjs';
import { queryShape, resolveRoute } from './routes.mjs';
import { protectText } from '../secure-chat/policy.mjs';

const keyedCreates = new Set([
  '/app/api/trial/workspace/assets', '/app/api/trial/workspace/assessments', '/app/api/trial/workspace/approvals',
  // R12.8.2-G-D16: E-HG-07 information-request creation is a receipted command
  // (commandOperation -> 'trial.information-request.create'); the client's
  // Idempotency-Key must reach the service instead of failing at the boundary.
  '/app/api/trial/workspace/approvals/[approvalId]/information-requests',
  '/app/api/agents/orchestrations', '/app/api/agents/runs', '/app/api/kernel',
  '/app/api/human-gate/requests', '/app/api/risk-engine/assets', '/app/api/risk-engine/assist',
]);

const statusErrors = {
  400: ['INVALID_REQUEST', 'بيانات الطلب غير صالحة.'],
  401: ['UNAUTHORIZED', 'يتطلب الطلب تسجيل الدخول.'],
  403: ['FORBIDDEN', 'الطلب غير مسموح.'],
  404: ['NOT_FOUND', 'المسار غير متاح.'],
  405: ['METHOD_NOT_ALLOWED', 'طريقة الطلب غير مدعومة.'],
  409: ['CONFLICT', 'تعارض الطلب مع الحالة الحالية.'],
  413: ['BODY_TOO_LARGE', 'تجاوز الطلب الحجم المسموح.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'صيغة الطلب غير مدعومة.'],
  422: ['INVALID_REQUEST', 'قيم الطلب غير صالحة.'],
  429: ['RATE_LIMITED', 'تجاوز الطلب الحد المسموح.'],
  503: ['SERVICE_UNAVAILABLE', 'الخدمة غير متاحة مؤقتًا.'],
};

const STACK_SHAPE = /(?:^|\n)\s*at\s+\S|[A-Za-z]*Error:\s*\S/;
// A public message is user-facing text, never a server locator. Two or more path
// segments, or a `file:line` suffix, are refused rather than redacted: there is
// no safe partial form of an internal path.
const INTERNAL_LOCATOR = /(?:^|[\s(:])\/(?:[\w.-]+\/)+[\w.-]*|\b[\w.-]+\.(?:mjs|js|ts|tsx|sql|json|ya?ml):\d+/i;

// An application-owned error body may still be produced from an untrusted cause.
// Before it becomes public it loses stack frames, multi-line detail and any
// baseline-protected secret; when nothing safe remains the contract text is used.
function publicMessage(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 500) return undefined;
  if (/[\r\n]/.test(value) || STACK_SHAPE.test(value) || INTERNAL_LOCATOR.test(value)) return undefined;
  try { return protectText(value).text; } catch { return undefined; }
}

export function apiError(status, requestId, input = {}) {
  const [code, message] = statusErrors[status] ?? ['REQUEST_FAILED', 'تعذر إكمال الطلب.'];
  const fallback = { code, message, dependencyStatus: status >= 500 ? 'temporarily unavailable' : null, requestId };
  const result = errorSchema.safeParse({
    code: input.code ?? code,
    message: input.message ?? message,
    dependencyStatus: input.dependencyStatus ?? fallback.dependencyStatus,
    requestId,
    ...input.firewallEvidence,
  });
  return result.success ? result.data : fallback;
}

export async function apiBoundary(request, path, next) {
  const requestId = randomUUID();
  const resolved = resolveRoute(path);
  const params = new URL(request.url).searchParams;
  let response;
  let mapped;
  try {
    if (!resolved) response = new Response(null, { status: 404 });
    else if (!resolved.route.methods.includes(request.method)) {
      response = new Response(null, { status: 405, headers: { Allow: resolved.route.methods.join(', ') } });
    } else if (!resolved.validParams || !queryMatches(params, queryShape(resolved.route.path, request.method, params))) {
      response = new Response(null, { status: 400 });
      mapped = { code: 'INVALID_REQUEST' };
    } else if (request.headers?.has('Idempotency-Key')
      && (request.method !== 'POST' || !keyedCreates.has(resolved.route.path)
        || !idempotencyKeySchema.safeParse(request.headers.get('Idempotency-Key')).success)) {
      response = new Response(null, { status: 400 });
      mapped = { code: 'INVALID_IDEMPOTENCY_KEY' };
    } else {
      response = await next();
      if (response.status >= 400 && response.headers.get('Content-Type')?.includes('application/json')) {
        const body = await response.json().catch(() => null);
        // Only application-owned error bodies may supply the public message.
        const own = body?.contract?.error === 'aigas-error-v1';
        const evidence = own && resolved.route.path === '/app/api/firewall/guarded-executions'
          ? firewallErrorEvidence.safeParse(body) : null;
        mapped = { firewallEvidence: evidence?.success ? evidence.data : undefined, code: body?.code ?? body?.errorType ?? (typeof body?.error === 'string' ? body.error : undefined), message: own ? publicMessage(body.message) : undefined, dependencyStatus: body?.dependencyStatus };
      }
    }
  } catch {
    response = new Response(null, { status: 500 });
  }

  const headers = new Headers(response.headers);
  headers.set('X-Request-ID', requestId);
  for (const name of [...headers.keys()]) {
    if (name.startsWith('access-control-allow-')) headers.delete(name);
  }
  // A shared cache must never store an API payload that depends on a bearer
  // token or a workspace selector. Routes that deliberately publish a cacheable
  // document set their own directive and keep it.
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
    headers.set('CDN-Cache-Control', 'no-store');
  }
  if (response.status < 400) return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, headers });

  headers.set('X-AIGAS-Error-Contract', 'aigas-error-v2');
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.delete('Content-Length');
  return new Response(request.method === 'HEAD' ? null : JSON.stringify(apiError(response.status, requestId, mapped)), {
    status: response.status, headers,
  });
}
