// T21 — the single entry every agent execution passes through.
//
// The gateway (T07) owns the deterministic evaluation. This module is the only
// authorised caller of `gateway.authorize()` for an agent run, and it adds the
// two properties the pipeline needed in production:
//
//   evaluate → gate → (approval) → signed receipt
//
// 1. A refusal is always a 403 with one decision contract. Nothing is written,
//    no provider is called and no receipt exists.
// 2. An acceptance is never returned without a signed receipt. If the receipt
//    cannot be signed or appended, the execution is refused (503) instead of
//    running unrecorded.
//
// Live execution stays off: the gateway mode comes from
// AIGAS_GOVERNANCE_GATEWAY (default SYNTHETIC_LAB), and a missing
// AIGAS_GOVERNANCE_POLICY makes every authorization fail closed with 403.
import { createHash } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { DECISION_CONTRACT } from './gateway.mjs';
import { parseKeyring, signEvent, verifyEventSignature } from '../ledger/signing.mjs';

export const RECEIPT_FORMAT = 'aigas-governance-receipt-v1';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clone = value => structuredClone(value);

// A deterministic UUID keeps a replayed decision's receipt addressable without
// storing a random id anywhere outside the journal.
function uuidFrom(seed) {
  const hex = digest(seed);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const receiptUnavailable = () => new KernelError(503, 'GOVERNANCE_RECEIPT_UNAVAILABLE',
  'لا يوجد مفتاح EVENT نشط لتوقيع إيصال الحوكمة؛ لم يُقبل التنفيذ ولم يُكتب أي أثر.');

function resolveSigner(source) {
  let registry;
  try {
    registry = source?.byId instanceof Map ? source : parseKeyring(source);
  } catch {
    throw receiptUnavailable();
  }
  const active = registry.keys.filter(key => key.role === 'EVENT' && key.status === 'ACTIVE' && key.privateKey);
  if (active.length !== 1) throw receiptUnavailable();
  return { registry, signer: { id: active[0].key_id, key: active[0].privateKey } };
}

// Append-only, hash-chained journal of accepted authorizations. It is signed
// with the Ledger EVENT key, so an operator can verify a receipt independently
// with the same code that verifies a Ledger event. Custody of the key remains a
// deployment decision: no key means no acceptance.
export function createReceiptJournal({ keyring = null, now = () => new Date().toISOString() } = {}) {
  const entries = [];
  // A function is resolved per append so a key rotation or a test double does
  // not freeze key material at import time.
  const material = typeof keyring === 'function' ? keyring : () => keyring;

  function verify(entry) {
    try {
      const { integrity_hash: integrityHash, ...body } = entry.event;
      if (typeof integrityHash !== 'string' || digest(body) !== integrityHash) return false;
      return verifyEventSignature(entry.event, entry.receipt, resolveSigner(material()).registry);
    } catch {
      return false;
    }
  }

  return Object.freeze({
    append(decision, { agentKey = null, operation = null } = {}) {
      const { registry, signer } = resolveSigner(material());
      const at = now();
      const previousHash = entries.at(-1)?.event.integrity_hash ?? null;
      const sequenceNo = String(entries.length + 1);
      const body = {
        format: RECEIPT_FORMAT, contract: DECISION_CONTRACT,
        event_id: uuidFrom(['governance-receipt', decision.tenantId, decision.requestId, sequenceNo]),
        tenant_id: decision.tenantId, sequence_no: sequenceNo, created_at: at, previous_hash: previousHash,
        request_id: decision.requestId, correlation_id: decision.correlationId,
        agent_key: agentKey, operation,
        outcome: decision.outcome, execution: decision.execution,
        policy_version: decision.policyVersion, mode: decision.mode,
        decision_digest: digest([DECISION_CONTRACT, decision.pins?.request ?? null, decision.outcome, decision.policyVersion, decision.mode]),
        pins: decision.pins,
      };
      const event = { ...body, integrity_hash: digest(body) };
      const receipt = signEvent(event, signer);
      const entry = Object.freeze({ event: Object.freeze(event), receipt: Object.freeze(receipt) });
      if (!verifyEventSignature(entry.event, entry.receipt, registry)) throw receiptUnavailable();
      entries.push(entry);
      return Object.freeze({ ...entry, verified: true });
    },
    entries: () => clone(entries),
    count: () => entries.length,
    verify,
  });
}

function rejection(decision) {
  const approvalRequired = decision.execution === 'APPROVAL_REQUIRED';
  const error = new KernelError(403, approvalRequired ? 'GOVERNANCE_APPROVAL_REQUIRED' : 'GOVERNANCE_DENIED',
    approvalRequired
      ? 'تتطلب البوابة موافقة بشرية قبل أي تنفيذ؛ لم يُنفذ ولم يُصدر إيصال.'
      : 'رفضت بوابة الحوكمة هذا التنفيذ؛ لم يُنفذ ولم يُصدر إيصال.');
  // One contract for every refusal: the same shape whether the gate blocked on
  // risk, input firewall, grant or a missing policy.
  error.contract = DECISION_CONTRACT;
  error.decision = decision;
  return error;
}

export function createAgentEntry({ gateway, receipts, policy = null, grant = null, model = null, risk = null } = {}) {
  if (!gateway || typeof gateway.authorize !== 'function') throw new Error('GOVERNANCE_GATEWAY_REQUIRED');
  if (!receipts || typeof receipts.append !== 'function') throw new Error('GOVERNANCE_RECEIPTS_REQUIRED');
  const resolve = value => typeof value === 'function' ? value() : value;

  async function authorize(request = {}) {
    const decision = gateway.authorize({
      requestId: request.requestId,
      correlationId: request.correlationId,
      tenantId: request.tenantId,
      actorUserId: request.actorUserId ?? request.identity?.userId ?? null,
      // Only server-owned policy reaches the gate. A caller cannot widen the
      // policy, grant or model by supplying its own.
      policy: resolve(policy),
      grant: resolve(grant),
      model: resolve(model),
      risk: request.risk ?? resolve(risk) ?? { likelihood: 1, impact: 1 },
      text: request.text ?? null,
    });
    if (decision.allowed !== true) throw rejection(decision);
    const receipt = receipts.append(decision, { agentKey: request.agentKey ?? null, operation: request.operation ?? null });
    return Object.freeze({ decision, receipt });
  }

  return Object.freeze({
    authorize,
    receipts,
    status: () => Object.freeze({
      contract: DECISION_CONTRACT,
      receipts: receipts.count?.() ?? null,
    }),
  });
}
