// Trial abuse guard. The in-memory limiter is used by tests and as a fallback;
// the HTTP routes use the database-backed bucket so a second process cannot
// reset the count. Limits are per action, per key (IP hash and email hash).
export const RATE_LIMITS = Object.freeze({
  signup: Object.freeze({ limit: 5, windowSeconds: 60 * 60 }),
  code: Object.freeze({ limit: 3, windowSeconds: 10 * 60 }),
  verify: Object.freeze({ limit: 10, windowSeconds: 10 * 60 }),
  workspace_write: Object.freeze({ limit: 120, windowSeconds: 60 }),
});

export function createMemoryRateLimiter({ now = Date.now, limits = RATE_LIMITS } = {}) {
  const buckets = new Map();
  function consume(action, key, cost = 1) {
    const limit = limits[action];
    if (!limit) throw new Error(`Unknown rate limit action: ${action}`);
    const at = now();
    const id = `${action}:${key}`;
    const current = buckets.get(id);
    if (!current || current.resetAt <= at) {
      buckets.set(id, { count: cost, resetAt: at + limit.windowSeconds * 1000 });
      return Object.freeze({ allowed: cost <= limit.limit, remaining: Math.max(0, limit.limit - cost), retryAfterSeconds: 0 });
    }
    if (current.count + cost > limit.limit) {
      return Object.freeze({ allowed: false, remaining: 0, retryAfterSeconds: Math.ceil((current.resetAt - at) / 1000) });
    }
    current.count += cost;
    return Object.freeze({ allowed: true, remaining: limit.limit - current.count, retryAfterSeconds: 0 });
  }
  function reset() { buckets.clear(); }
  return Object.freeze({ consume, reset });
}

// Database bucket. The SQL function is atomic per bucket and window.
export async function consumeDatabaseRateLimit(db, action, key, limits = RATE_LIMITS) {
  const limit = limits[action];
  if (!limit) throw new Error(`Unknown rate limit action: ${action}`);
  const { rows: [row] } = await db.query(
    'SELECT allowed, remaining, retry_after FROM public.aigas_trial_rate_limit($1,$2,$3)',
    [`${action}:${key}`, limit.limit, limit.windowSeconds],
  );
  return Object.freeze({
    allowed: row?.allowed === true,
    remaining: Number(row?.remaining ?? 0),
    retryAfterSeconds: Number(row?.retry_after ?? 0),
  });
}
