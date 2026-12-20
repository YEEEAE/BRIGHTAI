// R12.8.2-G-D04 — Region B message stream.
//
// One assistant response is presented with progressive disclosure:
//   1 — direct answer (markdown, with verified inline citation chips)
//   2 — structured interpretation rendered by the shared generative-UI engine
//   3 — verified source strip + contextual follow-ups
//   4 — technical evidence, policy and inference metadata (collapsed)
// Blocked or failed responses never receive fabricated content, citations or
// copy actions. All strings are server-owned; the section only maps them.
import { badge, clear, fact, node } from '../dom';
import {
  decisionLabel, decisionTone, modeLabel, resolveCitations, responseHighlights, riskLabel,
} from '../model';
import { renderCitationStrip } from './citations';
import { renderAnalyticalSummary } from './analytics';
import { renderResponseActions, type ActionDescriptor } from './response-actions';
import { renderGovernanceBoundary } from './governed-boundary';
import type {
  AnalyticalSelection, GenerativeUi, GenerativeUiRenderOptions, RichOutput,
} from '../../../../scripts/ai-response-renderer';
import type { ActiveAnalyticalSelection } from '../state/selection-state';
import type { ChatResult, ChatTurn } from '../types';

export type InlineCitation = { id: string; index: number; title: string; messageId: string };
export type MarkdownRenderer = (text: string, options?: { citations?: InlineCitation[] }) => HTMLElement;

export type MessageRenderDeps = {
  renderMarkdown: MarkdownRenderer;
  renderGenerativeUI: (target: HTMLElement, ui: GenerativeUi, options?: GenerativeUiRenderOptions) => void;
  renderRichResponse: (target: HTMLElement, rich: RichOutput, options?: GenerativeUiRenderOptions) => void;
  onAnalyticalSelect?: (selection: AnalyticalSelection, origin?: HTMLElement | null) => void;
};

export type MessageStreamView = {
  turns: ChatTurn[];
  messageKeyPrefix: string;
  activeSourceId: string | null;
  activeMessageId: string | null;
  activeAnalytical?: ActiveAnalyticalSelection | null;
};

function governanceTrace(result: ChatResult): HTMLElement {
  const details = node('details', 'gov-trace sc-trace');
  details.append(node('summary', 'gov-trace-summary', 'مسار الحوكمة · ' + decisionLabel(result.decision)));
  const body = node('div', 'gov-trace-body');
  const list = node('ul', 'trace-stages');
  const risk = result.risk_level
    ? `${riskLabel(result.risk_level)}${typeof result.risk_score === 'number' ? ` · ${result.risk_score}/9` : ''}`
    : null;
  const stages: Array<[string, string]> = [
    ['Firewall', result.rule ?? 'تم الفحص'],
    ['محرّك المخاطر', risk ?? 'تم التقييم'],
    ['Human Gate', result.approval_status ?? 'غير مطلوب'],
    [result.mode === 'GROQ' ? 'Groq' : 'المزوّد', result.model ?? 'لم يُستدعَ في هذه النتيجة'],
    ['فحص المخرجات', result.output_decision ?? (result.decision === 'BLOCK' ? 'BLOCK' : 'لا توجد مخرجات')],
    ['Ledger', 'سُجّل دليل العملية'],
  ];
  for (const [label, status] of stages) {
    const item = node('li', 'trace-row');
    item.append(node('span', 'trace-row-name', label), node('span', 'stage-chip', status));
    list.append(item);
  }
  body.append(list);
  details.append(body);
  return details;
}

function technicalDetails(result: ChatResult): HTMLElement {
  const details = node('details', 'sc-tech');
  details.append(node('summary', 'sc-tech__summary', 'التفاصيل التقنية والدليل'));
  const list = node('dl', 'sc-facts');
  const add = (label: string, value: string | null | undefined, options: { mono?: boolean; dir?: 'ltr' | 'auto' } = {}) => {
    if (!value) return;
    list.append(fact(label, value, options));
  };
  add('مرجع العملية', result.correlation_id, { mono: true, dir: 'ltr' });
  add('بصمة الدليل', result.evidence_hash, { mono: true, dir: 'ltr' });
  add('قرار الحوكمة', result.decision, { mono: true, dir: 'ltr' });
  add('قاعدة الحماية', result.rule, { mono: true, dir: 'ltr' });
  add('تقييم المخاطر', result.assessment_id, { mono: true, dir: 'ltr' });
  add('مستوى المخاطر', result.risk_level ? `${riskLabel(result.risk_level)}${typeof result.risk_score === 'number' ? ` · ${result.risk_score}/9` : ''}` : null);
  add('طلب المراجعة البشرية', result.approval_id, { mono: true, dir: 'ltr' });
  add('حالة المراجعة', result.approval_status, { mono: true, dir: 'ltr' });
  add('النموذج المثبت في الاستجابة', result.model, { dir: 'auto' });
  add('قرار فحص المخرجات', result.output_decision, { mono: true, dir: 'ltr' });
  add('مسار العمل', result.workflow_id, { mono: true, dir: 'ltr' });
  add('حالة مسار العمل', result.workflow_state, { mono: true, dir: 'ltr' });
  const inference = result.intelligence?.inference;
  if (inference?.input_tokens != null || inference?.output_tokens != null) {
    add('رموز الاستدلال (إدخال / إخراج)', `${inference.input_tokens ?? '—'} / ${inference.output_tokens ?? '—'}`, { mono: true, dir: 'ltr' });
  }
  add('تحقق عقد المخرجات', inference?.validation_status, { mono: true, dir: 'ltr' });
  add('إصدار سياسة الحوكمة', result.intelligence?.policy?.policy_version, { mono: true, dir: 'ltr' });
  if (result.intelligence?.policy?.requires_human_review === true) {
    add('مراجعة بشرية مطلوبة', 'نعم', { dir: 'auto' });
  }
  details.append(list);
  return details;
}

function noteList(title: string, items: string[]): HTMLElement {
  const section = node('section', 'sc-answer-note');
  section.append(node('h4', 'sc-answer-note__title', title));
  const list = node('ul', 'sc-answer-note__list');
  for (const item of items.slice(0, 6)) list.append(node('li', '', item));
  section.append(list);
  return section;
}

function userMessage(content: string, index: number): HTMLElement {
  const row = node('article', 'sc-msg sc-msg--user');
  row.dataset.turnIndex = String(index);
  const bubble = node('div', 'sc-msg__bubble user-bubble', content);
  bubble.dir = 'auto';
  row.append(bubble);
  return row;
}

function assistantMessage(entry: ChatTurn, messageId: string, view: MessageStreamView, deps: MessageRenderDeps): HTMLElement {
  const result = entry.evidence as ChatResult;
  const citations = resolveCitations(result);
  const highlights = responseHighlights(result);
  const blocked = result.decision === 'BLOCK';
  const row = node('article', 'sc-msg sc-msg--assistant');
  const block = node('div', 'assistant-block');
  block.dataset.messageId = messageId;

  const meta = node('header', 'sc-msg__meta');
  meta.append(node('span', 'sc-msg__identity', result.model ? `BRIGHT AI · ${result.model}` : 'قرار الحوكمة'));
  meta.append(badge(decisionLabel(result.decision), decisionTone(result.decision)));
  if (result.mode) {
    const modeTone = result.mode === 'PREFLIGHT' || result.mode === 'GOVERNANCE_BLOCKED' ? 'neutral' : 'info';
    meta.append(badge(modeLabel(result.mode), modeTone));
  }
  if (highlights.advisory && !blocked) meta.append(badge('توصية استشارية', 'accent'));
  block.append(meta);

  block.append(governanceTrace(result));

  if (blocked) {
    const restricted = node('div', 'sc-restricted');
    restricted.append(node('strong', 'sc-restricted__title', 'استجابة محجوبة وفق سياسة الحماية'));
    const text = node('p', 'sc-restricted__text', result.reply || 'حجبت سياسة الحماية الاستجابة.');
    text.dir = 'auto';
    restricted.append(text);
    block.append(restricted);
  } else {
    const answer = node('div', 'sc-answer');
    answer.append(deps.renderMarkdown(entry.turn.content, {
      citations: citations.map(citation => ({ id: citation.id, index: citation.index, title: citation.title, messageId })),
    }));
    block.append(answer);

    const summary = renderAnalyticalSummary(result);
    if (summary) block.append(summary);

    const rich = result.intelligence?.rich_output;
    if (result.generative_ui || rich) {
      const structured = node('div', 'sc-structured');
      const active = view.activeAnalytical;
      const options: GenerativeUiRenderOptions = {
        messageId,
        selected: active?.messageId === messageId ? active : null,
        onAnalyticalSelect: deps.onAnalyticalSelect,
      };
      if (result.generative_ui) deps.renderGenerativeUI(structured, result.generative_ui, { ...options, richFallback: rich ?? undefined });
      else if (rich) deps.renderRichResponse(structured, rich, options);
      block.append(structured);
    }

    if (highlights.assumptions.length || highlights.missing.length) {
      const notes = node('div', 'sc-answer-notes');
      if (highlights.assumptions.length) notes.append(noteList('افتراضات التحليل', highlights.assumptions));
      if (highlights.missing.length) notes.append(noteList('معلومات ناقصة', highlights.missing));
      block.append(notes);
    }
    const boundary = renderGovernanceBoundary(result, messageId);
    if (boundary) block.append(boundary);
  }

  if (!blocked) {
    const sources = node('section', 'sc-cites');
    sources.setAttribute('aria-label', 'مصادر الإجابة');
    renderCitationStrip(sources, citations, {
      messageId,
      activeSourceId: view.activeSourceId,
      activeMessageId: view.activeMessageId,
    });
    block.append(sources);
  }

  const actionsHost = node('div', 'sc-msg__actions');
  const actions: ActionDescriptor[] = [];
  if (!blocked && typeof navigator.clipboard?.writeText === 'function') {
    actions.push({ action: 'copy', label: 'نسخ الإجابة', title: 'نسخ نص الإجابة الظاهر' });
  }
  if (!blocked && citations.some(citation => citation.source)) {
    actions.push({ action: 'sources', label: 'استكشاف المصادر', title: 'فتح أول مصدر موثق في الفاحص' });
  }
  actions.push({ action: 'evidence', label: 'دليل العملية', title: 'عرض تفاصيل الدليل والحوكمة' });
  renderResponseActions(actionsHost, messageId, actions);
  block.append(actionsHost);

  block.append(technicalDetails(result));
  row.append(block);
  return row;
}

function plainAssistant(content: string, index: number): HTMLElement {
  const row = node('article', 'sc-msg sc-msg--assistant');
  row.dataset.turnIndex = String(index);
  const block = node('div', 'assistant-block');
  const text = node('p', 'sc-msg__bubble', content);
  text.dir = 'auto';
  block.append(text);
  row.append(block);
  return row;
}

export function renderMessageStream(host: HTMLElement, view: MessageStreamView, deps: MessageRenderDeps, from = 0): void {
  if (!from) clear(host);
  for (let index = from; index < view.turns.length; index += 1) {
    const entry = view.turns[index];
    const messageId = `${view.messageKeyPrefix}:${index}`;
    if (entry.turn.role === 'user') host.append(userMessage(entry.turn.content, index));
    else if (entry.evidence) host.append(assistantMessage(entry, messageId, view, deps));
    else host.append(plainAssistant(entry.turn.content, index));
  }
}
