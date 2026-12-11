// Access resolution for the one lab application.
//
// Two independent sources can open the workspace, and they are never merged:
//   * TRIAL_48H   — the account owns a 48-hour trial workspace.
//   * LICENSE     — the workspace carries an active product entitlement, so a
//                   paying customer is not bounded by the trial window.
//   * MEMBERSHIP  — the account is a member of an enterprise workspace.
//
// The rules are pure so the acceptance matrix can be proven without a database.
// The browser clock is never an input: callers pass server time.
import { can } from './policy.mjs';
import { canExport, canRead, canWrite } from './lifecycle.mjs';

export const ACCESS_MODES = Object.freeze(['TRIAL', 'ENTERPRISE', 'NONE']);

export const ACCESS_SOURCES = Object.freeze(['TRIAL_48H', 'LICENSE', 'MEMBERSHIP']);

// Least-privilege mapping from Kernel membership roles to the lab's four roles.
// A plain MEMBER is an ANALYST: read and write, but no Human Gate decision and
// no workspace management. It is never promoted to ADMIN; that promotion would
// hand an invited member the trial owner's authority.
export function labRoleForKernelRole(role) {
  switch (role) {
    case 'OWNER': return 'ADMIN';
    case 'ADMIN': return 'ADMIN';
    case 'MEMBER': return 'ANALYST';
    default: return null;
  }
}

function permissionsFor(role) {
  return Object.freeze({
    read: can(role, 'read'),
    write: can(role, 'write'),
    decide: can(role, 'decide'),
    manage: can(role, 'manage'),
    export: can(role, 'read'),
  });
}

// Effective access for one resolved workspace.
//
// `state` is the trial lifecycle state; `commercial` is true when the workspace
// holds an active licence. A commercial workspace reports mode ENTERPRISE with
// source LICENSE so the trial window cannot restrict it, and the trial state is
// still returned for display only.
export function effectiveAccess({ mode = 'NONE', role = null, state = null, commercial = false } = {}) {
  const permissions = permissionsFor(role);
  if (mode === 'NONE' || !permissions.read) {
    return Object.freeze({
      mode: 'NONE', source: null, permissions,
      can_read: false, can_write: false, can_export: false,
      commercial: false, state: state ?? 'pending_consent',
    });
  }
  if (mode === 'ENTERPRISE' || commercial) {
    return Object.freeze({
      mode: 'ENTERPRISE',
      source: commercial ? 'LICENSE' : 'MEMBERSHIP',
      permissions,
      can_read: permissions.read,
      can_write: permissions.write,
      can_export: permissions.export,
      commercial: true,
      state: 'licensed',
    });
  }
  return Object.freeze({
    mode: 'TRIAL',
    source: 'TRIAL_48H',
    permissions,
    can_read: permissions.read && canRead(state),
    can_write: permissions.write && canWrite(state),
    can_export: permissions.export && canExport(state),
    commercial: false,
    state,
  });
}

// The lifecycle projection rendered by the app. A commercial workspace has no
// countdown and no expiry instant; the flags still come from the same access
// decision the server enforces.
export function licensedLifecycle(access) {
  return Object.freeze({
    state: 'licensed',
    can_write: access.can_write === true,
    can_read: access.can_read === true,
    can_export: access.can_export === true,
    remaining_ms: null,
    started_at: null,
    expires_at: null,
    read_only_until: null,
  });
}

// A customer who has paid keeps write access regardless of the trial window.
// Only an ACTIVE, in-window, non-revoked entitlement counts; a malformed row is
// never promoted to a licence.
export function entitlementGrantsAccess(row, now = Date.now()) {
  if (!row || row.state !== 'ACTIVE' || row.revoked_at) return false;
  const starts = row.starts_at == null ? NaN : new Date(row.starts_at).getTime();
  if (!Number.isFinite(starts) || starts > now) return false;
  if (row.ends_at == null) return true; // PERPETUAL rows carry no end date.
  const ends = new Date(row.ends_at).getTime();
  return Number.isFinite(ends) && ends > now;
}

// The five products are independent. A workspace access mode is not a product
// grant, and one product licence never implies another. The trial workspace is
// the one deliberate exception: the 48-hour evaluation includes all five
// products, which is its approved scope, not a licence.
export const LAB_PRODUCTS = Object.freeze(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat']);

// A missing decision is never access. The projection keeps the server decision
// verbatim so the UI can only display what the server would enforce.
export function productAccessMap({ mode, decisions = {} } = {}) {
  const map = {};
  for (const slug of LAB_PRODUCTS) {
    const decision = mode === 'TRIAL'
      ? { state: 'ENABLED', source: 'TRIAL_48H', reason: 'TRIAL_WORKSPACE', enabled: true }
      : decisions[slug];
    map[slug] = decision
      ? {
        state: decision.state ?? 'NOT_CONFIGURED',
        source: decision.source ?? null,
        reason: decision.reason ?? null,
        enabled: decision.enabled === true || decision.state === 'ENABLED',
      }
      : { state: 'NOT_CONFIGURED', source: null, reason: 'NO_DECISION', enabled: false };
  }
  return Object.freeze(map);
}

export function productEntitled(accessMap, slug) {
  return accessMap?.[slug]?.enabled === true;
}
