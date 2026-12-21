// R12.8.2-E.1 — Human Gate information-request workflow (E-HG-07 / C-04 / F-14).
//
// Pure state-machine predicates shared by the service layer and unit tests.
// The approval row itself is never mutated by an information request: the
// request lives in its own tenant-scoped table (aigas_trial_approval_info_requests)
// and only an authorized reviewer can open one. Only a human submits a response.

export const INFORMATION_REQUEST_STATES = Object.freeze(['OPEN', 'RESPONDED', 'CANCELLED']);

export function informationRequestAllowed({
  approvalState, expired, hasOpen, role, selfReview, canDecide,
} = {}) {
  if (approvalState !== 'PENDING') return false;
  if (expired === true) return false;
  if (hasOpen === true) return false;
  if (selfReview === true) return false;
  if (canDecide === false) return false;
  if (!['OWNER', 'ADMIN', 'REVIEWER'].includes(role)) return false;
  return true;
}

export function responseAllowed({ requestState, expired } = {}) {
  if (requestState !== 'OPEN') return false;
  if (expired === true) return false;
  return true;
}

export function informationRequestBlockCode({ approvalState, expired, hasOpen, selfReview, canDecide } = {}) {
  if (approvalState !== 'PENDING') return 'REQUEST_CLOSED';
  if (expired === true) return 'REQUEST_EXPIRED';
  if (hasOpen === true) return 'INFORMATION_REQUEST_EXISTS';
  if (selfReview === true) return 'SELF_REVIEW';
  if (canDecide === false) return 'FORBIDDEN';
  return null;
}

export function dueAtFrom(now, dueInHours) {
  if (!Number.isFinite(dueInHours)) return null;
  const hours = Math.min(Math.max(Math.trunc(dueInHours), 1), 72);
  return new Date(new Date(now).getTime() + hours * 60 * 60 * 1000);
}

export function informationRequestExpired(row, now = Date.now()) {
  if (!row?.due_at) return false;
  return new Date(row.due_at).getTime() <= new Date(now).getTime();
}

export function informationRequestView(row, now = Date.now()) {
  if (!row) return null;
  const expired = row.state === 'OPEN' && informationRequestExpired(row, now);
  return Object.freeze({
    id: row.id,
    approval_id: row.approval_id,
    state: row.state,
    effective_state: expired ? 'EXPIRED' : row.state,
    questions: Array.isArray(row.questions) ? row.questions : [],
    rationale: row.rationale,
    requested_by: row.requested_by ?? null,
    responded_by: row.responded_by ?? null,
    requested_at: row.requested_at ? new Date(row.requested_at).toISOString() : null,
    due_at: row.due_at ? new Date(row.due_at).toISOString() : null,
    responded_at: row.responded_at ? new Date(row.responded_at).toISOString() : null,
    ...(row.response ? { response: row.response } : {}),
    ...(Array.isArray(row.response_evidence) && row.response_evidence.length
      ? { response_evidence: row.response_evidence } : {}),
  });
}

export function informationRequestsManifest() {
  return Object.freeze({
    states: INFORMATION_REQUEST_STATES,
    maxQuestions: 5,
    maxQuestionLength: 300,
    maxResponseLength: 800,
    maxDueHours: 72,
    approvalStatusMutated: false,
  });
}
