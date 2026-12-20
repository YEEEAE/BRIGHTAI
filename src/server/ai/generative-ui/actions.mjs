// R12.8.2-F.1 — Governance-aware action surface for Generative UI.
//
// Actions exposed in an intelligence response come from the capability map and
// the trusted ACTION_REGISTRY. The model never proposes an endpoint, and a plan
// that only grants `read` can never surface an executable `decide` action.
// A non-COMPLETED response never exposes executable actions. The server-side
// execution gate re-validates the action identity, product, permission,
// expiration and human confirmation before any handler runs.

import { ACTION_REGISTRY, assertActionExecutable, permissionSatisfies } from '../proposed-actions.mjs';

export const CAPABILITY_ACTIONS = Object.freeze({
  'E-FW-01': ['firewall.policy-draft'],
  'E-FW-02': ['firewall.policy-draft'],
  'E-FW-03': ['firewall.policy-draft'],
  'E-FW-04': ['firewall.policy-draft'],
  'E-FW-05': ['firewall.policy-draft'],
  'E-RE-01': ['risk-engine.assess'],
  'E-RE-02': ['risk-engine.assess'],
  'E-RE-03': ['risk-engine.assess'],
  'E-RE-04': ['risk-engine.assess'],
  'E-RE-05': ['risk-engine.assess'],
  'E-RE-06': ['risk-engine.assess'],
  'E-HG-01': ['human-gate.review'],
  'E-HG-02': ['human-gate.review'],
  'E-HG-03': ['human-gate.review'],
  'E-HG-04': ['human-gate.review', 'human-gate.request-information'],
  'E-HG-05': ['human-gate.review'],
  'E-HG-06': ['human-gate.review'],
  'E-HG-07': ['human-gate.request-information'],
  'E-LG-01': [],
  'E-LG-02': [],
  'E-LG-03': [],
  'E-LG-04': [],
  'E-LG-05': [],
  'E-LG-06': [],
  'E-SC-01': [],
  'E-SC-02': [],
  'E-SC-03': [],
  'E-SC-04': [],
  'E-SC-05': [],
  'E-SC-06': [],
  'E-SC-07': [],
  'E-KR-01': ['kernel.review-workflow'],
  'E-KR-02': ['kernel.review-workflow'],
  'E-KR-03': ['kernel.review-workflow'],
  'E-KR-04': ['kernel.review-workflow'],
  'E-KR-05': ['kernel.review-workflow'],
});

const ACTION_LABELS = Object.freeze({
  'firewall.policy-draft': 'إنشاء مسودة سياسة جدار الحماية',
  'risk-engine.assess': 'فتح نموذج اكتشاف المخاطر',
  'human-gate.review': 'فتح مراجعة الطلب بشريًا',
  'human-gate.request-information': 'طلب معلومات إضافية من مقدم الطلب',
  'kernel.review-workflow': 'فتح مسار العمل للمراجعة',
});

// human-gate.decide is deliberately absent: it is an explicit human decision
// endpoint and must be exercised from the approval UI, never from an AI card.
export const EXCLUDED_ACTIONS = Object.freeze(['human-gate.decide']);

export function allowedActionsForCapability(capabilityId, product) {
  const ids = CAPABILITY_ACTIONS[capabilityId] ?? [];
  return ids.filter(id => {
    const entry = ACTION_REGISTRY[id];
    return entry && entry.product === product && !EXCLUDED_ACTIONS.includes(id);
  });
}

export function buildCapabilityActions({
  capabilityId, product, permission = null, permissionForAction = null,
  resourceId = null, status = 'COMPLETED', parameters = null, allowExecution = true,
} = {}) {
  return allowedActionsForCapability(capabilityId, product).map(actionId => {
    const entry = ACTION_REGISTRY[actionId];
    const required = entry.permission;
    const granted = typeof permissionForAction === 'function' ? permissionForAction(actionId) : permission;
    // Every required permission is enforced through the shared hierarchy: a
    // missing permission, or a lower level (read for write/decide), can never
    // make an action executable.
    const permissionAllowed = permissionSatisfies(granted, required);
    const executable = allowExecution && status === 'COMPLETED' && entry.executable === true && permissionAllowed;
    return {
      action_id: actionId,
      label: ACTION_LABELS[actionId] ?? entry.label,
      reason: executable ? 'إجراء مسجل في السجل المعتمد.' : 'توصية غير قابلة للتنفيذ من هذا السياق.',
      parameters: {
        ...(parameters ?? {}),
        ...(resourceId ? { resource_id: resourceId } : {}),
      },
      requires_confirmation: entry.confirmation === 'REQUIRED',
      executable,
      availability: executable ? 'EXECUTABLE' : 'RECOMMENDATION_ONLY',
    };
  });
}

// Server-side gate called by an action handler right before execution. The
// action identity carried by the validated object must match the action being
// executed; permission, expiration and confirmation are re-checked here and
// never trusted from the client or the model.
export function assertGovernedExecution({
  actionId, product, permission, action, now = Date.now(), confirmed = false,
} = {}) {
  if (!action || typeof action !== 'object') {
    const error = new Error('ACTION_PAYLOAD_INVALID');
    error.code = 'ACTION_PAYLOAD_INVALID';
    throw error;
  }
  if (action.operation_id !== actionId) {
    const error = new Error('ACTION_IDENTITY_MISMATCH');
    error.code = 'ACTION_IDENTITY_MISMATCH';
    throw error;
  }
  const entry = assertActionExecutable(action, { permission, now });
  if (entry.product !== product) {
    const error = new Error('ACTION_PRODUCT_MISMATCH');
    error.code = 'ACTION_PRODUCT_MISMATCH';
    throw error;
  }
  if (EXCLUDED_ACTIONS.includes(actionId)) {
    const error = new Error('ACTION_EXCLUDED');
    error.code = 'ACTION_EXCLUDED';
    throw error;
  }
  if (entry.confirmation === 'REQUIRED' && confirmed !== true) {
    const error = new Error('ACTION_CONFIRMATION_REQUIRED');
    error.code = 'ACTION_CONFIRMATION_REQUIRED';
    throw error;
  }
  return entry;
}
