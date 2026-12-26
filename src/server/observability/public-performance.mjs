// Only registry-owned public paths enter logs. Never record query strings,
// cookies, IP addresses, user agents or request bodies.
export function publicPerformanceEvent({ path, status, durationMs, requestId, rayId }) {
  if (status < 500 && durationMs < 1000) return null;
  return {
    event: 'public_response_degraded',
    path,
    status,
    durationMs: Math.round(durationMs),
    requestId,
    ...(typeof rayId === 'string' && /^[a-f0-9]{16,32}-[A-Z]{3}$/i.test(rayId) ? { rayId } : {}),
  };
}
