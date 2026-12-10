// Server-authoritative Human Gate rules for the trial workspace. The browser
// never decides whether a reviewer may act: it renders `can_decide` and the
// blocking code produced here. The pure module keeps the rules testable without
// a database and mirrors the persisted transition allow-list.
import { can } from './policy.mjs';

export const APPROVAL_STATUSES = Object.freeze([
  'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'EXECUTED',
]);

// The persisted table can hold the wider status vocabulary, but the trial
// engine only writes these two decisions. Read-only and expiry states are
// derived from the lifecycle and the request deadline, never relabelled locally.
export const APPROVAL_TRANSITIONS = Object.freeze({
  PENDING: Object.freeze(['APPROVED', 'REJECTED']),
  APPROVED: Object.freeze([]),
  REJECTED: Object.freeze([]),
  EXPIRED: Object.freeze([]),
  CANCELLED: Object.freeze([]),
  EXECUTED: Object.freeze([]),
});

export const DECISION_STATUS = Object.freeze({ APPROVE: 'APPROVED', REJECT: 'REJECTED' });

export const REVIEW_BLOCKS = Object.freeze({
  REQUEST_CLOSED: 'الطلب محسوم ولا يقبل قرارًا آخر.',
  REQUEST_EXPIRED: 'انتهت مهلة الطلب أو نافذة الكتابة في مساحة التجربة.',
  ROLE_NOT_PERMITTED: 'قرار Human Gate يحتاج دور مراجع الالتزام أو مدير المساحة.',
  TRIAL_READ_ONLY: 'نافذة الكتابة انتهت؛ لا يمكن تسجيل قرار جديد.',
  SELF_REVIEW: 'فصل المهام يمنع مقدم الطلب من اعتماد طلبه أو رفضه.',
  BINDING_INVALID: 'ارتباط الطلب بالأصل أو تقييم المخاطر لم يعد صالحًا داخل مساحة العمل.',
});

export function transitionAllowed(from, to) {
  return (APPROVAL_TRANSITIONS[from] ?? []).includes(to);
}

export function approvalExpiresAt(approval, lifecycle) {
  const explicit = approval?.expires_at ? new Date(approval.expires_at).getTime() : NaN;
  if (Number.isFinite(explicit)) return explicit;
  const fallback = lifecycle?.expires_at ? new Date(lifecycle.expires_at).getTime() : NaN;
  return Number.isFinite(fallback) ? fallback : null;
}

export function approvalExpired(approval, lifecycle, now = Date.now()) {
  if (!approval || approval.status !== 'PENDING') return false;
  const at = new Date(now).getTime();
  const expiry = approvalExpiresAt(approval, lifecycle);
  if (expiry !== null && expiry <= at) return true;
  return lifecycle?.can_write === false;
}

export function derivedApprovalStatus(approval, lifecycle, now = Date.now()) {
  if (approval?.status === 'PENDING' && approvalExpired(approval, lifecycle, now)) return 'EXPIRED';
  return approval?.status ?? 'PENDING';
}

// Only linked, same-workspace evidence is returned. A mismatch is a blocking
// code rather than a silent display of an unrelated asset.
export function bindingIsValid(approval, asset, assessment) {
  if (!approval) return false;
  if (approval.asset_id && !asset) return false;
  if (approval.assessment_id) {
    if (!assessment) return false;
    if (assessment.asset_id !== approval.asset_id) return false;
  }
  return true;
}

export function approvalAccess({ role, userId, approval, lifecycle, now = Date.now(), asset, assessment } = {}) {
  if (!approval) return Object.freeze({ canDecide: false, block: 'REQUEST_CLOSED' });
  if (approval.status !== 'PENDING') return Object.freeze({ canDecide: false, block: 'REQUEST_CLOSED' });
  if (approvalExpired(approval, lifecycle, now)) return Object.freeze({ canDecide: false, block: 'REQUEST_EXPIRED' });
  if (!can(role, 'decide')) return Object.freeze({ canDecide: false, block: 'ROLE_NOT_PERMITTED' });
  if (lifecycle?.can_write !== true) return Object.freeze({ canDecide: false, block: 'TRIAL_READ_ONLY' });
  if (approval.requested_by && approval.requested_by === userId) return Object.freeze({ canDecide: false, block: 'SELF_REVIEW' });
  if (!bindingIsValid(approval, asset, assessment)) return Object.freeze({ canDecide: false, block: 'BINDING_INVALID' });
  return Object.freeze({ canDecide: true, block: null });
}

// Codes only; the UI owns Arabic wording.
export function reviewReasonCodes({ approval, assessment, firewall } = {}) {
  const codes = new Set();
  if (approval?.seeded) codes.add('SYNTHETIC_SCENARIO');
  if (assessment?.risk_level === 'HIGH' || assessment?.details?.residual?.risk_level === 'HIGH') codes.add('HIGH_RISK_ASSESSMENT');
  if (firewall?.action === 'ESCALATE') codes.add('FIREWALL_ESCALATION');
  else if (firewall?.action === 'WARN') codes.add('FIREWALL_WARNING');
  else if (firewall?.action === 'BLOCK') codes.add('FIREWALL_BLOCK');
  if (!codes.size) codes.add('MANUAL_REQUEST');
  return Object.freeze([...codes]);
}

export function decisionStatus(decision) {
  return DECISION_STATUS[decision] ?? null;
}
