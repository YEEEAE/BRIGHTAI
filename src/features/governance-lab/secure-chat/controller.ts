import { bindAnalyticalNavigation, canRetryInference, canRetryRead, captureRecoveryFocus, captureResourceView, LabRequestError } from '../shared/interaction';
import { cancelAigasReveal, revealAigasSurface } from '../../../scripts/aigas-motion';
import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import type { AnalyticalSelection } from '../../../scripts/ai-response-renderer';
import type { Assessment, Asset } from '../risk-engine/types';
import { assessmentLink, humanGateApprovalLink, hasContextParam, readContextParam } from '../shared/contextual-navigation';
import { createChatApi } from './api';
import { inspectorAnalyticalView } from './sections/analytics';
import { createConversationStore, MAX_CONVERSATIONS, MAX_RETAINED_TURNS } from './state/conversation-state';
import { createRequestState } from './state/request-state';
import { createSelectionState } from './state/selection-state';
import { renderConversationList } from './sections/conversations';
import { renderMessageStream, type InlineCitation } from './sections/messages';
import { renderFollowUps as renderFollowUpsHost } from './sections/response-actions';
import { renderSourceInspector } from './sections/source-inspector';
import { syncComposer } from './sections/composer';
import { conversationTitle, modeLabel, quotaLabel, resolveCitations, roleLabel } from './model';
import type {
  CapabilitySummary, ChatContext, ChatPhase, ChatResult, ChatScenarioCatalog, Citation, Conversation, Turn,
} from './types';

type Options = {
  post: <T>(path: string, body: object, signal?: AbortSignal) => Promise<T>;
  call?: <T>(path: string, init?: RequestInit) => Promise<T>;
  openEvidence: (reference: string) => void;
};

type MarkdownOptions = { citations?: InlineCitation[] };

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', content = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = content;
  return element;
}

function button(label: string, action: () => void, className = 'sc-btn sc-btn--secondary') {
  const control = node('button', className, label);
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

function appendCited(parent: HTMLElement, text: string, citations: InlineCitation[]) {
  const ids = citations
    .slice()
    .sort((a, b) => b.id.length - a.id.length)
    .map(citation => citation.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!ids.length) {
    parent.append(document.createTextNode(text));
    return;
  }
  const pattern = new RegExp(`(\\[?(?:${ids.join('|')})\\]?)`, 'g');
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0;
    if (at > last) parent.append(document.createTextNode(text.slice(last, at)));
    const token = match[0];
    const id = token.replace(/^\[|\]$/g, '');
    const citation = citations.find(item => item.id === id);
    if (citation) {
      const chip = node('button', 'sc-cite sc-cite--inline', `[${citation.index}]`);
      chip.type = 'button';
      chip.dataset.citeId = citation.id;
      chip.dataset.citeMessage = citation.messageId;
      chip.setAttribute('aria-pressed', 'false');
      chip.setAttribute('aria-label', `المصدر ${citation.index}: ${citation.title}`);
      parent.append(chip);
    } else {
      parent.append(document.createTextNode(token));
    }
    last = at + token.length;
  }
  if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
}

function inline(parent: HTMLElement, text: string, citations?: InlineCitation[]) {
  for (const part of text.split(/(`[^`]+`|\*\*[^*]+\*\*)/)) {
    if (part.startsWith('`') && part.endsWith('`')) parent.append(node('code', '', part.slice(1, -1)));
    else if (part.startsWith('**') && part.endsWith('**')) parent.append(node('strong', '', part.slice(2, -2)));
    else if (citations?.length) appendCited(parent, part, citations);
    else parent.append(document.createTextNode(part));
  }
}

export function renderMarkdown(text: string, options: MarkdownOptions = {}) {
  const body = node('div', 'assistant-body');
  body.dir = 'auto';
  const citations = options.citations;
  const lines = text.split(/\r?\n/);
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
  const delimiter = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith('```')) {
      const code = [];
      while (++i < lines.length && !lines[i].trimStart().startsWith('```')) code.push(lines[i]);
      const pre = node('pre');
      pre.dir = 'ltr';
      pre.append(node('code', '', code.join('\n')));
      body.append(pre);
    } else if (line.includes('|') && delimiter.test(lines[i + 1] ?? '')) {
      const wrapper = node('div', 'msg-table-wrap');
      const table = node('table', 'msg-table');
      const head = table.createTHead().insertRow();
      for (const cell of cells(line)) {
        const heading = node('th');
        heading.scope = 'col';
        inline(heading, cell, citations);
        head.append(heading);
      }
      const rows = table.createTBody();
      i += 2;
      while (i < lines.length && lines[i].includes('|')) {
        const row = rows.insertRow();
        for (const cell of cells(lines[i++])) inline(row.insertCell(), cell, citations);
      }
      i--;
      wrapper.append(table);
      body.append(wrapper);
    } else if (/^(?:[-*]|\d+\.)\s+/.test(line)) {
      const listPattern = /^(\s*)([-*]|\d+\.)\s+/;
      const list = node(/^\d+\./.test(line) ? 'ol' : 'ul');
      while (i < lines.length && listPattern.test(lines[i])) {
        const item = node('li');
        inline(item, lines[i++].replace(listPattern, ''), citations);
        list.append(item);
      }
      i--;
      body.append(list);
    } else {
      const heading = /^#{1,6}\s+/.test(line);
      const paragraph = node(heading ? 'h3' : 'p');
      inline(paragraph, heading ? line.replace(/^#+\s+/, '') : line, citations);
      body.append(paragraph);
    }
  }
  return body;
}

export function mountSecureChat(root: HTMLElement, { post, call, openEvidence }: Options) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const form = get<HTMLFormElement>('chatComposer');
  const input = get<HTMLTextAreaElement>('composerInput');
  const assessment = get<HTMLSelectElement>('chatAssessment');
  const topic = get<HTMLSelectElement>('chatTopic');
  const detail = get<HTMLSelectElement>('chatDetail');
  const followUps = get('chatFollowUps');
  const banner = get('workspaceBanner');
  const reviewBox = get('chatReview');
  const messages = get('chatMessages');
  bindAnalyticalNavigation(messages, '.sc-cite[data-cite-id]');
  const empty = get('chatEmpty');
  const nav = get('navSidebar');
  const scroll = get('chatScroll');
  const drawer = get<HTMLDialogElement>('evidenceDrawer');
  const processing = get('chatProcessing');
  const processingStatus = get('chatProcessingStatus');
  const jump = get<HTMLButtonElement>('scJumpLatest');
  const titleNode = get('scConversationTitle');
  const search = get<HTMLInputElement>('convSearchInput');
  const sendButton = get<HTMLButtonElement>('sendBtn');
  const retry = get<HTMLButtonElement>('retryBtn');
  const stopButton = get<HTMLButtonElement>('stopBtn');
  const sourceInspector = get('sourceInspector');
  const sourceInspectorSlot = root.querySelector<HTMLElement>('[data-sc-inspector-slot]')!;
  const sourceInspectorDialog = get<HTMLDialogElement>('sourceInspectorDrawer');
  const inspectorToggle = get<HTMLButtonElement>('scInspectorToggle');
  const inspectorClose = root.querySelector<HTMLButtonElement>('[data-sc-inspector-close]')!;
  const countLabel = root.querySelector<HTMLElement>('#composerCount');
  const contextNote = root.querySelector<HTMLElement>('#composerContextNote');
  const catalog = JSON.parse(form.dataset.chatScenarioCatalog ?? '{}') as ChatScenarioCatalog;

  const api = createChatApi(post);
  const store = createConversationStore();
  const request = createRequestState();
  const selection = createSelectionState();
  const narrow = matchMedia('(max-width: 960px)');
  const inspectorNarrow = matchMedia('(max-width: 1319px)');
  const visualViewport = window.visualViewport;

  function syncVisibleComposerHeight() {
    // Some tablet browsers resize only the visual viewport for the keyboard.
    // Preserve browser zoom and leave the ordinary scrolling layout in control.
    const editing = document.activeElement === input;
    if (editing && visualViewport && visualViewport.scale === 1 && visualViewport.height < innerHeight - 80) {
      root.style.setProperty('--sc-visible-height', `${Math.floor(visualViewport.height)}px`);
    } else root.style.removeProperty('--sc-visible-height');
  }

  let writable = false;
  let tenant: string | null = null;
  let context: ChatContext = {};
  let providerLabel = 'غير متحقق';
  let citationsByMessage = new Map<string, { citations: Citation[]; evidence: ChatResult }>();
  let capabilitiesLoaded = false;
  let drawerTrigger: HTMLElement | null = null;

  function setBanner(message: string, error = false) {
    banner.textContent = message;
    banner.hidden = !message;
    banner.classList.toggle('is-error', error);
  }

  function modelStatus(text: string, verified = false) {
    get('modelStatusText').textContent = text;
    get('composerModelHint').textContent = text;
    get('modelStatusPill').classList.toggle('is-disconnected', !verified);
    get('modelStatusPill').classList.toggle('is-connected', verified);
  }

  function updateContextDetails(result?: ChatResult) {
    const set = (key: string, value: string) => {
      const target = root.querySelector<HTMLElement>(`[data-sc-ctx="${key}"]`);
      if (target) target.textContent = value;
    };
    set('provider', providerLabel);
    set('workspace', context.workspace ?? '—');
    set('role', roleLabel(context.role ?? null));
    set('quota', quotaLabel(context.inference));
    set('mode', result ? modeLabel(result.mode) : 'لم تُنفّذ معالجة بعد');
    set('policy', result?.intelligence?.policy?.policy_version ?? '—');
  }

  function scenarioText() {
    return catalog.messages?.[topic.value]?.[detail.value] ?? '';
  }

  function hideFollowUps() {
    followUps.hidden = true;
    followUps.replaceChildren();
  }

  function applyScenario() {
    input.value = scenarioText();
    hideFollowUps();
    clearReview();
    updateSuggestions();
    sync();
  }

  function updateSuggestions() {
    for (const item of root.querySelectorAll<HTMLButtonElement>('[data-sc-scenario]')) {
      item.setAttribute('aria-pressed', String(item.dataset.scScenario === topic.value));
    }
  }

  function showNav(open: boolean) {
    if (!open && nav.contains(document.activeElement)) get('toggleNavBtn').focus();
    nav.inert = !open;
    nav.classList.toggle('is-collapsed', !open);
    get('toggleNavBtn').setAttribute('aria-expanded', String(open));
  }

  function updateEmptyVisibility() {
    const turns = store.current()?.turns.length ?? 0;
    empty.hidden = turns > 0 || !reviewBox.hidden;
  }

  let assessmentUnavailable = false;

  function sync() {
    const conversation = store.current();
    syncComposer(input, assessment, topic, detail, sendButton, stopButton, retry, countLabel, contextNote, {
      writable,
      busy: request.busy(),
      hasAssessment: !assessmentUnavailable && Boolean(assessment.value),
      hasText: Boolean(input.value.trim()),
      historyTurns: conversation?.history.length ?? 0,
      hasReceipt: Boolean(conversation?.receipt),
      maxLength: input.maxLength > 0 ? input.maxLength : 2000,
    });
    for (const control of reviewBox.querySelectorAll('button')) control.disabled = request.busy() || !writable || assessmentUnavailable;
    get<HTMLButtonElement>('newChatBtn').disabled = request.busy();
    get('composerBox')?.classList.toggle('is-busy', request.busy());
    inspectorToggle.hidden = !inspectorNarrow.matches || !selection.hasContext;
    titleNode.textContent = conversation ? conversationTitle(conversation) : 'محادثة جديدة';
    updateSuggestions();
  }

  function clearReview() {
    request.pending = undefined;
    reviewBox.replaceChildren();
    reviewBox.hidden = true;
    retry.hidden = true;
    updateEmptyVisibility();
  }

  function atBottom() {
    return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 120;
  }

  function updateJump() {
    const hasMessages = (store.current()?.turns.length ?? 0) > 0;
    jump.hidden = !hasMessages || atBottom();
  }

  function revealLatest() {
    scroll.scrollTop = scroll.scrollHeight;
    updateJump();
  }

  function showProcessing(text: string | null) {
    if (text && !processing.hidden && processingStatus.textContent === text) return;
    if (!text) cancelAigasReveal(processing);
    processing.hidden = !text;
    processingStatus.textContent = text ?? '';
    processing.dataset.presentationState = text ? 'loading' : 'ready';
    messages.setAttribute('aria-busy', text ? 'true' : 'false');
    if (text) revealAigasSurface(processing);
  }

  function renderList() {
    renderConversationList(get('convList'), {
      conversations: store.list(),
      currentId: store.currentId(),
      query: search.value,
      disabled: request.busy(),
    });
  }

  function renderMessages(from = 0) {
    const conversation = store.current();
    const turns = conversation?.turns ?? [];
    const prefix = conversation?.id ?? 'none';
    citationsByMessage = new Map();
    for (const [index, entry] of turns.entries()) {
      if (entry.turn.role === 'assistant' && entry.evidence) {
        citationsByMessage.set(`${prefix}:${index}`, {
          citations: resolveCitations(entry.evidence),
          evidence: entry.evidence,
        });
      }
    }
    const activeAnalytical = selection.activeAnalytical;
    if (activeAnalytical && !citationsByMessage.has(activeAnalytical.messageId)) {
      selection.clearAnalytical();
    }
    renderMessageStream(messages, {
      turns,
      messageKeyPrefix: prefix,
      activeSourceId: selection.activeSourceId,
      activeMessageId: selection.activeMessageId,
      activeAnalytical: selection.activeAnalytical,
    }, {
      renderMarkdown, renderGenerativeUI, renderRichResponse,
      onAnalyticalSelect: (next: AnalyticalSelection) => {
        const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        selectAnalytical(next, origin);
      },
    }, from);
    applyAnalyticalMarks();
    updateEmptyVisibility();
    updateJump();
  }

  function renderFollowUps() {
    const conversation = store.current();
    const visible = writable && !request.busy() && Boolean(conversation?.turns.length);
    renderFollowUpsHost(followUps, catalog.followUps ?? [], visible);
  }

  function renderInspector() {
    const body = root.querySelector<HTMLElement>('[data-sc-inspector-body]');
    if (!body) return;
    const record = selection.activeMessageId ? citationsByMessage.get(selection.activeMessageId) : undefined;
    const citation = selection.activeCitation ?? record?.citations.find(item => item.id === selection.activeSourceId) ?? null;
    const analytical = selection.activeAnalytical
      ? inspectorAnalyticalView(selection.activeAnalytical, record?.evidence ?? null)
      : null;
    const point = selection.activeAnalytical;
    const key = JSON.stringify([store.currentId(), selection.activeMessageId, citation?.id,
      point?.blockIndex, point?.blockType, point?.elementId]);
    const restore = body.dataset.viewContext === key ? captureResourceView(body, 'href') : null;
    body.dataset.viewContext = key;
    renderSourceInspector(body, { citation, messageEvidence: record?.evidence ?? null, analytical });
    restore?.();
  }

  function applyAnalyticalMarks() {
    const active = selection.activeAnalytical;
    const activeKey = active
      ? `${active.messageId}::${active.blockIndex}::${active.blockType}::${active.elementId}`
      : null;
    for (const element of root.querySelectorAll<HTMLElement>('[data-selection-key]')) {
      const selected = activeKey !== null && element.dataset.selectionKey === activeKey;
      element.setAttribute('aria-pressed', String(selected));
      element.classList.toggle('is-active', selected);
    }
    for (const cell of root.querySelectorAll<HTMLElement>('.ai-rich-matrix-cell')) {
      cell.removeAttribute('data-selected');
    }
    if (activeKey) {
      const target = root.querySelector<HTMLElement>(`.ai-rich-matrix-point[data-selection-key="${CSS.escape(activeKey)}"], .ai-rich-matrix-cell-btn[data-selection-key="${CSS.escape(activeKey)}"]`);
      target?.closest<HTMLElement>('.ai-rich-matrix-cell')?.setAttribute('data-selected', 'true');
    }
  }

  function selectAnalytical(next: AnalyticalSelection, origin?: HTMLElement | null) {
    const conversation = store.current();
    if (!conversation || !citationsByMessage.has(next.messageId)) return;
    const active = selection.activeAnalytical;
    if ((next.kind === 'comparison' || next.kind === 'artifact') &&
        active?.visualizationId === next.visualizationId && active.elementId === next.elementId) {
      selection.clear();
      applyAnalyticalMarks();
      renderInspector();
      syncInspectorMode();
      return;
    }
    selection.selectAnalytical(next, conversation.id, origin ?? null);
    for (const element of root.querySelectorAll<HTMLElement>('.sc-cite[data-cite-id]')) {
      element.classList.remove('is-active');
      element.setAttribute('aria-pressed', 'false');
    }
    applyAnalyticalMarks();
    renderInspector();
    if (inspectorNarrow.matches) openInspector();
    syncInspectorMode();
  }

  function syncInspectorMode() {
    const narrowInspector = inspectorNarrow.matches;
    inspectorToggle.hidden = !narrowInspector || !selection.hasContext;
    inspectorClose.hidden = !sourceInspectorDialog.open;
    if (narrowInspector && !inspectorToggle.hidden && !sourceInspectorDialog.open && sourceInspector.contains(document.activeElement)) {
      inspectorToggle.focus({ preventScroll: true });
    }
    if (!narrowInspector && sourceInspectorDialog.open && selection.hasContext) {
      const active = document.activeElement;
      const scroll = sourceInspectorDialog.scrollTop;
      closeInspector();
      sourceInspectorSlot.append(sourceInspector);
      sourceInspector.scrollTop = scroll;
      const target = active instanceof HTMLElement && sourceInspector.contains(active) && active !== inspectorClose
        ? active : sourceInspector.querySelector<HTMLElement>('.sc-inspector__title');
      if (target?.getClientRects().length) target.focus({ preventScroll: true });
    } else if (!selection.hasContext && sourceInspectorDialog.open) {
      closeInspector();
    }
    if (!narrowInspector && sourceInspector.parentElement !== sourceInspectorSlot) sourceInspectorSlot.append(sourceInspector);
    inspectorToggle.setAttribute('aria-expanded', String(sourceInspectorDialog.open));
    inspectorToggle.setAttribute('aria-controls', 'sourceInspectorDrawer');
  }

  function openInspector() {
    if (!inspectorNarrow.matches || !selection.hasContext) return;
    if (sourceInspectorDialog.open) {
      renderInspector();
      return;
    }
    const restore = captureResourceView(sourceInspector, 'href');
    const scroll = sourceInspector.scrollTop;
    if (sourceInspector.parentElement !== sourceInspectorDialog) sourceInspectorDialog.append(sourceInspector);
    renderInspector();
    if (!sourceInspectorDialog.open) sourceInspectorDialog.showModal();
    restore();
    sourceInspectorDialog.scrollTop = scroll;
    selection.markInspector(true);
    inspectorClose.hidden = false;
    inspectorToggle.setAttribute('aria-expanded', 'true');
    sourceInspector.querySelector<HTMLElement>('.sc-inspector__title')?.focus({ preventScroll: true });
  }

  function closeInspector() {
    cancelAigasReveal(sourceInspector.querySelector<HTMLElement>('[data-sc-inspector-body]'));
    if (sourceInspectorDialog.open) sourceInspectorDialog.close();
  }

  function selectCitation(sourceId: string, messageId: string, chip?: HTMLElement | null) {
    const record = citationsByMessage.get(messageId);
    const citation = record?.citations.find(item => item.id === sourceId) ?? null;
    if (!citation) return;
    const sameCitation = selection.activeSourceId === sourceId && selection.activeMessageId === messageId;
    selection.select(citation, messageId, chip ?? null);
    if (sameCitation) {
      if (inspectorNarrow.matches && !sourceInspectorDialog.open) openInspector();
      return;
    }
    applyAnalyticalMarks();
    for (const element of root.querySelectorAll<HTMLElement>('.sc-cite[data-cite-id]')) {
      const active = element.dataset.citeId === sourceId && element.dataset.citeMessage === messageId;
      element.classList.toggle('is-active', active);
      element.setAttribute('aria-pressed', String(active));
    }
    if (inspectorNarrow.matches) openInspector();
    else renderInspector();
    revealAigasSurface(sourceInspector.querySelector<HTMLElement>('[data-sc-inspector-body]'));
    syncInspectorMode();
  }

  function evidenceFields(result: ChatResult) {
    const list = node('dl', 'drawer-kv');
    const entries: Array<[string, string | undefined]> = [
      ['مرجع العملية', result.correlation_id],
      ['بصمة الدليل', result.evidence_hash],
      ['قرار جدار الحماية والحوكمة', result.decision],
      ['قاعدة الحماية', result.rule],
      ['مرجع تقييم المخاطر', result.assessment_id],
      ['محرك المخاطر', result.risk_level ? `${result.risk_level} · ${result.risk_score ?? 0}/9` : undefined],
      ['طلب المراجعة البشرية', result.approval_id],
      ['حالة المراجعة', result.approval_status],
      ['النموذج المثبت في الاستجابة', result.model],
      ['قرار فحص المخرجات', result.output_decision],
    ];
    for (const [label, value] of entries) {
      if (!value) continue;
      const datum = node('dd', '', value);
      datum.dir = 'auto';
      list.append(node('dt', '', label), datum);
    }
    return list;
  }

  function relatedResourceLinks(result: ChatResult) {
    const host = node('div', 'drawer-links');
    const assessmentHref = result.assessment_id ? assessmentLink(result.assessment_id) : null;
    if (assessmentHref) {
      const link = node('a', 'drawer-link', 'عرض التقييم المرتبط في محرك المخاطر');
      link.href = assessmentHref;
      host.append(link);
    }
    const approvalHref = result.approval_id ? humanGateApprovalLink(result.approval_id) : null;
    if (approvalHref) {
      const link = node('a', 'drawer-link', 'فتح طلب المراجعة المرتبط في Human Gate');
      link.href = approvalHref;
      host.append(link);
    }
    host.hidden = !assessmentHref && !approvalHref;
    return host;
  }

  function showDrawer(result = request.lastEvidence) {
    if (drawer.open) return;
    drawerTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const body = get('drawerBody');
    body.replaceChildren(node('h3', 'drawer-section-title', 'دليل العملية'));
    if (result) {
      body.append(evidenceFields(result), relatedResourceLinks(result), button('عرض دليل العملية في سجل الأدلة', () => {
        closeDrawer();
        openEvidence(result.evidence_hash);
      }));
    } else body.append(node('p', '', 'تظهر تفاصيل العملية بعد فحص رسالة.'));
    drawer.showModal();
    get('toggleEvidenceBtn').setAttribute('aria-expanded', 'true');
    get('closeDrawerBtn').focus({ preventScroll: true });
  }

  function closeDrawer() {
    drawer.close();
  }

  function trace(result: ChatResult) {
    const details = node('details', 'gov-trace');
    const summary = node('summary', 'gov-trace-summary', 'مسار الحوكمة · ' + result.decision);
    const body = node('div', 'gov-trace-body');
    const list = node('ul', 'trace-stages');
    const stages: Array<[string, string]> = [
      ['Firewall', result.rule ?? 'تم الفحص'],
      ['Risk Engine', result.risk_level ?? 'تم التقييم'],
      ['Human Gate', result.approval_status ?? 'غير مطلوب'],
      [result.intelligence?.inference?.provider === 'groq' ? 'Groq' : 'المزوّد', result.model ?? 'لم يُستدعَ في هذه النتيجة'],
      ['فحص المخرجات', result.output_decision ?? 'لا توجد مخرجات'],
      ['Ledger', 'سُجّل دليل العملية'],
    ];
    for (const [label, status] of stages) {
      const item = node('li', 'trace-row');
      item.append(node('span', 'trace-row-name', label), node('span', 'stage-chip', status));
      list.append(item);
    }
    body.append(list);
    details.append(summary, body);
    return details;
  }

  function showReview(result: ChatResult, text: string) {
    reviewBox.hidden = false;
    const panel = node('section', 'risk-panel sc-review');
    const heading = node('h3', 'risk-header', 'مراجعة المحتوى قبل الإرسال');
    panel.append(heading, trace(result));
    if (result.risk_level) {
      const risk = node('div', 'risk-grid');
      const fields: Array<[string, string]> = [
        ['مستوى المخاطر', result.risk_level],
        ['الدرجة', (result.risk_score ?? 0) + '/9'],
        ['قاعدة الحماية', result.rule ?? '—'],
        ['المراجعة البشرية', result.approval_status ?? 'غير مطلوبة'],
      ];
      for (const [label, value] of fields) {
        const cell = node('div', 'risk-cell');
        cell.append(node('div', 'risk-cell-label', label), node('div', 'risk-cell-val', value));
        risk.append(cell);
      }
      panel.append(risk);
    }
    if (result.reply) {
      const reply = node('p', 'sc-review__reply', result.reply);
      reply.dir = 'auto';
      panel.append(reply);
    }
    if (result.safe_text) {
      const diff = node('div', 'diff-grid');
      for (const [label, value] of [['المحتوى الأصلي', text], ['المحتوى المنقّح', result.safe_text]] as Array<[string, string]>) {
        const column = node('div', 'diff-box');
        column.append(node('strong', 'diff-label', label), node('div', 'chat-diff', value));
        diff.append(column);
      }
      panel.append(diff);
    }
    const actions = node('div', 'review-actions');
    if (result.mode === 'PREFLIGHT') {
      actions.append(button(result.safe_text ? 'متابعة بالمحتوى الآمن' : 'إرسال بعد المراجعة', () => void submit('send'), 'sc-btn sc-btn--primary'));
    } else if (result.approval_id) {
      if (result.approval_status === 'PENDING') actions.append(button('تحقق من قرار المراجعة', () => void submit('review')));
      const href = humanGateApprovalLink(result.approval_id);
      if (href) {
        const gate = node('a', 'sc-btn sc-btn--quiet', 'افتح Human Gate');
        gate.href = href;
        actions.append(gate);
      }
    }
    actions.append(button('عرض الدليل', () => showDrawer(result)), button('إغلاق المراجعة', () => {
      clearReview();
      renderMessages();
      input.focus();
    }));
    panel.append(actions);
    reviewBox.replaceChildren(panel);
    renderMessages();
  }

  function startConversation() {
    if (request.busy() || store.isFull()) {
      if (!request.busy()) setBanner(`بلغت الحد المؤقت للمحادثات (${MAX_CONVERSATIONS}). أعد تحميل الصفحة لبدء جلسة محادثة جديدة.`);
      return;
    }
    const current = store.current();
    if (current) current.draft = input.value;
    const conversation = store.create(scenarioText());
    if (!conversation) return;
    input.value = scenarioText();
    hideFollowUps();
    clearReview();
    selection.clear();
    renderInspector();
    updateContextDetails();
    renderMessages();
    renderList();
    sync();
    revealLatest();
  }

  async function submit(phase: ChatPhase, restart = false) {
    if (request.busy() || !writable || assessmentUnavailable || !assessment.value || !input.value.trim()) return;
    if (!navigator.onLine) { setBanner('الاتصال بالشبكة منقطع.', true); return; }
    if (!store.current()) {
      const text = input.value;
      startConversation();
      input.value = text;
    }
    const conversation = store.current()!;
    const text = input.value.trim();
    let operation = request.pending;
    if (restart || !operation || operation.text !== text || operation.assessment !== assessment.value) {
      operation = { id: crypto.randomUUID(), text, assessment: assessment.value };
    }
    if (phase === 'send' && operation.result?.mode !== 'PREFLIGHT') return;
    if (phase === 'send') operation.finalAttempt = true;
    const { controller, epoch } = request.begin(phase, operation);
    const outgoing = operation.result?.safe_text ?? text;
    const size = new TextEncoder().encode(conversation.history.map(turn => turn.content).join('') + text).byteLength;
    const history = size <= 2350 ? conversation.history : [];
    const statusText = phase === 'review' ? 'جارٍ التحقق من المدخلات والمخاطر…' : 'جارٍ انتظار الرد على الطلب المحكوم…';
    setBanner(statusText);
    showProcessing(statusText);
    retry.hidden = true;
    renderList();
    sync();
    try {
      const result = await api.send({
        text, mode: 'live', phase, operation_id: operation.id, conversation_id: conversation.id,
        ...(history.length ? { history, context_receipt: conversation.receipt } : {}),
        assessment_id: operation.assessment,
        ...(catalog.scenarioId ? { synthetic: { scenario_id: catalog.scenarioId, parameters: { topic: topic.value, detail: detail.value } } } : {}),
      }, controller.signal);
      if (controller.signal.aborted || epoch !== request.sequence || request.controller !== controller) return;
      request.lastEvidence = operation.result = result;
      updateContextDetails(result);
      const awaitingReview = ['GOVERNANCE_BLOCKED', 'PREFLIGHT'].includes(result.mode);
      if (awaitingReview) {
        if (result.mode === 'GOVERNANCE_BLOCKED' && !result.approval_id) input.value = '';
        showReview(result, text);
      } else {
        const prompt: Turn = { role: 'user', content: outgoing };
        const reply: Turn = { role: 'assistant', content: result.reply };
        const atBottomBeforeAppend = atBottom();
        const previousCount = conversation.turns.length;
        const appendOnly = previousCount + 2 <= MAX_RETAINED_TURNS && messages.childElementCount === previousCount;
        const retainedOffset = Math.max(0, previousCount + 2 - MAX_RETAINED_TURNS);
        const preserveReading = !appendOnly && !atBottomBeforeAppend;
        const viewportTop = preserveReading ? scroll.getBoundingClientRect().top : 0;
        const anchor = preserveReading
          ? Array.from(messages.children).slice(retainedOffset).find(row => row.getBoundingClientRect().bottom > viewportTop)
          : undefined;
        const anchorIndex = anchor ? Number((anchor as HTMLElement).dataset.turnIndex) - retainedOffset : -1;
        const anchorTop = anchor?.getBoundingClientRect().top;
        const active = document.activeElement;
        const focusedRow = !appendOnly && active instanceof HTMLElement && messages.contains(active)
          ? active.closest<HTMLElement>('[data-turn-index]')
          : null;
        const controlSelector = 'button, a[href], summary, input, select, textarea, [tabindex]';
        const focusedIndex = focusedRow
          ? Array.from(focusedRow.querySelectorAll(controlSelector)).indexOf(active!)
          : -1;
        conversation.turns.push({ turn: prompt }, { turn: reply, evidence: result });
        if (conversation.turns.length > MAX_RETAINED_TURNS) conversation.turns.splice(0, 2);
        conversation.history = result.context_receipt ? [prompt, reply] : [];
        conversation.receipt = result.context_receipt;
        conversation.draft = input.value = '';
        store.touch(conversation);
        conversation.title = conversationTitle(conversation);
        if (result.model) modelStatus('النموذج متصل', true);
        if (!appendOnly) {
          selection.clear();
          renderInspector();
          syncInspectorMode();
        }
        clearReview();
        renderMessages(appendOnly ? previousCount : 0);
        if (focusedRow && document.activeElement === document.body) {
          const retainedIndex = Number(focusedRow.dataset.turnIndex) - retainedOffset;
          const replacement = retainedIndex >= 0 && focusedIndex >= 0
            ? messages.children.item(retainedIndex)?.querySelectorAll<HTMLElement>(controlSelector).item(focusedIndex)
            : null;
          if (replacement?.getClientRects().length && !replacement.matches(':disabled')) {
            replacement.focus({ preventScroll: true });
          } else {
            input.focus({ preventScroll: true });
          }
        }
        if (anchorTop !== undefined) {
          const retained = messages.children.item(anchorIndex);
          if (retained) scroll.scrollTop += retained.getBoundingClientRect().top - anchorTop;
        }
        if (result.decision === 'ALLOW') {
          revealAigasSurface(messages.lastElementChild as HTMLElement | null);
        }
        renderFollowUps();
        if (atBottomBeforeAppend) revealLatest();
      }
      setBanner('');
      if (!awaitingReview) updateJump();
    } catch (error) {
      if (epoch !== request.sequence || request.controller !== controller) return;
      const failure = error as Error & { code?: string; status?: number };
      if (controller.signal.aborted) {
        setBanner('أُلغي انتظار الرد. قد تكون المعالجة بدأت بالفعل.');
        retry.hidden = phase === 'send';
      } else if (failure.code === 'TRIAL_READ_ONLY') {
        setAccess(tenant, false, 'الكتابة غير متاحة');
        setBanner(failure.message, true);
      } else if (failure.status === 401 || failure.code === 'SESSION_REQUIRED' || failure.status === 410) {
        reset();
        setAccess(tenant, false, 'الكتابة غير متاحة');
        setBanner(failure.message, true);
      } else {
        if (phase === 'send') modelStatus('اتصال النموذج غير متحقق');
        setBanner(failure.message || 'تعذر إكمال الطلب.', true);
        retry.hidden = !canRetryInference(error);
        if (!retry.hidden && phase === 'send') {
          setBanner(`${failure.message || 'تعذر إكمال الطلب.'} قد تُحتسب محاولة الإرسال ضمن حصة الاستدلال.`, true);
        }
        if (failure.code === 'CHAT_ALREADY_DISPATCHED') {
          clearReview();
          renderMessages();
          retry.hidden = true;
        }
      }
    } finally {
      if (request.controller === controller) {
        showProcessing(null);
        request.settle(controller);
        renderList();
        renderFollowUps();
        sync();
      }
    }
  }

  function reset() {
    request.reset();
    showProcessing(null);
    selection.clear();
    selection.markInspector(false);
    store.reset();
    citationsByMessage = new Map();
    input.value = search.value = '';
    if (drawer.open) closeDrawer();
    if (sourceInspectorDialog.open) closeInspector();
    if (sourceInspector.parentElement !== sourceInspectorSlot) sourceInspectorSlot.append(sourceInspector);
    get('drawerBody').replaceChildren();
    renderInspector();
    get('toast').textContent = '';
    modelStatus('اتصال النموذج غير متحقق');
    setBanner('');
    clearReview();
    updateContextDetails();
    renderMessages();
    renderList();
    sync();
  }

  function setAccess(workspace: string | null, allowed: boolean, label: string) {
    if (workspace !== tenant) reset();
    else if (!allowed && writable) {
      request.bumpSequence();
      request.abortWaiting();
      request.settle(request.controller);
      showProcessing(null);
      clearReview();
    }
    tenant = workspace;
    writable = allowed;
    get('trialStatusPill').textContent = label;
    if (!allowed) setBanner('المحادثة للقراءة فقط. لا يمكن إرسال رسائل.');
    sync();
  }

  function setContext(next: ChatContext) {
    context = { ...context, ...next };
    const workspaceChip = get('scWorkspaceChip');
    if (context.workspace) {
      workspaceChip.hidden = false;
      workspaceChip.textContent = `مساحة العمل: ${context.workspace}`;
    } else {
      workspaceChip.hidden = true;
    }
    const quotaChip = get('scQuotaChip');
    const approvedQuota = context.inference?.approved === true && Number.isSafeInteger(context.inference.perProductLimit);
    quotaChip.hidden = false;
    quotaChip.textContent = approvedQuota ? `الحصة: ${context.inference?.perProductLimit} محاولة استدلال` : 'الحصة: غير مفعّلة';
    updateContextDetails(request.lastEvidence);
  }

  function setProvider(text: string) {
    providerLabel = text;
    updateContextDetails(request.lastEvidence);
  }

  async function loadCapabilities(trigger?: HTMLButtonElement) {
    const host = root.querySelector<HTMLElement>('[data-sc-capabilities]');
    if (!host || capabilitiesLoaded || !call) return;
    const state = node('p', 'sc-empty__hint', 'جارٍ تحميل كتالوج قدرات المحادثة…');
    state.setAttribute('role', 'status');
    host.dataset.presentationState = host.dataset.presentationState === 'failed' ? 'recovering' : 'loading';
    const restore = trigger ? captureRecoveryFocus(trigger) : null;
    state.tabIndex = -1;
    host.replaceChildren(state);
    capabilitiesLoaded = true;
    try {
      const data = await call<{ capabilities?: CapabilitySummary[] }>('capabilities');
      const items = (data.capabilities ?? []).filter(item => item.product === 'secure-chat');
      host.dataset.presentationState = items.length ? 'ready' : 'empty';
      host.replaceChildren();
      for (const item of items) {
        const control = node('button', 'sc-cap', item.title || item.id);
        control.type = 'button';
        control.dataset.scCapability = item.id;
        const mode = node('span', 'sc-cap__mode', item.mode === 'AI' ? 'استشاري' : item.mode === 'WORKFLOW' ? 'سير عمل محكوم' : 'حتمي');
        control.append(mode);
        host.append(control);
      }
      if (!items.length) {
        state.textContent = 'لا توجد قدرات Secure Chat مسجلة في الكتالوج الحالي.';
        host.append(state);
      }
      restore?.(host.querySelector<HTMLButtonElement>('button'), state);
    } catch (error) {
      const restricted = error instanceof LabRequestError && [401, 403].includes(error.status ?? 0);
      host.dataset.presentationState = restricted ? 'restricted' : 'failed';
      capabilitiesLoaded = false;
      state.textContent = error instanceof Error ? error.message : 'تعذر تحميل كتالوج القدرات من الخادم.';
      if (canRetryRead(error)) {
        const retryAt = error instanceof LabRequestError ? error.retryAt ?? 0 : 0;
        const recovery = button('أعد قراءة كتالوج القدرات', () => {
          if (Date.now() >= retryAt) void loadCapabilities(recovery);
        });
        host.append(recovery);
        restore?.(recovery, state);
      } else {
        restore?.(state);
      }
    }
  }

  const linkedAssessment = readContextParam('secure-chat', 'assessment');
  const assessmentContext = get('chatAssessmentContext');
  function updateAssessments(assets: Asset[], assessments: Assessment[], issue = '', unavailable = false) {
    assessmentUnavailable = unavailable;
    const previous = assessment.value;
    const names = new Map(assets.map(asset => [asset.id, asset.name]));
    assessment.replaceChildren(new Option('اختر تقييمًا محفوظًا', ''), ...assessments.map(item =>
      new Option(`${names.get(item.asset_id) ?? 'أصل التجربة'} · ${item.risk_level} · ${item.score}/9`, item.id)));
    assessment.value = assessments.some(item => item.id === previous) ? previous : '';
    if (previous && !assessment.value) {
      request.reset();
      showProcessing(null);
      clearReview();
    }
    if (issue) {
      assessmentContext.hidden = false;
      assessmentContext.textContent = issue;
    } else if (hasContextParam('assessment')) {
      const linked = assessments.find(item => item.id === linkedAssessment);
      assessmentContext.hidden = false;
      assessmentContext.textContent = linked
        ? `التقييم المرتبط: ${names.get(linked.asset_id) ?? 'أصل التجربة'} · ${linked.risk_level} · ${linked.score}/9. اختره من القائمة لاستخدامه في المحادثة.`
        : 'التقييم المرتبط غير متاح ضمن بيانات هذه المساحة.';
    } else {
      assessmentContext.hidden = true;
      assessmentContext.textContent = '';
    }
    sync();
    void loadCapabilities();
  }

  // ── Wiring ───────────────────────────────────────────────────────────────
  let conversationNavPreference: boolean | undefined;
  showNav(!narrow.matches);
  narrow.addEventListener('change', event => showNav(conversationNavPreference ?? !event.matches));
  updateSuggestions();

  get('toggleNavBtn').addEventListener('click', () => {
    conversationNavPreference = nav.inert;
    showNav(conversationNavPreference);
    if (!nav.inert && narrow.matches) search.focus();
  });
  get('collapseNavInnerBtn').addEventListener('click', () => {
    conversationNavPreference = false;
    showNav(false);
  });
  get('toggleEvidenceBtn').addEventListener('click', () => drawer.open ? closeDrawer() : showDrawer());
  get('closeDrawerBtn').addEventListener('click', closeDrawer);

  drawer.addEventListener('close', () => {
    if (drawer.open) return;
    get('toggleEvidenceBtn').setAttribute('aria-expanded', 'false');
    if (document.activeElement === document.body || drawer.contains(document.activeElement)) {
      const target = drawerTrigger?.getClientRects().length && !drawerTrigger.matches(':disabled, [aria-disabled="true"]') ? drawerTrigger : get('toggleEvidenceBtn');
      target.focus({ preventScroll: true });
    }
    drawerTrigger = null;
  });
  drawer.addEventListener('click', event => {
    if (event.target !== drawer) return;
    const bounds = drawer.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right) closeDrawer();
  });

  sourceInspectorDialog.addEventListener('close', () => {
    if (sourceInspectorDialog.open) return;
    if (sourceInspector.parentElement !== sourceInspectorSlot) {
      const scroll = sourceInspectorDialog.scrollTop;
      sourceInspectorSlot.append(sourceInspector);
      sourceInspector.scrollTop = scroll;
    }
    selection.markInspector(false);
    inspectorClose.hidden = true;
    inspectorToggle.setAttribute('aria-expanded', 'false');
    const trigger = selection.trigger;
    if (document.activeElement === document.body || document.activeElement === inspectorClose) {
      const target = trigger?.isConnected && trigger.getClientRects().length ? trigger
        : !inspectorToggle.hidden ? inspectorToggle : input;
      target.focus({ preventScroll: true });
    }
  });
  inspectorNarrow.addEventListener('change', syncInspectorMode);
  inspectorToggle.addEventListener('click', () => {
    if (!selection.hasContext) return;
    if (sourceInspectorDialog.open) closeInspector();
    else openInspector();
  });
  inspectorClose.addEventListener('click', closeInspector);

  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (drawer.open || sourceInspectorDialog.open) return;
    if (!nav.inert && narrow.matches) showNav(false);
  });

  get('newChatBtn').addEventListener('click', () => {
    startConversation();
    if (narrow.matches) showNav(false);
    input.focus();
  });

  get('convList').addEventListener('click', event => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-conv-id]');
    if (!target || request.busy() || target.disabled) return;
    const current = store.current();
    if (current) current.draft = input.value;
    const selected = store.select(target.dataset.convId ?? '');
    if (!selected) return;
    clearReview();
    selection.clear();
    input.value = selected.draft;
    renderInspector();
    updateContextDetails();
    renderMessages();
    renderFollowUps();
    renderList();
    sync();
    if (narrow.matches) showNav(false);
    input.focus();
    revealLatest();
  });

  topic.addEventListener('change', applyScenario);
  detail.addEventListener('change', applyScenario);
  search.addEventListener('input', renderList);
  stopButton.addEventListener('click', () => request.abortWaiting());
  retry.addEventListener('click', () => void submit(request.pending?.finalAttempt ? 'send' : 'review'));

  form.addEventListener('submit', event => {
    event.preventDefault();
    void submit('review', !request.pending);
  });

  input.addEventListener('input', () => {
    clearReview();
    updateEmptyVisibility();
    sync();
  });

  visualViewport?.addEventListener('resize', syncVisibleComposerHeight);
  input.addEventListener('blur', syncVisibleComposerHeight);
  input.addEventListener('focus', () => {
    syncVisibleComposerHeight();
    requestAnimationFrame(() => input.scrollIntoView({ block: 'nearest' }));
  });

  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!sendButton.disabled && !request.busy()) form.requestSubmit();
  });

  assessment.addEventListener('change', () => { clearReview(); updateEmptyVisibility(); sync(); });

  followUps.addEventListener('click', event => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-followup-id]');
    if (!target || request.busy() || !writable) return;
    input.value = target.dataset.followupContent ?? '';
    hideFollowUps();
    sync();
    void submit('review');
  });

  messages.addEventListener('click', event => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const chip = target.closest<HTMLElement>('.sc-cite[data-cite-id]');
    if (chip) {
      selectCitation(chip.dataset.citeId ?? '', chip.dataset.citeMessage ?? '', chip);
      return;
    }
    const action = target.closest<HTMLButtonElement>('[data-action]');
    if (!action) return;
    const messageId = action.dataset.actionMessage ?? '';
    const record = citationsByMessage.get(messageId);
    const index = Number(messageId.split(':').pop());
    const entry = store.current()?.turns[index];
    if (action.dataset.action === 'inspect-recommendation' && record) {
      const recommendationIndex = Number(action.dataset.recommendationIndex);
      const recommendation = record.evidence.intelligence?.ai_output?.recommendations?.[recommendationIndex];
      if (typeof recommendation !== 'string' || !recommendation.trim()) return;
      selectAnalytical({
        kind: 'recommendation', messageId, visualizationId: 'governed-recommendations',
        blockIndex: recommendationIndex, blockType: 'recommendation', elementId: String(recommendationIndex),
        label: recommendation,
      }, action);
      return;
    }
    if (action.dataset.action === 'copy' && entry) {
      void navigator.clipboard.writeText(entry.turn.content).then(
        () => { get('toast').textContent = 'نُسخ الرد.'; },
        () => { get('toast').textContent = 'تعذر نسخ الرد.'; },
      );
      return;
    }
    if (action.dataset.action === 'sources' && record) {
      const first = record.citations.find(citation => citation.source);
      if (first) selectCitation(first.id, messageId);
      return;
    }
    if (action.dataset.action === 'evidence' && record) {
      showDrawer(record.evidence);
    }
  });

  root.addEventListener('click', event => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const suggestion = target.closest<HTMLButtonElement>('[data-sc-scenario]');
    if (suggestion) {
      if (!writable || request.busy()) return;
      topic.value = suggestion.dataset.scScenario ?? topic.value;
      applyScenario();
      input.focus();
      return;
    }
    const capability = target.closest<HTMLButtonElement>('[data-sc-capability]');
    if (capability) {
      const panel = document.querySelector<HTMLElement>('#lab-capabilities');
      if (!panel) return;
      panel.scrollIntoView({ block: 'start' });
      const id = capability.dataset.scCapability ?? '';
      const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id;
      panel.querySelector<HTMLButtonElement>(`[data-capability-id="${escaped}"]`)?.click();
    }
  });

  jump.addEventListener('click', revealLatest);
  scroll.addEventListener('scroll', updateJump, { passive: true });

  window.addEventListener('offline', () => { modelStatus('انقطع الاتصال'); setBanner('الاتصال بالشبكة منقطع.', true); });
  window.addEventListener('online', () => { modelStatus('اتصال النموذج غير متحقق'); setBanner('عاد اتصال الشبكة.'); });
  window.addEventListener('pagehide', reset);

  applyScenario();
  renderInspector();
  syncInspectorMode();
  updateContextDetails();
  renderList();
  renderFollowUps();
  renderMessages();
  sync();

  return {
    reset,
    setAccess,
    setContext,
    setProvider,
    updateAssessments,
  };
}
