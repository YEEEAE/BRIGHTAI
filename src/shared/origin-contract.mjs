// Canonical Node origin contract for the Node SSR deployment.
//
// The public domain may point at exactly one Node origin: the single web
// service named in render.yaml. The failure this encodes is observed, not
// hypothetical — apex and www were bound to a static site (brightai-4x39),
// which answers 404 for /healthz, /readyz and /app/, while the Node candidate
// (brightai-r51-audit) served a different commit than GitHub and could not be
// proven from the domain at all.
//
// The module is dependency-free and browser-safe so the build gate, the process
// entry point and the pre-DNS preflight share one definition instead of three
// copies of the hostname. It performs no network access itself: callers pass
// observed responses in, and the evaluator decides deterministically.

export const COMMIT = /^[a-f0-9]{40}$/;
export const SERVICE_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/i;
export const HEALTH_SCHEMA = 1;

// This independent Render service is authorized for testing on its own host.
// It does not participate in the public DNS origin contract.
const STAGING = Object.freeze({
  id: 'srv-dc95jn8m7kps73fek4ng',
  service: 'brightai-auth-staging',
  host: 'brightai-auth-staging.onrender.com',
});

export function isolatedStagingOrigin(environment) {
  return environment.RENDER === 'true' && environment.RENDER_SERVICE_ID === STAGING.id
    && environment.RENDER_SERVICE_NAME === STAGING.service ? STAGING : null;
}


// Both spellings are answered directly by the Node entry point. A redirect here
// would bypass the dependency check the endpoint exists to perform.
export const PROBE_PATHS = Object.freeze({
  healthz: Object.freeze(['/healthz', '/healthz/']),
  readyz: Object.freeze(['/readyz', '/readyz/']),
  app: '/app/',
});

const APP_DISABLED_STATUS = 503;
const APP_ENABLED_STATUS = new Set([200, 302, 303, 307, 401, 403]);
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

function scalar(raw) {
  const value = (raw ?? '').trim();
  if (!value) return '';
  // Strip a trailing comment that is not inside quotes.
  const unquoted = value.replace(/\s+#.*$/, '');
  return unquoted.replace(/^(['"])(.*)\1$/, '$2').trim();
}

// Narrow parse of the blueprint shape this repository owns: service list items
// at two-space indent, service keys at four or more. A general YAML parser is
// deliberately not used here; an ambiguous blueprint must fail closed instead of
// guessing which service is the Node origin.
export function parseNodeServices(blueprintText) {
  if (typeof blueprintText !== 'string' || blueprintText.trim() === '') return [];
  const blocks = [];
  let current = null;
  for (const line of blueprintText.split(/\r?\n/)) {
    if (/^ {2}- /u.test(line)) {
      current = {};
      blocks.push(current);
      continue;
    }
    if (!current) continue;
    if (/^\S/u.test(line) || /^ {1,3}\S/u.test(line)) {
      // A top-level key or a nested list ends the service-level keys we read.
      current = null;
      continue;
    }
    const match = /^ {4}([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/u.exec(line);
    if (!match) continue;
    const [, key, raw] = match;
    if (!(key in current)) current[key] = scalar(raw);
  }
  return blocks
    .filter(block => block.runtime === 'node')
    .filter(block => SERVICE_NAME.test(block.name ?? ''))
    .map(block => ({
      name: block.name,
      runtime: block.runtime,
      healthCheckPath: block.healthCheckPath ?? null,
      startCommand: block.startCommand ?? null,
    }));
}

// Exactly one Node web service is the contract. Zero or several is a blueprint
// defect: the domain would have no unambiguous origin to bind to.
export function canonicalNodeService(blueprintText) {
  const services = parseNodeServices(blueprintText);
  if (services.length !== 1) {
    throw new Error(`RENDER_BLUEPRINT_INVALID:expected_one_node_service,found=${services.length}`);
  }
  return services[0].name;
}

export function canonicalOrigin(service) {
  if (!SERVICE_NAME.test(service ?? '')) throw new Error('CANONICAL_SERVICE_INVALID');
  const host = `${service}.onrender.com`;
  return Object.freeze({ service, host, origin: `https://${host}` });
}

// Startup/build identity: the process must be running on the service the
// blueprint names. An unset platform name is not a mismatch (local builds and
// scans), a set-and-different name is.
export function evaluateOriginService({ blueprintText, observedService, required = false } = {}) {
  let canonical = null;
  let reason = null;
  try {
    canonical = canonicalNodeService(blueprintText);
  } catch (error) {
    reason = error instanceof Error ? error.message : 'RENDER_BLUEPRINT_INVALID';
  }
  const observed = SERVICE_NAME.test(observedService ?? '') ? observedService : null;
  const enforced = Boolean(required && observed && canonical);
  const matches = observed && canonical ? observed === canonical : null;
  return {
    canonical,
    observed,
    enforced,
    matches,
    mismatch: enforced && matches === false,
    reason: reason ?? (enforced && matches === false ? 'ORIGIN_SERVICE_MISMATCH' : null),
  };
}

function isJson(value) {
  return /^application\/json\b/iu.test(value ?? '');
}

function number(value) {
  return Number.isInteger(value) ? value : null;
}

function appStatusAccepted(status, appState) {
  if (status === null) return false;
  if (appState === 'disabled') return status === APP_DISABLED_STATUS;
  if (appState === 'enabled') return APP_ENABLED_STATUS.has(status);
  return status !== 404;
}

function probeReason(status) {
  return status === 404 ? 'SURFACE_404' : 'PROBE_CONTRACT';
}

// Deterministic verdict for "may this origin receive the public domain?".
//
// observed = {
//   healthz: { get: { status, contentType, body }, head: { status, contentType } },
//   readyz:  { get: { status, contentType, body }, head: { status, contentType } },
//   app:     { get: { status }, head: { status } },
// }
//
// plannedDnsTargets lists the CNAME targets the operator intends to set. They
// must be the canonical host: pointing DNS at a second origin is the incident,
// not a mitigation. Supplying no targets fails closed when requireDns is set.
export function evaluateOriginContract({
  expectedCommit,
  canonical,
  host,
  observed,
  appState = 'any',
  plannedDnsTargets = [],
  requireDns = false,
} = {}) {
  const checks = [];
  const check = (id, ok, detail, reason) => {
    checks.push({ id, ok: Boolean(ok), detail, reason: ok ? null : reason });
  };
  const commit = typeof expectedCommit === 'string' ? expectedCommit.trim().toLowerCase() : '';
  check('expected_commit', COMMIT.test(commit), 'expect-commit must be a 40-character git SHA', 'NO_EXPECTED_COMMIT');

  const service = canonical?.service ?? null;
  const canonicalHost = canonical?.host ?? null;
  check('canonical_service', Boolean(service && canonicalHost), 'render.yaml must name exactly one Node web service', 'CANONICAL_SERVICE_UNRESOLVED');
  if (canonicalHost) {
    check('origin.host', host === canonicalHost, `origin host ${host ?? 'missing'} must equal ${canonicalHost}`, 'ORIGIN_HOST_NOT_CANONICAL');
  }

  const healthzGet = observed?.healthz?.get ?? {};
  const healthzHead = observed?.healthz?.head ?? {};
  const hz = healthzGet.body ?? null;
  const healthzOk = healthzGet.status === 200 && isJson(healthzGet.contentType)
    && hz && hz.status === 'ok' && typeof hz.version === 'string'
    && COMMIT.test(hz.commit ?? '') && hz.commit === commit;
  const healthzReason = healthzGet.status !== 200 ? probeReason(healthzGet.status)
    : hz?.commit !== commit ? 'COMMIT_MISMATCH'
    : 'HEALTHZ_CONTRACT';
  check('healthz.get', healthzOk, `GET /healthz/ 200 JSON with status=ok and commit=${commit || 'missing'}`, healthzReason);
  check('healthz.head', healthzHead.status === 200 && isJson(healthzHead.contentType) && !REDIRECT_STATUS.has(healthzHead.status), 'HEAD /healthz/ 200 JSON without redirect', probeReason(healthzHead.status));

  const readyzGet = observed?.readyz?.get ?? {};
  const readyzHead = observed?.readyz?.head ?? {};
  const rz = readyzGet.body ?? null;
  const readyzOk = readyzGet.status === 200 && isJson(readyzGet.contentType) && rz
    && rz.schema === HEALTH_SCHEMA && rz.status === 'ready' && rz.state === 'ready'
    && COMMIT.test(rz.commit ?? '') && rz.commit === commit;
  const readyzReason = readyzGet.status !== 200 ? probeReason(readyzGet.status)
    : rz?.commit !== commit ? 'COMMIT_MISMATCH'
    : 'READYZ_CONTRACT';
  check('readyz.get', readyzOk, `GET /readyz/ 200 with schema=1, state=ready and commit=${commit || 'missing'}`, readyzReason);
  check('readyz.head', readyzHead.status === 200 && isJson(readyzHead.contentType), 'HEAD /readyz/ 200 JSON without redirect', probeReason(readyzHead.status));
  check('readyz.release_consistent', rz?.release?.consistent === true, 'readiness must report release.consistent=true', 'RELEASE_INCONSISTENT');
  check('readyz.service_identity', Boolean(service) && rz?.service?.name === service, `readiness service.name must equal ${service ?? 'the canonical service'}`, 'ORIGIN_SERVICE_MISMATCH');

  const appGet = number(observed?.app?.get?.status);
  const appHead = number(observed?.app?.head?.status);
  check('app.get', appStatusAccepted(appGet, appState), `GET /app/ must not answer 404 (expected ${appState})`, appGet === 404 ? 'APP_SURFACE_404' : 'APP_STATE_MISMATCH');
  check('app.head', appStatusAccepted(appHead, appState), `HEAD /app/ must not answer 404 (expected ${appState})`, appHead === 404 ? 'APP_SURFACE_404' : 'APP_STATE_MISMATCH');

  if (requireDns) {
    const targets = Array.isArray(plannedDnsTargets) ? plannedDnsTargets : [];
    check('dns.targets', targets.length > 0, 'at least one planned CNAME target is required before binding', 'DNS_EVIDENCE_MISSING');
    for (const [index, target] of targets.entries()) {
      const content = typeof target === 'string' ? target : target?.content;
      const type = typeof target === 'string' ? 'CNAME' : (target?.type ?? 'CNAME');
      const ok = String(type).toUpperCase() === 'CNAME' && content === canonicalHost;
      check(`dns.target[${index}]`, ok, `${target?.name ?? `target ${index}`} must be CNAME ${canonicalHost}, observed ${content ?? 'missing'}`, 'DNS_TARGET_DRIFT');
    }
  }

  const reasons = [...new Set(checks.filter(item => !item.ok).map(item => item.reason))];
  return {
    allowed: reasons.length === 0,
    reasons,
    checks,
    canonical: canonical ?? null,
    expectedCommit: COMMIT.test(commit) ? commit : null,
    appState,
  };
}
