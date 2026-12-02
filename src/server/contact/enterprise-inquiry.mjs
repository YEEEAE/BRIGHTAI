import { createHash } from 'node:crypto';
import { hasTrustedApiOrigin } from '../api/origin.mjs';
import { readJsonObject, validateBody } from '../api/json.mjs';

import { enterpriseInquirySchema } from '../api/request-schemas.mjs';

// The only approved commercial-inquiry channel is a named test inbox. A relay
// URL without an explicit TEST_INBOX approval is not treated as a channel, so a
// public page never claims delivery to a destination nobody approved.
function channelConfig() {
  const kind = process.env.BRIGHTAI_INQUIRY_CHANNEL_KIND;
  const approvalRef = (process.env.BRIGHTAI_INQUIRY_CHANNEL_APPROVAL ?? '').trim();
  const token = process.env.BRIGHTAI_INQUIRY_RELAY_TOKEN;
  if (kind !== 'TEST_INBOX' || approvalRef.length < 2 || !token) return null;
  try {
    const url = new URL(process.env.BRIGHTAI_INQUIRY_RELAY_URL);
    // HTTPS is required everywhere. A loopback HTTP relay is accepted only in a
    // non-production process so the authorized test inbox can be exercised
    // locally; it can never be selected by a production deployment.
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    const secure = url.protocol === 'https:' || (loopback && process.env.NODE_ENV !== 'production');
    if (secure && !url.username && !url.password && !url.search && !url.hash) {
      return { url, token, kind, approvalRef };
    }
  } catch {
    // The static contact channels remain available without relay configuration.
  }
  return null;
}

const json = (body, status = 200, extra = {}) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', ...extra },
});

// Bounded, process-local abuse controls. They are a first line of defence, not a
// durable quota: a restart clears them and multiple instances do not share them.
// The relay still applies its own limits and idempotency.
const BURST = { limit: 5, windowMs: 10 * 60 * 1000 };
const DAILY = { limit: 20, windowMs: 24 * 60 * 60 * 1000 };
const attempts = new Map();
const receipts = new Map();
const RECEIPT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_TRACKED = 2000;

export function __resetInquiryState() {
  attempts.clear();
  receipts.clear();
}

function clientKey(request) {
  // Prefer platform-set headers. They are best-effort identity only; the relay
  // remains the durable enforcement point.
  const cf = request.headers.get('cf-connecting-ip');
  const real = request.headers.get('x-real-ip');
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const value = cf || real || forwarded || 'unknown';
  return value.slice(0, 64);
}

function prune(map, now, ttl) {
  for (const [key, value] of map) {
    const at = Array.isArray(value) ? Math.max(...value) : value.at;
    if (now - at > ttl) map.delete(key);
  }
  if (map.size > MAX_TRACKED) {
    const overflow = map.size - MAX_TRACKED;
    let removed = 0;
    for (const key of map.keys()) {
      if (removed >= overflow) break;
      map.delete(key);
      removed += 1;
    }
  }
}

function rateLimit(key) {
  const now = Date.now();
  const hits = (attempts.get(key) ?? []).filter(at => now - at < DAILY.windowMs);
  const burst = hits.filter(at => now - at < BURST.windowMs);
  if (burst.length >= BURST.limit || hits.length >= DAILY.limit) {
    const windowHits = burst.length >= BURST.limit ? burst : hits;
    const windowMs = burst.length >= BURST.limit ? BURST.windowMs : DAILY.windowMs;
    const retryAfter = Math.max(1, Math.ceil((Math.min(...windowHits) + windowMs - now) / 1000));
    return { limited: true, retryAfter };
  }
  hits.push(now);
  attempts.set(key, hits);
  prune(attempts, now, DAILY.windowMs);
  return { limited: false, retryAfter: 0 };
}

// Only a hash of the reply address and message is kept in memory, so idempotency
// does not retain customer content after the request is answered.
const fingerprint = inquiry => createHash('sha256').update(`${inquiry.email}\u0000${inquiry.message}`).digest('hex');

export function inquiryAvailability() {
  const config = channelConfig();
  return json({
    available: Boolean(config),
    channel: config ? 'TEST_INBOX' : null,
    approvalReferencePresent: Boolean(config?.approvalRef),
  });
}

export async function submitInquiry(request) {
  if (!hasTrustedApiOrigin(request)) return json({}, 403);
  const config = channelConfig();
  if (!config) return json({}, 503);

  const limit = rateLimit(clientKey(request));
  if (limit.limited) return json({ error: 'RATE_LIMITED' }, 429, { 'Retry-After': String(limit.retryAfter) });

  let inquiry;
  try {
    // strictObject rejects every field that is not needed to answer the inquiry.
    inquiry = validateBody(enterpriseInquirySchema, await readJsonObject(request, 9_000));
  } catch (error) {
    return json({}, error.status ?? 400);
  }

  // Honeypot: a hidden field a human cannot see. A filled value is a bot, and
  // the request is refused before it reaches the approved relay, so spam never
  // gains a receipt or consumes the human quota. The field is not forwarded.
  if (typeof inquiry.website === 'string' && inquiry.website.trim().length > 0) {
    return json({ error: 'INVALID_INQUIRY' }, 400);
  }
  const { website: _honeypot, ...storedInquiry } = inquiry;
  inquiry = storedInquiry;

  const now = Date.now();
  prune(receipts, now, RECEIPT_TTL_MS);
  const prior = receipts.get(inquiry.submissionId);
  if (prior) {
    if (prior.fingerprint !== fingerprint(inquiry)) {
      return json({ error: 'IDEMPOTENCY_CONFLICT' }, 409);
    }
    return json({ ...prior.receipt, idempotent: true }, 201);
  }

  try {
    const relay = await fetch(config.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.token}`,
        'Idempotency-Key': inquiry.submissionId,
      },
      body: JSON.stringify(inquiry),
      signal: AbortSignal.timeout(8_000),
      redirect: 'error',
    });
    if ([409, 429].includes(relay.status)) {
      await relay.body?.cancel();
      return json({ error: relay.status === 429 ? 'RATE_LIMITED' : 'IDEMPOTENCY_CONFLICT' }, relay.status);
    }
    if (relay.status === 400) {
      await relay.body?.cancel();
      return json({ error: 'INVALID_INQUIRY' }, 400);
    }
    if (![200, 201].includes(relay.status)) {
      await relay.body?.cancel();
      return json({}, 503);
    }
    const body = await readJsonObject(relay, 1024);
    const receiptId = typeof body.receiptId === 'string' ? body.receiptId.trim() : '';
    if (body.status !== 'received' || body.submissionId !== inquiry.submissionId || receiptId.length < 3 || receiptId.length > 120) {
      return json({}, 503);
    }
    const receivedAt = typeof body.receivedAt === 'string' && Number.isFinite(Date.parse(body.receivedAt))
      ? new Date(body.receivedAt).toISOString()
      : new Date().toISOString();
    const receipt = {
      status: 'received',
      submissionId: inquiry.submissionId,
      receiptId,
      channel: 'TEST_INBOX',
      receivedAt,
    };
    receipts.set(inquiry.submissionId, { fingerprint: fingerprint(inquiry), at: now, receipt });
    prune(receipts, now, RECEIPT_TTL_MS);
    return json(receipt, 201);
  } catch {
    return json({}, 503);
  }
}
