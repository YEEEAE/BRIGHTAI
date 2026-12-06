import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_TRIAL_CONFIG,
  activate,
  advance,
  canExport,
  canRead,
  canWrite,
  derivedState,
  purgePlan,
  windowFor,
} from '../src/server/trial/lifecycle.mjs';

const START = Date.parse('2026-12-04T09:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

test('a new trial starts pending and activates into the exact configured window', () => {
  const pending = { state: 'pending_verification' };
  assert.equal(advance(pending, START).state, 'pending_verification');
  const active = activate(pending, START, DEFAULT_TRIAL_CONFIG);
  assert.equal(active.state, 'active');
  assert.equal(Date.parse(active.expires_at) - Date.parse(active.started_at), 48 * HOUR);
  assert.equal(Date.parse(active.expiring_at), Date.parse(active.expires_at) - 6 * HOUR);
  assert.equal(Date.parse(active.read_only_until), Date.parse(active.expires_at) + 7 * DAY);
});

test('the clock moves active -> expiring -> read_only_export -> purged', () => {
  const record = activate({ state: 'pending_verification' }, START);
  assert.equal(advance(record, START + 41 * HOUR).state, 'active');
  assert.equal(advance(record, START + 43 * HOUR).state, 'expiring');
  assert.equal(advance(record, START + 49 * HOUR).state, 'read_only_export');
  assert.equal(advance(record, START + 48 * HOUR + 8 * DAY).state, 'purged');
  assert.equal(canWrite('active'), true);
  assert.equal(canWrite('expiring'), true);
  assert.equal(canWrite('read_only_export'), false);
  assert.equal(canRead('read_only_export'), true);
  assert.equal(canExport('read_only_export'), true);
  assert.equal(canRead('purged'), false);
});

test('a missed job run walks every boundary instead of jumping the state machine', () => {
  const record = activate({ state: 'pending_verification' }, START);
  const missed = advance(record, START + 48 * HOUR + 8 * DAY);
  assert.equal(missed.state, 'purged');
  assert.deepEqual(missed.events, ['trial.expiring', 'trial.read_only_export', 'trial.purged']);
});

test('a custom window is accepted only within the declared bounds', () => {
  const window = windowFor(START, { activeHours: 24, expiringHours: 6, readOnlyDays: 3 });
  assert.equal(Date.parse(window.expiresAt) - Date.parse(window.startedAt), 24 * HOUR);
  assert.equal(Date.parse(window.readOnlyUntil) - Date.parse(window.expiresAt), 3 * DAY);
  assert.throws(() => windowFor('not-a-date'));
});

test('derived state is deterministic for the same record and clock', () => {
  const record = activate({ state: 'pending_verification' }, START);
  assert.equal(derivedState(record, START + 43 * HOUR), derivedState(record, START + 43 * HOUR));
  assert.equal(derivedState(record, START + 43 * HOUR), 'expiring');
});

test('the purge plan names only content tables and keeps a content-free record', () => {
  const plan = purgePlan({ tenant_id: '11111111-1111-4111-8111-111111111111', assets: 2 });
  assert.deepEqual(plan.deletes, ['assets', 'assessments', 'checks', 'approvals', 'ledger']);
  assert.deepEqual(plan.retains, ['deletion_record']);
  assert.equal(plan.counts.assets, 2);
});
