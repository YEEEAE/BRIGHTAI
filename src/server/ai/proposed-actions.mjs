// R12.8.2-E.1 — Typed Proposed Action contract (E-06).
//
// A model or capability may propose an action; only the application executes it.
// The trusted registry below is the only source of executable operations. A
// proposal can never carry an endpoint, executable code or a permission the
// server did not assign.

import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';

export const PROPOSED_ACTION_VERSION = 'aigas-proposed-action-v1';

export const ACTION_REGISTRY = Object.freeze({
  'human-gate.request-information': Object.freeze({
    product: 'human-gate', permission: 'decide',
    endpoint: 'POST /app/api/trial/workspace/approvals/[approvalId]/information-requests',
    executable: true, confirmation: 'REQUIRED', stateChanged: true,
    label: 'طلب معلومات من مقدم الطلب',
  }),
  'human-gate.decide': Object.freeze({
    product: 'human-gate', permission: 'decide',
    endpoint: 'POST /app/api/trial/workspace/approvals/[approvalId]/decision',
    executable: true, confirmation: 'REQUIRED', stateChanged: true,
    label: 'تسجيل قرار المراجع البشري',
  }),
  'firewall.policy-draft': Object.freeze({
    product: 'firewall', permission: 'read',
    endpoint: 'POST /app/api/trial/workspace/capabilities',
    executable: true, confirmation: 'REQUIRED', stateChanged: false,
    label: 'إنشاء مسودة سياسة جدار الحماية',
  }),
  'risk-engine.assess': Object.freeze({
    product: 'risk-engine', permission: 'read',
    endpoint: 'POST /app/api/trial/workspace/capabilities',
    executable: true, confirmation: 'REQUIRED', stateChanged: false,
    label: 'تقييم مخاطر جديد',
  }),
  'human-gate.review': Object.freeze({
    product: 'human-gate', permission: 'decide', endpoint: null,
    executable: false, confirmation: 'NONE', stateChanged: false,
    label: 'مراجعة الطلب بشريًا',
  }),
  'kernel.review-workflow': Object.freeze({
    product: 'kernel', permission: 'read', endpoint: null,
    executable: false, confirmation: 'NONE', stateChanged: false,
    label: 'مراجعة مسار العمل',
  }),
});

export const ALLOWED_OPERATION_IDS = Object.freeze(Object.keys(ACTION_REGISTRY));

// R12.8.2-G (G.00 / F1-02) — Permission hierarchy. Every required permission is
// checked, not only `decide`: a granted level satisfies its own level and every
// lower one, and a missing/unknown permission never satisfies anything.
export const PERMISSION_RANK = Object.freeze({ read: 1, write: 2, decide: 3 });

export function permissionSatisfies(granted, required) {
  if (typeof granted !== 'string' || typeof required !== 'string') return false;
  const grantedRank = PERMISSION_RANK[granted];
  const requiredRank = PERMISSION_RANK[required];
  if (!grantedRank || !requiredRank) return false;
  return grantedRank >= requiredRank;
}

export const proposedActionSchema = z.strictObject({
  contract: z.literal(PROPOSED_ACTION_VERSION),
  proposal_id: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
  product: z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel']),
  operation_id: z.string().regex(/^[a-z][a-z0-9.-]{1,80}$/),
  label: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(400),
  rationale: z.string().trim().min(2).max(600),
  parameters: z.record(z.string(), z.json()),
  required_permissions: z.array(z.string().regex(/^[a-z]+$/)).max(4),
  resource_references: z.array(z.string().min(1).max(128)).max(10),
  preconditions: z.array(z.string().trim().min(2).max(240)).max(6),
  evidence_references: z.array(z.string().regex(/^[0-9a-f]{64}$/)).max(10),
  risk_considerations: z.array(z.string().trim().min(2).max(240)).max(6),
  confirmation: z.enum(['NONE', 'REQUIRED']),
  expires_at: z.iso.datetime({ offset: true }).nullable(),
  availability: z.enum(['EXECUTABLE', 'RECOMMENDATION_ONLY', 'UNAVAILABLE']),
});

export function buildProposedAction({
  proposalId, product, operationId, label, description, rationale,
  parameters = {}, resourceReferences = [], evidenceReferences = [], riskConsiderations = [],
  now = Date.now(), ttlMs = 15 * 60 * 1000,
} = {}) {
  const entry = ACTION_REGISTRY[operationId];
  if (!entry) throw new KernelError(422, 'PROPOSED_ACTION_UNKNOWN', 'الإجراء المقترح غير مسجل.');
  if (entry.product !== product) throw new KernelError(422, 'PROPOSED_ACTION_PRODUCT_MISMATCH', 'الإجراء المقترح لا يخص المنتج.');
  return proposedActionSchema.parse({
    contract: PROPOSED_ACTION_VERSION,
    proposal_id: proposalId,
    product,
    operation_id: operationId,
    label, description, rationale,
    parameters,
    required_permissions: [entry.permission],
    resource_references: resourceReferences,
    preconditions: entry.stateChanged ? ['HUMAN_CONFIRMATION_REQUIRED'] : [],
    evidence_references: evidenceReferences,
    risk_considerations: riskConsiderations,
    confirmation: entry.confirmation,
    expires_at: new Date(now + ttlMs).toISOString(),
    availability: entry.executable ? 'EXECUTABLE' : 'RECOMMENDATION_ONLY',
  });
}

export function assertActionExecutable(action, { permission, now = Date.now() } = {}) {
  if (!action || action.availability !== 'EXECUTABLE') {
    throw new KernelError(403, 'PROPOSED_ACTION_NOT_EXECUTABLE', 'الإجراء غير قابل للتنفيذ.');
  }
  const entry = ACTION_REGISTRY[action.operation_id];
  if (!entry?.endpoint) throw new KernelError(403, 'PROPOSED_ACTION_NOT_EXECUTABLE', 'لا توجد عملية تنفيذ مسجلة.');
  if (!Number.isFinite(Date.parse(action.expires_at ?? '')) || Date.parse(action.expires_at) <= now) {
    throw new KernelError(409, 'PROPOSED_ACTION_EXPIRED', 'انتهت صلاحية الإجراء المقترح.');
  }
  if (!permissionSatisfies(permission, entry.permission)) {
    throw new KernelError(403, 'PROPOSED_ACTION_FORBIDDEN', 'الصلاحية لا تسمح بهذا الإجراء.');
  }
  return entry;
}

// Convert a model-proposed operation id into the safe recommendation shape: an
// unknown id becomes null (recommendation only) and never an executable link.
export function sanitizeRecommendedOperationId(operationId, product) {
  if (typeof operationId !== 'string') return null;
  const entry = ACTION_REGISTRY[operationId];
  if (!entry || entry.product !== product) return null;
  return operationId;
}

export function proposedActionManifest() {
  return Object.freeze({
    contract: PROPOSED_ACTION_VERSION,
    operations: Object.freeze(Object.fromEntries(Object.entries(ACTION_REGISTRY).map(([id, entry]) => [id, Object.freeze({ ...entry })]))),
  });
}
