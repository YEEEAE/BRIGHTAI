// R12.8.2-G-D04 — request lifecycle state.
//
// Holds the stale-response epoch, the active abort controller, the pending
// operation (stable idempotency key across review → send) and the last
// evidence. The controller owns rendering; this module owns ordering.
import type { ChatPhase, ChatResult } from '../types';

export type PendingOperation = {
  id: string;
  text: string;
  assessment: string;
  result?: ChatResult;
  finalAttempt?: boolean;
};

export type RequestFailure = {
  message: string;
  code?: string;
  status?: number;
  unauthorized?: boolean;
  aborted?: boolean;
};

export function createRequestState() {
  let sequence = 0;
  let controller: AbortController | undefined;
  let pending: PendingOperation | undefined;
  let lastEvidence: ChatResult | undefined;
  let activePhase: 'idle' | ChatPhase = 'idle';
  let failure: RequestFailure | undefined;

  return {
    get sequence() { return sequence; },
    bumpSequence() { sequence += 1; return sequence; },
    get controller() { return controller; },
    get pending() { return pending; },
    set pending(value: PendingOperation | undefined) { pending = value; },
    get lastEvidence() { return lastEvidence; },
    set lastEvidence(value: ChatResult | undefined) { lastEvidence = value; },
    get phase() { return activePhase; },
    get failure() { return failure; },
    set failure(value: RequestFailure | undefined) { failure = value; },
    busy: () => Boolean(controller),
    begin(phase: ChatPhase, operation: PendingOperation): { controller: AbortController; epoch: number } {
      const next = new AbortController();
      controller = next;
      pending = operation;
      activePhase = phase;
      failure = undefined;
      return { controller: next, epoch: sequence };
    },
    settle(active: AbortController | undefined): void {
      if (controller !== active) return;
      controller = undefined;
      activePhase = 'idle';
    },
    abortWaiting(): void {
      controller?.abort();
    },
    reset(): void {
      sequence += 1;
      controller?.abort();
      controller = undefined;
      pending = undefined;
      lastEvidence = undefined;
      activePhase = 'idle';
      failure = undefined;
    },
  };
}
