// Trial lifecycle as an explicit state machine. Time is always injected, so the
// tests can advance a fake clock and the production job uses the database clock.
export const TRIAL_STATES = Object.freeze([
  'pending_verification',
  'active',
  'expiring',
  'read_only_export',
  'purged',
]);

export const TRIAL_TRANSITIONS = Object.freeze({
  pending_verification: Object.freeze(['active', 'purged']),
  active: Object.freeze(['expiring', 'purged']),
  expiring: Object.freeze(['read_only_export', 'purged']),
  read_only_export: Object.freeze(['purged']),
  purged: Object.freeze([]),
});

export const DEFAULT_TRIAL_CONFIG = Object.freeze({
  activeHours: 48,
  expiringHours: 6,
  readOnlyDays: 7,
});

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export function trialConfig(overrides = {}) {
  const config = { ...DEFAULT_TRIAL_CONFIG, ...overrides };
  for (const key of ['activeHours', 'expiringHours', 'readOnlyDays']) {
    if (!Number.isFinite(config[key]) || config[key] <= 0) throw new Error(`Invalid trial config: ${key}`);
  }
  if (config.expiringHours >= config.activeHours) throw new Error('expiringHours must be shorter than activeHours');
  return Object.freeze(config);
}

export function windowFor(startedAt, config = DEFAULT_TRIAL_CONFIG) {
  const start = new Date(startedAt).getTime();
  if (!Number.isFinite(start)) throw new Error('Invalid startedAt');
  const expiresAt = start + config.activeHours * HOUR;
  return {
    startedAt: new Date(start).toISOString(),
    expiresAt: new Date(expiresAt).toISOString(),
    expiringAt: new Date(expiresAt - config.expiringHours * HOUR).toISOString(),
    readOnlyUntil: new Date(expiresAt + config.readOnlyDays * DAY).toISOString(),
  };
}

function step(state, record, at) {
  const expiresAt = new Date(record.expires_at).getTime();
  const expiringAt = new Date(record.expiring_at).getTime();
  const readOnlyUntil = new Date(record.read_only_until).getTime();
  if (state === 'pending_verification') return 'pending_verification';
  if (state === 'active' && at >= expiringAt) return 'expiring';
  if (state === 'expiring' && at >= expiresAt) return 'read_only_export';
  if (state === 'read_only_export' && at >= readOnlyUntil) return 'purged';
  return state;
}

export function derivedState(record, now = Date.now(), config = DEFAULT_TRIAL_CONFIG) {
  const at = new Date(now).getTime();
  if (!Number.isFinite(at)) throw new Error('Invalid now');
  let state = record.state;
  for (let index = 0; index < 4; index++) {
    const next = step(state, record, at);
    if (next === state) break;
    state = next;
  }
  return state;
}

export function advance(record, now = Date.now(), config = DEFAULT_TRIAL_CONFIG) {
  const target = derivedState(record, now, config);
  if (target === record.state) return Object.freeze({ state: record.state, changed: false, events: [] });
  // Walk the declared transitions so a skipped scheduled run still records each
  // boundary instead of jumping over one.
  const events = [];
  let state = record.state;
  for (let index = 0; index < 4 && state !== target; index++) {
    const next = step(state, record, new Date(now).getTime());
    if (next === state) break;
    const allowed = TRIAL_TRANSITIONS[state]?.includes(next) === true;
    if (!allowed) throw new Error(`Illegal trial transition ${state} -> ${next}`);
    state = next;
    events.push(`trial.${state}`);
  }
  return Object.freeze({ state, changed: true, events, at: new Date(now).toISOString() });
}

export function activate(record, verifiedAt = Date.now(), config = DEFAULT_TRIAL_CONFIG) {
  if (record.state !== 'pending_verification') throw new Error('Trial is not pending verification');
  const window = windowFor(verifiedAt, config);
  return Object.freeze({
    ...record,
    state: 'active',
    verified_at: new Date(verifiedAt).toISOString(),
    started_at: window.startedAt,
    expires_at: window.expiresAt,
    expiring_at: window.expiringAt,
    read_only_until: window.readOnlyUntil,
    updated_at: new Date(verifiedAt).toISOString(),
  });
}

export function canWrite(state) {
  return state === 'active' || state === 'expiring';
}
export function canRead(state) {
  return state === 'active' || state === 'expiring' || state === 'read_only_export';
}
export function canExport(state) {
  return canRead(state);
}

export function remaining(record, now = Date.now()) {
  const ends = new Date(record.expires_at).getTime();
  if (!Number.isFinite(ends)) return 0;
  return Math.max(0, ends - now);
}

export function describe(record, now = Date.now(), config = DEFAULT_TRIAL_CONFIG) {
  const state = derivedState(record, now, config);
  return Object.freeze({
    state,
    can_write: canWrite(state),
    can_read: canRead(state),
    can_export: canExport(state),
    remaining_ms: remaining(record, now),
    started_at: record.started_at,
    expires_at: record.expires_at,
    read_only_until: record.read_only_until,
  });
}

// The purge planner is pure. The database job executes the plan in one
// transaction and writes only the deletion record (counts, never content).
export function purgePlan({ tenant_id, assets = 0, assessments = 0, checks = 0, approvals = 0, ledger = 0 } = {}) {
  return Object.freeze({
    tenant_id,
    counts: Object.freeze({ assets, assessments, checks, approvals, ledger }),
    deletes: Object.freeze(['assets', 'assessments', 'checks', 'approvals', 'ledger']),
    retains: Object.freeze(['deletion_record']),
  });
}
