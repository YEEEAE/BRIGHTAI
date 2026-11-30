// P21 — durable internal outbox dispatch and restart recovery.
//
// The outbox row is written in the same transaction as the run/step evidence, so
// a committed action always has one durable event. Dispatch is a separate,
// leased step: a worker claims rows, sends outside the transaction, then settles
// the row. A crash between commit and dispatch leaves a PENDING row that the
// next worker claims; a crash between send and settle leaves a lease that
// expires and the same event_id is delivered again. The destination contract is
// therefore idempotent on event_id, and a paid/provider event is never
// redelivered as a substitute for a second provider call.

import { randomUUID } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { validateAgentEvent } from '../kernel/events.mjs';
import {
  OUTBOX_CONTRACT_VERSION, OUTBOX_LIMITS, eventRetrySafe, outboxEventSpec, isUuid,
} from './contracts.mjs';

const workerPattern = /^[A-Za-z0-9_.:-]{1,64}$/;

export const outboxWorkerId = () => 'outbox-' + randomUUID().replaceAll('-', '').slice(0, 24);

export function createOutboxDispatcher({
  store, dispatch = null, workerId = outboxWorkerId(), now = () => new Date(),
  leaseMs = OUTBOX_LIMITS.leaseMs,
} = {}) {
  if (!workerPattern.test(workerId)) throw new KernelError(500, 'OUTBOX_WORKER_INVALID', 'معرّف عامل الإرسال غير صالح.');

  const settle = (tenantId, event, status, attempts) => store.transact(tx => tx.settleOutbox(tenantId, event.event_id, {
    workerId, status, attempts,
    nextAttemptAt: new Date(now().getTime() + backoff(attempts)),
  }));

  return {
    workerId,
    // Dispatch one bounded batch. Returns counts and the events that remain
    // blocked because their contract forbids a retry (provider/paid effects).
    async dispatch(tenantId, { limit = OUTBOX_LIMITS.batch, dueNow = false, runId = null, maxBacklog = OUTBOX_LIMITS.maxBacklog } = {}) {
      if (!isUuid(tenantId)) throw new KernelError(400, 'INVALID_WORKSPACE', 'حدد مؤسسة صالحة.');
      const claimed = await store.transact(tx => tx.claimOutbox(tenantId, { workerId, limit, leaseMs, dueNow, runId }));
      const result = { claimed: claimed.length, dispatched: 0, failed: 0, dead: 0, uncertain: 0, remaining: 0, backpressure: false };
      for (const event of claimed) {
        const spec = outboxEventSpec(event.event_type);
        const attempts = (event.attempts ?? 0) + 1;
        // An unknown/old version is a contract failure, never a blind send.
        let contractOk = Boolean(spec) && event.schema_version === spec.version;
        if (contractOk) {
          try {
            validateAgentEvent({ ...event, contract_version: OUTBOX_CONTRACT_VERSION });
          } catch {
            contractOk = false;
          }
        }
        if (!contractOk) {
          await settle(tenantId, event, attempts >= OUTBOX_LIMITS.maxAttempts ? 'DEAD' : 'FAILED', attempts);
          if (attempts >= OUTBOX_LIMITS.maxAttempts) result.dead += 1; else result.failed += 1;
          continue;
        }
        // Provider events are not retry-safe. A redelivery must not look like a
        // second provider call; the attempt stays uncertain for reconciliation.
        if (!eventRetrySafe(event.event_type) && (event.attempts ?? 0) > 0) {
          await settle(tenantId, event, 'DEAD', attempts);
          result.uncertain += 1;
          continue;
        }
        if (typeof dispatch !== 'function') {
          await settle(tenantId, event, 'FAILED', attempts);
          result.failed += 1;
          continue;
        }
        let outcome = 'FAILED';
        try {
          const settled = await dispatch(Object.freeze({
            ...event, contract_version: OUTBOX_CONTRACT_VERSION, worker_id: workerId,
            delivery_attempt: attempts,
          }));
          // A sink may report a replay; both are one successful delivery of the
          // same event_id and never a second side effect.
          if (settled === false || settled?.dispatched === false || settled?.rejected === true) {
            throw new KernelError(503, 'OUTBOX_DESTINATION_REJECTED', 'رفض المستقبل الحدث؛ لم يُؤكد الإرسال.');
          }
          outcome = 'DISPATCHED';
        } catch {
          outcome = 'FAILED';
        }
        const status = outcome === 'DISPATCHED' ? 'DISPATCHED'
          : attempts >= OUTBOX_LIMITS.maxAttempts ? 'DEAD' : 'FAILED';
        await settle(tenantId, event, status, attempts);
        if (status === 'DISPATCHED') result.dispatched += 1;
        else if (status === 'DEAD') result.dead += 1;
        else result.failed += 1;
      }
      // Backlog is read after settling this bounded batch. A worker that is
      // keeping up reports backpressure=false; one that is not returns true so
      // producers stop adding work rather than growing an undrainable queue.
      const backlog = await store.transact(tx => tx.countOutbox(tenantId, ['PENDING', 'FAILED'], runId));
      result.remaining = backlog;
      result.backpressure = backlog >= Math.max(1, Number(maxBacklog) || OUTBOX_LIMITS.maxBacklog);
      return Object.freeze(result);
    },

    // Restart recovery: release expired dispatch leases, expire stale runs, and
    // mark abandoned provider starts UNCERTAIN without issuing any provider call.
    async recover(tenantId) {
      if (!isUuid(tenantId)) throw new KernelError(400, 'INVALID_WORKSPACE', 'حدد مؤسسة صالحة.');
      const leases = await store.transact(tx => tx.recoverOutboxLeases(tenantId));
      const runs = await store.transact(tx => tx.recoverExpiredRuns(tenantId));
      const stale = await store.transact(tx => tx.listStaleProviderAttempts(tenantId));
      let uncertain = 0;
      for (const attempt of stale) {
        const updated = await store.transact(tx => tx.updateProviderAttempt(tenantId, attempt.id, { status: 'UNCERTAIN' }, 'STARTED'));
        if (updated) uncertain += 1;
      }
      return Object.freeze({ leases_recovered: leases, runs_expired: runs, provider_uncertain: uncertain });
    },
  };
}

function backoff(attempts) {
  return Math.min(OUTBOX_LIMITS.baseBackoffMs * Math.max(attempts, 1), OUTBOX_LIMITS.maxBackoffMs);
}
