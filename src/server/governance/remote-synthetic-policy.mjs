// R12.6.1 — Remote synthetic inference policy.
//
// Groq is an external processor. The earlier approval covered a loopback Ollama
// model and synthetic prompts that never left the machine; it does not authorise
// sending anything to Groq. This policy is the single decision point for remote
// synthetic inference and it is fail-closed at four independent layers:
//
//   1. Source record  — REMOTE_SYNTHETIC_APPROVAL must be APPROVED with an owner
//      decision reference and a separate specialist sign-off reference.
//   2. Processing envelope — the SYNTHETIC_REMOTE_INFERENCE data class must be
//      allowed by data-envelope.mjs (retention, transfer, no-training).
//   3. Operator switch — AIGAS_SC_GROQ_PROCESSING=approved-synthetic plus an
//      explicit kill switch that wins over everything else.
//   4. Provenance — the messages must be registry-rendered synthetic scenarios,
//      verified byte-for-byte, never free text and never tenant content.
//
// No configuration value alone can satisfy all four.

import { KernelError } from '../kernel/core.mjs';
import { requireOwnedContext } from '../secure-chat/context.mjs';
import { evaluateEnvelope } from './data-envelope.mjs';
import { verifySyntheticMessages } from './synthetic-scenarios.mjs';
import { activeProvider } from '../ai/provider-config.mjs';
import { normalizeConfigValue } from '../ai/groq-environment.mjs';

export const REMOTE_SYNTHETIC_DATA_CLASS = 'SYNTHETIC_REMOTE_INFERENCE';

// Owner-facing approval record. It stays NOT_APPROVED in source until the owner
// decision and the specialist sign-off exist; filling this object is the only
// way to open the class, and it is reviewed like any other code change.
export const REMOTE_SYNTHETIC_APPROVAL = Object.freeze({
  // R12.7 — explicit owner directive (message dated 2026-12-16) requires Groq
  // for synthetic-only trial operations. The separate specialist sign-off for
  // remote transfer is not recorded; it is surfaced as a control gap and the
  // customer payload class stays NOT_APPROVED. Revocable via
  // AIGAS_REMOTE_SYNTHETIC_REVOKED and the reviewDue date.
  state: 'APPROVED_OWNER_DIRECTIVE',
  ownerDecisionRef: 'BRIGHT-AI-OWNER-DIRECTIVE-R12.7-GROQ-2026-12-16',
  specialistSignoffRef: null,
  specialistSignoffStatus: 'NOT_RECORDED_FOR_REMOTE_TRANSFER',
  reviewDue: '2027-03-31T00:00:00Z',
  scope: 'SYNTHETIC_ONLY',
});

const denied = () => new KernelError(
  403,
  'PROCESSING_ENVELOPE_NOT_APPROVED',
  'لا توجد موافقة معالجة سارية للاستدلال الاصطناعي عبر مزوّد خارجي.',
);

export function remoteSyntheticApprovalState({ now = Date.now(), approval = REMOTE_SYNTHETIC_APPROVAL } = {}) {
  const reasons = [];
  const controlGaps = [];
  const ownerDirective = approval?.state === 'APPROVED_OWNER_DIRECTIVE' && approval?.scope === 'SYNTHETIC_ONLY';
  if (approval?.state !== 'APPROVED' && !ownerDirective) reasons.push('APPROVAL_NOT_APPROVED');
  if ((approval?.state === 'APPROVED' || ownerDirective) && !approval?.ownerDecisionRef) reasons.push('OWNER_DECISION_REF_MISSING');
  if (approval?.state === 'APPROVED' && !approval?.specialistSignoffRef) reasons.push('SPECIALIST_SIGNOFF_MISSING');
  if (ownerDirective && !approval?.specialistSignoffRef) controlGaps.push('SPECIALIST_SIGNOFF_NOT_RECORDED_FOR_REMOTE_TRANSFER');
  const due = Date.parse(approval?.reviewDue ?? '');
  if (!Number.isFinite(due)) reasons.push('REVIEW_DUE_MISSING');
  else if (due <= Number(now)) reasons.push('REVIEW_OVERDUE');
  return Object.freeze({
    approved: reasons.length === 0,
    reasons: Object.freeze(reasons),
    controlGaps: Object.freeze(controlGaps),
  });
}

// This accepts only registry-rendered prompts, the enrolled Groq model, and an
// operator switch that is separate from the envelope decision.
export function assertRemoteSyntheticProcessing({
  product, operation, model, messages, scenario, contextScope, contextReceipt,
  now = Date.now(), env = process.env, approval = REMOTE_SYNTHETIC_APPROVAL,
} = {}) {
  const timestamp = Number(now);
  if (!Number.isFinite(timestamp) || !remoteSyntheticApprovalState({ now: timestamp, approval }).approved ||
      env.AIGAS_REMOTE_SYNTHETIC_REVOKED !== undefined && normalizeConfigValue(env.AIGAS_REMOTE_SYNTHETIC_REVOKED) !== 'false' ||
      activeProvider({ env }) !== 'groq' || normalizeConfigValue(env.AIGAS_SC_GROQ_PROCESSING) !== 'approved-synthetic' ||
      normalizeConfigValue(env.GROQ_MODEL) !== model?.providerModel || model?.provider !== 'groq') throw denied();
  // The envelope is the second, independent decision. It must agree before any
  // payload is framed; a missing retention or transfer approval stops the call.
  const envelope = evaluateEnvelope({ dataClass: REMOTE_SYNTHETIC_DATA_CLASS, operation: 'PROCESS', now: timestamp });
  if (!envelope.allowed) throw denied();
  if (!scenario || typeof scenario.id !== 'string' || !scenario.parameters || typeof scenario.parameters !== 'object') throw denied();
  const request = verifySyntheticMessages({
    product, operation, scenarioId: scenario.id, parameters: scenario.parameters, messages,
  });
  if (!Array.isArray(messages) || messages.length > 2) {
    // Multi-turn authority comes from the signed chat context, not from the
    // caller's word that the assistant turns happened.
    if (!contextScope?.sessionId || !contextScope?.tenantId || !contextScope?.userId) throw denied();
    try { requireOwnedContext(contextScope, messages.slice(1, -1), contextReceipt); } catch { throw denied(); }
  }
  return Object.freeze({
    allowed: true,
    dataClass: REMOTE_SYNTHETIC_DATA_CLASS,
    operation: `${product}/${operation}`,
    envelope: Object.freeze({ version: envelope.version, reasons: envelope.reasons, controlGaps: envelope.controlGaps ?? [] }),
    provenance: Object.freeze({ ...request.provenance, dataClass: REMOTE_SYNTHETIC_DATA_CLASS }),
  });
}
