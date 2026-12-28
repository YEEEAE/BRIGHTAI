import { createHash } from 'node:crypto';
import { appendJournal, readJournal, withJournalLock } from '../../../scripts/lib/indexnow-journal.mjs';

const origin = 'https://brightai.live';
export const fingerprint = value => createHash('sha256').update(value).digest('hex');
const planDigest = rows => fingerprint(JSON.stringify(rows.map(({ url, type, hash, idempotencyKey, reasons }) =>
  [url, type, hash, idempotencyKey, reasons])));

export function normalizePublicUrl(value) {
  try {
    const u = new URL(value);
    if (u.origin !== origin || u.username || u.password || u.search || u.hash
      || /^\/(?:app|api|auth|private|admin|account|login|sign-in|sign-up|healthz|readyz)(?:\/|$)/i.test(u.pathname)
      || /%(?:2f|5c|2e)/i.test(u.pathname)) return null;
    return u.href;
  } catch { return null; }
}

// Snapshots contain only audited public URLs and semantic content hashes.
// Removal notifications require a previously public URL and a verified 404/410
// or permanent redirect. A local deletion alone never authorizes notification.
export function planNotifications({ previous = [], current = [], live = [], receipts = [], historyVerified = false, ownership, approvedDigest }) {
  const old = new Map(previous.filter(r => r.public === true).map(r => [normalizePublicUrl(r.url), r]));
  const now = new Map(current.filter(r => r.public === true).map(r => [normalizePublicUrl(r.url), r]));
  const observed = new Map(live.map(r => [normalizePublicUrl(r.url), r]));
  const sent = new Set(receipts.filter(r => r.accepted === true).map(r => r.idempotencyKey));
  const pending = new Set(receipts.filter(r => r.pending === true).map(r => r.idempotencyKey));
  const rows = [];
  for (const url of [...new Set([...old.keys(), ...now.keys()])].filter(Boolean).sort()) {
    const before = old.get(url), after = now.get(url), deployed = observed.get(url);
    if (after && before?.hash === after.hash) continue;
    const redirected = !after && [301, 308].includes(deployed?.status);
    const type = after ? (before ? 'UPDATED' : 'NEW') : redirected ? 'REDIRECTED' : 'REMOVED';
    const hash = after?.hash ?? fingerprint(JSON.stringify([url, deployed?.status, deployed?.location ?? '']));
    const validLive = after
      ? /^[a-f0-9]{64}$/.test(hash ?? '') && deployed?.status === 200 && deployed.canonical === url && deployed.hash === hash && deployed.indexable === true
      : deployed?.verifiedPublicRemoval === true && ([404, 410].includes(deployed.status)
        || (redirected && now.has(normalizePublicUrl(deployed.location))));
    const idempotencyKey = fingerprint(JSON.stringify([url, type, hash]));
    const reasons = [];
    if (!validLive) reasons.push('DEPLOYMENT_NOT_VERIFIED');
    if (!ownership?.verified || ownership.host !== 'brightai.live' || !ownership.scope?.startsWith('/')
      || !ownership.scope.endsWith('/') || !new URL(url).pathname.startsWith(ownership.scope)) reasons.push('OWNERSHIP_NOT_VERIFIED');
    if (!historyVerified) reasons.push('SUBMISSION_HISTORY_UNVERIFIED');
    if (sent.has(idempotencyKey)) reasons.push('ALREADY_ACCEPTED');
    if (pending.has(idempotencyKey)) reasons.push('PREVIOUS_ATTEMPT_UNRESOLVED');
    rows.push({ url, type, hash, idempotencyKey, reasons });
  }
  const digest = planDigest(rows);
  return { mode: 'DRY_RUN', externalSubmissionEnabled: false, digest, approval: approvedDigest === digest ? 'APPROVED' : 'AWAITING_OWNER_APPROVAL', rows };
}

export function retryDecision({ status, attempt = 0, retryAfterSeconds = 0 }) {
  if (![429, 500, 502, 503, 504].includes(status) || attempt >= 4) return { retry: false };
  return { retry: true, delaySeconds: Math.max(1, retryAfterSeconds, Math.min(3600, 30 * 2 ** attempt)) };
}

export function responseState(status) {
  return ({
    200: 'HTTP_200_ACCEPTED', 202: 'HTTP_202_KEY_VALIDATION_PENDING',
    400: 'HTTP_400_INVALID_REQUEST', 403: 'HTTP_403_KEY_VERIFICATION_FAILED',
    422: 'HTTP_422_SCOPE_MISMATCH', 429: 'HTTP_429_RATE_LIMITED',
  })[status] ?? (Number.isInteger(status) && status >= 500 && status <= 599
    ? 'TEMPORARY_SERVER_ERROR' : 'UNKNOWN_TRANSPORT_RESULT');
}

// No transport is bundled. A caller must independently authorize external
// submission and supply a transport. Dry runs never invoke it.
export async function submitApproved(plan, { enabled = false, approvalDigest, transport, urlsPerBatch = 100,
  journalFile, minIntervalMs = 1000, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  if (!enabled) return { status: 'DRY_RUN', submitted: 0 };
  if (!transport || approvalDigest !== plan.digest || plan.approval !== 'APPROVED') throw new Error('APPROVAL_REQUIRED');
  if (typeof journalFile !== 'string' || !journalFile) throw new Error('JOURNAL_REQUIRED');
  const rowsSnapshot = structuredClone(plan.rows);
  if (planDigest(rowsSnapshot) !== approvalDigest) throw new Error('PLAN_INTEGRITY');
  if (!Number.isInteger(urlsPerBatch) || urlsPerBatch < 1 || urlsPerBatch > 10000) throw new Error('INVALID_BATCH_SIZE');
  if (!Number.isFinite(minIntervalMs) || minIntervalMs < 1000) throw new Error('INVALID_RATE_LIMIT');
  return withJournalLock(journalFile, async () => {
    const rows = rowsSnapshot.filter(r => r.reasons.length === 0);
    const receipts = new Map(readJournal(journalFile).map(r => [r.idempotencyKey, r]));
    if (rows.some(r => receipts.get(r.idempotencyKey)?.accepted || receipts.get(r.idempotencyKey)?.pending)) {
      throw new Error('JOURNAL_RECONCILIATION_REQUIRED');
    }
    const results = [];
    for (let i = 0; i < rows.length; i += urlsPerBatch) {
      if (i) await wait(minIntervalMs);
      const batch = rows.slice(i, i + urlsPerBatch);
      const keys = batch.map(r => r.idempotencyKey);
      for (let attempt = 0; ; attempt++) {
        // Persist before transport. An interrupted request must be reconciled
        // before another run can safely send the same notification.
        appendJournal(journalFile, { event: 'ATTEMPT_STARTED', keys, attempt, timestamp: new Date().toISOString() });
        const response = await transport(batch.map(r => r.url));
        const state = responseState(response.status);
        const accepted = state === 'HTTP_200_ACCEPTED';
        const pending = state === 'HTTP_202_KEY_VALIDATION_PENDING' || state === 'UNKNOWN_TRANSPORT_RESULT';
        const retry = retryDecision({ status: response.status, attempt, retryAfterSeconds: response.retryAfterSeconds });
        const result = { keys, response, state, accepted, pending, retry, attempt };
        appendJournal(journalFile, { event: 'ATTEMPT_RESULT', ...result, timestamp: new Date().toISOString() });
        results.push(result);
        if (accepted || pending) break;
        if (!retry.retry) return { status: 'RECORDED', results };
        await wait(retry.delaySeconds * 1000);
      }
    }
    return { status: 'RECORDED', results };
  });
}
