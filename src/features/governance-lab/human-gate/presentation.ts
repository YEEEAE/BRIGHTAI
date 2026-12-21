// R12.8.2-G-D14 — pure presentation derivations for the Level-1 Human Review
// Overview. Every value here comes from the recorded approval view; nothing
// is inferred from prose, and a missing value stays explicitly unavailable
// instead of becoming zero or a guessed label.
import {
  blockLabels, decisionLabels, firewallLabels, reviewReasonLabels, riskLabels, statusLabels,
} from './types.ts';
import type { Approval } from './types.ts';

export type GovernanceIndicator = {
  key: 'status' | 'priority' | 'risk' | 'requester';
  label: string;
  value: string;
  code: string | null;
  available: boolean;
};

export type AuthorityView = {
  authorized: boolean;
  canDecideNow: boolean;
  allowedActions: string[];
  blockText: string | null;
  pendingInfo: boolean;
  unknownOutcome: boolean;
  decided: boolean;
};

export function sourceProductLabel(approval: Approval): string {
  if (approval.firewall) return 'فحص جدار الحماية · ' + (firewallLabels[approval.firewall.action] ?? approval.firewall.action);
  if (approval.assessment) return 'تقييم مخاطر مرتبط';
  if (approval.asset) return 'أصل مرتبط';
  return approval.seeded ? 'سيناريو نظامي اصطناعي' : 'طلب عضو في مساحة التجربة';
}

export function requesterLabel(approval: Approval): string {
  if (!approval.requested_by) return 'طلب نظامي اصطناعي';
  return approval.is_requester ? 'أنت مقدم الطلب' : 'مقدم الطلب عضو آخر';
}

export function governanceIndicators(approval: Approval | null): GovernanceIndicator[] {
  if (!approval) {
    return [
      { key: 'status', label: 'حالة الطلب', value: 'لا توجد بيانات', code: null, available: false },
      { key: 'priority', label: 'الأولوية التشغيلية', value: 'غير متاح', code: null, available: false },
      { key: 'risk', label: 'مستوى المخاطر', value: 'لا توجد بيانات', code: null, available: false },
      { key: 'requester', label: 'الجهة الطالبة', value: 'لا توجد بيانات', code: null, available: false },
    ];
  }
  const assessment = approval.assessment;
  return [
    {
      key: 'status', label: 'حالة الطلب',
      value: statusLabels[approval.derived_status] ?? approval.derived_status,
      code: approval.derived_status, available: true,
    },
    // No server contract exposes an operational priority for trial approvals.
    { key: 'priority', label: 'الأولوية التشغيلية', value: 'غير متاح', code: null, available: false },
    assessment
      ? {
        key: 'risk', label: 'مستوى المخاطر',
        value: `${riskLabels[assessment.risk_level] ?? assessment.risk_level} · ${assessment.score}/9`,
        code: assessment.risk_level, available: true,
      }
      : { key: 'risk', label: 'مستوى المخاطر', value: 'لا توجد بيانات', code: null, available: false },
    { key: 'requester', label: 'الجهة الطالبة', value: requesterLabel(approval), code: null, available: true },
  ];
}

export type SummaryFact = { label: string; value: string };

export function executiveSummaryFacts(approval: Approval | null): SummaryFact[] {
  if (!approval) return [{ label: 'الحالة', value: 'اختر طلبًا من طابور المراجعات لعرض ملخصه.' }];
  const reasons = approval.review_reasons.map(code => reviewReasonLabels[code] ?? code);
  const facts: SummaryFact[] = [
    { label: 'سبب المراجعة', value: reasons.length ? reasons.join(' · ') : 'لا سبب مسجل في بيانات الطلب.' },
    { label: 'العملية المطلوب مراجعتها', value: approval.title },
    { label: 'مصدر الطلب', value: sourceProductLabel(approval) },
    {
      label: 'الحالة الحالية',
      value: `${statusLabels[approval.derived_status] ?? approval.derived_status}`
        + (approval.decision ? ` — القرار المسجل: ${decisionLabels[approval.decision] ?? approval.decision}` : ''),
    },
  ];
  if (approval.review_block) {
    facts.push({ label: 'سبب الإيقاف عن القرار', value: blockLabels[approval.review_block] ?? approval.review_block });
  }
  if (approval.information_request) {
    facts.push({
      label: 'معلومات مطلوبة معلّقة',
      value: (approval.information_request.questions ?? []).join(' · ') || 'يوجد طلب معلومات مفتوح.',
    });
  }
  if (approval.expires_at) facts.push({ label: 'انتهاء الطلب المسجل', value: approval.expires_at });
  return facts;
}

export function authorityView(
  approval: Approval | null,
  writable: boolean,
  unknownOutcome: boolean,
): AuthorityView {
  const base: AuthorityView = {
    authorized: false, canDecideNow: false, allowedActions: [], blockText: null,
    pendingInfo: false, unknownOutcome, decided: false,
  };
  if (!approval) return { ...base, blockText: 'اختر طلبًا لعرض سلطتك تجاهه.' };
  const decided = Boolean(approval.decision) || approval.derived_status !== 'PENDING';
  const pendingInfo = Boolean(approval.information_request);
  let blockText: string | null = null;
  if (decided) blockText = 'الطلب محسوم؛ لا يقبل قرارًا جديدًا.';
  else if (!writable) blockText = 'نافذة الكتابة في مساحة التجربة غير متاحة لهذا الحساب.';
  else if (approval.review_block) blockText = blockLabels[approval.review_block] ?? approval.review_block;
  else if (unknownOutcome) blockText = 'نتيجة محاولة سابقة غير مؤكدة؛ راجع الحالة المسجلة قبل أي قرار جديد.';
  const canDecideNow = Boolean(writable && approval.can_decide && approval.derived_status === 'PENDING' && !unknownOutcome);
  return {
    authorized: canDecideNow || (approval.derived_status === 'PENDING' && approval.can_decide),
    canDecideNow,
    allowedActions: canDecideNow ? ['اعتماد', 'رفض', 'طلب معلومات إضافية'] : [],
    blockText: canDecideNow ? null : blockText,
    pendingInfo,
    unknownOutcome,
    decided,
  };
}

export function hasPendingInformation(approval: Approval): boolean {
  return Boolean(approval.information_request);
}
