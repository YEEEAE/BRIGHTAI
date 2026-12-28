import { createHash } from 'node:crypto';

const origin = 'https://brightai.live';
export const fingerprint = value => createHash('sha256').update(value).digest('hex');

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
  const digest = fingerprint(JSON.stringify(rows.map(({ url, type, hash, idempotencyKey }) => [url, type, hash, idempotencyKey])));
  return { mode: 'DRY_RUN', externalSubmissionEnabled: false, digest, approval: approvedDigest === digest ? 'APPROVED' : 'AWAITING_OWNER_APPROVAL', rows };
}

export function retryDecision({ status, attempt = 0, retryAfterSeconds = 0 }) {
  if (![429, 500, 502, 503, 504].includes(status) || attempt >= 4) return { retry: false };
  return { retry: true, delaySeconds: Math.max(1, retryAfterSeconds, Math.min(3600, 30 * 2 ** attempt)) };
}

// No transport is bundled. A caller must independently authorize external
// submission and supply a transport. Dry runs never invoke it.
export async function submitApproved(plan, { enabled = false, approvalDigest, transport, urlsPerBatch = 100,
  record, minIntervalMs = 1000, wait = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  if (!enabled) return { status: 'DRY_RUN', submitted: 0 };
  if (!transport || !record || approvalDigest !== plan.digest || plan.approval !== 'APPROVED') throw new Error('APPROVAL_REQUIRED');
  if (!Number.isInteger(urlsPerBatch) || urlsPerBatch < 1 || urlsPerBatch > 10000) throw new Error('INVALID_BATCH_SIZE');
  if (!Number.isFinite(minIntervalMs) || minIntervalMs < 1000) throw new Error('INVALID_RATE_LIMIT');
  const rows = plan.rows.filter(r => r.reasons.length === 0);
  const results = [];
  for (let i = 0; i < rows.length; i += urlsPerBatch) {
    if (i) await wait(minIntervalMs);
    const batch = rows.slice(i, i + urlsPerBatch);
    const keys = batch.map(r => r.idempotencyKey);
    for (let attempt = 0; ; attempt++) {
      // Persist before transport. An interrupted request must be reconciled
      // before another run can safely send the same notification.
      await record({ event: 'ATTEMPT_STARTED', keys, attempt, timestamp: new Date().toISOString() });
      const response = await transport(batch.map(r => r.url));
      const accepted = [200, 202].includes(response.status);
      const retry = retryDecision({ status: response.status, attempt, retryAfterSeconds: response.retryAfterSeconds });
      const result = { keys, response, accepted, retry, attempt };
      await record({ event: 'ATTEMPT_RESULT', ...result, timestamp: new Date().toISOString() });
      results.push(result);
      if (accepted) break;
      if (!retry.retry) return { status: 'RECORDED', results };
      await wait(retry.delaySeconds * 1000);
    }
  }
  return { status: 'RECORDED', results };
}
