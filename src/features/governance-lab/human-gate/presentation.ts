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

function eventIntegrity(approval: Approval, event: ApprovalEvent | null): IntegrityState {
  const integrity = approval.ledger_integrity;
  if (!event || !integrity || !event.id || !/^[0-9a-f]{64}$/.test(event.hash)
    || event.tenant_id !== approval.tenant_id || !Number.isSafeInteger(event.sequence_no)
    || event.sequence_no < 1 || !Number.isSafeInteger(integrity.checked) || integrity.checked < 0) {
    return 'NOT_VERIFIED';
  }
  const anchor = integrity.event_coverage?.find(row =>
    row.id === event.id && row.hash === event.hash && row.sequence_no === event.sequence_no
    && row.tenant_id === approval.tenant_id);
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
