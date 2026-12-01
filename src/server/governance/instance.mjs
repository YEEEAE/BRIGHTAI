// T21 — the deployment singleton for the governance entry.
//
// Two explicit operational switches, both off by default:
//   AIGAS_GOVERNANCE_GATEWAY=live   enables the live gateway (default SYNTHETIC_LAB)
//   AIGAS_GOVERNANCE_POLICY=<json>  publishes the server-owned policy document
//
// With no policy, `gateway.authorize()` throws 403 GATEWAY_POLICY_MISSING and
// every agent execution is refused before its first side effect. With no Ledger
// EVENT key, an accepted authorization cannot produce a signed receipt and is
// refused with 503 instead of running unrecorded.
import { KernelError } from '../kernel/core.mjs';
import { createGovernanceGateway, createMemoryStore, resolveMode } from './gateway.mjs';
import { createAgentEntry, createReceiptJournal } from './agent-entry.mjs';

export function policyFromEnv(env = process.env) {
  const raw = env.AIGAS_GOVERNANCE_POLICY;
  if (raw === undefined || raw === '') return null;
  try {
    return JSON.parse(raw);
  } catch {
    throw new KernelError(403, 'GATEWAY_POLICY_INVALID', 'سياسة الحوكمة المهيأة غير قابلة للقراءة؛ رُفض الطلب قبل أي أثر.');
  }
}

export function keyringFromEnv(env = process.env) {
  if (env.AIGAS_LEDGER_KEYRING) return env.AIGAS_LEDGER_KEYRING;
  const id = env.AIGAS_LEDGER_SIGNING_KEY_ID;
  const key = env.AIGAS_LEDGER_SIGNING_PRIVATE_KEY;
  if (typeof id === 'string' && id && typeof key === 'string' && key) {
    return { keys: [{ key_id: id, role: 'EVENT', status: 'ACTIVE', private_key: key }] };
  }
  return null;
}

// Lab uses an in-process store. A live deployment must provision the durable
// file store before flipping AIGAS_GOVERNANCE_GATEWAY; nothing here auto-creates
// it, so live execution cannot silently run on volatile state.
export const governanceGateway = createGovernanceGateway({ store: createMemoryStore() });

export const agentEntry = createAgentEntry({
  gateway: governanceGateway,
  receipts: createReceiptJournal({ keyring: keyringFromEnv }),
  policy: policyFromEnv,
});

export const governanceMode = resolveMode();
// Resolved lazily: an invalid AIGAS_GOVERNANCE_POLICY must refuse execution,
// not crash the process at import time.
export const governanceConfigured = () => policyFromEnv() !== null;
