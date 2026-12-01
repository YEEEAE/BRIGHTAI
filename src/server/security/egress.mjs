// T19 — one server-owned egress allowlist for AI/provider traffic.
//
// Every approved destination is a frozen literal in this module. A request body,
// tool argument, memory record, model reply or provider response can never add a
// destination: only a deployment may widen the list, and only through a strictly
// validated `AIGAS_EGRESS_ALLOW` value read at call time. A destination that is
// not on the list is refused before DNS, before any socket and before a
// credential is read. Redirects are always errors so an approved host cannot
// bounce the request to an unapproved one.
//
// This is not a general-purpose HTTP client policy: it covers the provider
// boundary named in a purpose. Other deployment-owned transports validate their
// own https/credential constraints in `observability/config.mjs` and
// `contact/enterprise-inquiry.mjs`.

import { KernelError } from '../kernel/core.mjs';

export const EGRESS_POLICY_VERSION = 'egress-v1';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
// Cloud instance-metadata services answer on a link-local address and are never a
// provider. They are named here because they can also be reached by a DNS name.
const METADATA_HOSTS = new Set(['metadata.google.internal', 'metadata.goog', 'metadata', 'instance-data', 'metadata.azure.internal']);
const MAX_DEPLOYMENT_ENTRIES = 16;
const SAFE_HOSTNAME = /^(?:\[[0-9a-f:.]+\]|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*)$/i;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const IPV6_BRACKETED = /^\[[0-9a-f:.]+\]$/i;

// Purposes are the only vocabulary a caller may use. `origins` are exact
// `scheme//host[:port]` strings; `pathPrefix` bounds where the provider call may
// land; `loopback` admits local synthetic development only outside production.
const PURPOSES = Object.freeze({
  'groq.chat': Object.freeze({
    origins: Object.freeze(['https://api.groq.com']),
    pathPrefix: '/openai/v1/',
    loopback: false,
  }),
  // The private endpoint is authorized by an owner enrollment plus a private
  // connectivity approval, so it has no fixed literal origin. When a deployment
  // publishes AIGAS_EGRESS_ALLOW it becomes binding for this purpose too: an
  // endpoint outside the list is refused. Without a list the documented
  // enrollment/connectivity approval remains the control and the transport still
  // refuses credentials, fragments, redirects, foreign schemes and IP literals.
  'ollama.chat': Object.freeze({
    origins: Object.freeze([]),
    pathPrefix: '/v1/',
    loopback: true,
    openUntilListed: true,
  }),
});

export function egressPurposes() {
  return Object.keys(PURPOSES);
}

// A deployment allowlist is parsed strictly. If any entry is malformed the whole
// list is empty: a typo must narrow egress, never widen it.
export function deploymentOrigins(raw = process.env.AIGAS_EGRESS_ALLOW) {
  const value = raw ?? '';
  if (!value.trim()) return Object.freeze([]);
  const entries = value.split(',').map(entry => entry.trim()).filter(Boolean);
  if (!entries.length || entries.length > MAX_DEPLOYMENT_ENTRIES) return Object.freeze([]);
  const allowed = [];
  for (const entry of entries) {
    let url;
    try { url = new URL(entry); } catch { return Object.freeze([]); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return Object.freeze([]);
    if (url.pathname !== '/' || !SAFE_HOSTNAME.test(url.hostname) || IPV4.test(url.hostname) || IPV6_BRACKETED.test(url.hostname)) return Object.freeze([]);
    allowed.push(`${url.protocol}//${url.host}`.toLowerCase());
  }
  return Object.freeze([...new Set(allowed)]);
}

function deny(reason) {
  const error = new KernelError(503, 'EGRESS_NOT_ALLOWED', 'وجهة الخروج غير معتمدة؛ لم يُرسل الطلب.');
  error.reason = reason;
  error.policy = EGRESS_POLICY_VERSION;
  return error;
}

function loopbackPermitted() {
  if (process.env.NODE_ENV !== 'production') return true;
  return process.env.AIGAS_EGRESS_LOOPBACK === 'approved';
}

function pathAllowed(pathname, prefix) {
  const base = prefix.replace(/\/+$/, '') || '/';
  const path = pathname.replace(/\/+$/, '') || '/';
  return path === base || path.startsWith(base + '/');
}

/** Decide without throwing. Used by tests and by configuration preflight. */
export function egressDecision(target, purpose, { allowLoopback = false, deployment = deploymentOrigins() } = {}) {
  const rule = PURPOSES[purpose];
  if (!rule) return { allowed: false, reason: 'UNKNOWN_PURPOSE', policy: EGRESS_POLICY_VERSION };
  let url;
  try { url = new URL(typeof target === 'string' ? target : String(target)); } catch { return { allowed: false, reason: 'UNPARSEABLE', policy: EGRESS_POLICY_VERSION }; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { allowed: false, reason: 'SCHEME', policy: EGRESS_POLICY_VERSION };
  if (url.username || url.password) return { allowed: false, reason: 'CREDENTIALS', policy: EGRESS_POLICY_VERSION };
  if (url.hash) return { allowed: false, reason: 'FRAGMENT', policy: EGRESS_POLICY_VERSION };
  const hostname = url.hostname.toLowerCase();
  if (!hostname || !SAFE_HOSTNAME.test(hostname)) return { allowed: false, reason: 'HOST_SHAPE', policy: EGRESS_POLICY_VERSION };
  const loopback = LOOPBACK_HOSTS.has(hostname);
  if (METADATA_HOSTS.has(hostname) || hostname.endsWith('.metadata.google.internal')) {
    return { allowed: false, reason: 'METADATA_SERVICE', policy: EGRESS_POLICY_VERSION };
  }
  if (loopback) {
    if (!rule.loopback || !allowLoopback || !loopbackPermitted()) return { allowed: false, reason: 'LOOPBACK_NOT_PERMITTED', policy: EGRESS_POLICY_VERSION };
    if (url.protocol === 'http:' && process.env.NODE_ENV === 'production') return { allowed: false, reason: 'PLAINTEXT_LOOPBACK', policy: EGRESS_POLICY_VERSION };
  } else {
    if (IPV4.test(hostname) || IPV6_BRACKETED.test(hostname)) return { allowed: false, reason: 'IP_LITERAL', policy: EGRESS_POLICY_VERSION };
    const origin = `${url.protocol}//${url.host}`.toLowerCase();
    const listed = rule.origins.includes(origin) || deployment.includes(origin);
    // `openUntilListed` is the only purpose that may run without a literal origin,
    // and only while the deployment published no list at all.
    if (!listed && !(rule.openUntilListed && deployment.length === 0)) return { allowed: false, reason: 'NOT_ALLOWLISTED', policy: EGRESS_POLICY_VERSION };
  }
  if (!pathAllowed(url.pathname, rule.pathPrefix)) return { allowed: false, reason: 'PATH', policy: EGRESS_POLICY_VERSION };
  return { allowed: true, reason: 'ALLOWLISTED', policy: EGRESS_POLICY_VERSION, url, origin: `${url.protocol}//${url.host}` };
}

/** Throwing form used immediately before a provider call. */
export function assertEgress(target, purpose, options) {
  const decision = egressDecision(target, purpose, options);
  if (!decision.allowed) throw deny(decision.reason);
  return decision.url;
}

/**
 * Approved transport. `redirect: 'error'` is applied after the caller's init so a
 * caller cannot re-enable redirects, and no init can override it because the
 * allowlist decision is made on the final URL first.
 */
export async function guardedFetch(target, init = {}, purpose, options) {
  const url = assertEgress(target, purpose, options);
  return (options?.fetchImpl ?? fetch)(url.href, { ...init, redirect: 'error' });
}

export const egressAllowlist = Object.freeze({
  policy: EGRESS_POLICY_VERSION,
  purposes: Object.freeze(Object.fromEntries(Object.entries(PURPOSES).map(([name, rule]) => [name, Object.freeze({
    origins: rule.origins, pathPrefix: rule.pathPrefix, loopback: rule.loopback,
  })]))),
});
