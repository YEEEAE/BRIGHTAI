import type { APIRoute } from 'astro';
import { kernelHandler } from '../../../../../server/kernel/http.mjs';
import { KernelError } from '../../../../../server/kernel/core.mjs';
import { env } from '../../../../../server/kernel/env.mjs';
import { clientIp, hashIp } from '../../../../../server/trial/policy.mjs';
import {
  readCommandReceipt,
  acceptConsent,
  addApproval,
  addAssessment,
  addAsset,
  addCheck,
  cancelWorkflow,
  capabilityResourceOptions,
  createWorkflow,
  decideApproval,
  explainTrialApproval,
  explainTrialFirewall,
  explainTrialLedger,
  explainTrialRisk,
  completeTrialChat,
  getWorkflow,
  lifecycle,
  listApprovals,
  listAssets,
  listAssessments,
  listChecks,
  listLedger,
  listWorkflows,
  provisioning,
  report,
  requestApprovalInformation,
  respondApprovalInformation,
  revokeSessions,
  runTrialCapability,
  searchLedger,
  summarizeWorkflow,
  summary,
  touchSessionForRequest,
  verify,
} from '../../../../../server/trial/service.mjs';
import { capabilityCatalog } from '../../../../../server/ai/capability-catalog.mjs';
import { capabilityFormsManifest } from '../../../../../server/ai/generative-ui/capability-forms.mjs';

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
  const inference = /\/(?:ledger\/advisory|risk-advisory|firewall-advisory|approvals\/[^/]+\/advisory|approvals\/[^/]+\/information-requests|secure-chat|workflows\/[^/]+\/summary|capabilities)\/?$/.test(new URL(request.url).pathname);
  const session = await touchSessionForRequest(identity, request, inference);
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
  const receipt = /^\/receipts\/([^/]+)$/.exec(resource);
  if (receipt && uuid(receipt[1])) return readCommandReceipt(identity, workspace, receipt[1]);
  if (resource === '/assets') return listAssets(identity, workspace);
  if (resource === '/provisioning') return provisioning(identity, workspace, request);
  if (resource === '/assessments') return listAssessments(identity, workspace);
  if (resource === '/firewall-checks') return listChecks(identity, workspace);
  if (resource === '/approvals') return listApprovals(identity, workspace);
  if (resource === '/ledger') return listLedger(identity, workspace);
  if (resource === '/ledger/verify') return verify(identity, workspace);
  if (resource === '/workflows') return listWorkflows(identity, workspace);
  const workflow = /^\/workflows\/([^/]+)$/.exec(resource);
  if (workflow) return getWorkflow(identity, workspace, workflow[1]);
  if (resource === '/report') return report(identity, workspace);
  if (resource === '/capabilities') {
    const catalog = { capabilities: capabilityCatalog(), forms: capabilityFormsManifest() };
    try {
      const options = await capabilityResourceOptions(identity, workspace);
      const forms: Record<string, unknown> = {};
      for (const [id, form] of Object.entries(catalog.forms)) {
        const resourceKind = (form as { resource?: string }).resource;
        const list = resourceKind && Array.isArray((options as Record<string, unknown>)[resourceKind])
          ? ((options as Record<string, { id: string; label: string }[]>)[resourceKind]).slice(0, 20)
          : [];
        if (!list.length) { forms[id] = form; continue; }
        const labels = Object.fromEntries(list.map(item => [item.id, item.label || item.id]));
        const fields = (form as { fields: { name: string }[] }).fields.map(field => (
          field.name === 'resource_id'
            ? { ...field, type: 'select', options: list.map(item => item.id), option_labels: labels, hint: 'اختر موردًا مصرّحًا به ضمن مساحتك الحالية.' }
            : field
        ));
        forms[id] = { ...form, fields };
      }
      return { capabilities: catalog.capabilities, forms };
    } catch {
      return catalog;
    }
  }
  throw new KernelError(404, 'NOT_FOUND', 'المسار غير موجود.');
}

async function writeResource(identity: TrialIdentity, workspace: string | null, body: Record<string, unknown>, request: Request, session: string | undefined) {
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  const resource = path.slice('/app/api/trial/workspace'.length);
  if (resource === '/consent') {
    const ipHash = hashIp(clientIp(request), env('AIGAS_TRIAL_IP_HASH_SECRET'));
    return acceptConsent(identity, request, { version: body.version, ipHash });
  }
  if (resource === '/assets') return addAsset(identity, workspace, body, request.headers.get('Idempotency-Key'));
  if (resource === '/assessments') return addAssessment(identity, workspace, body, request.headers.get('Idempotency-Key'));
  if (resource === '/firewall-checks') return addCheck(identity, workspace, body);
  const recheckSession = async () => {
    const current = await touchSessionForRequest(identity, request, true);
    if (!session || current !== session) throw new KernelError(401, 'SESSION_REQUIRED', 'تغيّرت جلسة الدخول أثناء المعالجة.');
  };
  if (resource === '/ledger/search') return searchLedger(identity, workspace, body);
  if (resource === '/ledger/advisory') return explainTrialLedger(identity, workspace, body as { event_id: string }, request.signal, recheckSession);
  if (resource === '/risk-advisory') return explainTrialRisk(identity, workspace, body, request.signal, recheckSession);
  if (resource === '/firewall-advisory') return explainTrialFirewall(identity, workspace, body, request.signal, recheckSession);
  if (resource === '/approvals') return addApproval(identity, workspace, body, request.headers.get('Idempotency-Key'));
  if (resource === '/capabilities') return runTrialCapability(identity, workspace, body, request.signal, recheckSession);
  const infoRequest = /^\/approvals\/([^/]+)\/information-requests$/.exec(resource);
  if (infoRequest) {
    if (!uuid(infoRequest[1])) throw new KernelError(400, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    return requestApprovalInformation(identity, workspace, infoRequest[1], body, request.headers.get('Idempotency-Key'));
  }
  const infoResponse = /^\/approvals\/([^/]+)\/information-requests\/([^/]+)\/response$/.exec(resource);
  if (infoResponse) {
    if (!uuid(infoResponse[1]) || !uuid(infoResponse[2])) throw new KernelError(400, 'INVALID_ID', 'معرّف غير صالح.');
    return respondApprovalInformation(identity, workspace, infoResponse[1], infoResponse[2], body);
  }
  const decision = /^\/approvals\/([^/]+)\/decision$/.exec(resource);
  if (decision) {
    if (!uuid(decision[1])) throw new KernelError(400, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    return decideApproval(identity, workspace, decision[1], body);
  }
  const advisory = /^\/approvals\/([^/]+)\/advisory$/.exec(resource);
  if (advisory) {
    if (!uuid(advisory[1])) throw new KernelError(400, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    return explainTrialApproval(identity, workspace, advisory[1], body, request.signal, recheckSession);
  }
  if (resource === '/secure-chat') {
    return completeTrialChat(identity, workspace, body, request.signal, session, recheckSession);
  }
  if (resource === '/workflows') return createWorkflow(identity, workspace, body, request.headers.get('Idempotency-Key'));
  const workflowSummary = /^\/workflows\/([^/]+)\/summary$/.exec(resource);
  if (workflowSummary) return summarizeWorkflow(identity, workspace, workflowSummary[1], body, request.signal, recheckSession);
  const cancel = /^\/workflows\/([^/]+)\/cancel$/.exec(resource);
  if (cancel) return cancelWorkflow(identity, workspace, cancel[1]);
  if (resource === '/sessions/revoke-all') return revokeSessions(identity, workspace, request);
  throw new KernelError(404, 'NOT_FOUND', 'المسار غير موجود.');
}

export const GET: APIRoute = context => read(context);
export const POST: APIRoute = context => write(context);
export { parts };
