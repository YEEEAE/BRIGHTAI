// Trial ledger append with the R12.7 server-owned event envelope.
//
// The row keeps the original business payload keys at the top level so every
// existing reader and UI stays compatible. The standardized envelope is stored
// under `payload.event`; it never contains provider text or secrets.

import { createHash, randomUUID } from 'node:crypto';
import { appendLedgerEntry } from '../../engines/governance/index.mjs';
import { buildEventEnvelope, canonicalJson } from '../workflow/contracts.mjs';

const ORIGIN_BY_PREFIX = Object.freeze({
  firewall: 'firewall',
  assessment: 'risk-engine',
  asset: 'risk-engine',
  approval: 'human-gate',
  ledger: 'ledger',
  secure_chat: 'secure-chat',
  inference: 'inference',
  kernel: 'kernel',
  trial: 'kernel',
  scenario: 'kernel',
});

export function originForEventType(eventType) {
  const prefix = String(eventType ?? '').split('.')[0];
  return ORIGIN_BY_PREFIX[prefix] ?? 'kernel';
}

export async function ledgerAppend(db, { tenantId, userId, now, eventType, payload, event = {} }) {
  const last = (await db.query(
    'SELECT sequence_no, hash FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no DESC LIMIT 1',
    [tenantId],
  )).rows[0];
  const businessPayload = payload && typeof payload === 'object' && !Array.isArray(payload) ? { ...payload } : {};
  // The envelope digest covers the business payload only, never the ledger
  // chain fields and never the envelope itself.
  const payloadDigest = createHash('sha256').update(canonicalJson(businessPayload), 'utf8').digest('hex');
  const createdAt = new Date(now).toISOString();
  const envelope = buildEventEnvelope({
    eventType,
    tenantId,
    actorRef: String(event.actorRef ?? userId),
    productOrigin: event.productOrigin ?? originForEventType(eventType),
    workflowId: event.workflowId ?? businessPayload.workflow_id ?? null,
    correlationId: event.correlationId ?? businessPayload.correlation_id ?? null,
    causationId: event.causationId ?? null,
    timestamp: createdAt,
    policyVersion: event.policyVersion ?? 'aigas-trial-v1',
    dataClass: event.dataClass ?? 'SYNTHETIC',
    idempotencyKey: event.idempotencyKey ?? null,
    payloadDigest,
    eventId: event.eventId ?? randomUUID(),
  });
  const fullPayload = { ...businessPayload, event: envelope };
  const entry = appendLedgerEntry({
    tenant_id: tenantId,
    sequence_no: (last?.sequence_no ?? 0) + 1,
    previous_hash: last?.hash ?? null,
    event_type: eventType,
    payload: fullPayload,
    created_at: createdAt,
    created_by: userId,
  });
  await db.query(
    `INSERT INTO public.aigas_trial_ledger(id,tenant_id,sequence_no,event_type,payload,previous_hash,hash,hash_profile,created_by,created_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [randomUUID(), tenantId, entry.sequence_no, entry.event_type, entry.payload, entry.previous_hash, entry.hash, entry.hash_profile, entry.created_by, entry.created_at],
  );
  return entry;
}
