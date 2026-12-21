export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED' | 'EXECUTED';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type Decision = 'APPROVE' | 'REJECT';

export type Asset = {
  id: string;
  name: string;
  purpose: string;
  data_class: string;
  version: number;
};

export type Assessment = {
  id: string;
  asset_id: string;
  asset_version: number;
  likelihood: number;
  impact: number;
  score: number;
  risk_level: RiskLevel;
  method_version: string;
  created_at: string;
  details?: {
    description?: string | null;
    controls?: string | null;
    effectiveness?: string | null;
    treatment?: string | null;
    residual?: { likelihood: number; impact: number; score: number; risk_level: RiskLevel } | null;
  } | null;
};

export type FirewallEvidence = {
  action: 'ALLOW' | 'WARN' | 'REDACT' | 'ESCALATE' | 'BLOCK';
  check_id?: string | null;
  rule_id: string;
  rule_version: number;
  reason: string | null;
  checked_at: string;
  evidence_hash: string;
  evidence_event: string;
};

export type ApprovalEvent = {
  id: string;
  tenant_id?: string;
  sequence_no: number;
  event_type: string;
  hash: string;
  previous_hash?: string | null;
  created_at: string;
  payload?: Record<string, unknown>;
};

export type InformationRequestView = {
  id: string;
  approval_id?: string;
  state?: string | null;
  effective_state?: string | null;
  status?: string | null;
  questions: string[];
  rationale?: string | null;
  requested_by?: string | null;
  responded_by?: string | null;
  requested_at?: string | null;
  due_at?: string | null;
  responded_at?: string | null;
  response?: string;
  response_evidence?: string[];
};

export type LedgerIntegrityView = {
  state: 'VERIFIED' | 'BLOCKED' | 'UNVERIFIED';
  reason: string;
  checked: number;
  head?: string | null;
  index?: number;
  event_coverage?: Array<Pick<ApprovalEvent, 'id' | 'hash' | 'sequence_no'> & {
    tenant_id: string;
    position: number;
  }>;
};

export type Approval = {
  id: string;
  tenant_id: string;
  title: string;
  description: string | null;
  status: ReviewStatus;
  derived_status: ReviewStatus;
  decision: Decision | null;
  decided_by: string | null;
  reason: string | null;
  requested_by: string | null;
  seeded: boolean;
  created_at: string;
  decided_at: string | null;
  expires_at: string | null;
  can_decide: boolean;
  review_block: string | null;
  is_requester: boolean;
  scenario: string | null;
  asset: Asset | null;
  assessment: Assessment | null;
  firewall: FirewallEvidence | null;
  review_reasons: string[];
  events: ApprovalEvent[];
  information_request?: InformationRequestView | null;
  information_requests?: InformationRequestView[];
  ledger_integrity?: LedgerIntegrityView | null;
};

export type LedgerEntry = {
  id: string;
  sequence_no: number;
  event_type: string;
  hash: string;
  created_at: string;
  payload?: Record<string, unknown>;
};

export type WorkspaceLifecycle = {
  state: string;
  can_write: boolean;
  can_read: boolean;
  can_export: boolean;
  remaining_ms: number;
  expires_at: string;
};

export type WorkspaceSnapshot = {
  approvals: Approval[];
  assets: Asset[];
  assessments: Assessment[];
  ledger: LedgerEntry[];
  role: string | null;
  writable: boolean;
  lifecycle?: WorkspaceLifecycle | null;
};

export type WorkspaceServices = {
  post: <T>(path: string, body: object, signal?: AbortSignal) => Promise<T>;
  read?: <T>(path: string, init?: RequestInit) => Promise<T>;
  refresh: () => Promise<void>;
  openEvidence: (reference: string) => void;
};

export const statusLabels: Record<ReviewStatus, string> = {
  PENDING: 'بانتظار القرار',
  APPROVED: 'موافَق عليه',
  REJECTED: 'مرفوض',
  EXPIRED: 'منتهي الصلاحية',
  CANCELLED: 'ملغى',
  EXECUTED: 'نُفّذ',
};

export const decisionLabels: Record<Decision, string> = {
  APPROVE: 'اعتماد',
  REJECT: 'رفض',
};

export const riskLabels: Record<RiskLevel, string> = {
  LOW: 'منخفض',
  MEDIUM: 'متوسط',
  HIGH: 'مرتفع',
};

export const blockLabels: Record<string, string> = {
  REQUEST_CLOSED: 'الطلب محسوم ولا يقبل قرارًا آخر.',
  REQUEST_EXPIRED: 'انتهت مهلة الطلب أو نافذة الكتابة في مساحة التجربة.',
  ROLE_NOT_PERMITTED: 'قرار Human Gate يحتاج دور مراجع الالتزام أو مدير المساحة.',
  TRIAL_READ_ONLY: 'انتهت نافذة الكتابة؛ يمكنك قراءة الأدلة وتصدير التقرير فقط.',
  SELF_REVIEW: 'فصل المهام يمنع مقدم الطلب من اعتماد طلبه أو رفضه؛ يلزم مراجع مستقل.',
  BINDING_INVALID: 'ارتباط الطلب بالأصل أو تقييم المخاطر لم يعد صالحًا داخل مساحة العمل.',
};

export const reviewReasonLabels: Record<string, string> = {
  SYNTHETIC_SCENARIO: 'سيناريو اصطناعي مجهّز للمختبر',
  HIGH_RISK_ASSESSMENT: 'تقييم المخاطر مرتفع أو الخطر المتبقي مرتفع',
  FIREWALL_ESCALATION: 'تصعيد من جدار الحماية إلى مراجعة بشرية',
  FIREWALL_WARNING: 'تحذير من جدار الحماية',
  FIREWALL_BLOCK: 'حجب من جدار الحماية',
  MANUAL_REQUEST: 'طلب مراجعة يدوي داخل مساحة التجربة',
};

export const firewallLabels: Record<string, string> = {
  ALLOW: 'سماح',
  WARN: 'تحذير',
  REDACT: 'تنقيح',
  ESCALATE: 'مراجعة بشرية',
  BLOCK: 'حجب',
};

export const eventLabels: Record<string, string> = {
  'approval.requested': 'أُنشئ الطلب',
  'approval.decided': 'سُجّل القرار',
  'approval.advisory.completed': 'توصية استشارية',
  'firewall.checked': 'فحص جدار الحماية',
  'assessment.created': 'حُفظ تقييم المخاطر',
  'scenario.reviewed': 'راجع السيناريو',
  'scenario.policy_preflight': 'فحص سياسة Secure Chat',
};

// The reference has three ready examples. They map to the three persisted,
// system-authored trial scenarios, not to fabricated browser data.
export const scenarioPresets = [
  { key: 'synthetic-clinical-review-v1', label: 'مراجعة سريرية اصطناعية' },
  { key: 'high-risk-review-v1', label: 'خطر مرتفع' },
  { key: 'firewall-escalation-v1', label: 'تصعيد جدار الحماية' },
] as const;

export const REVIEW_REASONS = Object.freeze(reviewReasonLabels);
