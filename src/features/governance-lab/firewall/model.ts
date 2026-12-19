// R12.8.2-G-D03 — deterministic projections and presentation helpers for the
// AI Firewall investigation workspace. Pure functions over server responses
// only: nothing is inferred, fabricated or derived from a model response.
import { scenarios, type Finding, type FirewallAction, type FirewallCheckRow, type LedgerEntry, type Scenario, type Span } from './types';

export const FIREWALL_ACTIONS: readonly FirewallAction[] = ['ALLOW', 'WARN', 'REDACT', 'ESCALATE', 'BLOCK'] as const;

export type BadgeTone = 'success' | 'warning' | 'danger' | 'accent' | 'info' | 'restricted';

export type ActionMeta = {
  label: string;
  tone: BadgeTone;
  nextStep: string;
};

// Copy mirrors the existing workspace guidance per deterministic action. It is
// interface guidance only; the action itself always comes from the server.
export const ACTION_META: Record<FirewallAction, ActionMeta> = {
  ALLOW: { label: 'سماح', tone: 'success', nextStep: 'يمكن متابعة العمل في حدود سياسة مساحة التجربة.' },
  WARN: { label: 'تحذير', tone: 'warning', nextStep: 'راجع التحذير قبل استخدام النص.' },
  REDACT: { label: 'تنقيح', tone: 'accent', nextStep: 'راجع النص المنقّح قبل استخدامه؛ الأصل غير معروض.' },
  ESCALATE: { label: 'تصعيد لمراجعة بشرية', tone: 'warning', nextStep: 'أوقف استخدام النص إلى حين استكمال المراجعة البشرية المرتبطة.' },
  BLOCK: { label: 'حجب', tone: 'danger', nextStep: 'عدّل سبب الحجب ثم أعد الفحص؛ لا تُعد إرسال النص كما هو.' },
};

export function isAction(value: unknown): value is FirewallAction {
  return typeof value === 'string' && (FIREWALL_ACTIONS as readonly string[]).includes(value);
}

export const SEVERITY_META: Record<Finding['severity'], { label: string; tone: BadgeTone }> = {
  high: { label: 'عالية', tone: 'danger' },
  med: { label: 'متوسطة', tone: 'warning' },
  low: { label: 'منخفضة', tone: 'info' },
};

export const stateLabels: Record<string, string> = {
  CREATED: 'منشأ', VALIDATING: 'قيد التحقق', INSPECTING: 'قيد الفحص', ASSESSING_RISK: 'تقييم المخاطر',
  WAITING_FOR_APPROVAL: 'بانتظار المراجعة', AUTHORIZED: 'مصرّح', INFERENCING: 'قيد الاستدلال',
  VALIDATING_OUTPUT: 'التحقق من المخرج', RECORDING_EVIDENCE: 'تسجيل الدليل', COMPLETED: 'مكتمل',
  BLOCKED: 'محجوب', REJECTED: 'مرفوض', EXPIRED: 'منتهي', FAILED: 'فشل', CANCELLED: 'ملغى',
};

export const kindLabels: Record<string, string> = {
  'governed-chat': 'محادثة محكومة', 'firewall-risk-review': 'فحص جدار ومخاطر',
  'risk-approval': 'مراجعة مخاطر وموافقة', 'ledger-investigation': 'تحقيق في دليل',
};

export const riskLabels: Record<string, string> = {
  LOW: 'منخفض', MEDIUM: 'متوسط', HIGH: 'مرتفع', CRITICAL: 'حرج',
};

export const approvalStatusLabels: Record<string, string> = {
  PENDING: 'بانتظار المراجعة', APPROVED: 'معتمد', REJECTED: 'مرفوض', EXPIRED: 'منتهي',
  CANCELLED: 'ملغى', EXECUTED: 'منفّذ',
};

export const stateText = (value: unknown) => stateLabels[String(value ?? '')] ?? String(value ?? 'غير محدد');
export const kindText = (value: unknown) => kindLabels[String(value ?? '')] ?? String(value ?? 'غير محدد');
export const riskText = (value: unknown) => riskLabels[String(value ?? '')] ?? String(value ?? 'غير محدد');
export const approvalStatusText = (value: unknown) =>
  approvalStatusLabels[String(value ?? '')] ?? String(value ?? 'غير محدد');

const HASH_RE = /^[0-9a-f]{64}$/;
export const isEvidenceHash = (value: unknown): value is string =>
  typeof value === 'string' && HASH_RE.test(value);

export function shortHash(hash: string | null | undefined, size = 12) {
  if (!hash) return '—';
  if (hash.length <= size * 2) return hash;
  return `${hash.slice(0, size)}…${hash.slice(-4)}`;
}

export function formatTime(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Riyadh', calendar: 'gregory',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(date);
}

export const scenarioLabel = (value: string | null | undefined) =>
  value && Object.hasOwn(scenarios, value) ? scenarios[value as Scenario].label : null;

function payloadOf(entry: LedgerEntry): Record<string, unknown> {
  return entry.payload && typeof entry.payload === 'object' ? entry.payload : {};
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function numeric(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function normalizeFindings(value: unknown): Finding[] {
  if (!Array.isArray(value)) return [];
  const findings: Finding[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const name = text(row.name);
    const ruleId = text(row.rule_id);
    if (!name || !ruleId) continue;
    const severity: Finding['severity'] = row.severity === 'high' || row.severity === 'med' || row.severity === 'low'
      ? row.severity : 'med';
    const spans: Span[] = Array.isArray(row.spans)
      ? row.spans.filter((span): span is Span =>
        Array.isArray(span) && span.length === 2
        && typeof span[0] === 'number' && typeof span[1] === 'number'
        && span[0] >= 0 && span[1] > span[0]).slice(0, 20)
      : [];
    findings.push({ name, rule_id: ruleId, rule_version: numeric(row.rule_version) ?? 0, severity, spans });
  }
  return findings.slice(0, 12);
}

// (span normalisation keeps server coordinates only; no positions are guessed.)

export type InvestigationEvent = {
  id: string;
  checkId: string | null;
  ledgerId: string | null;
  sequenceNo: number | null;
  at: string;
  action: FirewallAction;
  ruleId: string;
  ruleVersion: number | null;
  reason: string;
  findings: Finding[];
  evidenceHash: string | null;
  workflowId: string | null;
  scenario: Scenario | null;
  requestDigest: string | null;
  inputLength: number | null;
  origin: 'check' | 'ledger';
};

// Builds the event queue from the two tenant-scoped reads the workspace has:
// recorded checks and the ledger. A ledger `firewall.checked` event is the
// canonical record; checks without a ledger row remain visible without a hash.
export function buildEvents(checks: FirewallCheckRow[], ledger: LedgerEntry[]): InvestigationEvent[] {
  const checksById = new Map(checks.map(check => [check.id, check]));
  const seenChecks = new Set<string>();
  const seenLedger = new Set<string>();
  const events: InvestigationEvent[] = [];

  for (const entry of ledger) {
    if (entry.event_type !== 'firewall.checked') continue;
    const entryId = entry.id ?? entry.hash;
    if (entryId && seenLedger.has(entryId)) continue;
    if (entryId) seenLedger.add(entryId);
    const payload = payloadOf(entry);
    const checkId = text(payload.operation_id) ?? text(payload.check_id);
    const check = checkId ? checksById.get(checkId) : undefined;
    const action = isAction(payload.action) ? payload.action : check?.action;
    if (!action) continue;
    if (checkId) {
      if (seenChecks.has(checkId)) continue;
      seenChecks.add(checkId);
    }
    const scenarioValue = text(payload.scenario);
    events.push({
      id: checkId ?? `ledger:${entryId ?? entry.hash}`,
      checkId,
      ledgerId: entry.id ?? null,
      sequenceNo: numeric(entry.sequence_no),
      at: entry.created_at,
      action,
      ruleId: text(payload.rule_id) ?? check?.rule_id ?? '—',
      ruleVersion: numeric(payload.rule_version) ?? check?.rule_version ?? null,
      reason: text(payload.rule_reason) ?? check?.reason ?? '—',
      findings: normalizeFindings(payload.findings),
      evidenceHash: isEvidenceHash(entry.hash) ? entry.hash : null,
      workflowId: text(payload.workflow_id),
      scenario: scenarioValue && Object.hasOwn(scenarios, scenarioValue) ? scenarioValue as Scenario : null,
      requestDigest: text(payload.request_digest) ?? check?.input_digest ?? null,
      inputLength: numeric(check?.input_length),
      origin: checkId ? 'check' : 'ledger',
    });
  }

  for (const check of checks) {
    if (seenChecks.has(check.id)) continue;
    seenChecks.add(check.id);
    events.push({
      id: check.id,
      checkId: check.id,
      ledgerId: null,
      sequenceNo: null,
      at: check.created_at,
      action: check.action,
      ruleId: check.rule_id,
      ruleVersion: check.rule_version,
      reason: check.reason,
      findings: [],
      evidenceHash: null,
      workflowId: null,
      scenario: null,
      requestDigest: text(check.input_digest),
      inputLength: numeric(check.input_length),
      origin: 'check',
    });
  }

  // A check can be linked to a workflow through its transition records
  // (`payload.workflow_id` + `payload.operation_id` = check id). This is a
  // recorded field relation, not an inferred one.
  for (const event of events) {
    if (event.workflowId || !event.checkId) continue;
    const link = ledger.find(entry => {
      const payload = payloadOf(entry);
      return typeof payload.workflow_id === 'string'
        && (payload.operation_id === event.checkId || payload.check_id === event.checkId);
    });
    if (link) event.workflowId = text(payloadOf(link).workflow_id);
  }

  return events.sort((left, right) =>
    (Date.parse(right.at) || 0) - (Date.parse(left.at) || 0)
    || (right.sequenceNo ?? 0) - (left.sequenceNo ?? 0));
}

export type LinkedAssessment = {
  assessmentId: string;
  riskLevel: string | null;
  score: number | null;
  residualLevel: string | null;
  entry: LedgerEntry;
};

export function linkedAssessments(event: InvestigationEvent, ledger: LedgerEntry[]): LinkedAssessment[] {
  if (!event.checkId) return [];
  const rows: LinkedAssessment[] = [];
  const seen = new Set<string>();
  for (const entry of ledger) {
    if (entry.event_type !== 'assessment.created') continue;
    const payload = payloadOf(entry);
    if (payload.firewall_check_id !== event.checkId) continue;
    const assessmentId = text(payload.assessment_id);
    if (!assessmentId || seen.has(assessmentId)) continue;
    seen.add(assessmentId);
    rows.push({
      assessmentId,
      riskLevel: text(payload.risk_level),
      score: numeric(payload.score),
      residualLevel: text(payload.residual_level),
      entry,
    });
  }
  return rows;
}

export type LinkedApproval = {
  approvalId: string;
  assessmentId: string | null;
  entry: LedgerEntry;
};

export function linkedApprovals(event: InvestigationEvent, ledger: LedgerEntry[]): LinkedApproval[] {
  const assessments = new Set(linkedAssessments(event, ledger).map(item => item.assessmentId));
  if (!assessments.size) return [];
  const rows: LinkedApproval[] = [];
  const seen = new Set<string>();
  for (const entry of ledger) {
    if (entry.event_type !== 'approval.requested') continue;
    const payload = payloadOf(entry);
    const assessmentId = text(payload.assessment_id);
    const approvalId = text(payload.approval_id);
    if (!assessmentId || !approvalId || !assessments.has(assessmentId) || seen.has(approvalId)) continue;
    seen.add(approvalId);
    rows.push({ approvalId, assessmentId, entry });
  }
  return rows;
}

// Ledger rows tied to the selected check: advisory/capability events for the
// same check, linked risk assessments, approvals for those assessments and
// workflow transitions that name the check as their operation.
export function relatedEvidence(event: InvestigationEvent, ledger: LedgerEntry[]): LedgerEntry[] {
  const direct: LedgerEntry[] = [];
  const extra: LedgerEntry[] = [];
  const checkId = event.checkId;
  const assessmentIds = new Set<string>();
  const approvalIds = new Set<string>();

  // The check's own `firewall.checked` ledger row is its primary evidence.
  const primary = ledger.find(entry => entry.event_type === 'firewall.checked' && (
    (event.ledgerId != null && entry.id === event.ledgerId)
    || (Boolean(checkId) && payloadOf(entry).operation_id === checkId)
  ));
  if (primary) direct.push(primary);

  for (const entry of ledger) {
    if (entry === primary) continue;
    if (entry.event_type === 'firewall.checked') continue;
    const payload = payloadOf(entry);
    if (entry.event_type === 'approval.requested') continue;
    const isDirect = Boolean(checkId) && (
      payload.operation_id === checkId
      || payload.check_id === checkId
      || payload.firewall_check_id === checkId
      || (entry.event_type.startsWith('capability.firewall.') && payload.correlation_id === checkId)
    );
    if (isDirect) {
      direct.push(entry);
      if (entry.event_type === 'assessment.created') {
        const id = text(payload.assessment_id);
        if (id) assessmentIds.add(id);
      }
    }
  }
  for (const entry of ledger) {
    if (entry === primary || direct.includes(entry)) continue;
    const payload = payloadOf(entry);
    if (entry.event_type === 'approval.requested') {
      const assessmentId = text(payload.assessment_id);
      const approvalId = text(payload.approval_id);
      if (assessmentId && assessmentsHas(assessmentIds, assessmentId)) {
        extra.push(entry);
        if (approvalId) approvalIds.add(approvalId);
      }
    }
  }
  for (const entry of ledger) {
    if (entry === primary || direct.includes(entry) || extra.includes(entry)) continue;
    const payload = payloadOf(entry);
    if (entry.event_type === 'approval.decided') {
      const approvalId = text(payload.approval_id);
      if (approvalId && approvalIds.has(approvalId)) extra.push(entry);
    }
  }
  return [...direct, ...extra].sort((left, right) => (right.sequence_no ?? 0) - (left.sequence_no ?? 0));
}

function assessmentsHas(set: Set<string>, value: string) {
  return set.has(value);
}

export function workflowLedger(event: InvestigationEvent, ledger: LedgerEntry[]): LedgerEntry[] {
  if (!event.workflowId) return [];
  return ledger
    .filter(entry => payloadOf(entry).workflow_id === event.workflowId)
    .sort((left, right) => (left.sequence_no ?? 0) - (right.sequence_no ?? 0));
}

const productNames: Record<string, string> = {
  firewall: 'AI Firewall', risk_engine: 'Risk Engine', human_gate: 'Human Gate',
  ledger: 'Ledger', secure_chat: 'Secure Chat', kernel: 'Kernel',
};

export function describeLedgerEvent(eventType: string): string {
  if (eventType.startsWith('capability.')) {
    const product = eventType.split('.')[1] ?? '';
    const name = productNames[product] ?? product;
    return `اكتمال قدرة استشارية · ${name}`;
  }
  if (eventType === 'kernel.workflow.step') return 'انتقال حالة مسار العمل';
  if (eventType === 'kernel.workflow.started') return 'بدء مسار عمل';
  if (eventType === 'kernel.workflow.completed') return 'اكتمال مسار العمل';
  if (eventType === 'kernel.workflow.failed') return 'توقف مسار العمل (فشل أو حجب)';
  return eventType;
}

export type SourceProduct =
  | 'AI Firewall' | 'Risk Engine' | 'Human Gate' | 'Ledger' | 'Secure Chat' | 'Kernel';

export function sourceProduct(eventType: string): SourceProduct {
  if (eventType.startsWith('firewall.') || eventType.startsWith('capability.firewall.')) return 'AI Firewall';
  if (eventType.startsWith('assessment.') || eventType.startsWith('asset.') || eventType.startsWith('capability.risk_engine.')) return 'Risk Engine';
  if (eventType.startsWith('approval.') || eventType.startsWith('capability.human_gate.')) return 'Human Gate';
  if (eventType.startsWith('secure_chat.') || eventType.startsWith('capability.secure_chat.')) return 'Secure Chat';
  if (eventType.startsWith('kernel.') || eventType.startsWith('capability.kernel.')) return 'Kernel';
  return 'Ledger';
}

export const CAPABILITY_ACTIONS: Record<string, { action: string; note: string }> = {
  'E-FW-01': { action: 'حلّل التهديد', note: 'تصنيف وتفسير استشاري مبني على نتائج الفحص الحتمية.' },
  'E-FW-02': { action: 'اقترح مسودة سياسة', note: 'مسودة استشارية غير منشورة وغير مفعّلة.' },
  'E-FW-03': { action: 'اقترح صياغة آمنة', note: 'إعادة صياغة مقترحة تُفحص حتميًا على الخادم؛ لا تُرسل تلقائيًا.' },
  'E-FW-04': { action: 'استكشف الأدلة', note: 'تحقيق استشاري في أدلة الفحص والأحداث المرتبطة.' },
  'E-FW-05': { action: 'حاكِ أثر السياسة', note: 'محاكاة حتمية على سيناريوهات اصطناعية؛ لا تغيّر السياسة النشطة.' },
};

export const SIMULATION_SCENARIO_LABELS: Record<string, string> = {
  'synthetic-normal': 'طلب طبيعي',
  'synthetic-injection': 'حقن تعليمات',
  'synthetic-credentials': 'بيانات اعتماد',
  'synthetic-pii': 'بيانات شخصية',
  'synthetic-jailbreak': 'تجاوز الضوابط',
  'synthetic-policy': 'مخالفة سياسة',
};

export const simulationChangeLabels: Record<string, { label: string; tone: BadgeTone }> = {
  UNCHANGED: { label: 'بلا تغيير', tone: 'info' },
  NEWLY_ALLOWED: { label: 'سماح جديد', tone: 'warning' },
  NEWLY_BLOCKED: { label: 'حجب جديد', tone: 'danger' },
  ESCALATED: { label: 'تصعيد', tone: 'warning' },
  CHANGED: { label: 'تغيّر القرار', tone: 'accent' },
};

export const effectText: Record<string, string> = {
  ALLOW: 'سماح', WARN: 'تحذير', REDACT: 'تنقيح', ESCALATE: 'تصعيد', BLOCK: 'حجب',
};

export function requestFailure(error: unknown): { code: string; status?: number; message: string } {
  const status = error && typeof error === 'object' && 'status' in error
    ? Number((error as { status?: unknown }).status ?? 0) || undefined : undefined;
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return { code: 'TIMEOUT', message: 'انتهت مهلة الاتصال. أعد المحاولة للتحقق من نفس الطلب.' };
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return { code: 'ABORTED', message: 'أُلغي الطلب.' };
  }
  const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  const message = error instanceof Error && error.message.trim()
    ? error.message
    : 'تعذر إكمال الطلب.';
  return { code: code || (status ? `HTTP_${status}` : 'ERROR'), status, message };
}

export const AI_READONLY_CODES = new Set([
  'TRIAL_READ_ONLY', 'FORBIDDEN', 'PROCESSING_ENVELOPE_NOT_APPROVED', 'NO_APPROVED_MODEL',
]);
