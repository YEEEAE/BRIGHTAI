// R12.8.2-G-D02 — AIGAS Kernel unified governance experience.
// Pure presentation helpers and shared types. No side effects, no network.
// Everything a metric or label shows here is derived from server facts that
// the controller received from tenant-scoped endpoints; nothing is invented.

export type WorkflowSummary = {
  id: string;
  kind: string;
  state: string;
  terminal: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  steps?: number;
  links?: {
    assessment_ids?: string[];
    approval_ids?: string[];
    check_ids?: string[];
    inference_ids?: string[];
    correlation_ids?: string[];
  };
};

export type WorkflowStep = {
  state?: string | null;
  from?: string | null;
  step?: string | null;
  product?: string | null;
  operation_id?: string | null;
  reason_code?: string | null;
  event_id?: string | null;
  sequence_no?: number | null;
  hash?: string | null;
  created_at?: string | null;
};

export type WorkflowEvidenceEvent = {
  id: string;
  sequence_no: number;
  event_type: string;
  hash: string;
  created_at: string;
  product?: string | null;
  state?: string | null;
  correlation_id?: string | null;
  operation_id?: string | null;
};

export type WorkflowDetail = {
  workflow: WorkflowSummary & { steps?: WorkflowStep[]; evidence_events?: WorkflowEvidenceEvent[] };
  approvals?: Array<{
    id: string; status?: string; derived_status?: string; decision?: string | null; assessment_id?: string | null;
    requested_by?: string | null; decided_by?: string | null; expires_at?: string | null;
    decided_at?: string | null; created_at?: string | null;
  }>;
  assessments?: Array<{
    id: string; asset_id?: string | null; likelihood?: number; impact?: number;
    score?: number; risk_level?: string; created_at?: string | null;
  }>;
};

export type KernelSummary = {
  configured?: boolean;
  state?: string;
  role?: string | null;
  tenant_id?: string | null;
  tenant_name?: string;
  lifecycle?: { can_read?: boolean; can_write?: boolean; can_export?: boolean } | null;
  access?: { mode?: string; can_read?: boolean; can_write?: boolean; can_export?: boolean } | null;
  counts?: Record<string, number>;
  inference?: { approved?: boolean; perProductLimit?: number | null; code?: string | null } | null;
  products?: Record<string, { enabled?: boolean; state?: string; reason?: string | null }>;
};

export type KernelApproval = {
  id: string;
  title: string;
  status?: string;
  derived_status?: string;
  decision?: string | null;
  created_at?: string | null;
  expires_at?: string | null;
  review_reasons?: string[];
  assessment?: { risk_level?: string; score?: number } | null;
};

export type KernelLedgerEntry = {
  id: string;
  sequence_no: number;
  event_type: string;
  hash?: string;
  created_by?: string | null;
  created_at: string;
  payload?: Record<string, unknown>;
};

export type KernelAssessment = {
  id: string;
  asset_id?: string;
  risk_level?: string;
  score?: number;
  likelihood?: number;
  impact?: number;
  created_at?: string | null;
};

export type KernelCheck = {
  id: string;
  action: string;
  rule_id: string;
  rule_version?: number;
  reason?: string;
  created_at: string;
};

export type KernelVerify =
  | { state: 'VERIFIED'; reason?: string; head?: string; checked?: number }
  | { state: 'BLOCKED'; reason?: string; index?: number; checked?: number }
  | { state: 'UNVERIFIED'; reason?: string; checked?: number };

export type KernelWorkspaceData = {
  summary?: KernelSummary | null;
  approvals?: KernelApproval[];
  ledger?: KernelLedgerEntry[];
  assessments?: KernelAssessment[];
  staleResources?: { approvals: boolean; ledger: boolean; assessments: boolean };
  resourceIssues?: { approvals: string; ledger: string; assessments: string };
};

export type ActivityCategory = 'ALL' | 'security' | 'approval' | 'evidence' | 'workflow';

export const kindLabels: Record<string, string> = {
  'governed-chat': 'محادثة محكومة',
  'firewall-risk-review': 'فحص جدار ومخاطر',
  'risk-approval': 'مراجعة مخاطر وموافقة',
  'ledger-investigation': 'تحقيق في دليل',
};

export const stateLabels: Record<string, string> = {
  CREATED: 'منشأ',
  VALIDATING: 'قيد التحقق',
  INSPECTING: 'قيد الفحص',
  ASSESSING_RISK: 'تقييم المخاطر',
  WAITING_FOR_APPROVAL: 'بانتظار المراجعة',
  AUTHORIZED: 'مصرّح',
  INFERENCING: 'قيد الاستدلال',
  VALIDATING_OUTPUT: 'التحقق من المخرج',
  RECORDING_EVIDENCE: 'تسجيل الدليل',
  COMPLETED: 'مكتمل',
  BLOCKED: 'محجوب',
  REJECTED: 'مرفوض',
  EXPIRED: 'منتهي',
  FAILED: 'فشل',
  CANCELLED: 'ملغى',
};

export const productLabels: Record<string, string> = {
  firewall: 'Firewall',
  'risk-engine': 'Risk Engine',
  'human-gate': 'Human Gate',
  ledger: 'Ledger',
  'secure-chat': 'Secure Chat',
  kernel: 'Kernel',
  inference: 'Inference',
};

export const productArabic: Record<string, string> = {
  firewall: 'جدار الحماية',
  'risk-engine': 'محرك المخاطر',
  'human-gate': 'البوابة البشرية',
  ledger: 'سجل الأدلة',
  'secure-chat': 'المحادثة الآمنة',
  kernel: 'النواة',
  inference: 'الاستدلال',
};

export const riskLabels: Record<string, string> = {
  LOW: 'منخفض',
  MEDIUM: 'متوسط',
  HIGH: 'مرتفع',
  CRITICAL: 'حرج',
};

export const approvalStatusLabels: Record<string, string> = {
  PENDING: 'بانتظار المراجعة',
  APPROVED: 'معتمد',
  REJECTED: 'مرفوض',
  EXPIRED: 'منتهي',
  CANCELLED: 'ملغى',
  EXECUTED: 'منفّذ',
};

export const firewallActionLabels: Record<string, string> = {
  ALLOW: 'تمرير',
  WARN: 'تحذير',
  REDACT: 'تنقيح',
  ESCALATE: 'تصعيد',
  BLOCK: 'حجب',
};

export const AI_ACTIONS = [
  { capability: 'E-KR-01', label: 'ذكاء مسار العمل', needsWorkflow: true },
  { capability: 'E-KR-02', label: 'التحقيق العابر للمنتجات', needsWorkflow: true },
  { capability: 'E-KR-03', label: 'مساعد الحوكمة', needsWorkflow: true },
  { capability: 'E-KR-04', label: 'توصيات الخطوة التالية', needsWorkflow: true },
  { capability: 'E-KR-05', label: 'الذكاء التشغيلي المشترك', needsWorkflow: false },
] as const;

export const kindText = (kind: unknown) => kindLabels[String(kind)] ?? String(kind ?? 'غير محدد');
export const stateText = (state: unknown) => stateLabels[String(state)] ?? String(state ?? 'غير محدد');
export const productText = (product: unknown) => productLabels[String(product)] ?? String(product ?? '—');
export const productArabicText = (product: unknown) => productArabic[String(product)] ?? productText(product);
export const riskText = (level: unknown) => riskLabels[String(level ?? '')] ?? String(level ?? 'غير محدد');
export const approvalStatusText = (status: unknown) => approvalStatusLabels[String(status ?? '')] ?? String(status ?? 'غير محدد');

export function formatDate(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-SA', {
    timeZone: 'Asia/Riyadh', calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short',
  }).format(date);
}

export function shortHash(hash: string | null | undefined, head = 16) {
  if (!hash) return '—';
  return hash.length > head ? `${hash.slice(0, head)}…` : hash;
}

export type MetricState = 'loading' | 'ready' | 'empty' | 'unavailable' | 'error' | 'restricted';

export type MetricView = {
  value: string;
  note: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger' | 'restricted';
  state: MetricState;
};

const RISK_ORDER: Record<string, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 };

/** Highest inherent risk among saved assessments, or an explicit empty state. */
export function riskExposure(assessments: KernelAssessment[] | null): MetricView {
  if (assessments === null) {
    return { value: '—', note: 'لم تُحمّل التقييمات بعد.', tone: 'neutral', state: 'loading' };
  }
  if (!assessments.length) {
    return { value: 'لا تقييمات', note: 'لم يُسجّل تقييم مخاطر في هذه المساحة.', tone: 'neutral', state: 'empty' };
  }
  const ranked = assessments.slice().sort((left, right) =>
    (RISK_ORDER[String(right.risk_level)] ?? 0) - (RISK_ORDER[String(left.risk_level)] ?? 0)
    || Number(right.score ?? 0) - Number(left.score ?? 0));
  const top = ranked[0];
  const high = assessments.filter(item => item.risk_level === 'HIGH').length;
  const tone = top.risk_level === 'HIGH' ? 'danger' : top.risk_level === 'MEDIUM' ? 'warning' : 'success';
  return {
    value: `${riskText(top.risk_level)} · ${Number(top.score ?? 0)}/9`,
    note: `${assessments.length} تقييمًا · ${high} بدرجة مرتفعة.`,
    tone,
    state: 'ready',
  };
}

export function workflowStateCounts(workflows: WorkflowSummary[]): Array<{ key: string; label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const workflow of workflows) {
    const key = String(workflow.state ?? 'UNKNOWN');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, label: stateText(key), count }))
    .sort((left, right) => right.count - left.count || left.key.localeCompare(right.key));
}

export function riskLevelCounts(assessments: KernelAssessment[]): Array<{ key: string; label: string; count: number }> {
  const keys = ['HIGH', 'MEDIUM', 'LOW'];
  return keys.map(key => ({
    key, label: riskText(key), count: assessments.filter(item => item.risk_level === key).length,
  }));
}

export function approvalStatusCounts(approvals: KernelApproval[]): Array<{ key: string; label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const approval of approvals) {
    const key = String(approval.derived_status ?? approval.status ?? 'PENDING');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, label: approvalStatusText(key), count }))
    .sort((left, right) => right.count - left.count);
}

export function activityCategory(eventType: string): Exclude<ActivityCategory, 'ALL'> {
  if (eventType.startsWith('firewall.') || eventType.startsWith('secure_chat.')) return 'security';
  if (eventType.startsWith('approval.')) return 'approval';
  if (eventType.startsWith('kernel.workflow')) return 'workflow';
  if (eventType.startsWith('ledger.') || eventType.startsWith('assessment.') || eventType.startsWith('asset.') || eventType.startsWith('scenario.')) return 'evidence';
  return 'evidence';
}

export function errorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
}

export function errorStatus(error: unknown) {
  return error && typeof error === 'object' && 'status' in error ? Number((error as { status?: unknown }).status ?? 0) : 0;
}

export function errorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return 'انتهت مهلة الطلب. لم يُعرض نجاح؛ أعد المحاولة عند الحاجة.';
  }
  if (error instanceof TypeError) return 'تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.';
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'تعذر إكمال الطلب. أعد المحاولة.';
}

export const blockedCodes = new Set(['PROCESSING_ENVELOPE_NOT_APPROVED', 'FORBIDDEN', 'TRIAL_READ_ONLY', 'EXPORT_DENIED']);
export const unavailableCodes = new Set([
  'NO_APPROVED_MODEL', 'PROVIDER_NOT_CONFIGURED', 'PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT',
  'PROVIDER_REJECTED', 'GROQ_RATE_LIMIT', 'GROQ_CIRCUIT_OPEN', 'BUDGET_CAP_REACHED',
  'INFERENCE_QUOTA_EXCEEDED', 'PROCESSING_ENVELOPE_NOT_APPROVED',
]);

export function isProductEnabled(summary: KernelSummary | null | undefined, slug: string) {
  const decision = summary?.products?.[slug];
  return decision ? decision.enabled !== false : true;
}
