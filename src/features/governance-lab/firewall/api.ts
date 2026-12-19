// R12.8.2-G-D03 — API adapter for the AI Firewall investigation workspace.
// Every call maps to an existing tenant-scoped endpoint; nothing here invents
// a route or a fallback. Request construction stays out of the render layer.
import type {
  Advisory, CapabilityCatalog, CapabilityRequest, CapabilityResult, FirewallCheckRow,
  Inspection, LedgerVerify, WorkflowDetail, WorkspaceServices,
} from './types';

export type CreateCheckBody = {
  text: string;
  request_id?: string;
  workflow_id?: string;
  scenario?: string;
};

export type FirewallApi = {
  listChecks(signal?: AbortSignal): Promise<FirewallCheckRow[]>;
  listCapabilities(signal?: AbortSignal): Promise<CapabilityCatalog>;
  createCheck(body: CreateCheckBody, signal?: AbortSignal): Promise<Inspection>;
  advisory(operationId: string, signal?: AbortSignal): Promise<Advisory>;
  runCapability(body: CapabilityRequest, signal?: AbortSignal): Promise<CapabilityResult>;
  workflow(workflowId: string, signal?: AbortSignal): Promise<WorkflowDetail>;
  verifyLedger(): Promise<LedgerVerify>;
};

export function createFirewallApi(services: WorkspaceServices): FirewallApi {
  return {
    async listChecks(signal) {
      const data = await services.call<{ checks?: FirewallCheckRow[] }>('firewall-checks', signal ? { signal } : undefined);
      return Array.isArray(data?.checks) ? data.checks : [];
    },
    listCapabilities(signal) {
      return services.call<CapabilityCatalog>('capabilities', signal ? { signal } : undefined);
    },
    createCheck(body, signal) {
      return services.post<Inspection>('firewall-checks', body, signal);
    },
    advisory(operationId, signal) {
      return services.post<Advisory>('firewall-advisory', { operation_id: operationId }, signal);
    },
    runCapability(body, signal) {
      return services.post<CapabilityResult>('capabilities', body, signal);
    },
    workflow(workflowId, signal) {
      return services.call<WorkflowDetail>(`workflows/${encodeURIComponent(workflowId)}`, signal ? { signal } : undefined);
    },
    verifyLedger() {
      return services.call<LedgerVerify>('ledger/verify');
    },
  };
}
