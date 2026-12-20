// R12.8.2-G-D04 — Region C Contextual Source Inspector.
//
// Renders only the metadata the server resolved from the governed knowledge
// registry for this exact response: identity, verification status, registry
// excerpt, declared limitations and the official link. Missing registry fields
// stay missing; nothing is approximated. The inspector is intentionally a
// container so later packages (artifacts) can host richer content beside it.
import { badge, citationTone, clear, fact, node, safeExternalUrl } from '../dom';
import {
  bindingLabel, citationStatusLabel, dateLabel, licensingLabel, shortText, verificationLabel,
} from '../model';
import type { ChatResult, Citation, KnowledgeSource } from '../types';
import type { AnalyticalInspectorView } from './analytics';

export type SourceInspectorView = {
  citation: Citation | null;
  messageEvidence?: ChatResult | null;
  analytical?: AnalyticalInspectorView | null;
};

const CATEGORY_LABELS: Record<string, string> = {
  BINDING_LEGISLATION: 'تشريع ملزم',
  REGULATORY_REQUIREMENT: 'متطلب تنظيمي',
  MANDATORY_ORGANIZATIONAL_POLICY: 'سياسة تنظيمية إلزامية',
  VOLUNTARY_STANDARD: 'معيار طوعي',
  FRAMEWORK: 'إطار مرجعي',
  TECHNICAL_GUIDANCE: 'إرشاد تقني',
  RECOMMENDED_PRACTICE: 'ممارسة موصى بها',
  INTERNAL_PRODUCT_KNOWLEDGE: 'معرفة منتج داخلية',
};

function categoryLabel(value: string | null | undefined): string {
  return (value && CATEGORY_LABELS[value]) || value || '—';
}

function emptyState(): HTMLElement {
  const wrap = node('div', 'sc-inspector__empty');
  wrap.append(
    node('p', 'sc-inspector__empty-title', 'اختر مرجعًا من الإجابة أو عنصرًا تحليليًا لعرض تفاصيله.'),
    node('p', 'sc-inspector__empty-note', 'يعرض الفاحص هوية المصدر ومقتطفه وحالة التحقق، أو بيانات الخطر المحدد في المصفوفة والمؤشرات والرسوم. لا تُستنتج أي قيمة غير مسترجعة من الخادم.'),
  );
  return wrap;
}

function analyticalBody(view: AnalyticalInspectorView): HTMLElement {
  const wrap = node('div', 'sc-analytical');
  const head = node('div', 'sc-analytical__head');
  head.append(badge(view.kindLabel, 'info'));
  if (view.identifier) {
    const code = node('code', 'sc-analytical__id sc-mono', view.identifier);
    code.dir = 'ltr';
    head.append(code);
  }
  wrap.append(head);
  const titleRow = node('div', 'sc-analytical__title-row');
  titleRow.append(node('h4', 'sc-analytical__title', view.title));
  const status = badge(view.statusLabel, view.statusTone);
  titleRow.append(status);
  wrap.append(titleRow);

  const factsSection = node('section', 'sc-analytical__section');
  factsSection.append(node('h5', 'sc-source__label', view.factsTitle));
  const facts = node('dl', 'sc-facts');
  for (const item of view.facts) facts.append(fact(item.label, item.value, { mono: item.mono, dir: item.dir }));
  factsSection.append(facts);
  wrap.append(factsSection);

  if (view.controls.length) {
    const controlsSection = node('section', 'sc-analytical__section');
    controlsSection.append(node('h5', 'sc-source__label', 'الضابط المرتبط'));
    const list = node('ul', 'sc-analytical__controls');
    for (const control of view.controls) list.append(node('li', '', control));
    controlsSection.append(list);
    wrap.append(controlsSection);
  }

  const evidenceSection = node('section', 'sc-analytical__section');
  evidenceSection.append(node('h5', 'sc-source__label', 'الأدلة المرتبطة'));
  if (view.evidence.length) {
    const list = node('ul', 'sc-analytical__evidence');
    for (const ref of view.evidence) {
      const item = node('li', 'sc-analytical__evidence-item');
      item.append(node('span', 'sc-analytical__evidence-label', ref.label));
      const code = node('code', 'sc-mono sc-analytical__ref', shortText(ref.ref, 40));
      code.dir = 'ltr';
      code.title = ref.ref;
      item.append(code);
      list.append(item);
    }
    evidenceSection.append(list);
  } else {
    evidenceSection.append(node('p', 'sc-source__note', 'لم تُرفق مراجع أدلة بهذه الاستجابة.'));
  }
  evidenceSection.append(node('p', 'sc-source__note', 'الإشارة إلى مرجع دليل لا تعني أن كل استنتاج مدعوم به؛ راجع المصدر قبل الاعتماد.'));
  wrap.append(evidenceSection);

  if (view.interpretation) {
    const section = node('section', 'sc-analytical__section sc-analytical__interpretation');
    const labelRow = node('div', 'sc-analytical__label-row');
    labelRow.append(node('h5', 'sc-source__label', 'التفسير الاستشاري'), badge('تفسير استشاري', 'warning'));
    section.append(labelRow, node('p', 'sc-analytical__paragraph', view.interpretation));
    wrap.append(section);
  }

  if (view.missing.length) {
    const section = node('section', 'sc-analytical__section sc-analytical__missing');
    section.append(node('h5', 'sc-source__label', 'معلومات غير متوفرة'));
    const list = node('ul', 'sc-analytical__missing-list');
    for (const item of view.missing) list.append(node('li', '', item));
    section.append(list);
    wrap.append(section);
  }

  wrap.append(node('p', 'sc-source__note sc-source__note--trust', view.note));
  return wrap;
}

function restrictedState(citation: Citation): HTMLElement {
  const wrap = node('div', 'sc-source sc-source--restricted');
  const head = node('div', 'sc-source__head');
  head.append(badge(citationStatusLabel(citation.status), 'restricted'));
  const code = node('code', 'sc-source__id sc-mono', citation.id);
  code.dir = 'ltr';
  head.append(code);
  wrap.append(
    head,
    node('h4', 'sc-source__title', citation.title || citation.id),
    node('p', 'sc-source__note', 'وُرد هذا المرجع في الإجابة دون بيانات مصدر مصرّح بها في هذه الاستجابة؛ لا تُعرض تفاصيل أو مقتطفات غير متحققة.'),
  );
  return wrap;
}

function excerptSection(source: KnowledgeSource): HTMLElement {
  const section = node('section', 'sc-source__section');
  section.append(node('h5', 'sc-source__label', 'المقتطف المرجعي'));
  const chunks = Array.isArray(source.chunks) ? source.chunks : [];
  if (!chunks.length) {
    section.append(node('p', 'sc-source__note', 'لم يُسترجع مقتطف مرجعي لهذا المصدر.'));
    return section;
  }
  const list = node('div', 'sc-source__excerpts');
  for (const chunk of chunks.slice(0, 4)) {
    const item = node('figure', 'sc-source__excerpt');
    if (chunk.clause_ref) {
      const caption = node('figcaption', 'sc-source__clause');
      caption.append(node('span', '', 'المقطع: '), node('code', 'sc-mono', chunk.clause_ref));
      item.append(caption);
    }
    const quote = node('blockquote', 'sc-source__quote', chunk.text);
    quote.dir = 'auto';
    item.append(quote);
    list.append(item);
  }
  section.append(
    list,
    node('p', 'sc-source__note', 'المقتطف من ملخص عربي أصلي أعدّه BRIGHT AI للمصدر، ولا يتضمن النص النظامي الكامل؛ راجع المصدر الرسمي للحكم النهائي.'),
  );
  return section;
}

function sourceBody(citation: Citation, source: KnowledgeSource): HTMLElement {
  const wrap = node('div', 'sc-source');
  const head = node('div', 'sc-source__head');
  head.append(badge(citationStatusLabel(citation.status), citationTone(citation.status)));
  const code = node('code', 'sc-source__id sc-mono', source.source_id);
  code.dir = 'ltr';
  head.append(code);
  wrap.append(head);

  const title = node('h4', 'sc-source__title', source.title);
  title.dir = 'auto';
  wrap.append(title);
  if (source.official_title && source.official_title !== source.title) {
    const official = node('p', 'sc-source__official', source.official_title);
    official.dir = 'auto';
    wrap.append(official);
  }

  const facts = node('dl', 'sc-facts');
  const add = (label: string, value: string | null | undefined, options: { mono?: boolean; dir?: 'ltr' | 'auto' } = {}) => {
    if (!value) return;
    facts.append(fact(label, value, options));
  };
  add('الجهة المصدرة', source.organization);
  add('المعرّف / الإصدار', source.reference, { dir: 'auto' });
  add('الاختصاص', source.jurisdiction, { dir: 'ltr' });
  add('فئة المصدر', categoryLabel(source.category));
  add('نوع الالتزام', bindingLabel(source.binding_status));
  add('تاريخ النشر', dateLabel(source.publication_date));
  add('تاريخ النفاذ', dateLabel(source.effective_date));
  add('حالة التحقق', source.verification_status
    ? `${verificationLabel(source)}${source.verified_at ? ` · ${dateLabel(source.verified_at) ?? source.verified_at}` : ''}`
    : verificationLabel(source));
  add('الترخيص', licensingLabel(source.licensing_status));
  wrap.append(facts);

  wrap.append(excerptSection(source));

  const limitations = Array.isArray(source.limitations) ? source.limitations.filter(Boolean) : [];
  const limitsSection = node('section', 'sc-source__section');
  limitsSection.append(node('h5', 'sc-source__label', 'حدود المصدر'));
  if (limitations.length) {
    const list = node('ul', 'sc-source__limits');
    for (const limitation of limitations) list.append(node('li', '', limitation));
    limitsSection.append(list);
  } else {
    limitsSection.append(node('p', 'sc-source__note', 'لا توجد حدود معلنة إضافية في سجل المصدر.'));
  }
  wrap.append(limitsSection);

  const url = safeExternalUrl(source.official_url);
  if (url) {
    const link = node('a', 'sc-source__link', 'فتح المصدر الرسمي ↗');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    wrap.append(link);
  }

  wrap.append(node('p', 'sc-source__note sc-source__note--trust', 'صحة المصدر لا تثبت وحدها دعم كل ادعاء مرتبط به؛ قارن المقتطف المرجعي بنص الإجابة، وقيّم حدود المصدر قبل الاعتماد عليه.'));
  return wrap;
}

export function renderSourceInspector(host: HTMLElement, view: SourceInspectorView): void {
  clear(host);
  const { citation, analytical } = view;
  if (analytical) {
    host.append(analyticalBody(analytical));
    return;
  }
  if (!citation) {
    host.append(emptyState());
    return;
  }
  if (!citation.source) {
    host.append(restrictedState(citation));
    return;
  }
  host.append(sourceBody(citation, citation.source));
}
