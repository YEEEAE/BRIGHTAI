// T21 — governed runtime facade.
//
// `runtime.mjs` remains the bounded state machine. This facade is the only
// object the product hands to agent callers: every method that can start,
// continue or restart an execution asks the single governance entry first.
// Reads and cancellation stay on their existing Kernel authorization path and
// never mint a governance receipt.
import { KernelError } from '../kernel/core.mjs';

export const GOVERNED_METHODS = Object.freeze([
  'start', 'step', 'resume', 'retry', 'beginProviderAttempt', 'providerEvidence', 'settleProviderAttempt',
  'authorizeStandaloneProvider',
]);
export const PASSTHROUGH_METHODS = Object.freeze([
  'get', 'cancel', 'recover', 'dispatchOutbox',
  'remember', 'recall', 'searchMemory', 'exportMemory', 'forget', 'revokeMemory', 'expireMemory',
]);

export function createGovernedRuntime({ runtime, entry } = {}) {
  if (!runtime || typeof runtime.start !== 'function') throw new Error('AGENT_RUNTIME_REQUIRED');
  if (!entry || typeof entry.authorize !== 'function') throw new Error('GOVERNANCE_ENTRY_REQUIRED');

  const correlationOf = runId => runId ?? undefined;

  const gate = ({ identity, tenantId, runId = null, body = null, agentKey = null, operation, text = null }) =>
    entry.authorize({
      identity, tenantId, agentKey, operation, text,
      // Every guarded body carries a uuidv4 correlation id; a lifecycle call
      // without one still gets a deterministic request identity.
      requestId: body?.correlationId ?? correlationOf(runId),
      correlationId: body?.correlationId ?? correlationOf(runId),
    });

  const guarded = {
    async authorizeStandaloneProvider(identity, tenantId, body) {
      return gate({ identity, tenantId, body, agentKey: 'secure-chat-agent', operation: 'agent.provider.standalone' });
    },
    async start(identity, tenantId, body) {
      await gate({ identity, tenantId, body, agentKey: body?.agentKey ?? null,
        operation: 'agent.run.start', text: body?.objective ?? null });
      return runtime.start(identity, tenantId, body);
    },
    async step(identity, tenantId, runId, body) {
      await gate({ identity, tenantId, runId, body, operation: 'agent.step.' + (body?.kind ?? 'UNKNOWN'),
        text: body?.note ?? null });
      return runtime.step(identity, tenantId, runId, body);
    },
    async resume(identity, tenantId, runId, body) {
      await gate({ identity, tenantId, runId, body, operation: 'agent.resume' });
      return runtime.resume(identity, tenantId, runId, body);
    },
    async retry(identity, tenantId, runId, body) {
      await gate({ identity, tenantId, runId, body, operation: 'agent.outbox.retry' });
      return runtime.retry(identity, tenantId, runId, body);
    },
    async beginProviderAttempt(identity, tenantId, runId, body) {
      await gate({ identity, tenantId, runId, body, operation: 'agent.provider.started' });
      return runtime.beginProviderAttempt(identity, tenantId, runId, body);
    },
    async providerEvidence(identity, tenantId, runId, body) {
      await gate({ identity, tenantId, runId, body, operation: 'agent.provider.' + (body?.phase ?? 'unknown') });
      return runtime.providerEvidence(identity, tenantId, runId, body);
    },
    async settleProviderAttempt(identity, tenantId, runId, body) {
      await gate({ identity, tenantId, runId, body, operation: 'agent.provider.settled' });
      return runtime.settleProviderAttempt(identity, tenantId, runId, body);
    },
  };

  const passthrough = {};
  for (const name of PASSTHROUGH_METHODS) {
    if (typeof runtime[name] === 'function') passthrough[name] = runtime[name].bind(runtime);
  }

  return Object.freeze({
    ...runtime, ...passthrough, ...guarded,
    store: runtime.store, executor: runtime.executor, schemas: runtime.schemas,
  });
}
