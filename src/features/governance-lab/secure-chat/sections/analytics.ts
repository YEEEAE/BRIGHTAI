// R12.8.2-G-D05 — Analytical projections for Secure Chat.
//
// Every value shown here comes from the server-authored Generative UI data
// bindings (deterministic assessment result) or from the governed AI advisory
// output. This module never computes an official risk score, never infers a
// classification and never turns missing data into zero. When a binding is
// absent the UI says so instead of inventing a value.
import type {
  AnalyticalSelection, GenerativeUiBinding,
} from '../../../../scripts/ai-response-renderer';

type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
import { decisionInspectorView } from './decision-inspector';
import { badge, fact, node, type Tone } from '../dom';
import { shortText } from '../model';
import type { ChatResult } from '../types';

export type BindingIndex = {
  all: GenerativeUiBinding[];
  allOf(semantic: string): GenerativeUiBinding[];
  first(semantic: string): GenerativeUiBinding | undefined;
  text(semantic: string): string | null;
  matched(semantic: string, expected: string | number | boolean): GenerativeUiBinding | undefined;
};

export function bindingIndex(result: ChatResult | null | undefined): BindingIndex {
  const all = Array.isArray(result?.generative_ui?.data_bindings)
    ? result!.generative_ui!.data_bindings! : [];
  const allOf = (semantic: string) => all.filter(binding => binding.semantic === semantic);
  return {
    all,
    allOf,
    first: semantic => allOf(semantic)[0],
    text(semantic) {
      const binding = allOf(semantic)[0];
      if (!binding || binding.value === null || binding.value === undefined) return null;
      return String(binding.value);
    },
    matched(semantic, expected) {
      return allOf(semantic).find(binding => String(binding.value) === String(expected));
    },
  };
}

const LEVEL_LABELS: Record<RiskLevel, string> = {
  LOW: 'منخفض', MEDIUM: 'متوسط', HIGH: 'مرتفع', CRITICAL: 'حرج',
};

export function levelLabel(level: string | null | undefined): string {
  if (!level) return 'غير محدد';
  return LEVEL_LABELS[level as RiskLevel] ?? level;
}

function levelTone(level: string | null | undefined): Tone {
  if (level === 'LOW') return 'success';
  if (level === 'MEDIUM') return 'warning';
  if (level === 'HIGH' || level === 'CRITICAL') return 'error';
  return 'neutral';
}

const KIND_LABELS: Record<string, string> = {
  inherent: 'خطر كامن', residual: 'خطر متبقٍ', control: 'ضبط',
};

const APPROVAL_LABELS: Record<string, string> = {
  PENDING: 'بانتظار المراجعة', APPROVED: 'معتمد', REJECTED: 'مرفوض',
  EXPIRED: 'منتهي الصلاحية', CANCELLED: 'ملغى', UNAVAILABLE: 'غير متاح',
};

function approvalLabel(status: string | null | undefined): string | null {
  if (!status) return null;
  return APPROVAL_LABELS[status] ?? status;
}

export type SummaryProvenance = 'authoritative' | 'advisory' | 'missing';

export type SummaryItem = {
  key: string;
  label: string;
  value: string;
  provenance: SummaryProvenance;
  hint?: string;
  mono?: boolean;
};

export type AnalyticalSummary = { available: boolean; items: SummaryItem[] };

// Executive risk intelligence summary. Authoritative items come from the
// deterministic bindings; advisory items are clearly separated.
export function analyticalSummary(result: ChatResult): AnalyticalSummary {
  const bindings = bindingIndex(result);
  const level = bindings.first('risk.level');
  const likelihood = bindings.first('risk.likelihood');
  const impact = bindings.first('risk.impact');
  const score = bindings.first('risk.score');
  const scaleMax = bindings.first('risk.scale.max');
  const assetName = bindings.first('secure-chat.assessment.asset_name');
  const assessmentId = bindings.first('secure-chat.assessment.id');
  const control = bindings.first('secure-chat.assessment.control');
  const review = bindings.first('secure-chat.review.required');
  const evidenceCount = bindings.first('secure-chat.evidence.count');
  const residualLevel = bindings.first('risk.residual.level');
  const methodVersion = bindings.first('risk.method_version');
  const available = Boolean(level || likelihood || impact || assessmentId);
  if (!available) return { available: false, items: [] };

  const items: SummaryItem[] = [];
  if (assetName || assessmentId) {
    const name = assetName ? String(assetName.value) : 'تقييم محفوظ';
    const ref = assessmentId ? ` · ${shortText(String(assessmentId.value), 8)}` : '';
    items.push({
      key: 'identity', label: 'هوية التقييم', value: `${name}${ref}`,
      provenance: 'authoritative', hint: 'الأصل ومرجع التقييم المحفوظ في مساحة التجربة.',
    });
  }
  if (review) {
    const required = review.value === true;
    const approval = approvalLabel(result.approval_status ?? null);
    items.push({
      key: 'status', label: 'حالة التقييم', provenance: 'authoritative',
      value: `${required ? 'مراجعة بشرية مطلوبة' : 'لا تتطلب مراجعة بشرية'}${approval ? ` · حالة الطلب: ${approval}` : ''}`,
    });
  }
  if (level) {
    const scoreText = score ? `${String(score.value)}/${String(scaleMax?.value ?? '')}` : null;
    items.push({
      key: 'inherent', label: 'الخطر الكامن', provenance: 'authoritative',
      value: `${levelLabel(String(level.value))} (${String(level.value)})${scoreText ? ` · ${scoreText}` : ''}`,
      hint: 'تصنيف ودرجة محسوبان في خادم محرك المخاطر.',
    });
  } else if (score) {
    items.push({
      key: 'inherent', label: 'درجة الخطر الكامن', provenance: 'authoritative',
      value: `${String(score.value)}/${String(scaleMax?.value ?? '')}`,
    });
  }
  items.push(residualLevel
    ? {
      key: 'residual', label: 'الخطر المتبقي', provenance: 'authoritative',
      value: String(residualLevel.value),
      hint: 'قيمة صادرة من محرك المخاطر.',
    }
    : {
      key: 'residual', label: 'الخطر المتبقي', provenance: 'missing',
      value: 'غير متوفر',
      hint: 'لم يسجّل التقييم خطرًا متبقيًا في مساحة التجربة؛ لا يُعرض كصفر.',
    });
  if (control) {
    items.push({
      key: 'controls', label: 'الضابط المقترح', provenance: 'authoritative',
      value: shortText(String(control.value), 160),
      hint: 'ضابط سياقي مقترح من محرك المخاطر الحتمي.',
    });
  } else {
    items.push({
      key: 'controls', label: 'الضابط المقترح', provenance: 'missing', value: 'غير متوفر',
      hint: 'لم يعد الخادم ضابطًا مقترحًا لهذا التقييم.',
    });
  }
  if (evidenceCount) {
    const refs = Array.isArray(result.generative_ui?.evidence_refs) ? result.generative_ui!.evidence_refs!.length : 0;
    items.push({
      key: 'evidence', label: 'الأدلة المتاحة', provenance: 'authoritative',
      value: `${String(evidenceCount.value)} مراجع موثقة${refs ? ` · ${refs} بصمة في الاستجابة` : ''}`,
      hint: 'مراجع الأدلة المسجلة مع الاستجابة؛ لا تُعتبر كل مرجع دليلًا على صحة الاستنتاج.',
    });
  }
  if (methodVersion) {
    items.push({
      key: 'method', label: 'إصدار منهجية التقييم', provenance: 'authoritative',
      value: String(methodVersion.value), mono: true,
    });
  }
  const ai = result.intelligence?.ai_output;
  const findings = Array.isArray(ai?.findings) ? ai!.findings!.filter(Boolean) : [];
  if (findings.length || ai?.summary_ar) {
    items.push({
      key: 'advisory', label: 'التفسير الاستشاري', provenance: 'advisory',
      value: findings.length ? `${findings.length} ملاحظات استشارية` : 'ملخص استشاري متاح',
      hint: 'تفسير من النموذج لا يعدّل التصنيف أو الدرجة الرسمية.',
    });
  }
  return { available: true, items };
}

export type AnalyticalFact = { label: string; value: string; mono?: boolean; dir?: 'ltr' | 'auto' };

export type AnalyticalEvidenceRef = { ref: string; label: string };

export type AnalyticalInspectorView = {
  kindLabel: string;
  title: string;
  identifier: string | null;
  statusLabel: string;
  statusTone: Tone;
  factsTitle: string;
  facts: AnalyticalFact[];
  controls: string[];
  evidence: AnalyticalEvidenceRef[];
  interpretation: string | null;
  missing: string[];
  note: string;
};

function evidenceFrom(result: ChatResult | null): AnalyticalEvidenceRef[] {
  const refs: AnalyticalEvidenceRef[] = [];
  const seen = new Set<string>();
  const push = (ref: string | null | undefined, label: string) => {
    if (!ref || seen.has(ref)) return;
    seen.add(ref);
    refs.push({ ref, label });
  };
  for (const ref of result?.generative_ui?.evidence_refs ?? []) push(String(ref), 'مرجع دليل من الاستجابة');
  push(result?.evidence_hash, 'بصمة دليل الاستجابة');
  push(result?.intelligence?.evidence?.ledger_reference, 'مرجع سجل التدقيق');
  return refs;
}

function missingInformation(result: ChatResult | null): string[] {
  const ai = result?.intelligence?.ai_output;
  const list = Array.isArray(ai?.missing_information) ? ai!.missing_information!.filter(Boolean) : [];
  return list.map(item => shortText(String(item), 180));
}

function riskPointView(
  selection: AnalyticalSelection,
  result: ChatResult | null,
): AnalyticalInspectorView {
  const point = selection.point!;
  const bindings = bindingIndex(result);
  const score = bindings.matched('risk.score', point.likelihood * point.impact) ?? bindings.first('risk.score');
  const scaleMax = bindings.first('risk.scale.max');
  const assessmentId = bindings.first('secure-chat.assessment.id');
  const methodVersion = bindings.first('risk.method_version');
  const review = bindings.first('secure-chat.review.required');
  const control = bindings.text('secure-chat.assessment.control');
  const residual = bindings.first('risk.residual.level');
  const facts: AnalyticalFact[] = [
    { label: 'الاحتمالية', value: `${point.likelihood}` },
    { label: 'الأثر', value: `${point.impact}` },
    {
      label: 'الدرجة الموثقة',
      value: score ? `${String(score.value)}${scaleMax ? `/${String(scaleMax.value)}` : ''}` : 'غير متوفرة',
      mono: true,
    },
    { label: 'تصنيف الخطر', value: `${levelLabel(point.level)} (${point.level})` },
    { label: 'نوع الخطر', value: KIND_LABELS[point.kind] ?? point.kind },
  ];
  if (assessmentId) facts.push({ label: 'مرجع التقييم', value: String(assessmentId.value), mono: true, dir: 'ltr' });
  if (methodVersion) facts.push({ label: 'إصدار المنهجية', value: String(methodVersion.value), mono: true, dir: 'ltr' });
  if (review) {
    const approval = approvalLabel(result?.approval_status ?? null);
    facts.push({
      label: 'متطلب المراجعة البشرية',
      value: `${review.value === true ? 'مطلوب' : 'غير مطلوب'}${approval ? ` · ${approval}` : ''}`,
    });
  }
  const missing: string[] = [];
  if (!residual) missing.push('لا يتوفر تقدير للخطر المتبقي في مساحة التجربة؛ لا يُستبدل بقيمة افتراضية.');
  if (!score) missing.push('لم يُعد الخادم درجة موثقة مرتبطة بهذه النقطة.');
  missing.push(...missingInformation(result));
  return {
    kindLabel: 'خطر محدد من المصفوفة',
    title: point.label,
    identifier: point.id,
    statusLabel: levelLabel(point.level),
    statusTone: levelTone(point.level),
    factsTitle: 'بيانات الخطر الموثقة',
    facts,
    controls: control ? [control] : [],
    evidence: evidenceFrom(result),
    interpretation: result?.intelligence?.ai_output?.summary_ar ?? null,
    missing,
    note: 'القيم أعلاه صادرة من بيانات محرك المخاطر المحفوظة. التفسير الاستشاري منفصل ولا يغيّر الدرجة أو التصنيف الرسمي.',
  };
}

function riskCellView(
  selection: AnalyticalSelection,
  result: ChatResult | null,
): AnalyticalInspectorView {
  const cell = selection.cell!;
  const bindings = bindingIndex(result);
  const assessmentId = bindings.first('secure-chat.assessment.id');
  const facts: AnalyticalFact[] = [
    { label: 'الاحتمالية', value: `${cell.likelihood}` },
    { label: 'الأثر', value: `${cell.impact}` },
  ];
  if (assessmentId) facts.push({ label: 'مرجع التقييم', value: String(assessmentId.value), mono: true, dir: 'ltr' });
  return {
    kindLabel: 'خلية من مصفوفة المخاطر',
    title: `خلية احتمالية ${cell.likelihood} × أثر ${cell.impact}`,
    identifier: selection.elementId,
    statusLabel: 'لا مخاطر مسجلة',
    statusTone: 'neutral',
    factsTitle: 'موقع الخلية',
    facts,
    controls: [],
    evidence: evidenceFrom(result),
    interpretation: null,
    missing: ['لا توجد مخاطر مسجلة في هذه الخلية ضمن التقييم الحالي.'],
    note: 'اختيار خلية فارغة لا ينشئ خطرًا ولا يستنتج درجة.',
  };
}

const METRIC_SEMANTIC_HINTS: Record<string, string> = {
  'مستوى الخطر الكامن': 'risk.level',
  'الدرجة': 'risk.score',
  'الاحتمالية': 'risk.likelihood',
  'الأثر': 'risk.impact',
  'مراجعة بشرية مطلوبة': 'secure-chat.review.required',
  'مراجع الأدلة الموثقة': 'secure-chat.evidence.count',
};

function metricView(selection: AnalyticalSelection, result: ChatResult | null): AnalyticalInspectorView {
  const metric = selection.metric ?? { label: selection.label ?? 'مؤشر', value: '' };
  const bindings = bindingIndex(result);
  const semantic = METRIC_SEMANTIC_HINTS[metric.label];
  const binding = semantic ? bindings.matched(semantic, metric.value) ?? bindings.first(semantic) : undefined;
  const facts: AnalyticalFact[] = [
    { label: 'القيمة الموثقة', value: `${metric.value}${metric.unit ? ` ${metric.unit}` : ''}`, mono: true },
  ];
  if (semantic) facts.push({ label: 'المعنى الدلالي', value: semantic, mono: true, dir: 'ltr' });
  if (binding) {
    facts.push(
      { label: 'المسار في البيانات', value: binding.path, mono: true, dir: 'ltr' },
      { label: 'مجموعة الربط', value: binding.group ?? '—', mono: true, dir: 'ltr' },
    );
  }
  return {
    kindLabel: 'مؤشر تحليلي',
    title: metric.label,
    identifier: semantic ?? null,
    statusLabel: binding ? 'مرتبط ببيانات موثقة' : 'قيمة معروضة من الاستجابة',
    statusTone: binding ? 'success' : 'neutral',
    factsTitle: 'بيانات المؤشر',
    facts,
    controls: [],
    evidence: evidenceFrom(result),
    interpretation: null,
    missing: binding ? [] : ['لم يُعثر على ربط دلالي مباشر لهذا المؤشر في بيانات الاستجابة.'],
    note: 'لا يُعاد حساب المؤشر في المتصفح؛ القيمة معروضة كما أرسلها الخادم.',
  };
}

function chartView(selection: AnalyticalSelection): AnalyticalInspectorView {
  const datum = selection.chart ?? {};
  const facts: AnalyticalFact[] = [];
  if (datum.series) facts.push({ label: 'السلسلة', value: String(datum.series), dir: 'auto' });
  if (datum.category) facts.push({ label: 'الفئة', value: String(datum.category), dir: 'auto' });
  if (datum.value !== undefined) facts.push({ label: 'القيمة', value: String(datum.value), mono: true });
  if (datum.unit) facts.push({ label: 'الوحدة', value: datum.unit, dir: 'auto' });
  if (datum.source) facts.push({ label: 'المصدر المبيّن في الرسم', value: datum.source, dir: 'auto' });
  if (selection.resourceId) facts.push({ label: 'المورد المرتبط بالمصدر', value: selection.resourceId, mono: true });
  if (selection.dataRevision) facts.push({ label: 'معرّف الاستجابة', value: selection.dataRevision, mono: true });
  facts.push(...(selection.details ?? []));
  return {
    kindLabel: selection.kind === 'chart-bar' ? 'عمود محدد' : 'نقطة محددة',
    title: selection.label ?? datum.category ?? 'عنصر من الرسم',
    identifier: selection.elementId,
    statusLabel: 'قيمة معروضة في الرسم',
    statusTone: 'info',
    factsTitle: 'بيانات العنصر',
    facts,
    controls: [],
    evidence: [],
    interpretation: null,
    missing: ['لا يحمل عقد الرسم رابط دليل خاصًا بهذه النقطة.'],
    note: 'التحديد لا يشغّل استدلالًا ولا يطلب بيانات جديدة من الخادم.',
  };
}

export function inspectorAnalyticalView(
  selection: AnalyticalSelection,
  result: ChatResult | null,
): AnalyticalInspectorView | null {
  if (selection.kind === 'timeline-event') {
    return {
      kindLabel: 'حدث محدد', title: selection.label ?? 'حدث', identifier: null,
      statusLabel: 'معروض في الاستجابة', statusTone: 'info',
      factsTitle: 'تفاصيل الحدث', facts: selection.details ?? [],
      controls: [], interpretation: null,
      evidence: (selection.evidenceRefs ?? []).map(ref => ({ ref, label: 'مرجع الدليل المعروض' })),
      missing: selection.evidenceRefs?.length ? [] : ['لا يوجد مرجع دليل لهذا الحدث.'],
      note: 'يُعرض المرجع كما ورد في الاستجابة. اختيار الحدث لا يتحقق من سلامة الدليل.',
    };
  }
  if (selection.kind === 'recommendation') {
    return {
      kindLabel: 'توصية استشارية', title: selection.label ?? 'توصية', identifier: null,
      statusLabel: 'غير قابلة للتنفيذ من المحادثة', statusTone: 'restricted',
      factsTitle: 'حدود الطلب', facts: [
        { label: 'الصلاحية', value: 'يتحقق منها الخادم في مساحة المنتج المختص.' },
        { label: 'المعاينة', value: 'لا توجد معاينة خادمية أو مورد محدد لهذه التوصية.' },
        { label: 'أثر السجل المتوقع', value: 'غير متوفر في عقد هذه التوصية.' },
      ],
      controls: [], evidence: evidenceFrom(result), interpretation: null,
      missing: ['لم يُنشأ طلب ولم يُنفذ إجراء عند اختيار التوصية.'],
      note: 'المراجع المعروضة تخص الاستجابة، ولا تثبت تنفيذ التوصية أو اعتمادها.',
    };
  }
  if (selection.kind === 'comparison' || selection.kind === 'artifact') return decisionInspectorView(selection, result);
  if (selection.kind === 'risk-point' && selection.point) return riskPointView(selection, result);
  if (selection.kind === 'risk-cell' && selection.cell) return riskCellView(selection, result);
  if (selection.kind === 'metric') return metricView(selection, result);
  if (selection.kind === 'chart-point' || selection.kind === 'chart-bar') return chartView(selection);
  return null;
}

function provenanceTone(provenance: SummaryProvenance): Tone {
  if (provenance === 'authoritative') return 'info';
  if (provenance === 'advisory') return 'warning';
  return 'restricted';
}

const PROVENANCE_LABELS: Record<SummaryProvenance, string> = {
  authoritative: 'بيانات محرك المخاطر',
  advisory: 'تفسير استشاري',
  missing: 'غير متوفر',
};

export function renderAnalyticalSummary(result: ChatResult): HTMLElement | null {
  const summary = analyticalSummary(result);
  if (!summary.available) return null;
  const section = node('section', 'sc-risk-summary');
  section.dataset.analyticalSummary = 'true';
  section.setAttribute('aria-label', 'ملخص ذكاء المخاطر');

  const head = node('div', 'sc-risk-summary__head');
  head.append(
    node('h4', 'sc-risk-summary__title', 'ملخص ذكاء المخاطر'),
    badge('بيانات موثقة', 'info'),
  );
  section.append(head);

  const grid = node('dl', 'sc-risk-summary__grid');
  for (const item of summary.items) {
    const row = fact(item.label, item.value, item.mono ? { mono: true, dir: 'ltr' } : {});
    row.classList.add('sc-risk-summary__item');
    row.dataset.provenance = item.provenance;
    if (item.provenance === 'missing') row.dataset.missing = 'true';
    const value = row.querySelector('dd');
    if (value && item.provenance !== 'authoritative') {
      const tag = node('span', 'sc-risk-summary__tag', PROVENANCE_LABELS[item.provenance]);
      tag.dataset.tone = provenanceTone(item.provenance);
      value.append(tag);
    }
    if (item.hint) {
      const hint = node('span', 'sc-risk-summary__hint', item.hint);
      const holder = node('div', 'sc-risk-summary__hint-row');
      holder.append(hint);
      row.append(holder);
    }
    grid.append(row);
  }
  section.append(grid);
  section.append(node('p', 'sc-risk-summary__note',
    'الدرجات والتصنيفات صادرة عن محرك المخاطر الحتمي. التفسير الاستشاري منفصل ولا يعدّل القيم الرسمية أو يستبدل غياب البيانات بقيمة افتراضية.'));
  return section;
}
