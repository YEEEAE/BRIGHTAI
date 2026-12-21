import { z } from 'zod';
import { firewallQuery, humanGateQuery, ledgerQuery, riskQuery, routeIdSchema, workspaceQuery } from './schemas.mjs';

const endpoints = {
  '/api/enterprise-inquiry': 'GET POST',
  '/api/trial-availability': 'GET',
  '/api/measurement-status': 'GET',
  '/api/observability': 'POST',
  '/api/public-demo/groq-sandbox': 'POST',
  '/api/security/csp-report': 'POST',
  '/app/api/account/export': 'GET',
  '/app/api/account/deletion': 'GET POST',
  '/app/api/firewall/evaluate': 'POST',
  '/app/api/firewall/agent': 'POST',
  '/app/api/firewall/guarded-executions': 'POST',
  '/app/api/firewall/rules': 'GET POST PATCH DELETE',
  '/app/api/human-gate/delegations': 'GET POST',
  '/app/api/human-gate/delegations/[delegationId]/revoke': 'POST',
  '/app/api/human-gate/policy': 'POST',
  '/app/api/human-gate/requests': 'GET POST',
  '/app/api/human-gate/requests/[requestId]/cancel': 'POST',
  '/app/api/human-gate/requests/[requestId]/decide': 'POST',
  '/app/api/human-gate/requests/[requestId]/execute': 'POST',
  '/app/api/agents/orchestrations': 'POST',
  '/app/api/agents/runs': 'POST',
  '/app/api/agents/runs/[runId]': 'GET',
  '/app/api/agents/runs/[runId]/cancel': 'POST',
  '/app/api/agents/runs/[runId]/resume': 'POST',
  '/app/api/agents/runs/[runId]/retry': 'POST',
  '/app/api/agents/runs/[runId]/step': 'POST',
  '/app/api/kernel': 'GET POST',
  '/app/api/kernel/health': 'GET',
  '/app/api/kernel/invitations': 'GET',
  '/app/api/kernel/pilot-report': 'POST',
  '/app/api/kernel/members': 'GET POST',
  '/app/api/kernel/policies': 'GET POST',
  '/app/api/kernel/registry': 'GET POST',
  '/app/api/kernel/products': 'PATCH',
  '/app/api/kernel/trials': 'GET POST',
  '/app/api/kernel/trials/[trialId]/cancel': 'POST',
  '/app/api/kernel/trials/[trialId]/submit': 'POST',
  '/app/api/ledger/events': 'GET POST',
  '/app/api/ledger/events/[eventId]': 'GET',
  '/app/api/ledger/events/[eventId]/export': 'GET',
  '/app/api/ledger/events/[eventId]/verify': 'POST',
  '/app/api/operator/contracts': 'POST',
  '/app/api/operator/trials': 'GET',
  '/app/api/operator/trials/[trialId]/activate': 'POST',
  '/app/api/operator/trials/[trialId]/close': 'POST',
  '/app/api/operator/trials/[trialId]/decide': 'POST',
  '/app/api/operator/trials/[trialId]/expire': 'POST',
  '/app/api/risk-engine/actions': 'GET',
  '/app/api/risk-engine/assets': 'GET POST',
  '/app/api/risk-engine/assets/[assetId]': 'PATCH DELETE',
  '/app/api/risk-engine/assets/[assetId]/assessments': 'GET POST',
  '/app/api/risk-engine/assets/[assetId]/revisions': 'GET',
  '/app/api/risk-engine/assets/[assetId]/treatments': 'GET POST PATCH',
  '/app/api/risk-engine/assist': 'POST',
  '/app/api/risk-engine/export': 'GET',
  '/app/api/secure-chat/messages': 'POST DELETE',
  '/app/api/secure-chat/models': 'GET',
  '/app/api/trial': 'GET POST',
  '/app/api/trial/workspace/receipts/[receiptId]': 'GET',
  '/app/api/trial/workspace/summary': 'GET',
  '/app/api/trial/workspace/provisioning': 'GET',
  '/app/api/trial/workspace/lifecycle': 'GET',
  '/app/api/trial/workspace/consent': 'POST',
  '/app/api/trial/workspace/assets': 'GET POST',
  '/app/api/trial/workspace/assessments': 'GET POST',
  '/app/api/trial/workspace/firewall-checks': 'GET POST',
  '/app/api/trial/workspace/ledger/advisory': 'POST',
  '/app/api/trial/workspace/ledger/search': 'POST',
  '/app/api/trial/workspace/risk-advisory': 'POST',
  '/app/api/trial/workspace/firewall-advisory': 'POST',
  '/app/api/trial/workspace/approvals': 'GET POST',
  '/app/api/trial/workspace/approvals/[approvalId]/decision': 'POST',
  '/app/api/trial/workspace/approvals/[approvalId]/advisory': 'POST',
  '/app/api/trial/workspace/approvals/[approvalId]/information-requests': 'POST',
  '/app/api/trial/workspace/approvals/[approvalId]/information-requests/[requestId]/response': 'POST',
  '/app/api/trial/workspace/capabilities': 'GET POST',
  '/app/api/trial/workspace/ledger': 'GET',
  '/app/api/trial/workspace/ledger/verify': 'GET',
  '/app/api/trial/workspace/report': 'GET',
  '/app/api/trial/workspace/secure-chat': 'POST',
  '/app/api/trial/workspace/workflows': 'GET POST',
  '/app/api/trial/workspace/workflows/[workflowId]': 'GET',
  '/app/api/trial/workspace/workflows/[workflowId]/cancel': 'POST',
  '/app/api/trial/workspace/workflows/[workflowId]/summary': 'POST',
  '/app/api/trial/workspace/sessions/revoke-all': 'POST',
  '/healthz': 'GET HEAD',
  '/readyz': 'GET HEAD',
};

export const authOperations = {
  'update-user': 'POST', 'change-password': 'POST', 'list-sessions': 'GET', 'list-accounts': 'GET',
  'revoke-session': 'POST', 'revoke-other-sessions': 'POST',
  'get-session': 'GET', token: 'GET', 'organization/list': 'GET', 'organization/list-invitations': 'GET',
  'sign-up/email': 'POST', 'sign-in/email': 'POST', 'sign-in/email-otp': 'POST', 'sign-out': 'POST',
  'email-otp/send-verification-otp': 'POST', 'email-otp/verify-email': 'POST',
  'email-otp/request-password-reset': 'POST', 'email-otp/reset-password': 'POST',
  'organization/accept-invitation': 'POST', 'organization/cancel-invitation': 'POST',
  'organization/invite-member': 'POST', 'organization/create': 'POST',
};

export const routes = Object.entries({
  ...endpoints,
  ...Object.fromEntries(Object.entries(authOperations).map(([path, method]) => ['/auth/api/' + path, method])),
}).map(([path, methods]) => ({
  path,
  methods: methods === 'GET HEAD' || path.startsWith('/auth/api/')
    ? methods.split(' ')
    : methods.split(' ').flatMap(method => method === 'GET' ? ['GET', 'HEAD'] : [method]),
  pattern: new RegExp('^' + path.replace(/\[[^\]]+\]/g, '([^/]+)') + '$'),
}));

export function isApiSurface(path) {
  return /^\/(?:app\/api|auth\/api|api)(?:\/|$)/.test(path) || /^\/(?:healthz|readyz)\/?$/.test(path);
}

export function queryShape(path, method, params) {
  if (method === 'HEAD') method = 'GET';
  if (path.startsWith('/app/api/account/') || path === '/app/api/operator/contracts') return {};
  if (path === '/auth/api/organization/list-invitations') return { organizationId: z.string().min(1).max(128) };
  if (path === '/auth/api/list-sessions') return { view: z.literal('count') };
  if (path === '/auth/api/get-session') return { disableCookieCache: z.enum(['true', 'false']), disableRefresh: z.enum(['true', 'false']) };
  if (path === '/app/api/kernel/policies' && method === 'GET') {
    const page = z.string().regex(/^[1-9]\d{0,2}$/);
    return params?.has('policy_id') ? { ...workspaceQuery, policy_id: routeIdSchema, versions_page: page, approvals_page: page } : workspaceQuery;
  }
  if (method === 'GET' && ['/app/api/operator/trials', '/app/api/kernel/members'].includes(path)) {
    const page = z.string().regex(/^[1-9]\d{0,2}$/);
    return path.endsWith('/members') ? { ...workspaceQuery, page } : { page };
  }
  if (!path.startsWith('/app/api/')) return {};
  if (method === 'GET' && path === '/app/api/risk-engine/assets') {
    const { page, q, classification, risk_level, assessment_status } = riskQuery;
    return { ...workspaceQuery, page, q, classification, risk_level, assessment_status };
  }
  if (method === 'GET' && path === '/app/api/risk-engine/actions') {
    const { page, treatment_status, due } = riskQuery;
    return { ...workspaceQuery, page, treatment_status, due };
  }
  if (method === 'GET' && /^\/app\/api\/risk-engine\/assets\/\[assetId\]\/(?:assessments|revisions|treatments)$/.test(path)) {
    return { ...workspaceQuery, page: riskQuery.page };
  }
  if (method === 'GET' && path === '/app/api/human-gate/requests') return { ...workspaceQuery, ...humanGateQuery };
  if (method === 'GET' && path === '/app/api/ledger/events') return { ...workspaceQuery, ...ledgerQuery };
  if (method === 'GET' && path === '/app/api/firewall/rules') return { ...workspaceQuery, ...firewallQuery };
  return workspaceQuery;
}

export function resolveRoute(path) {
  path = path.replace(/\/$/, '');
  for (const route of routes) {
    const match = route.pattern.exec(path);
    if (match) return { route, validParams: match.slice(1).every(value => routeIdSchema.safeParse(value).success) };
  }
  return null;
}

// Astro matches routes on a decoded pathname, while middleware receives the path as
// the adapter saw it. Without normalising here, an encoded alias such as `/%61pp/…`
// would reach an /app route while skipping the portal gate and the private no-store
// headers. Normalisation only adds matching; it never widens what the gate allows.
export function normalizePath(pathname) {
  let decoded = pathname;
  try { decoded = decodeURI(pathname); } catch { /* Keep the raw value for malformed escapes. */ }
  const segments = [];
  for (const segment of decoded.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') { segments.pop(); continue; }
    segments.push(segment);
  }
  const trailing = decoded.length > 1 && decoded.endsWith('/') && segments.length > 0;
  return `/${segments.join('/')}${trailing ? '/' : ''}`;
}

// `decodeURI` deliberately leaves reserved escapes such as `%2F` and `%5C` in
// place, so `/app%2Fapi%2F…` does not look like an API surface here even though a
// downstream matcher may treat the escape as a separator. Any escape that decodes
// into a separator or a parent segment is refused outright rather than guessed at:
// no route in this application needs an encoded `/`, `\`, NUL or `..`.
export function encodedPathRejection(pathname) {
  let current = pathname;
  for (let round = 0; round < 3; round += 1) {
    let next;
    try { next = decodeURIComponent(current); } catch { return null; }
    if (next === current) return null;
    if (next.includes('\0') || next.includes('\\')) return 'ENCODED_SEPARATOR';
    const before = current.split('/');
    const after = next.split('/');
    if (after.length !== before.length) return 'ENCODED_SEPARATOR';
    if (after.some((segment, index) => segment === '..' && before[index] !== '..')) return 'ENCODED_TRAVERSAL';
    current = next;
  }
  // Still changing after three rounds: an over-encoded path is never a real route.
  return 'ENCODED_PATH';
}

