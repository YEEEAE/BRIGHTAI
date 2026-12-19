// R12.8.2-G-D04 — Region C Contextual Source Inspector.
//
// Renders only the metadata the server resolved from the governed knowledge
// registry for this exact response: identity, verification status, registry
// excerpt, declared limitations and the official link. Missing registry fields
// stay missing; nothing is approximated. The inspector is intentionally a
// container so later packages (artifacts) can host richer content beside it.
import { badge, citationTone, clear, fact, node, safeExternalUrl } from '../dom';
import {
  bindingLabel, citationStatusLabel, dateLabel, licensingLabel, verificationLabel,
} from '../model';
import type { ChatResult, Citation, KnowledgeSource } from '../types';

export type SourceInspectorView = {
  citation: Citation | null;
  messageEvidence?: ChatResult | null;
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
    node('p', 'sc-inspector__empty-title', 'اختر مرجعًا من الإجابة لعرض تفاصيل المصدر.'),
    node('p', 'sc-inspector__empty-note', 'يعرض الفاحص هوية المصدر، والمقتطف المرجعي، وحالة التحقق، والحدود المعلنة، ورابط المصدر الرسمي عند توفره. لا تُستنتج أي معلومة غير مسترجعة من الخادم.'),
  );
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
  const { citation } = view;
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
