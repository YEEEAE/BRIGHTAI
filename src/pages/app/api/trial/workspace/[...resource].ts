import type { APIRoute } from 'astro';
import { kernelHandler } from '../../../../../server/kernel/http.mjs';
import { KernelError } from '../../../../../server/kernel/core.mjs';
import { env } from '../../../../../server/kernel/env.mjs';
import { clientIp, hashIp } from '../../../../../server/trial/policy.mjs';
import {
  acceptConsent,
  addApproval,
  addAssessment,
  addAsset,
  addCheck,
  decideApproval,
  explainTrialApproval,
  explainTrialFirewall,
  explainTrialLedger,
  explainTrialRisk,
  completeTrialChat,
  lifecycle,
  listApprovals,
  listAssets,
  listAssessments,
  listChecks,
  listLedger,
  provisioning,
  report,
  revokeSessions,
  summary,
  touchSessionForRequest,
  verify,
} from '../../../../../server/trial/service.mjs';

export const prerender = false;

const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function parts(context: { params: { resource?: string } }) {
  return (context.params.resource ?? '').split('/').filter(Boolean);
}

type TrialIdentity = { userId: string };
type TrialResource = (
  identity: TrialIdentity, workspace: string | null, body: Record<string, unknown>, request: Request,
) => Promise<unknown>;

const readTrialResource: TrialResource = async (identity, workspace, _body, request) => {
  await touchSessionForRequest(identity, request);
  return readResource(identity, workspace, request);
};

const writeTrialResource: TrialResource = async (identity, workspace, body, request) => {
  const session = await touchSessionForRequest(identity, request);
  return writeResource(identity, workspace, body, request, session);
};

const read = kernelHandler(readTrialResource);
const write = kernelHandler(writeTrialResource, true);

async function readResource(identity: TrialIdentity, workspace: string | null, request: Request) {
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  const resource = path.slice('/app/api/trial/workspace'.length);
  if (resource === '' || resource === '/summary' || resource === '/lifecycle') {
    return resource === '/lifecycle' ? lifecycle(identity, workspace) : summary(identity, workspace);
  }
  if (resource === '/assets') return listAssets(identity, workspace);
  if (resource === '/provisioning') return provisioning(identity, workspace, request);
  if (resource === '/assessments') return listAssessments(identity, workspace);
  if (resource === '/firewall-checks') return listChecks(identity, workspace);
  if (resource === '/approvals') return listApprovals(identity, workspace);
  if (resource === '/ledger') return listLedger(identity, workspace);
  if (resource === '/ledger/verify') return verify(identity, workspace);
  if (resource === '/report') return report(identity, workspace);
  throw new KernelError(404, 'NOT_FOUND', 'المسار غير موجود.');
}

async function writeResource(identity: TrialIdentity, workspace: string | null, body: Record<string, unknown>, request: Request, session: string | undefined) {
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  const resource = path.slice('/app/api/trial/workspace'.length);
  if (resource === '/consent') {
    const ipHash = hashIp(clientIp(request), env('AIGAS_TRIAL_IP_HASH_SECRET'));
    return acceptConsent(identity, request, { version: body.version, ipHash });
  }
  if (resource === '/assets') return addAsset(identity, workspace, body);
  if (resource === '/assessments') return addAssessment(identity, workspace, body);
  if (resource === '/firewall-checks') return addCheck(identity, workspace, body);
  if (resource === '/ledger/advisory') return explainTrialLedger(identity, workspace, body as { event_id: string }, request.signal);
  if (resource === '/risk-advisory') return explainTrialRisk(identity, workspace, body, request.signal);
  if (resource === '/firewall-advisory') return explainTrialFirewall(identity, workspace, body, request.signal);
  if (resource === '/approvals') return addApproval(identity, workspace, body);
  const decision = /^\/approvals\/([^/]+)\/decision$/.exec(resource);
  if (decision) {
    if (!uuid(decision[1])) throw new KernelError(400, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    return decideApproval(identity, workspace, decision[1], body);
  }
  const advisory = /^\/approvals\/([^/]+)\/advisory$/.exec(resource);
  if (advisory) {
    if (!uuid(advisory[1])) throw new KernelError(400, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    return explainTrialApproval(identity, workspace, advisory[1], request.signal);
  }
  if (resource === '/secure-chat') {
    return completeTrialChat(identity, workspace, body, request.signal, session,
      () => touchSessionForRequest(identity, request));
  }
  if (resource === '/sessions/revoke-all') return revokeSessions(identity, workspace, request);
  throw new KernelError(404, 'NOT_FOUND', 'المسار غير موجود.');
}

export const GET: APIRoute = context => read(context);
export const POST: APIRoute = context => write(context);
export { parts };
