// R12.8.2-G-D14 — pure presentation derivations for the Level-1 Human Review
// Overview. Every value here comes from the recorded approval view; nothing
// is inferred from prose, and a missing value stays explicitly unavailable
// instead of becoming zero or a guessed label.
import {
  blockLabels, decisionLabels, eventLabels, firewallLabels, reviewReasonLabels, riskLabels, statusLabels,
} from './types.ts';
import type { Approval, ApprovalEvent, InformationRequestView } from './types.ts';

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
  canRequestInformation: boolean;
  allowedActions: string[];
  blockText: string | null;
  pendingInfo: boolean;
  unknownOutcome: boolean;
  decided: boolean;
};

// The server keeps a second, separate row for information requests. An OPEN
// (not expired) request is the pending-information state; a RESPONDED or
// EXPIRED row is history, not a pending block.
function informationState(row: InformationRequestView): string {
  const state = row.state ?? row.status;
  if (row.state != null && row.status != null && row.state !== row.status) return 'UNKNOWN';
  if (state !== 'OPEN' && state !== 'RESPONDED' && state !== 'CANCELLED') return 'UNKNOWN';
  const effective = row.effective_state ?? state;
  return effective === state || (state === 'OPEN' && effective === 'EXPIRED') ? effective : 'UNKNOWN';
}

export function informationRequestIsOpen(approval: Approval | null): boolean {
  const info = approval?.information_request;
  return Boolean(info && informationState(info) === 'OPEN');
}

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
  if (informationRequestIsOpen(approval)) {
    facts.push({
      label: 'معلومات مطلوبة معلّقة',
      value: (approval.information_request?.questions ?? []).join(' · ') || 'يوجد طلب معلومات مفتوح.',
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
    authorized: false, canDecideNow: false, canRequestInformation: false, allowedActions: [], blockText: null,
    pendingInfo: false, unknownOutcome, decided: false,
  };
  if (!approval) return { ...base, blockText: 'اختر طلبًا لعرض سلطتك تجاهه.' };
  const decided = Boolean(approval.decision) || approval.derived_status !== 'PENDING';
  const pendingInfo = informationRequestIsOpen(approval);
  let blockText: string | null = null;
  if (decided) blockText = 'الطلب محسوم؛ لا يقبل قرارًا جديدًا.';
  else if (!writable) blockText = 'نافذة الكتابة في مساحة التجربة غير متاحة لهذا الحساب.';
  else if (approval.review_block) blockText = blockLabels[approval.review_block] ?? approval.review_block;
  else if (unknownOutcome) blockText = 'نتيجة محاولة سابقة غير مؤكدة؛ راجع الحالة المسجلة قبل أي قرار جديد.';
  const canDecideNow = Boolean(writable && approval.can_decide && approval.derived_status === 'PENDING' && !unknownOutcome);
  // Information requests are a separate server contract
  // (informationRequestAllowed): PENDING, not expired, no OPEN request, not
  // the requester, and a decide-capable role. A broken asset/assessment
  // binding blocks the decision itself (BINDING_INVALID) but the server does
  // not apply that check to opening an information request, so it must not
  // hide that action here. An existing OPEN row blocks a second request even
  // when the decision itself is available.
  const roleOrBindingAloneBlocksInfo = approval.review_block != null
    && approval.review_block !== 'BINDING_INVALID';
  const canRequestInformation = Boolean(
    writable
    && approval.derived_status === 'PENDING'
    && !approval.is_requester
    && ![approval.information_request, ...(approval.information_requests ?? [])].some(info =>
      info && ['OPEN', 'EXPIRED', 'UNKNOWN'].includes(informationState(info)))
    && !roleOrBindingAloneBlocksInfo,
  );
  const allowedActions = [
    ...(canDecideNow ? ['اعتماد', 'رفض'] : []),
    ...(canRequestInformation ? ['طلب معلومات إضافية'] : []),
  ];
  return {
    authorized: canDecideNow || canRequestInformation
      || (approval.derived_status === 'PENDING' && approval.can_decide),
    canDecideNow,
    canRequestInformation,
    allowedActions,
    blockText: canDecideNow || canRequestInformation ? null : blockText,
    pendingInfo,
    unknownOutcome,
    decided,
  };
}

export function hasPendingInformation(approval: Approval): boolean {
  return informationRequestIsOpen(approval);
}

// ---------------------------------------------------------------------------
// R12.8.2-G-D15 — Level-2 Decision Context derivations. Pure functions over
// the recorded approval view only: recorded facts, deterministic findings,
// missing/unknown information and confirmed system behaviour stay in
// separate categories. Nothing here invents scores, policies, evidence or
// authority; an absent recorded value is reported as unavailable.

export type ContextCategory = 'recorded' | 'deterministic' | 'missing' | 'unknown';

export type ContextFact = { category: ContextCategory; label: string; value: string };

export type DecisionAlternativeId = 'approve' | 'reject' | 'information';

export type AlternativeImplication = {
  kind: 'confirmed';
  text: string;
};

export type DecisionAlternative = {
  id: DecisionAlternativeId;
  label: string;
  eligible: boolean;
  unavailableReason: string | null;
  conditions: string[];
  implications: AlternativeImplication[];
};

export type RiskContextView = {
  available: boolean;
  bindingValid: boolean;
  assessmentId: string | null;
  assetLabel: string | null;
  likelihood: number | null;
  impact: number | null;
  score: number | null;
  level: string | null;
  levelLabel: string | null;
  methodVersion: string | null;
  createdAt: string | null;
  residual: { likelihood: number; impact: number; score: number; level: string | null; levelLabel: string | null } | null;
  controls: string | null;
  effectiveness: string | null;
  treatment: string | null;
  missingNotes: string[];
};

export type MissingInformationItem = {
  kind: 'required' | 'unavailable' | 'optional';
  text: string;
  // Suggested question draft for the governed form (human must review it;
  // empty means no contextual draft is offered for this item).
  askDraft: string;
};

export type ReadinessView = {
  informationState: 'available' | 'partial' | 'missing';
  informationNotes: string[];
  authorityState: 'eligible' | 'information-only' | 'blocked';
  canDecide: boolean;
  canRequestInformation: boolean;
  blockText: string | null;
};

export type PolicyContextView = {
  available: boolean;
  references: string[];
  findings: string[];
  restrictions: string[];
  requirements: string[];
  note: string;
};

export type EvidenceSummaryItem = {
  kind: 'asset' | 'assessment' | 'firewall' | 'event' | 'review-reason' | 'information-request';
  title: string;
  detail: string;
  meta: string | null;
};

function assessmentBindingValid(approval: Approval): boolean {
  if (!approval.assessment) return false;
  if (approval.review_block === 'BINDING_INVALID') return false;
  if (approval.asset) return approval.assessment.asset_id === approval.asset.id;
  return true;
}

export function riskContextView(approval: Approval | null): RiskContextView {
  const base: RiskContextView = {
    available: false, bindingValid: false, assessmentId: null, assetLabel: null,
    likelihood: null, impact: null, score: null, level: null, levelLabel: null,
    methodVersion: null, createdAt: null, residual: null,
    controls: null, effectiveness: null, treatment: null, missingNotes: [],
  };
  if (!approval) return { ...base, missingNotes: ['اختر طلبًا لعرض سياق المخاطر المسجّل.'] };
  const assessment = approval.assessment;
  if (!assessment) {
    return {
      ...base,
      missingNotes: ['لا يوجد تقييم مخاطر مرتبط مسجّل بهذا الطلب؛ لا تُحسب درجة بديلة في هذه المساحة.'],
    };
  }
  const bindingValid = assessmentBindingValid(approval);
  const residual = assessment.details?.residual ?? null;
  const missingNotes: string[] = [];
  if (!bindingValid) missingNotes.push('ارتباط التقييم بالأصل غير صالح حاليًا وفق بيانات الطلب المسجّلة.');
  if (!approval.asset) missingNotes.push('لا يوجد أصل مرتبط مسجّل بالطلب.');
  if (!residual) missingNotes.push('لا يوجد خطر متبقٍ مسجّل في تفاصيل هذا التقييم.');
  return {
    available: true,
    bindingValid,
    assessmentId: assessment.id,
    assetLabel: approval.asset ? `${approval.asset.name} · النسخة ${approval.asset.version}` : null,
    likelihood: assessment.likelihood,
    impact: assessment.impact,
    score: assessment.score,
    level: assessment.risk_level,
    levelLabel: riskLabels[assessment.risk_level] ?? assessment.risk_level,
    methodVersion: assessment.method_version,
    createdAt: assessment.created_at,
    residual: residual ? {
      likelihood: residual.likelihood, impact: residual.impact, score: residual.score,
      level: residual.risk_level, levelLabel: riskLabels[residual.risk_level] ?? residual.risk_level,
    } : null,
    controls: assessment.details?.controls ?? null,
    effectiveness: assessment.details?.effectiveness ?? null,
    treatment: assessment.details?.treatment ?? null,
    missingNotes,
  };
}

export function decisionIntelligenceFacts(approval: Approval | null): ContextFact[] {
  if (!approval) return [{ category: 'unknown', label: 'سياق القرار', value: 'اختر طلبًا من طابور المراجعات.' }];
  const facts: ContextFact[] = [
    { category: 'recorded', label: 'العملية المطلوب اعتمادها أو رفضها', value: approval.title },
    { category: 'recorded', label: 'مصدر الطلب', value: sourceProductLabel(approval) },
    {
      category: 'recorded', label: 'حالة الطلب الحالية',
      value: statusLabels[approval.derived_status] ?? approval.derived_status,
    },
    {
      category: 'recorded', label: 'سبب الإحالة إلى مراجعة بشرية',
      value: approval.review_reasons.length
        ? approval.review_reasons.map(code => reviewReasonLabels[code] ?? code).join(' · ')
        : 'لا سبب مسجّل في بيانات الطلب.',
    },
  ];
  if (approval.asset) {
    facts.push({
      category: 'recorded', label: 'الأصل المرتبط',
      value: `${approval.asset.name} · ${approval.asset.purpose} · التصنيف ${approval.asset.data_class} · النسخة ${approval.asset.version}`,
    });
  } else {
    facts.push({ category: 'missing', label: 'الأصل المرتبط', value: 'غير مسجّل بهذا الطلب.' });
  }
  if (approval.firewall) {
    facts.push({
      category: 'deterministic', label: 'نتيجة جدار الحماية المسجّلة',
      value: `${firewallLabels[approval.firewall.action] ?? approval.firewall.action}`
        + (approval.firewall.rule_id ? ` · القاعدة ${approval.firewall.rule_id}` : '')
        + (approval.firewall.reason ? ` · ${approval.firewall.reason}` : ''),
    });
  }
  const risk = riskContextView(approval);
  if (risk.available) {
    facts.push({
      category: 'deterministic', label: 'تقييم المخاطر المسجّل',
      value: `${risk.levelLabel} · ${risk.score}/9 · الاحتمالية ${risk.likelihood} · الأثر ${risk.impact}`
        + ` · ${risk.methodVersion}`,
    });
    if (risk.residual) {
      facts.push({
        category: 'deterministic', label: 'الخطر المتبقي المسجّل',
        value: `${risk.residual.levelLabel} · ${risk.residual.score}/9 · الاحتمالية ${risk.residual.likelihood} · الأثر ${risk.residual.impact}`,
      });
    }
  } else {
    facts.push({ category: 'missing', label: 'تقييم المخاطر', value: 'لا يوجد تقييم مرتبط مسجّل.' });
  }
  if (approval.description) {
    facts.push({ category: 'recorded', label: 'وصف الطلب المسجّل', value: approval.description });
  } else {
    facts.push({ category: 'missing', label: 'وصف الطلب', value: 'لا يوجد وصف إضافي مسجّل.' });
  }
  if (approval.review_block) {
    facts.push({
      category: 'recorded', label: 'قيد مانع من القرار',
      value: blockLabels[approval.review_block] ?? approval.review_block,
    });
  }
  return facts;
}

export function decisionReadinessView(
  approval: Approval | null,
  writable: boolean,
  unknownOutcome: boolean,
): ReadinessView {
  const authority = authorityView(approval, writable, unknownOutcome);
  if (!approval) {
    return {
      informationState: 'missing', informationNotes: ['اختر طلبًا لعرض جاهزية المعلومات.'],
      authorityState: 'blocked', canDecide: false, canRequestInformation: false,
      blockText: authority.blockText,
    };
  }
  const notes: string[] = [];
  if (!approval.asset) notes.push('الأصل المرتبط غير مسجّل.');
  if (!approval.assessment) notes.push('تقييم المخاطر المرتبط غير مسجّل.');
  if (!approval.description) notes.push('وصف الطلب غير مسجّل.');
  if (approval.assessment && !approval.assessment.details?.residual) notes.push('الخطر المتبقي غير مسجّل في التقييم.');
  if (approval.review_block === 'BINDING_INVALID') notes.push('ارتباط الأصل/التقييم غير صالح وفق البيانات المسجّلة.');
  if (hasPendingInformation(approval)) notes.push('يوجد طلب معلومات مفتوح لم تُستكمل إجابته بعد.');
  if (unknownOutcome) notes.push('توجد محاولة قرار سابقة نتيجتها غير مؤكدة.');
  const informationState: ReadinessView['informationState'] = notes.length === 0
    ? 'available' : (approval.asset && approval.assessment ? 'partial' : 'missing');
  if (informationState === 'available') notes.push('المعلومات المسجّلة الأساسية متاحة للمراجعة.');
  const authorityState: ReadinessView['authorityState'] = authority.canDecideNow
    ? 'eligible' : authority.canRequestInformation ? 'information-only' : 'blocked';
  return {
    informationState, informationNotes: notes, authorityState,
    canDecide: authority.canDecideNow,
    canRequestInformation: authority.canRequestInformation,
    blockText: authority.blockText,
  };
}

export function decisionAlternativesView(
  approval: Approval | null,
  writable: boolean,
  unknownOutcome: boolean,
): DecisionAlternative[] {
  const authority = authorityView(approval, writable, unknownOutcome);
  const decisionImplications: AlternativeImplication[] = [
    { kind: 'confirmed', text: 'يسجّل الخادم القرار وحالته على الطلب فقط؛ لا ينفّذ النظام عملية خارجية ولا يمنح صلاحية تنفيذ.' },
    { kind: 'confirmed', text: 'يُحفظ المبرّر المكتوب مع القرار المسجّل ويظهر في سجل الطلب.' },
  ];
  const decideReason = authority.canDecideNow ? null
    : authority.decided ? 'الطلب محسوم ولا يقبل قرارًا جديدًا.'
      : approval?.review_block ? (blockLabels[approval.review_block] ?? approval.review_block)
        : authority.blockText ?? 'القرار غير متاح لهذا الحساب الآن.';
  const infoReason = authority.canRequestInformation ? null
    : authority.pendingInfo ? 'يوجد طلب معلومات مفتوح؛ لا يمكن فتح طلب ثانٍ قبل اكتماله وفق العقد الحالي.'
      : authority.decided ? 'الطلب محسوم؛ لا يُفتح طلب معلومات على طلب مقفل.'
        : authority.blockText ?? 'طلب المعلومات غير متاح لهذا الحساب الآن.';
  return [
    {
      id: 'approve', label: 'الموافقة',
      eligible: authority.canDecideNow,
      unavailableReason: decideReason,
      conditions: ['مراجع مخوّل ومستقل عن مقدم الطلب', 'الطلب في حالة معلّقة وساري', 'ارتباط صالح بالأصل والتقييم عند وجودهما', 'مبرّر مكتوب يُراجع في حوار التأكيد'],
      implications: decisionImplications,
    },
    {
      id: 'reject', label: 'الرفض',
      eligible: authority.canDecideNow,
      unavailableReason: decideReason,
      conditions: ['مراجع مخوّل ومستقل عن مقدم الطلب', 'الطلب في حالة معلّقة وساري', 'ارتباط صالح بالأصل والتقييم عند وجودهما', 'مبرّر مكتوب يُراجع في حوار التأكيد'],
      implications: [
        ...decisionImplications,
        { kind: 'confirmed', text: 'يغلق الرفض الطلب بحالة مرفوض؛ لا يلغي المخاطر المسجّلة ولا يعدّل التقييم المرتبط.' },
      ],
    },
    {
      id: 'information', label: 'طلب معلومات إضافية',
      eligible: authority.canRequestInformation,
      unavailableReason: infoReason,
      conditions: ['الطلب معلّق وسارٍ', 'لا يوجد طلب معلومات مفتوح قائم', 'صاحب الطلب ليس مقدمه'],
      implications: [
        { kind: 'confirmed', text: 'يفتح طلب معلومات منظّمًا دون تغيير حالة الطلب ودون تسجيل قرار؛ ردّ الحصول على المعلومة يتم عبر مسار طلبات المعلومات القائم.' },
        { kind: 'confirmed', text: 'لا يمنع طلب المعلومات المفتوح تسجيل قرار لاحق وفق العقد الخادمي الحالي.' },
      ],
    },
  ];
}

export function missingInformationView(approval: Approval | null): MissingInformationItem[] {
  if (!approval) return [{ kind: 'unavailable', text: 'اختر طلبًا لعرض المعلومات الناقصة.', askDraft: '' }];
  const items: MissingInformationItem[] = [];
  if (!approval.asset) items.push({
    kind: 'unavailable',
    text: 'الأصل المرتبط بالطلب غير مسجّل؛ لا يمكن ربط المخاطر بأصل محدد من البيانات الحالية.',
    askDraft: 'يرجى تزويدنا ببيانات الأصل المرتبط بهذا الطلب ونسخته الحالية.',
  });
  if (!approval.assessment) items.push({
    kind: 'unavailable',
    text: 'تقييم المخاطر المرتبط غير مسجّل؛ سياق المخاطر غير متاح لهذا الطلب.',
    askDraft: 'يرجى تزويدنا بتقييم المخاطر المرتبط بهذا الطلب.',
  });
  if (approval.assessment && !approval.assessment.details?.residual) {
    items.push({
      kind: 'unavailable',
      text: 'الخطر المتبقي غير مسجّل في تفاصيل التقييم المرتبط.',
      askDraft: 'يرجى تزويدنا بالخطر المتبقي المسجل في تقييم المخاطر المرتبط.',
    });
  }
  if (!approval.description) items.push({
    kind: 'optional',
    text: 'وصف إضافي للطلب غير مسجّل؛ العنوان والأدلة المرتبطة هما المتاحان.',
    askDraft: 'يرجى إضافة وصف أوضح لنطاق الطلب المطلوب مراجعته.',
  });
  if (!approval.firewall) items.push({
    kind: 'optional',
    text: 'لا يوجد فحص جدار حماية مسجّل مرتبط بهذا الطلب.',
    askDraft: 'هل يوجد فحص جدار حماية مسجل مرتبط بهذا الطلب يمكن إرفاق نتيجته بالمراجعة؟',
  });
  const info = approval.information_request as
    | { state?: string | null; effective_state?: string | null; status?: string | null; questions?: string[] }
    | null | undefined;
  const state = info?.effective_state ?? info?.state ?? info?.status ?? null;
  if (info && state === 'OPEN') {
    items.push({
      kind: 'required',
      text: `طلب معلومات مفتوح بانتظار الرد: ${(info.questions ?? []).join(' · ') || 'أسئلة مسجّلة في مسار طلبات المعلومات.'}`,
      askDraft: '',
    });
  } else if (info && state) {
    items.push({ kind: 'optional', text: `آخر طلب معلومات مسجّل بحالة ${state}؛ هو تاريخ مكتمل لا تعليق قائم.`, askDraft: '' });
  }
  if (!items.length) items.push({
    kind: 'optional',
    text: 'لا توجد معلومات أساسية ناقصة في البيانات المسجّلة الحالية.',
    askDraft: '',
  });
  return items;
}

export function policyContextView(approval: Approval | null): PolicyContextView {
  if (!approval) {
    return { available: false, references: [], findings: [], restrictions: [], requirements: [], note: 'اختر طلبًا لعرض السياق التنظيمي المسجّل.' };
  }
  const reasons = approval.review_reasons.map(code => reviewReasonLabels[code] ?? code);
  const references: string[] = [];
  const restrictions: string[] = [];
  if (approval.firewall?.rule_id) references.push(approval.firewall.rule_id);
  if (approval.review_block) restrictions.push(blockLabels[approval.review_block] ?? approval.review_block);
  const requirements: string[] = [];
  if (approval.assessment) requirements.push('مراجعة بشرية وفق تقييم المخاطر المرتبط المسجّل.');
  if (approval.firewall) requirements.push(`معالجة نتيجة جدار الحماية المسجّلة (${firewallLabels[approval.firewall.action] ?? approval.firewall.action}).`);
  const findings = [...reasons];
  if (approval.assessment?.details?.treatment) findings.push(`المعالجة المسجّلة في التقييم: ${approval.assessment.details.treatment}`);
  const available = references.length > 0 || findings.length > 0 || restrictions.length > 0;
  return {
    available, references, findings, restrictions, requirements,
    note: available
      ? 'ينعكس هذا العرض من الحقول المسجّلة على الطلب فقط؛ لا يُستنتج منه حكم امتثال نهائي.'
      : 'لا توجد سياسة أو قاعدة مسجّلة مرتبطة بهذا الطلب في العقد الحالي.',
  };
}

export function evidenceSummaryView(approval: Approval | null): EvidenceSummaryItem[] {
  if (!approval) return [];
  const items: EvidenceSummaryItem[] = [];
  if (approval.asset) {
    items.push({
      kind: 'asset', title: 'الأصل المرتبط',
      detail: approval.asset.purpose,
      meta: `${approval.asset.name} · التصنيف ${approval.asset.data_class} · النسخة ${approval.asset.version}`,
    });
  }
  if (approval.assessment) {
    const a = approval.assessment;
    items.push({
      kind: 'assessment', title: 'تقييم المخاطر المرتبط',
      detail: `${riskLabels[a.risk_level] ?? a.risk_level} · ${a.score}/9 · الاحتمالية ${a.likelihood} · الأثر ${a.impact}`,
      meta: `${a.method_version} · ${a.created_at}`,
    });
  }
  if (approval.firewall) {
    items.push({
      kind: 'firewall', title: 'فحص جدار الحماية',
      detail: `${firewallLabels[approval.firewall.action] ?? approval.firewall.action}`
        + (approval.firewall.reason ? ` · ${approval.firewall.reason}` : ''),
      meta: `بصمة الدليل ${approval.firewall.evidence_hash}`,
    });
  }
  for (const event of approval.events) {
    items.push({
      kind: 'event', title: event.event_type,
      detail: typeof event.payload?.status === 'string' ? String(event.payload.status) : 'حدث مسجّل مرتبط بالطلب',
      meta: `#${event.sequence_no} · ${event.created_at}`,
    });
  }
  return items;
}

export type AdvisoryContextSnapshot = {
  approvalId: string;
  derivedStatus: string;
  assessmentId: string | null;
  context: string;
};

export function advisorySnapshotFor(approval: Approval | null): AdvisoryContextSnapshot | null {
  if (!approval) return null;
  return {
    approvalId: approval.id,
    derivedStatus: approval.derived_status,
    assessmentId: approval.assessment?.id ?? null,
    context: JSON.stringify({
      tenant: approval.tenant_id,
      title: approval.title,
      description: approval.description,
      asset: approval.asset,
      assessment: approval.assessment,
      firewall: approval.firewall,
      binding: approval.review_block,
      reasons: approval.review_reasons,
      expiresAt: approval.expires_at,
      informationRequest: approval.information_request,
      informationRequests: approval.information_requests,
      events: approval.events.filter(event => event.event_type !== 'approval.advisory.completed')
        .map(event => ({ ...event, integrity: eventIntegrity(approval, event) })),
    }, (_key, value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
    }),
  };
}

export function advisoryIsStale(
  snapshot: AdvisoryContextSnapshot | null,
  approval: Approval | null,
): boolean {
  if (!snapshot) return false;
  if (!approval) return true;
  return snapshot.approvalId !== approval.id
    || snapshot.derivedStatus !== approval.derived_status
    || snapshot.context !== advisorySnapshotFor(approval)?.context;
}

// ---------------------------------------------------------------------------
// R12.8.2-G-D16 — Level-3 Evidence Investigation derivations. Pure functions
// over the recorded approval view only. An inventory item is built solely
// from resources the server already linked to this approval (asset,
// assessment, firewall evidence, ledger events, recorded information
// responses). Integrity is claimed only where the tenant chain result
// covers the item's sequence; a recorded hash alone never implies VERIFIED,
// and resources without a hash in the contract stay UNAVAILABLE.

export type EvidenceKind = 'asset' | 'assessment' | 'firewall' | 'event' | 'information-response';

export const evidenceKindLabels: Record<EvidenceKind, string> = {
  asset: 'أصل مرتبط',
  assessment: 'تقييم مخاطر',
  firewall: 'نتيجة فحص جدار حماية',
  event: 'حدث سجل',
  'information-response': 'استجابة معلومات',
};

export type IntegrityState = 'VERIFIED' | 'NOT_VERIFIED' | 'VERIFICATION_FAILED' | 'UNAVAILABLE';

export const integrityStateLabels: Record<IntegrityState, string> = {
  VERIFIED: 'حدث ضمن نطاق التحقق',
  NOT_VERIFIED: 'غير مُتحقق منه',
  VERIFICATION_FAILED: 'فشل التحقق',
  UNAVAILABLE: 'التحقق غير متاح',
};

export type EvidenceProvenance =
  | 'recorded-resource' | 'deterministic' | 'recorded-event' | 'user-provided';

export const provenanceLabels: Record<EvidenceProvenance, string> = {
  'recorded-resource': 'مورد مسجّل في مساحة العمل (مرجع إلى مورد، لا حدث سجل بذاته)',
  deterministic: 'نتيجة حتمية مسجّلة بمنهجية موثقة في البيانات',
  'recorded-event': 'حدث سجل مسجّل ببصمة سلسلة',
  'user-provided': 'معلومة مقدّمة من مستخدم؛ ليست موثقة تشفيريًا بذاتها',
};

export type EvidenceItem = {
  ref: string;
  kind: EvidenceKind;
  title: string;
  detail: string;
  sourceLabel: string;
  relatedLabel: string | null;
  recordedAt: string | null;
  recordedVersion: string | null;
  sequenceNo: number | null;
  availability: 'available' | 'unavailable' | 'restricted';
  availabilityNote: string | null;
  provenance: EvidenceProvenance;
  integrityState: IntegrityState;
  integrityHash: string | null;
  integrityNote: string;
  relationships: string[];
  linkKind: 'assessment' | 'event' | 'firewall' | null;
  linkId: string | null;
};

export type EvidenceFilter = {
  query: string;
  kind: '' | EvidenceKind;
  sort: 'recent' | 'oldest' | 'kind';
};

export const INTEGRITY_NOTES: Record<IntegrityState, string> = {
  VERIFIED: 'تطابقت بصمة الحدث مع سلسلة السجل المسجلة عند القراءة. لا يمتد هذا الادعاء إلى ما خارج السجل.',
  NOT_VERIFIED: 'لا يوجد تحقق يثبت تغطية هذا الدليل في قراءة السجل الحالية.',
  VERIFICATION_FAILED: 'أوقف محرك التحقق فحص السلسلة عند هذا الحدث.',
  UNAVAILABLE: 'لا توجد بصمة تشفيرية لهذا المورد في العقد الحالي؛ لا يُدّعى توثيقه تشفيريًا.',
};

function matchingEventCoverage(approval: Approval, event: ApprovalEvent) {
  const coverage = approval.ledger_integrity?.event_coverage;
  if (!Array.isArray(coverage)) return undefined;
  return coverage.find(row => row != null && row.id === event.id && row.hash === event.hash
    && row.sequence_no === event.sequence_no && row.tenant_id === approval.tenant_id);
}

export function eventIntegrity(approval: Approval, event: ApprovalEvent | null): IntegrityState {
  const integrity = approval.ledger_integrity;
  if (!event || !integrity || !event.id || !/^[0-9a-f]{64}$/.test(event.hash)
    || event.tenant_id !== approval.tenant_id || !Number.isSafeInteger(event.sequence_no)
    || event.sequence_no < 1 || !Number.isSafeInteger(integrity.checked) || integrity.checked < 0) {
    return 'NOT_VERIFIED';
  }
  const anchor = matchingEventCoverage(approval, event);
  if (!anchor || !Number.isSafeInteger(anchor.position) || anchor.position < 0) return 'NOT_VERIFIED';
  if (integrity.state === 'BLOCKED' && anchor.position === integrity.index
    && anchor.position === integrity.checked) return 'VERIFICATION_FAILED';
  if ((integrity.state === 'VERIFIED' || integrity.state === 'BLOCKED')
    && anchor.position < integrity.checked && event.sequence_no === anchor.position + 1) return 'VERIFIED';
  return 'NOT_VERIFIED';
}

function eventOutcomeText(event: Approval['events'][number]): string | null {
  const status = event.payload?.status;
  const decision = event.payload?.decision;
  const parts = [
    typeof status === 'string' ? `الحالة المسجلة ${status}` : null,
    typeof decision === 'string' ? `القرار المسجل ${decision}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

export function evidenceInventory(approval: Approval | null): EvidenceItem[] {
  if (!approval) return [];
  const items: EvidenceItem[] = [];

  if (approval.asset) {
    const asset = approval.asset;
    items.push({
      ref: `asset:${asset.id}`,
      kind: 'asset',
      title: 'الأصل المرتبط',
      detail: asset.purpose,
      sourceLabel: 'مساحة العمل · سجل الأصول',
      relatedLabel: `${asset.name} · التصنيف ${asset.data_class}`,
      recordedAt: null,
      recordedVersion: `النسخة ${asset.version}`,
      sequenceNo: null,
      availability: 'available',
      availabilityNote: null,
      provenance: 'recorded-resource',
      integrityState: 'UNAVAILABLE',
      integrityHash: null,
      integrityNote: INTEGRITY_NOTES.UNAVAILABLE,
      relationships: [
        approval.assessment?.asset_id === asset.id
          ? 'مرتبط بتقييم المخاطر المسجّل'
          : 'علاقة الطلب بالأصل مسجلة في بيانات الطلب',
      ],
      linkKind: null,
      linkId: asset.id,
    });
  }

  if (approval.assessment) {
    const assessment = approval.assessment;
    const bindingValid = assessmentBindingValid(approval);
    items.push({
      ref: `assessment:${assessment.id}`,
      kind: 'assessment',
      title: 'تقييم المخاطر المرتبط',
      detail: `${riskLabels[assessment.risk_level] ?? assessment.risk_level} · ${assessment.score}/9 · الاحتمالية ${assessment.likelihood} · الأثر ${assessment.impact}`,
      sourceLabel: 'محرك المخاطر · تقييم مسجّل',
      relatedLabel: approval.asset ? `الأصل: ${approval.asset.name}` : 'لا أصل مرتبط مسجل',
      recordedAt: assessment.created_at,
      recordedVersion: assessment.method_version,
      sequenceNo: null,
      availability: bindingValid ? 'available' : 'restricted',
      availabilityNote: bindingValid ? null : 'ارتباط التقييم بالأصل غير صالح في البيانات الحالية؛ يُعرض القيد ولا يُستخدم كدليل قرار سليم الارتباط.',
      provenance: 'deterministic',
      integrityState: 'UNAVAILABLE',
      integrityHash: null,
      integrityNote: INTEGRITY_NOTES.UNAVAILABLE,
      relationships: [
        approval.asset
          ? (assessment.asset_id === approval.asset.id ? 'مرتبط بالأصل المسجّل' : 'معرّف الأصل في التقييم لا يطابق الأصل المرتبط بالطلب')
          : 'لا أصل مرتبط مسجل بالطلب',
      ],
      linkKind: 'assessment',
      linkId: assessment.id,
    });
  }

  if (approval.firewall) {
    const firewall = approval.firewall;
    const anchor = approval.events.find(event =>
      Boolean(firewall.evidence_event && firewall.evidence_hash && firewall.check_id)
      && event.id === firewall.evidence_event && event.hash === firewall.evidence_hash
      && event.tenant_id === approval.tenant_id && event.event_type === 'firewall.checked'
      && event.payload?.correlation_id === approval.id && event.payload?.check_id === firewall.check_id) ?? null;
    const state = eventIntegrity(approval, anchor);
    items.push({
      ref: `firewall:${firewall.evidence_event}`,
      kind: 'firewall',
      title: 'فحص جدار الحماية',
      detail: [
        `القرار ${firewallLabels[firewall.action] ?? firewall.action}`,
        firewall.reason ? `السبب: ${firewall.reason}` : null,
      ].filter(Boolean).join(' · '),
      sourceLabel: 'AI Firewall · فحص مسجّل',
      relatedLabel: `القاعدة ${firewall.rule_id}${firewall.rule_version != null ? ` · النسخة ${firewall.rule_version}` : ''}`,
      recordedAt: firewall.checked_at,
      recordedVersion: firewall.rule_version != null ? `النسخة ${firewall.rule_version}` : null,
      sequenceNo: anchor?.sequence_no ?? null,
      availability: anchor ? 'available' : 'restricted',
      availabilityNote: anchor ? null : 'تعذر إثبات ارتباط فحص جدار الحماية بحدث هذا الطلب.',
      provenance: 'recorded-event',
      integrityState: state,
      integrityHash: firewall.evidence_hash,
      integrityNote: INTEGRITY_NOTES[state],
      relationships: [
        anchor ? 'حدث السجل المرتبط ظاهر في الخط الزمني أدناه' : 'بصمة الدليل مسجلة دون حدث مقابل ظاهر في أحداث هذا الطلب',
      ],
      linkKind: anchor ? 'firewall' : null,
      linkId: anchor ? firewall.check_id ?? null : null,
    });
  }

  for (const event of approval.events) {
    const state = eventIntegrity(approval, event);
    const relationships: string[] = [];
    if (event.payload?.approval_id === approval.id) relationships.push('مسجّل على الطلب مباشرة');
    if (approval.assessment && event.payload?.assessment_id === approval.assessment.id) {
      relationships.push('مرتبط بتقييم المخاطر المسجّل');
    }
    if (event.payload?.correlation_id === approval.id && event.payload?.approval_id !== approval.id) {
      relationships.push('مرتبط عبر معرّف الارتباط المسجّل');
    }
    if (!relationships.length) relationships.push('ضمن أحداث الطلب المرتبطة المسجلة');
    items.push({
      ref: `event:${event.id}`,
      kind: 'event',
      title: eventLabels[event.event_type] ?? event.event_type,
      detail: eventOutcomeText(event) ?? 'حدث مسجّل مرتبط بالطلب',
      sourceLabel: 'سجل الأدلة · حدث مسجّل',
      relatedLabel: event.event_type,
      recordedAt: event.created_at,
      recordedVersion: `#${event.sequence_no}`,
      sequenceNo: event.sequence_no,
      availability: 'available',
      availabilityNote: null,
      provenance: 'recorded-event',
      integrityState: state,
      integrityHash: event.hash,
      integrityNote: INTEGRITY_NOTES[state],
      relationships,
      linkKind: 'event',
      linkId: event.id,
    });
  }

  for (const request of informationLifecycleView(approval)) {
    if (request.effectiveState !== 'RESPONDED' || !request.responseText) continue;
    items.push({
      ref: `info-response:${request.id}`,
      kind: 'information-response',
      title: 'استجابة معلومات مسجّلة',
      detail: request.responseText,
      sourceLabel: 'تبادل معلومات محكوم · رد بشري مسجّل',
      relatedLabel: `الطلب ${request.id.slice(0, 8)}`,
      recordedAt: request.respondedAt,
      recordedVersion: null,
      sequenceNo: null,
      availability: 'available',
      availabilityNote: null,
      provenance: 'user-provided',
      integrityState: 'UNAVAILABLE',
      integrityHash: null,
      integrityNote: INTEGRITY_NOTES.UNAVAILABLE,
      relationships: ['رد على طلب معلومات مسجّل لهذا الطلب'],
      linkKind: null,
      linkId: request.id,
    });
  }

  return items;
}

export function filterEvidence(items: EvidenceItem[], filter: EvidenceFilter): EvidenceItem[] {
  const query = filter.query.trim().toLowerCase();
  const filtered = items.filter(item => {
    if (filter.kind && item.kind !== filter.kind) return false;
    if (!query) return true;
    return [item.title, item.detail, item.sourceLabel, item.relatedLabel, item.ref]
      .some(value => String(value ?? '').toLowerCase().includes(query));
  });
  const time = (item: EvidenceItem) => item.recordedAt ? Date.parse(item.recordedAt) || 0 : 0;
  const sorted = [...filtered];
  if (filter.sort === 'oldest') {
    sorted.sort((a, b) => time(a) - time(b) || (a.sequenceNo ?? 0) - (b.sequenceNo ?? 0));
  } else if (filter.sort === 'kind') {
    sorted.sort((a, b) => a.kind.localeCompare(b.kind) || time(b) - time(a));
  } else {
    sorted.sort((a, b) => time(b) - time(a) || (b.sequenceNo ?? 0) - (a.sequenceNo ?? 0));
  }
  return sorted;
}

export type TimelineItem = {
  ref: string;
  sequenceNo: number;
  eventType: string;
  label: string;
  recordedAt: string;
  hash: string;
  previousHash: string | null;
  outcomeText: string | null;
  direct: boolean;
  integrityState: IntegrityState;
};

export function timelineView(approval: Approval | null): TimelineItem[] {
  if (!approval) return [];
  return [...approval.events]
    .sort((a, b) => a.sequence_no - b.sequence_no || Date.parse(a.created_at) - Date.parse(b.created_at))
    .map(event => ({
      ref: `event:${event.id}`,
      sequenceNo: event.sequence_no,
      eventType: event.event_type,
      label: eventLabels[event.event_type] ?? event.event_type,
      recordedAt: event.created_at,
      hash: event.hash,
      previousHash: event.previous_hash ?? null,
      outcomeText: eventOutcomeText(event),
      direct: event.payload?.approval_id === approval.id,
      integrityState: eventIntegrity(approval, event),
    }));
}

export type InformationLifecycleItem = {
  id: string;
  effectiveState: string;
  questions: string[];
  rationale: string | null;
  requestedAt: string | null;
  dueAt: string | null;
  respondedAt: string | null;
  responseText: string | null;
  responseEvidenceCount: number;
};

export function informationLifecycleView(approval: Approval | null): InformationLifecycleItem[] {
  if (!approval) return [];
  const rows = approval.information_requests
    ?? (approval.information_request ? [approval.information_request] : []);
  const time = (value: string | null | undefined) => value ? Date.parse(value) || 0 : 0;
  return [...rows]
    .sort((a, b) => time(a.requested_at) - time(b.requested_at))
    .map(row => {
      const effective = informationState(row);
      return {
        id: row.id,
        effectiveState: effective,
        questions: row.questions ?? [],
        rationale: row.rationale ?? null,
        requestedAt: row.requested_at ?? null,
        dueAt: row.due_at ?? null,
        respondedAt: row.responded_at ?? null,
        responseText: effective === 'RESPONDED' && typeof row.response === 'string' ? row.response : null,
        responseEvidenceCount: Array.isArray(row.response_evidence) ? row.response_evidence.length : 0,
      };
    });
}

export type EvidenceComparison = {
  mode: 'comparable' | 'fieldwise' | 'non-comparable';
  comparable: boolean;
  note: string;
  rows: Array<{ field: string; first: string; second: string }>;
};

export function compareEvidence(first: EvidenceItem, second: EvidenceItem): EvidenceComparison {
  const sameKind = first.kind === second.kind;
  const available = first.availability === 'available' && second.availability === 'available';
  const comparable = available && sameKind && first.ref === second.ref && first.sourceLabel === second.sourceLabel
    && first.relatedLabel === second.relatedLabel && first.recordedVersion != null
    && first.recordedVersion === second.recordedVersion && first.detail === second.detail;
  const mode = comparable ? 'comparable' : available && sameKind ? 'fieldwise' : 'non-comparable';
  const field = (label: string, pick: (item: EvidenceItem) => string | null) => ({
    field: label,
    first: pick(first) ?? 'غير مسجّل',
    second: pick(second) ?? 'غير مسجّل',
  });
  return {
    comparable,
    mode,
    note: {
      comparable: 'الحقول تخص المرجع والنسخة المسجّلين نفسيهما.',
      fieldwise: 'الحقول المعروضة للاطلاع. لا تتوفر علاقة مسجّلة تثبت تكافؤ السياق.',
      'non-comparable': 'المصدران غير قابلين للمقارنة الموضوعية في هذا السياق.',
    }[mode],
    rows: [
      field('النوع', item => evidenceKindLabels[item.kind]),
      field('المصدر', item => item.sourceLabel),
      field('وقت التسجيل', item => item.recordedAt),
      field('النسخة المسجلة', item => item.recordedVersion),
      field('حالة التوفر', item => item.availability === 'available' ? 'متاح' : item.availability === 'restricted' ? 'مقيد الارتباط' : 'غير متاح'),
      field('حالة السلامة', item => integrityStateLabels[item.integrityState]),
    ],
  };
}

// ---------------------------------------------------------------------------
// R12.8.2-G-D17 — Level-4 Technical Audit & Traceability derivations. Pure
// functions over the recorded approval view only. Every identifier, timestamp,
// policy version, hash and inference field is copied from a recorded server
// field; absent values stay null/unavailable and relationships are emitted
// only where a recorded field establishes the link. The sanitized metadata
// view is allowlisted and never carries free text or secret-shaped values.

export const AUDIT_SANITIZATION_VERSION = 'gd17-audit-metadata-v1';

const AUDIT_SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const AUDIT_TOKEN = /^[\x21-\x7E]{1,160}$/;
const AUDIT_SECRET_VALUE = /(?:^|[^A-Za-z0-9])(?:bearer\s|sk-[A-Za-z0-9]|gsk_|pk_[A-Za-z0-9]|ghp_|xox[baprs]-)|(?:^|[^A-Za-z0-9])(?:api[_-]?key|secret|password|passwd|token|authorization|cookie)(?:$|[^A-Za-z0-9])/i;

function auditString(value: unknown, max = 200): string | null {
  if (typeof value !== 'string') return null;
  if (/[\x00-\x1f\x7f]/.test(value)) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

function auditNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function auditTimestamp(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(trimmed)) return null;
  return Number.isFinite(Date.parse(trimmed)) ? trimmed : null;
}

function eventEnvelope(event: ApprovalEvent): Record<string, unknown> {
  const env = event.payload?.event;
  return env && typeof env === 'object' && !Array.isArray(env) ? env as Record<string, unknown> : {};
}

function eventPolicyVersion(event: ApprovalEvent): string | null {
  return auditString(eventEnvelope(event).policy_version, 80) ?? auditString(event.payload?.policy_version, 80);
}

function scopedAuditEvents(approval: Approval): ApprovalEvent[] {
  return approval.events.filter(event => Boolean(approval.tenant_id)
    && event.tenant_id === approval.tenant_id
    && typeof event.id === 'string' && AUDIT_SAFE_ID.test(event.id) && safeAuditScalar(event.id)
    && typeof event.event_type === 'string' && safeAuditScalar(event.event_type)
    && (eventEnvelope(event).tenant_id == null || eventEnvelope(event).tenant_id === approval.tenant_id));
}

function isAdvisoryEvent(event: ApprovalEvent): boolean {
  return event.event_type === 'approval.advisory.completed' || /\.advisory\.completed$/.test(event.event_type);
}

export type AuditIdentifierKind =
  | 'approval' | 'tenant' | 'actor' | 'asset' | 'assessment'
  | 'firewall' | 'event' | 'information-request' | 'inference' | 'workflow';

export type AuditIdentifier = {
  kind: AuditIdentifierKind;
  label: string;
  value: string;
  source: string;
};

export function auditIdentifiers(approval: Approval | null): AuditIdentifier[] {
  if (!approval) return [];
  const rows: AuditIdentifier[] = [];
  const seen = new Set<string>();
  const add = (kind: AuditIdentifierKind, label: string, value: unknown, source: string) => {
    const text = auditString(value, 128);
    if (!text || !AUDIT_SAFE_ID.test(text) || !safeAuditScalar(text)) return;
    const key = `${kind}:${text}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ kind, label, value: text, source });
  };
  add('approval', 'معرّف طلب المراجعة', approval.id, 'approval.id');
  add('tenant', 'معرّف المستأجر', approval.tenant_id, 'approval.tenant_id');
  add('actor', 'مقدّم الطلب', approval.requested_by, 'approval.requested_by');
  add('actor', 'الفاعل الذي سجّل القرار', approval.decided_by, 'approval.decided_by');
  add('approval', 'معرّف السيناريو الاصطناعي', approval.scenario, 'approval.scenario');
  add('asset', 'معرّف الأصل', approval.asset?.id, 'approval.asset.id');
  add('assessment', 'معرّف التقييم', approval.assessment?.id, 'approval.assessment.id');
  add('firewall', 'معرّف فحص جدار الحماية', approval.firewall?.check_id, 'approval.firewall.check_id');
  add('event', 'حدث دليل جدار الحماية', approval.firewall?.evidence_event, 'approval.firewall.evidence_event');
  for (const event of [...scopedAuditEvents(approval)].sort((a, b) => a.sequence_no - b.sequence_no)) {
    add('event', `حدث #${event.sequence_no} · ${event.event_type}`, event.id, 'approval.events[].id');
    add('workflow', `مسار العمل في الحدث #${event.sequence_no}`,
      event.payload?.workflow_id ?? eventEnvelope(event).workflow_id, 'payload.workflow_id');
    if (isAdvisoryEvent(event)) {
      add('inference', `مرجع الاستدلال في الحدث #${event.sequence_no}`,
        event.payload?.inference_id, 'payload.inference_id');
    }
  }
  const requests = approval.information_requests ?? (approval.information_request ? [approval.information_request] : []);
  for (const request of requests) add('information-request', 'معرّف طلب المعلومات', request.id, 'information_requests[].id');
  return rows;
}

export type AuditTimestamp = {
  label: string;
  iso: string;
  source: string;
};

export function auditTimestamps(approval: Approval | null): AuditTimestamp[] {
  if (!approval) return [];
  const rows: AuditTimestamp[] = [];
  const add = (label: string, value: unknown, source: string) => {
    const iso = auditTimestamp(value);
    if (!iso) return;
    rows.push({ label, iso, source });
  };
  add('إنشاء الطلب', approval.created_at, 'approval.created_at');
  add('تسجيل القرار البشري', approval.decided_at, 'approval.decided_at');
  add('انتهاء صلاحية الطلب', approval.expires_at, 'approval.expires_at');
  add('إنشاء تقييم المخاطر', approval.assessment?.created_at, 'approval.assessment.created_at');
  add('تسجيل فحص جدار الحماية', approval.firewall?.checked_at, 'approval.firewall.checked_at');
  const requests = approval.information_requests ?? (approval.information_request ? [approval.information_request] : []);
  for (const request of requests) {
    const short = request.id.slice(0, 8);
    add(`إنشاء طلب معلومات ${short}`, request.requested_at, 'information_requests[].requested_at');
    add(`مهلة طلب معلومات ${short}`, request.due_at, 'information_requests[].due_at');
    add(`الرد على طلب معلومات ${short}`, request.responded_at, 'information_requests[].responded_at');
  }
  for (const event of [...scopedAuditEvents(approval)].sort((a, b) => a.sequence_no - b.sequence_no)) {
    add(`حدث #${event.sequence_no} · ${event.event_type}`, event.created_at, 'approval.events[].created_at');
  }
  return rows;
}

export type AuditPolicyVersion = {
  label: string;
  value: string | null;
  recorded: boolean;
  sources: string[];
};

export function auditPolicyVersions(approval: Approval | null): AuditPolicyVersion[] {
  if (!approval) return [];
  const group = (map: Map<string, string[]>, value: string | null, source: string) => {
    if (!value) return;
    map.set(value, [...(map.get(value) ?? []), source]);
  };
  const eventPolicies = new Map<string, string[]>();
  const eventVersions = new Map<string, string[]>();
  const promptVersions = new Map<string, string[]>();
  const promptLibraries = new Map<string, string[]>();
  for (const event of [...scopedAuditEvents(approval)].sort((a, b) => a.sequence_no - b.sequence_no)) {
    const source = `#${event.sequence_no} ${event.event_type}`;
    group(eventPolicies, eventPolicyVersion(event), source);
    group(eventVersions, auditString(eventEnvelope(event).event_version, 40), source);
    if (isAdvisoryEvent(event)) {
      group(promptVersions, auditString(event.payload?.prompt_version, 80), source);
      group(promptLibraries, auditString(event.payload?.prompt_library_version, 80), source);
    }
  }
  const rows: AuditPolicyVersion[] = [];
  const pushGroup = (label: string, map: Map<string, string[]>) => {
    if (!map.size) {
      rows.push({ label, value: null, recorded: false, sources: [] });
      return;
    }
    for (const [value, sources] of [...map.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      rows.push({ label, value, recorded: true, sources });
    }
  };
  pushGroup('إصدار سياسة الأحداث المسجّل', eventPolicies);
  pushGroup('إصدار نموذج الحدث المسجّل', eventVersions);
  rows.push({
    label: 'منهجية تقييم المخاطر',
    value: auditString(approval.assessment?.method_version, 80),
    recorded: Boolean(approval.assessment?.method_version),
    sources: approval.assessment ? [`تقييم ${approval.assessment.id.slice(0, 8)}`] : [],
  });
  const firewall = approval.firewall;
  const firewallValue = firewall
    ? [auditString(firewall.rule_id, 120),
      firewall.rule_version != null ? `النسخة ${firewall.rule_version}` : null].filter(Boolean).join(' · ') || null
    : null;
  rows.push({
    label: 'قاعدة جدار الحماية وإصدارها',
    value: firewallValue,
    recorded: Boolean(firewallValue),
    sources: firewall ? [`فحص ${(firewall.check_id ?? firewall.evidence_event ?? '').slice(0, 8)}`] : [],
  });
  pushGroup('إصدار موجّه الاستدلال الاستشاري', promptVersions);
  pushGroup('مكتبة الموجّهات الاستشارية', promptLibraries);
  return rows;
}

export type AuditDecisionEvent = {
  ref: string;
  sequenceNo: number;
  hash: string;
  integrityState: IntegrityState;
};

export type AuditAccountability = {
  status: string;
  derivedStatus: string;
  decision: string | null;
  decisionLabel: string | null;
  decidedBy: string | null;
  requestedBy: string | null;
  decidedAt: string | null;
  reason: string | null;
  deciderIsRequester: boolean | null;
  reviewBlock: string | null;
  blockText: string | null;
  canDecide: boolean;
  isRequester: boolean;
  decisionEvent: AuditDecisionEvent | null;
  recorded: boolean;
};

export function auditAccountability(approval: Approval | null): AuditAccountability | null {
  if (!approval) return null;
  const decision = approval.decision;
  const decidedEvent = decision
    ? [...scopedAuditEvents(approval)]
      .filter(event => event.event_type === 'approval.decided' && event.payload?.decision === decision)
      .sort((a, b) => b.sequence_no - a.sequence_no)[0] ?? null
    : null;
  return {
    status: approval.status,
    derivedStatus: approval.derived_status,
    decision: decision ?? null,
    decisionLabel: decision ? decisionLabels[decision] ?? decision : null,
    decidedBy: auditString(approval.decided_by, 128),
    requestedBy: auditString(approval.requested_by, 128),
    decidedAt: auditTimestamp(approval.decided_at),
    reason: typeof approval.reason === 'string' && approval.reason.length > 0 ? approval.reason : null,
    deciderIsRequester: approval.decided_by && approval.requested_by
      ? approval.decided_by === approval.requested_by : null,
    reviewBlock: approval.review_block,
    blockText: approval.review_block ? blockLabels[approval.review_block] ?? approval.review_block : null,
    canDecide: approval.can_decide,
    isRequester: approval.is_requester,
    decisionEvent: decidedEvent ? {
      ref: `event:${decidedEvent.id}`,
      sequenceNo: decidedEvent.sequence_no,
      hash: decidedEvent.hash,
      integrityState: eventIntegrity(approval, decidedEvent),
    } : null,
    recorded: Boolean(decision),
  };
}

export type AuditFact = { label: string; value: string; ltr?: boolean };

export type AuditNodeKind =
  | 'approval' | 'asset' | 'assessment' | 'firewall' | 'event' | 'information-request' | 'workflow';

export type AuditNode = {
  ref: string;
  kind: AuditNodeKind;
  label: string;
  detail: string;
  recordedAt: string | null;
  sequenceNo: number | null;
  integrityState: IntegrityState | null;
  facts: AuditFact[];
};

export type AuditEdge = { from: string; to: string; basis: string };
export type AuditUnconfirmedRelation = { from: string; to: string; reason: string };

export type AuditTimelineEntry = {
  ref: string;
  sequenceNo: number;
  eventType: string;
  label: string;
  recordedAt: string;
  chainLink: 'first' | 'matched' | 'mismatch' | 'unknown';
  integrityState: IntegrityState;
};

export type AuditRelationships = {
  nodes: AuditNode[];
  edges: AuditEdge[];
  unconfirmed: AuditUnconfirmedRelation[];
  timeline: AuditTimelineEntry[];
};

export function auditRelationships(approval: Approval | null): AuditRelationships {
  if (!approval) return { nodes: [], edges: [], unconfirmed: [], timeline: [] };
  const nodes: AuditNode[] = [];
  const edges: AuditEdge[] = [];
  const unconfirmed: AuditUnconfirmedRelation[] = [];
  const approvalRef = `approval:${approval.id}`;
  nodes.push({
    ref: approvalRef,
    kind: 'approval',
    label: 'طلب المراجعة',
    detail: approval.title,
    recordedAt: auditTimestamp(approval.created_at),
    sequenceNo: null,
    integrityState: null,
    facts: [
      { label: 'الحالة المسجّلة', value: statusLabels[approval.derived_status] ?? approval.derived_status },
      { label: 'القرار المسجّل', value: approval.decision ? decisionLabels[approval.decision] ?? approval.decision : 'لم يُسجّل' },
      { label: 'معرّف الطلب', value: approval.id, ltr: true },
    ],
  });

  if (approval.asset) {
    const assetRef = `asset:${approval.asset.id}`;
    nodes.push({
      ref: assetRef,
      kind: 'asset',
      label: 'الأصل المرتبط',
      detail: approval.asset.name,
      recordedAt: null,
      sequenceNo: null,
      integrityState: 'UNAVAILABLE',
      facts: [
        { label: 'معرّف الأصل', value: approval.asset.id, ltr: true },
        { label: 'التصنيف', value: approval.asset.data_class },
        { label: 'النسخة', value: String(approval.asset.version) },
      ],
    });
    edges.push({ from: approvalRef, to: assetRef, basis: 'approval.asset_id' });
  }

  if (approval.assessment) {
    const assessmentRef = `assessment:${approval.assessment.id}`;
    nodes.push({
      ref: assessmentRef,
      kind: 'assessment',
      label: 'تقييم المخاطر',
      detail: `${riskLabels[approval.assessment.risk_level] ?? approval.assessment.risk_level} · ${approval.assessment.score}/9`,
      recordedAt: auditTimestamp(approval.assessment.created_at),
      sequenceNo: null,
      integrityState: 'UNAVAILABLE',
      facts: [
        { label: 'معرّف التقييم', value: approval.assessment.id, ltr: true },
        { label: 'معرّف الأصل في التقييم', value: approval.assessment.asset_id, ltr: true },
        { label: 'المنهجية', value: approval.assessment.method_version },
      ],
    });
    edges.push({ from: approvalRef, to: assessmentRef, basis: 'approval.assessment_id' });
    if (approval.asset) {
      if (approval.assessment.asset_id === approval.asset.id) {
        edges.push({ from: assessmentRef, to: `asset:${approval.asset.id}`, basis: 'assessment.asset_id' });
      } else {
        unconfirmed.push({
          from: assessmentRef,
          to: `asset:${approval.asset.id}`,
          reason: 'assessment.asset_id لا يطابق معرّف الأصل المرتبط بالطلب.',
        });
      }
    }
  }

  const sortedEvents = [...scopedAuditEvents(approval)]
    .sort((a, b) => a.sequence_no - b.sequence_no || Date.parse(a.created_at) - Date.parse(b.created_at));

  let firewallRef: string | null = null;
  if (approval.firewall) {
    const firewall = approval.firewall;
    firewallRef = `firewall:${firewall.check_id ?? firewall.evidence_event}`;
    const anchor = sortedEvents.find(event =>
      Boolean(firewall.evidence_event && firewall.evidence_hash && firewall.check_id)
      && event.id === firewall.evidence_event && event.hash === firewall.evidence_hash
      && event.tenant_id === approval.tenant_id && event.event_type === 'firewall.checked'
      && event.payload?.correlation_id === approval.id && event.payload?.check_id === firewall.check_id) ?? null;
    nodes.push({
      ref: firewallRef,
      kind: 'firewall',
      label: 'فحص جدار الحماية',
      detail: firewallLabels[firewall.action] ?? firewall.action,
      recordedAt: auditTimestamp(firewall.checked_at),
      sequenceNo: anchor?.sequence_no ?? null,
      integrityState: anchor ? eventIntegrity(approval, anchor) : 'NOT_VERIFIED',
      facts: [
        { label: 'معرّف الفحص', value: firewall.check_id ?? 'غير مسجّل', ltr: Boolean(firewall.check_id) },
        { label: 'القاعدة', value: firewall.rule_id ?? 'غير مسجّلة', ltr: Boolean(firewall.rule_id) },
        { label: 'بصمة الدليل', value: firewall.evidence_hash, ltr: true },
      ],
    });
    if (anchor) {
      edges.push({ from: approvalRef, to: firewallRef, basis: 'payload.correlation_id + payload.check_id' });
      edges.push({ from: `event:${anchor.id}`, to: firewallRef, basis: 'event.id = firewall.evidence_event + hash' });
    } else {
      unconfirmed.push({
        from: approvalRef,
        to: firewallRef,
        reason: 'تعذر إثبات ارتباط فحص جدار الحماية بحدث هذا الطلب عبر معرّف الفحص والارتباط والبصمة.',
      });
    }
  }

  const requests = approval.information_requests ?? (approval.information_request ? [approval.information_request] : []);
  for (const request of requests) {
    const infoRef = `info:${request.id}`;
    nodes.push({
      ref: infoRef,
      kind: 'information-request',
      label: 'طلب معلومات',
      detail: request.effective_state ?? request.state ?? 'حالة غير معروفة',
      recordedAt: auditTimestamp(request.requested_at),
      sequenceNo: null,
      integrityState: 'UNAVAILABLE',
      facts: [
        { label: 'معرّف الطلب', value: request.id, ltr: true },
        { label: 'الحالة الفعلية', value: request.effective_state ?? request.state ?? 'غير معروفة' },
      ],
    });
    if (request.approval_id === approval.id) {
      edges.push({ from: approvalRef, to: infoRef, basis: 'information_requests[].approval_id' });
    } else {
      unconfirmed.push({
        from: approvalRef,
        to: infoRef,
        reason: request.approval_id
          ? 'information_requests[].approval_id لا يطابق معرّف الطلب.'
          : 'لم يُسجّل approval_id في صف طلب المعلومات.',
      });
    }
  }

  const workflowRefs = new Map<string, string>();
  for (const event of sortedEvents) {
    const envelope = eventEnvelope(event);
    const eventRef = `event:${event.id}`;
    const state = eventIntegrity(approval, event);
    const facts: AuditFact[] = [
      { label: 'نوع الحدث', value: event.event_type },
      { label: 'التسلسل', value: `#${event.sequence_no}` },
      { label: 'البصمة', value: event.hash, ltr: true },
      { label: 'بصمة الحدث السابق', value: event.previous_hash ?? 'لا توجد', ltr: Boolean(event.previous_hash) },
    ];
    const policy = eventPolicyVersion(event);
    if (policy) facts.push({ label: 'إصدار السياسة', value: policy });
    const actor = auditString(envelope.actor_ref, 128);
    if (actor) facts.push({ label: 'الفاعل المسجّل', value: actor, ltr: true });
    const tenant = auditString(event.tenant_id, 64);
    if (tenant) facts.push({ label: 'المستأجر', value: tenant, ltr: true });
    const origin = auditString(envelope.product_origin, 64);
    if (origin) facts.push({ label: 'المنتج المصدر', value: origin });
    if (isAdvisoryEvent(event)) {
      const inference = auditString(event.payload?.inference_id, 128);
      if (inference) facts.push({ label: 'مرجع الاستدلال', value: inference, ltr: true });
      const model = auditString(event.payload?.model, 120);
      if (model) facts.push({ label: 'النموذج المسجّل', value: model });
    }
    nodes.push({
      ref: eventRef,
      kind: 'event',
      label: eventLabels[event.event_type] ?? event.event_type,
      detail: event.event_type,
      recordedAt: auditTimestamp(event.created_at),
      sequenceNo: event.sequence_no,
      integrityState: state,
      facts,
    });
    if (event.payload?.approval_id === approval.id) {
      edges.push({ from: eventRef, to: approvalRef, basis: 'payload.approval_id' });
    } else if (event.payload?.correlation_id === approval.id) {
      edges.push({ from: eventRef, to: approvalRef, basis: 'payload.correlation_id' });
    }
    if (approval.assessment && event.payload?.assessment_id === approval.assessment.id) {
      edges.push({ from: eventRef, to: `assessment:${approval.assessment.id}`, basis: 'payload.assessment_id' });
    }
    const infoId = auditString(event.payload?.information_request_id, 128);
    if (infoId && requests.some(request => request.id === infoId)) {
      edges.push({ from: eventRef, to: `info:${infoId}`, basis: 'payload.information_request_id' });
    }
    const workflowId = auditString(event.payload?.workflow_id ?? envelope.workflow_id, 128);
    if (workflowId && AUDIT_SAFE_ID.test(workflowId)) {
      const workflowRef = `workflow:${workflowId}`;
      if (!workflowRefs.has(workflowRef)) {
        workflowRefs.set(workflowRef, workflowId);
        nodes.push({
          ref: workflowRef,
          kind: 'workflow',
          label: 'مسار عمل مرتبط',
          detail: workflowId,
          recordedAt: null,
          sequenceNo: null,
          integrityState: 'UNAVAILABLE',
          facts: [{ label: 'معرّف مسار العمل', value: workflowId, ltr: true }],
        });
      }
      edges.push({ from: eventRef, to: workflowRef, basis: 'payload.workflow_id' });
    }
  }

  const timeline: AuditTimelineEntry[] = sortedEvents.map((event, index) => {
    const previous = index > 0 ? sortedEvents[index - 1] : null;
    let chainLink: AuditTimelineEntry['chainLink'] = 'unknown';
    if (!event.previous_hash && event.sequence_no === 1) chainLink = 'first';
    else if (previous && event.previous_hash && previous.sequence_no === event.sequence_no - 1) {
      chainLink = previous.hash === event.previous_hash ? 'matched' : 'mismatch';
    }
    if (chainLink === 'matched' && previous) {
      edges.push({ from: `event:${previous.id}`, to: `event:${event.id}`, basis: 'previous_hash = بصمة الحدث السابق' });
    }
    if (chainLink === 'mismatch' && previous) {
      unconfirmed.push({
        from: `event:${previous.id}`,
        to: `event:${event.id}`,
        reason: 'قيمة previous_hash لا تطابق بصمة الحدث السابق ضمن أحداث هذا الطلب.',
      });
    }
    if (chainLink === 'unknown' && event.sequence_no > 1) {
      unconfirmed.push({
        from: previous ? `event:${previous.id}` : approvalRef,
        to: `event:${event.id}`,
        reason: previous && previous.sequence_no !== event.sequence_no - 1
          ? 'الحدث غير متجاور مع الحدث السابق ضمن أحداث هذا الطلب؛ لا يمكن إثبات الرابط من هذه المجموعة.'
          : 'لم تتوفر بصمة الحدث السابق ضمن أحداث هذا الطلب؛ لا يمكن إثبات الرابط.',
      });
    }
    return {
      ref: `event:${event.id}`,
      sequenceNo: event.sequence_no,
      eventType: event.event_type,
      label: eventLabels[event.event_type] ?? event.event_type,
      recordedAt: event.created_at,
      chainLink,
      integrityState: eventIntegrity(approval, event),
    };
  });

  return { nodes, edges, unconfirmed, timeline };
}

export type AuditVerificationFailure = {
  index: number;
  checked: number;
  reason: string | null;
  eventRef: string | null;
};

export type AuditVerificationSummary = {
  state: IntegrityState;
  ledgerState: string | null;
  reason: string | null;
  checked: number | null;
  index: number | null;
  head: string | null;
  coveredEvents: number;
  totalEvents: number;
  failure: AuditVerificationFailure | null;
  note: string;
};

export type AuditVerificationItem = {
  ref: string;
  eventId: string;
  sequenceNo: number;
  eventType: string;
  label: string;
  recordedAt: string;
  hash: string;
  previousHash: string | null;
  tenantId: string | null;
  actorRef: string | null;
  policyVersion: string | null;
  productOrigin: string | null;
  integrityState: IntegrityState;
  integrityNote: string;
  coveragePosition: number | null;
  covered: boolean;
};

export function auditVerificationItems(approval: Approval | null): AuditVerificationItem[] {
  if (!approval) return [];
  return [...scopedAuditEvents(approval)]
    .sort((a, b) => a.sequence_no - b.sequence_no || Date.parse(a.created_at) - Date.parse(b.created_at))
    .map(event => {
      const envelope = eventEnvelope(event);
      const state = eventIntegrity(approval, event);
      const coverage = matchingEventCoverage(approval, event);
      const coveragePosition = coverage && Number.isSafeInteger(coverage.position) && coverage.position >= 0
        ? coverage.position : null;
      return {
        ref: `event:${event.id}`,
        eventId: event.id,
        sequenceNo: event.sequence_no,
        eventType: event.event_type,
        label: eventLabels[event.event_type] ?? event.event_type,
        recordedAt: event.created_at,
        hash: event.hash,
        previousHash: event.previous_hash ?? null,
        tenantId: auditString(event.tenant_id, 64),
        actorRef: auditString(envelope.actor_ref, 128),
        policyVersion: eventPolicyVersion(event),
        productOrigin: auditString(envelope.product_origin, 64),
        integrityState: state,
        integrityNote: INTEGRITY_NOTES[state],
        coveragePosition,
        covered: state === 'VERIFIED',
      };
    });
}

export function auditVerificationSummary(approval: Approval | null): AuditVerificationSummary {
  const base: AuditVerificationSummary = {
    state: 'UNAVAILABLE', ledgerState: null, reason: null, checked: null, index: null, head: null,
    coveredEvents: 0, totalEvents: 0, failure: null,
    note: 'لم تتوفر نتيجة تحقق من سلسلة السجل لهذا الطلب؛ لا يُدّعى أي تحقق تشفيري.',
  };
  if (!approval) return base;
  const items = auditVerificationItems(approval);
  const coveredEvents = items.filter(item => item.integrityState === 'VERIFIED').length;
  const integrity = approval.ledger_integrity;
  if (!integrity) return { ...base, totalEvents: items.length, coveredEvents };
  const checked = typeof integrity.checked === 'number'
    && Number.isSafeInteger(integrity.checked) && integrity.checked >= 0 ? integrity.checked : null;
  const index = typeof integrity.index === 'number'
    && Number.isSafeInteger(integrity.index) && integrity.index >= 0 ? integrity.index : null;
  const head = auditString(integrity.head, 64);
  const reason = auditString(integrity.reason, 120);
  const ledgerState = auditString(integrity.state, 32);
  if (integrity.state === 'VERIFIED') {
    return {
      state: 'VERIFIED', ledgerState, reason, checked, index, head, coveredEvents, totalEvents: items.length,
      failure: null,
      note: `تحقق محرك السجل من ${checked ?? 0} صفًا في سلسلة هذا المستأجر. يقتصر الادعاء على الصفوف المغطاة في نتيجة القراءة الحالية.`,
    };
  }
  if (integrity.state === 'BLOCKED') {
    const failed = items.find(item => item.integrityState === 'VERIFICATION_FAILED') ?? null;
    return {
      state: 'VERIFICATION_FAILED', ledgerState, reason, checked, index, head, coveredEvents, totalEvents: items.length,
      failure: {
        index: index ?? 0, checked: checked ?? 0, reason, eventRef: failed?.ref ?? null,
      },
      note: `أوقف محرك التحقق السلسلة عند الموضع ${index ?? '—'} (${reason ?? 'سبب غير مسجّل'}). `
        + `الصفوف الواقعة ضمن البادئة المتحقق منها فقط (${checked ?? 0}) تحتفظ بحالة التحقق.`,
    };
  }
  return {
    state: 'NOT_VERIFIED', ledgerState, reason, checked, index, head, coveredEvents, totalEvents: items.length,
    failure: null,
    note: 'نتيجة التحقق الحالية لا تثبت تغطية أحداث هذا الطلب؛ لا يُدّعى أي تحقق تشفيري.',
  };
}

export type AuditInferenceRecord = {
  ref: string;
  eventId: string;
  sequenceNo: number;
  recordedAt: string;
  integrityState: IntegrityState;
  inferenceId: string | null;
  correlationId: string | null;
  product: string | null;
  operation: string | null;
  promptVersion: string | null;
  promptId: string | null;
  promptLibraryVersion: string | null;
  promptDigest: string | null;
  systemDigest: string | null;
  requestedModel: string | null;
  model: string | null;
  provider: string | null;
  latencyMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  attempts: number | null;
  gatewayId: string | null;
  modelDigest: string | null;
  schema: string | null;
  validationResult: string | null;
  decisionEffect: string | null;
  authority: string | null;
  outputDigest: string | null;
  evidenceHash: string | null;
  contextDigest: string | null;
  contextTokens: number | null;
  knowledgeSourceCount: number | null;
  knowledgeDigest: string | null;
  retrievalDurationMs: number | null;
  toolCallCount: number | null;
  advisoryOnly: boolean;
};

export function auditInferenceMetadata(approval: Approval | null): AuditInferenceRecord[] {
  if (!approval) return [];
  return [...scopedAuditEvents(approval)]
    .filter(isAdvisoryEvent)
    .sort((a, b) => a.sequence_no - b.sequence_no)
    .map(event => {
      const payload = event.payload ?? {};
      const text = (key: string, max = 160) => {
        const value = auditString(payload[key], max);
        if (!value || !safeAuditScalar(value)) return null;
        if (/(?:_digest|_hash)$/.test(key) && !/^[a-f0-9]{64}$/i.test(value)) return null;
        return value;
      };
      const num = (key: string) => {
        const value = auditNumber(payload[key]);
        return value !== null && Number.isSafeInteger(value) && value >= 0 ? value : null;
      };
      const schema = text('schema', 40);
      const validationResult = text('validation_result', 40);
      const decisionEffect = text('decision_effect', 40);
      const authority = text('authority', 40);
      return {
        ref: `event:${event.id}`,
        eventId: event.id,
        sequenceNo: event.sequence_no,
        recordedAt: event.created_at,
        integrityState: eventIntegrity(approval, event),
        inferenceId: text('inference_id', 128),
        correlationId: text('correlation_id', 128),
        product: text('product', 64),
        operation: text('operation', 64),
        promptVersion: text('prompt_version', 80) ?? eventPolicyVersion(event),
        promptId: text('prompt_id', 128),
        promptLibraryVersion: text('prompt_library_version', 80),
        promptDigest: text('prompt_digest', 64),
        systemDigest: text('system_digest', 64),
        requestedModel: text('requested_model', 120),
        model: text('model', 120),
        provider: text('provider', 60),
        latencyMs: num('latency_ms'),
        inputTokens: num('input_tokens'),
        outputTokens: num('output_tokens'),
        attempts: num('attempts'),
        gatewayId: text('gateway_id', 128),
        modelDigest: text('model_digest', 64),
        schema,
        validationResult: validationResult ?? schema,
        decisionEffect,
        authority,
        outputDigest: text('output_digest', 64),
        evidenceHash: text('evidence_hash', 64),
        contextDigest: text('context_digest', 64),
        contextTokens: num('context_tokens'),
        knowledgeSourceCount: num('knowledge_source_count'),
        knowledgeDigest: text('knowledge_digest', 64),
        retrievalDurationMs: num('retrieval_duration_ms'),
        toolCallCount: num('tool_call_count'),
        advisoryOnly: decisionEffect === 'NONE' || authority === 'ADVISORY_ONLY' || payload.requires_human_review === true,
      };
    });
}

export type AuditTraceabilityRefs = {
  approvalId: string;
  assessmentId: string | null;
  firewallCheckId: string | null;
  ledgerEventId: string | null;
  eventIds: string[];
  workflowIds: string[];
};

export function auditTraceabilityRefs(approval: Approval | null): AuditTraceabilityRefs {
  if (!approval) {
    return { approvalId: '', assessmentId: null, firewallCheckId: null, ledgerEventId: null, eventIds: [], workflowIds: [] };
  }
  const eventIds = [...new Set(scopedAuditEvents(approval).map(event => event.id).filter(id => AUDIT_SAFE_ID.test(id)))];
  const workflowIds = [...new Set(scopedAuditEvents(approval).flatMap(event => {
    const id = event.payload?.workflow_id ?? eventEnvelope(event).workflow_id;
    return typeof id === 'string' && AUDIT_SAFE_ID.test(id) ? [id] : [];
  }))];
  const requested = scopedAuditEvents(approval).find(event =>
    event.event_type === 'approval.requested'
    && (event.payload?.approval_id === approval.id || event.payload?.correlation_id === approval.id));
  return {
    approvalId: approval.id,
    assessmentId: approval.assessment?.id ?? null,
    firewallCheckId: approval.firewall?.check_id ?? null,
    ledgerEventId: requested?.id ?? null,
    eventIds,
    workflowIds,
  };
}

// --- Sanitized metadata view ------------------------------------------------

const AUDIT_ENVELOPE_ALLOWLIST = new Set([
  'event_id', 'actor_ref', 'tenant_id', 'timestamp', 'data_class', 'event_type', 'workflow_id',
  'causation_id', 'event_version', 'correlation_id', 'payload_digest', 'policy_version', 'product_origin',
]);

const AUDIT_PAYLOAD_ALLOWLIST = new Set([
  'approval_id', 'assessment_id', 'asset_id', 'firewall_check_id', 'check_id', 'workflow_id',
  'correlation_id', 'causation_id', 'event_id', 'inference_id', 'information_request_id',
  'decision', 'status', 'action', 'rule_id', 'rule_version', 'data_class', 'event_type',
  'event_version', 'policy_version', 'product_origin', 'synthetic', 'provenance', 'scenario',
  'prompt_version', 'prompt_id', 'prompt_library_version', 'prompt_digest', 'system_digest',
  'requested_model', 'model', 'provider', 'latency_ms', 'input_tokens', 'output_tokens',
  'attempts', 'gateway_id', 'model_digest', 'schema', 'validation_result', 'decision_effect',
  'output_digest', 'evidence_hash', 'authority', 'payload_digest', 'context_digest',
  'context_tokens', 'knowledge_digest', 'knowledge_source_count', 'knowledge_source_ids',
  'retrieval_duration_ms', 'tool_call_count', 'evidence_refs', 'severity',
  'requires_human_review', 'consent_version',
]);

const AUDIT_ARRAY_KEYS = new Set(['knowledge_source_ids', 'evidence_refs']);
const AUDIT_COUNTER_KEYS = new Set([
  'latency_ms', 'input_tokens', 'output_tokens', 'attempts', 'context_tokens',
  'knowledge_source_count', 'retrieval_duration_ms', 'tool_call_count', 'rule_version',
]);
const AUDIT_BOOLEAN_KEYS = new Set(['synthetic', 'requires_human_review']);
type AuditRedactions = { count: number };

function sanitizeAuditValue(
  key: string,
  value: unknown,
  redactions: AuditRedactions,
): string | number | boolean | null | string[] | undefined {
  if (value === null) return null;
  // Hashes and counters have different contracts from opaque identifiers.
  if (/(?:_digest|_hash)$/.test(key) && (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value))) {
    redactions.count += 1;
    return undefined;
  }
  if (AUDIT_COUNTER_KEYS.has(key)
    && (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)) {
    redactions.count += 1;
    return undefined;
  }
  if (AUDIT_BOOLEAN_KEYS.has(key)) {
    if (typeof value === 'boolean') return value;
    redactions.count += 1;
    return undefined;
  }
  if (typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && AUDIT_COUNTER_KEYS.has(key)) return value;
    redactions.count += 1;
    return undefined;
  }
  if (typeof value === 'string') {
    if (/[\x00-\x1f\x7f]/.test(value) || AUDIT_ARRAY_KEYS.has(key)) {
      redactions.count += 1;
      return undefined;
    }
    const trimmed = value.trim();
    if (!trimmed || !safeAuditScalar(trimmed) || AUDIT_SECRET_VALUE.test(trimmed)) {
      redactions.count += 1;
      return undefined;
    }
    return trimmed;
  }
  if (Array.isArray(value)) {
    if (!AUDIT_ARRAY_KEYS.has(key)) {
      redactions.count += 1;
      return undefined;
    }
    const kept: string[] = [];
    for (const entry of value.slice(0, 32)) {
      if (typeof entry !== 'string' || /[\x00-\x1f\x7f]/.test(entry)) {
        redactions.count += 1;
        continue;
      }
      const trimmed = entry.trim();
      if (!trimmed || trimmed.length > 128 || !safeAuditScalar(trimmed) || AUDIT_SECRET_VALUE.test(trimmed)) {
        redactions.count += 1;
        continue;
      }
      kept.push(trimmed);
    }
    if (value.length > 32) redactions.count += 1;
    return kept;
  }
  redactions.count += 1;
  return undefined;
}

function sanitizeAuditRecord(
  source: Record<string, unknown>,
  allowlist: Set<string>,
  redactions: AuditRedactions,
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const key of [...Object.keys(source)].sort()) {
    if (!allowlist.has(key)) {
      redactions.count += 1;
      continue;
    }
    const clean = sanitizeAuditValue(key, source[key], redactions);
    if (clean !== undefined) output[key] = clean;
  }
  return output;
}

function safeAuditScalar(value: string): boolean {
  return typeof value === 'string' && value.length <= 160 && !/^(?:javascript|data|vbscript|file|https?):/i.test(value)
    && (/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(value) || /^firewall:[A-Za-z0-9_-]+@[0-9]+$/.test(value))
    && !value.includes('://') && !AUDIT_SECRET_VALUE.test(value);
}

function auditTokenOrUndefined(value: string | number | boolean | null | undefined): string | number | boolean | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== 'string') return value;
  return safeAuditScalar(value) ? value : undefined;
}

function compactRecord(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}

export type SanitizedAuditMetadata = {
  sanitization: { version: string; redacted_field_count: number; note: string };
  case: {
    approval_id: string;
    tenant_id: string;
    status: string;
    derived_status: string;
    decision: string | null;
    created_at: string;
    decided_at: string | null;
    expires_at: string | null;
  };
  identifiers: Array<{ kind: AuditIdentifierKind; value: string; source: string }>;
  policy_versions: {
    event_policies: string[];
    event_versions: string[];
    assessment_method_version: string | null;
    firewall_rule_id: string | null;
    firewall_rule_version: number | null;
    advisory_prompt_versions: string[];
    advisory_prompt_library_versions: string[];
  };
  integrity: {
    state: IntegrityState;
    ledger_state: string | null;
    checked: number | null;
    index: number | null;
    head: string | null;
    reason: string | null;
  };
  resources: {
    asset: { id: string; version: number; data_class: string } | null;
    assessment: {
      id: string; asset_id: string; asset_version: number; likelihood: number; impact: number;
      score: number; risk_level: string; method_version: string;
    } | null;
    firewall: { check_id: string | null; rule_id: string | null; rule_version: number | null; action: string | null } | null;
  };
  events: Array<{
    event_id: string;
    sequence_no: number;
    event_type: string;
    created_at: string;
    hash: string;
    previous_hash: string | null;
    tenant_id: string | null;
    envelope: Record<string, unknown>;
    payload: Record<string, unknown>;
  }>;
  inference: Array<Record<string, unknown>>;
};

export function sanitizedAuditMetadata(approval: Approval | null): SanitizedAuditMetadata | null {
  if (!approval || typeof approval.id !== 'string' || !safeAuditScalar(approval.id)
    || typeof approval.tenant_id !== 'string' || !safeAuditScalar(approval.tenant_id)) return null;
  // Direct projections must satisfy their own field contracts as well.
  if (!AUDIT_SAFE_ID.test(approval.id) || !AUDIT_SAFE_ID.test(approval.tenant_id)
    || !auditTimestamp(approval.created_at)
    || (approval.decided_at != null && !auditTimestamp(approval.decided_at))
    || (approval.expires_at != null && !auditTimestamp(approval.expires_at))) return null;
  const resourceId = (value: unknown) => typeof value === 'string'
    && AUDIT_SAFE_ID.test(value) && safeAuditScalar(value);
  const counter = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  if (approval.asset && (!resourceId(approval.asset.id) || !counter(approval.asset.version))) return null;
  if (approval.assessment && (!resourceId(approval.assessment.id) || !resourceId(approval.assessment.asset_id)
    || !counter(approval.assessment.asset_version)
    || (approval.asset && approval.assessment.asset_id !== approval.asset.id))) return null;
  if (approval.firewall?.check_id != null && !resourceId(approval.firewall.check_id)) return null;
  const redactions: AuditRedactions = { count: 0 };
  const summary = auditVerificationSummary(approval);
  const events = [...scopedAuditEvents(approval)]
    .sort((a, b) => a.sequence_no - b.sequence_no || Date.parse(a.created_at) - Date.parse(b.created_at))
    .flatMap(event => {
      if (event.tenant_id && event.tenant_id !== approval.tenant_id) {
        redactions.count += 1;
        return [];
      }
      const payload = event.payload ?? {};
      const rawEnvelope = payload.event;
      const envelopeSource = rawEnvelope && typeof rawEnvelope === 'object' && !Array.isArray(rawEnvelope)
        ? rawEnvelope as Record<string, unknown> : {};
      if (typeof event.id !== 'string' || !AUDIT_SAFE_ID.test(event.id)
        || typeof event.event_type !== 'string' || !safeAuditScalar(event.event_type)
        || !Number.isSafeInteger(event.sequence_no) || event.sequence_no < 1
        || typeof event.hash !== 'string' || !/^[a-f0-9]{64}$/i.test(event.hash)
        || (event.previous_hash != null && !/^[a-f0-9]{64}$/i.test(event.previous_hash))
        || !auditTimestamp(event.created_at)
        || (envelopeSource.tenant_id != null && envelopeSource.tenant_id !== approval.tenant_id)) {
        redactions.count += 1;
        return [];
      }
      // The ledger row and the embedded event envelope use different IDs.
      // Omit an unbound envelope ID rather than presenting it as the ledger ID.
      const boundEnvelope = { ...envelopeSource };
      if (boundEnvelope.event_id != null && boundEnvelope.event_id !== event.id) {
        delete boundEnvelope.event_id;
        redactions.count += 1;
      }
      const business = Object.fromEntries(Object.entries(payload).filter(([key]) => key !== 'event'));
      return [{
        event_id: event.id,
        sequence_no: event.sequence_no,
        event_type: event.event_type,
        created_at: event.created_at,
        hash: event.hash,
        previous_hash: event.previous_hash ?? null,
        tenant_id: event.tenant_id ?? null,
        envelope: sanitizeAuditRecord(boundEnvelope, AUDIT_ENVELOPE_ALLOWLIST, redactions),
        payload: sanitizeAuditRecord(business, AUDIT_PAYLOAD_ALLOWLIST, redactions),
      }];
    });
  const advisoryEvents = [...scopedAuditEvents(approval)].filter(isAdvisoryEvent);
  const distinct = (values: Array<string | null>) => [...new Set(values.filter((value): value is string => Boolean(value) && safeAuditScalar(value!)))].sort();
  const inference = auditInferenceMetadata(approval).map(record => compactRecord({
    inference_id: auditTokenOrUndefined(record.inferenceId),
    event_ref: record.ref,
    correlation_id: auditTokenOrUndefined(record.correlationId),
    product: auditTokenOrUndefined(record.product),
    operation: auditTokenOrUndefined(record.operation),
    model: auditTokenOrUndefined(record.model),
    requested_model: auditTokenOrUndefined(record.requestedModel),
    provider: auditTokenOrUndefined(record.provider),
    prompt_version: auditTokenOrUndefined(record.promptVersion),
    prompt_id: auditTokenOrUndefined(record.promptId),
    prompt_library_version: auditTokenOrUndefined(record.promptLibraryVersion),
    prompt_digest: auditTokenOrUndefined(record.promptDigest),
    system_digest: auditTokenOrUndefined(record.systemDigest),
    latency_ms: auditTokenOrUndefined(record.latencyMs),
    input_tokens: auditTokenOrUndefined(record.inputTokens),
    output_tokens: auditTokenOrUndefined(record.outputTokens),
    attempts: auditTokenOrUndefined(record.attempts),
    gateway_id: auditTokenOrUndefined(record.gatewayId),
    model_digest: auditTokenOrUndefined(record.modelDigest),
    validation_result: auditTokenOrUndefined(record.validationResult),
    decision_effect: auditTokenOrUndefined(record.decisionEffect),
    output_digest: auditTokenOrUndefined(record.outputDigest),
    evidence_hash: auditTokenOrUndefined(record.evidenceHash),
    advisory_only: record.advisoryOnly,
  }));
  const result: SanitizedAuditMetadata = {
    sanitization: {
      version: AUDIT_SANITIZATION_VERSION,
      redacted_field_count: redactions.count,
      note: 'عرض وصفي محكوم: حقول مسموحة فقط (معرّفات وبصمات وإصدارات وعدّادات وحالات). لا يتضمن نصوصًا حرة ولا قيمًا تشبه الأسرار ولا حقولًا خارج القائمة.',
    },
    case: {
      approval_id: approval.id,
      tenant_id: approval.tenant_id,
      status: approval.status,
      derived_status: approval.derived_status,
      decision: approval.decision ?? null,
      created_at: approval.created_at,
      decided_at: approval.decided_at ?? null,
      expires_at: approval.expires_at ?? null,
    },
    identifiers: auditIdentifiers(approval).map(item => ({ kind: item.kind, value: item.value, source: item.source })),
    policy_versions: {
      event_policies: distinct(scopedAuditEvents(approval).map(eventPolicyVersion)),
      event_versions: distinct(scopedAuditEvents(approval).map(event => auditString(eventEnvelope(event).event_version, 40))),
      assessment_method_version: auditTokenOrUndefined(approval.assessment?.method_version ?? null) as string ?? null,
      firewall_rule_id: auditTokenOrUndefined(approval.firewall?.rule_id ?? null) as string ?? null,
      firewall_rule_version: approval.firewall?.rule_version ?? null,
      advisory_prompt_versions: distinct(advisoryEvents.map(event => auditString(event.payload?.prompt_version, 80))),
      advisory_prompt_library_versions: distinct(advisoryEvents.map(event => auditString(event.payload?.prompt_library_version, 80))),
    },
    integrity: {
      state: summary.state,
      ledger_state: summary.ledgerState,
      checked: summary.checked,
      index: summary.index,
      head: summary.head,
      reason: summary.reason,
    },
    resources: {
      asset: approval.asset ? {
        id: approval.asset.id,
        version: approval.asset.version,
        data_class: approval.asset.data_class,
      } : null,
      assessment: approval.assessment ? {
        id: approval.assessment.id,
        asset_id: approval.assessment.asset_id,
        asset_version: approval.assessment.asset_version,
        likelihood: approval.assessment.likelihood,
        impact: approval.assessment.impact,
        score: approval.assessment.score,
        risk_level: approval.assessment.risk_level,
        method_version: approval.assessment.method_version,
      } : null,
      firewall: approval.firewall ? {
        check_id: approval.firewall.check_id ?? null,
        rule_id: approval.firewall.rule_id ?? null,
        rule_version: approval.firewall.rule_version ?? null,
        action: approval.firewall.action ?? null,
      } : null,
    },
    events,
    inference,
  };
  // Fail closed on malformed values in directly projected fields as well.
  // The explanatory note is generated locally and is not source metadata.
  const valid = (value: unknown): boolean => {
    if (value === undefined || value === null || typeof value === 'boolean') return true;
    if (typeof value === 'number') return Number.isFinite(value);
    if (typeof value === 'string') return safeAuditScalar(value) || /^(approval\.events|information_requests)\[\]\.id$/.test(value);
    if (Array.isArray(value)) return value.every(valid);
    if (typeof value === 'object' && value) return Object.values(value).every(valid);
    return false;
  };
  const { sanitization, ...metadata } = result;
  return valid(metadata) ? result : null;
}

// --- Receipt inspection ------------------------------------------------------

export const RECEIPT_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function receiptKeyValid(value: unknown): boolean {
  return typeof value === 'string' && RECEIPT_KEY_PATTERN.test(value.trim());
}

export const receiptOperationLabels: Record<string, string> = {
  'trial.asset.create': 'إنشاء أصل',
  'trial.approval.create': 'إنشاء طلب مراجعة',
  'trial.assessment.create': 'إنشاء تقييم مخاطر',
  'trial.information-request.create': 'إنشاء طلب معلومات',
  'trial.workflow.create': 'إنشاء مسار عمل',
};

export type ReceiptView = {
  state: 'COMMITTED' | 'UNCONFIRMED' | 'UNKNOWN';
  operation: string | null;
  operationLabel: string | null;
  resourceId: string | null;
  note: string;
};

export function receiptView(response: unknown): ReceiptView {
  if (response && typeof response === 'object' && !Array.isArray(response)) {
    const record = response as Record<string, unknown>;
    if (record.state === 'UNCONFIRMED') {
      return {
        state: 'UNCONFIRMED', operation: null, operationLabel: null, resourceId: null,
        note: 'لا يوجد إيصال مطابق لهذا الفاعل ومساحة العمل. الغياب غير قاطع أثناء تنفيذ العملية؛ '
          + 'لا يُعد دليلًا على عدم الحفظ ولا يُستنتج منه مورد.',
      };
    }
    if (record.state === 'COMMITTED') {
      const operation = typeof record.operation === 'string'
        && Object.prototype.hasOwnProperty.call(receiptOperationLabels, record.operation)
        ? record.operation : null;
      const resourceId = auditString(record.resource_id, 128);
      if (operation && resourceId && AUDIT_SAFE_ID.test(resourceId)) {
        return {
          state: 'COMMITTED',
          operation,
          operationLabel: receiptOperationLabels[operation],
          resourceId,
          note: 'إيصال محفوظ لهذا الفاعل ومساحة العمل الحاليين. يثبت حفظ الأمر وربطه بالمورد المذكور فقط، '
            + 'ولا يثبت أثرًا خارج نطاق الأمر المسجّل.',
        };
      }
    }
  }
  return {
    state: 'UNKNOWN', operation: null, operationLabel: null, resourceId: null,
    note: 'استجابة إيصال غير معتمدة وفق العقد الحالي؛ لا يُعرض أي ادعاء حفظ أو مورد.',
  };
}
