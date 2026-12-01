import { env } from '../kernel/env.mjs';

// The public GA4 property the tag reports to. It is already published in the
// page HTML, so it is safe here; no credential, tenant or session data joins it.
export const MEASUREMENT_PROPERTY = 'G-9LMB4PGTWJ';

// A public boolean is not enough to prove which property answered or how fresh
// the answer is. The status contract carries the state, the property and the
// server time, and stays a strict document so consumers can reject drift.
const KILL_SWITCHES = Object.freeze(['AIGAS_MONITORING_KILL_SWITCH', 'AIGAS_GA4_KILL_SWITCH']);

export function measurementStatus(now = new Date()) {
  const enabled = KILL_SWITCHES.every(name => env(name) !== 'true');
  return Object.freeze({
    status: enabled ? 'enabled' : 'paused',
    enabled,
    property: MEASUREMENT_PROPERTY,
    checkedAt: now.toISOString(),
  });
}

const HEADERS = Object.freeze({
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'CDN-Cache-Control': 'no-store',
  'Cloudflare-CDN-Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
});

export function measurementStatusResponse() {
  return new Response(JSON.stringify(measurementStatus()), { status: 200, headers: HEADERS });
}
