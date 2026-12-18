import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import type { Assessment, Asset } from '../risk-engine/types';
import type { ChatResult, Conversation, Turn } from './types';

type Options = {
  post: <T>(path: string, body: object, signal?: AbortSignal) => Promise<T>;
  openEvidence: (reference: string) => void;
};

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', content = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = content;
  return element;
}

function button(label: string, action: () => void, className = 'btn-xs') {
  const control = node('button', className, label);
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

function inline(parent: HTMLElement, text: string) {
  for (const part of text.split(/(`[^`]+`|\*\*[^*]+\*\*)/)) {
    if (part.startsWith('`') && part.endsWith('`')) parent.append(node('code', '', part.slice(1, -1)));
    else if (part.startsWith('**') && part.endsWith('**')) parent.append(node('strong', '', part.slice(2, -2)));
    else parent.append(document.createTextNode(part));
  }
}

export function renderMarkdown(text: string) {
  const body = node('div', 'assistant-body');
  body.dir = 'auto';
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
        inline(heading, cell);
        head.append(heading);
      }
      const rows = table.createTBody();
      i += 2;
      while (i < lines.length && lines[i].includes('|')) {
        const row = rows.insertRow();
        for (const cell of cells(lines[i++])) inline(row.insertCell(), cell);
      }
      i--;
      wrapper.append(table);
      body.append(wrapper);
    } else if (/^(?:[-*]|\d+\.)\s+/.test(line)) {
      const listPattern = /^\d+\./.test(line) ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/;
      const list = node(/^\d+\./.test(line) ? 'ol' : 'ul');
      while (i < lines.length && listPattern.test(lines[i])) {
        const item = node('li');
        inline(item, lines[i++].replace(listPattern, ''));
        list.append(item);
      }
      i--;
      body.append(list);
    } else {
      const heading = /^#{1,6}\s+/.test(line);
      const paragraph = node(heading ? 'h3' : 'p');
      inline(paragraph, heading ? line.replace(/^#+\s+/, '') : line);
      body.append(paragraph);
    }
  }
  return body;
}

export function mountSecureChat(root: HTMLElement, { post, openEvidence }: Options) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const form = get<HTMLFormElement>('chatComposer');
  const input = get<HTMLTextAreaElement>('composerInput');
  const assessment = get<HTMLSelectElement>('chatAssessment');
  const topic = get<HTMLSelectElement>('chatTopic');
  const detail = get<HTMLSelectElement>('chatDetail');
  const followUps = get('chatFollowUps');
  const catalog = JSON.parse(form.dataset.chatScenarioCatalog ?? '{}') as {
    scenarioId?: string;
    messages?: Record<string, Record<string, string>>;
    followUps?: Array<{ id: string; label: string; content: string }>;
  };
  const scenarioText = () => catalog.messages?.[topic.value]?.[detail.value] ?? '';
  function applyScenario() {
    input.value = scenarioText();
    followUps.hidden = true;
    followUps.replaceChildren();
    sync();
  }
  function renderFollowUps() {
    const items = catalog.followUps ?? [];
    followUps.replaceChildren(...items.map(item => button(item.label, () => {
      input.value = item.content;
      followUps.hidden = true;
      sync();
      void submit('review');
    }, 'btn-xs')));
    followUps.hidden = items.length === 0 || !writable || !!controller || !current?.turns.length;
  }
  const banner = get('workspaceBanner');
  const reviewBox = get('chatReview');
  const messages = get('chatMessages');
  const empty = get('chatEmpty');
  const nav = get('navSidebar');
  const drawer = get<HTMLDialogElement>('evidenceDrawer');
  const search = get<HTMLInputElement>('convSearchInput');
  const sendButton = get<HTMLButtonElement>('sendBtn');
  const retry = get<HTMLButtonElement>('retryBtn');
  let controller: AbortController | undefined;
  let writable = false;
  let tenant: string | null = null;
  let sequence = 0;
  let current: Conversation | undefined;
  const conversations: Conversation[] = [];
  let pending: { id: string; text: string; assessment: string; result?: ChatResult; finalAttempt?: boolean } | undefined;
  let lastEvidence: ChatResult | undefined;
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

  function showNav(open: boolean) {
    if (!open && nav.contains(document.activeElement)) get('toggleNavBtn').focus();
    nav.inert = !open;
    nav.classList.toggle('is-collapsed', !open);
    get('toggleNavBtn').setAttribute('aria-expanded', String(open));
  }

  function sync() {
    assessment.disabled = input.disabled = topic.disabled = detail.disabled = !writable || !!controller;
    sendButton.hidden = !!controller;
    sendButton.disabled = !writable || !assessment.value || !input.value.trim();
    get('stopBtn').hidden = !controller;
    retry.disabled = !!controller || !writable;
    for (const control of reviewBox.querySelectorAll('button')) control.disabled = !!controller || !writable;
    get<HTMLButtonElement>('newChatBtn').disabled = !!controller;
    input.style.height = 'auto';
    input.style.height = Math.min(126, input.scrollHeight) + 'px';
  }

  function clearReview() {
    pending = undefined;
    reviewBox.replaceChildren();
    reviewBox.hidden = true;
    retry.hidden = true;
  }

  function renderList() {
    const query = search.value.trim().toLocaleLowerCase('ar');
    const hits = conversations.map((conversation, index) => ({
      conversation, label: 'محادثة ' + (index + 1),
    })).filter(({ conversation, label }) => !query || label.includes(query) ||
      conversation.turns.some(({ turn }) => turn.content.toLocaleLowerCase('ar').includes(query)));
    get('convList').replaceChildren(...hits.map(({ conversation, label }) => {
      const control = button(label, () => {
        if (current) current.draft = input.value;
        current = conversation;
        clearReview();
        input.value = conversation.draft;
        renderMessages();
        renderList();
        sync();
        if (matchMedia('(max-width: 960px)').matches) showNav(false);
        input.focus();
      }, 'conv-item' + (current === conversation ? ' is-active' : ''));
      if (current === conversation) control.setAttribute('aria-current', 'true');
      control.disabled = !!controller;
      return control;
    }));
    if (!hits.length) get('convList').append(node('p', 'nav-section-label', 'لا توجد محادثات مطابقة'));
  }

  function evidenceFields(result: ChatResult) {
    const list = node('dl', 'drawer-kv');
    const entries = [
      ['مرجع العملية', result.correlation_id],
      ['بصمة الدليل', result.evidence_hash],
      ['قرار جدار الحماية والحوكمة', result.decision],
      ['قاعدة الحماية', result.rule],
      ['مرجع تقييم المخاطر', result.assessment_id],
      ['محرك المخاطر', result.risk_level && `${result.risk_level} · ${result.risk_score ?? 0}/9`],
      ['طلب المراجعة البشرية', result.approval_id],
      ['حالة المراجعة', result.approval_status],
      ['النموذج المثبت في الاستجابة', result.model],
      ['قرار فحص المخرجات', result.output_decision],
    ];
    for (const [label, value] of entries) {
      if (!value) continue;
      const detail = node('dd', '', value);
      detail.dir = 'auto';
      list.append(node('dt', '', label), detail);
    }
    return list;
  }

  function showDrawer(result = lastEvidence) {
    drawerTrigger = document.activeElement as HTMLElement | null;
    const body = get('drawerBody');
    body.replaceChildren(node('h3', 'drawer-section-title', 'دليل العملية'));
    if (result) body.append(evidenceFields(result), button('عرض أحداث العملية في Ledger', () => {
      closeDrawer();
      openEvidence(result.correlation_id);
    }));
    else body.append(node('p', '', 'تظهر تفاصيل العملية بعد فحص رسالة.'));
    drawer.showModal();
    get('toggleEvidenceBtn').setAttribute('aria-expanded', 'true');
    get('closeDrawerBtn').focus();
  }

  function closeDrawer() {
    drawer.close();
  }

  drawer.addEventListener('close', () => {
    get('toggleEvidenceBtn').setAttribute('aria-expanded', 'false');
    if (!drawerTrigger?.isConnected) get('toggleEvidenceBtn').focus();
  });
  drawer.addEventListener('click', event => {
    if (event.target !== drawer) return;
    const bounds = drawer.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right) closeDrawer();
  });

  function trace(result: ChatResult) {
    const details = node('details', 'gov-trace');
    const summary = node('summary', 'gov-trace-summary', 'مسار الحوكمة · ' + result.decision);
    const body = node('div', 'gov-trace-body');
    const list = node('ul', 'trace-stages');
    const stages = [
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

  function renderMessages() {
    const turns = current?.turns ?? [];
    empty.hidden = turns.length > 0 || !reviewBox.hidden;
    messages.replaceChildren(...turns.map(({ turn, evidence }) => {
      const row = node('div', 'msg-row is-' + turn.role);
      if (turn.role === 'user') {
        const bubble = node('div', 'user-bubble', turn.content);
        bubble.dir = 'auto';
        row.append(bubble);
      } else if (evidence) {
        const block = node('div', 'assistant-block');
        const identity = node('div', 'assistant-meta-bar', evidence.model ? 'BRIGHT AI · ' + evidence.model : 'قرار الحوكمة');
        const actions = node('div', 'msg-actions');
        if (evidence.decision !== 'BLOCK' && navigator.clipboard?.writeText) {
          actions.append(button('نسخ', () => {
            void navigator.clipboard.writeText(turn.content).then(
              () => { get('toast').textContent = 'نُسخ الرد.'; },
              () => { get('toast').textContent = 'تعذر نسخ الرد.'; },
            );
          }, 'msg-action-btn'));
        }
        actions.append(button('عرض دليل العملية', () => showDrawer(evidence), 'msg-action-btn'));
        block.append(identity, trace(evidence), renderMarkdown(turn.content));
        if (evidence.generative_ui) {
          const uiHost = node('div');
          renderGenerativeUI(uiHost, evidence.generative_ui);
          block.append(uiHost);
        } else if (evidence.intelligence?.rich_output) {
          const richHost = node('div');
          renderRichResponse(richHost, evidence.intelligence.rich_output);
          block.append(richHost);
        }
        block.append(actions);
        row.append(block);
      }
      return row;
    }));
  }

  function showReview(result: ChatResult, text: string) {
    reviewBox.hidden = false;
    const panel = node('section', 'risk-panel');
    const heading = node('h2', 'risk-header', 'مراجعة المحتوى قبل الإرسال');
    panel.append(heading, trace(result));
    if (result.risk_level) {
      const risk = node('div', 'risk-grid');
      const fields = [
        ['مستوى المخاطر', result.risk_level],
        ['الدرجة', (result.risk_score ?? 0) + '/9'],
        ['قاعدة الحماية', result.rule ?? '—'],
        ['المراجعة البشرية', result.approval_status ?? 'غير مطلوبة'],
      ];
      for (const [label, value] of fields) {
        const detail = node('div', 'risk-cell');
        detail.append(node('div', 'risk-cell-label', label), node('div', 'risk-cell-val', value));
        risk.append(detail);
      }
      panel.append(risk);
    }
    if (result.reply) panel.append(node('p', '', result.reply));
    if (result.safe_text) {
      const diff = node('div', 'diff-grid');
      for (const [label, value] of [['المحتوى الأصلي', text], ['المحتوى المنقّح', result.safe_text]]) {
        const column = node('div', 'diff-box');
        column.append(node('strong', 'diff-label', label), node('div', 'chat-diff', value));
        diff.append(column);
      }
      panel.append(diff);
    }
    const actions = node('div', 'review-actions');
    if (result.mode === 'PREFLIGHT') {
      actions.append(button(result.safe_text ? 'متابعة بالمحتوى الآمن' : 'إرسال بعد المراجعة', () => void submit('send'), 'btn-sm is-dark'));
    } else if (result.approval_id) {
      if (result.approval_status === 'PENDING') actions.append(button('تحقق من قرار المراجعة', () => void submit('review')));
      const gate = node('a', 'btn-xs', 'افتح Human Gate');
      gate.href = '#human-gate';
      actions.append(gate);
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
    if (controller || conversations.length >= 12) {
      if (!controller) setBanner('بلغت الحد المؤقت للمحادثات. أعد تحميل الصفحة لبدء جلسة محادثة جديدة.');
      return;
    }
    if (current) current.draft = input.value;
    current = { id: crypto.randomUUID(), draft: '', turns: [], history: [] };
    conversations.push(current);
    input.value = scenarioText();
    followUps.hidden = true;
    clearReview();
    renderList();
    renderMessages();
    sync();
  }

  async function submit(phase: 'review' | 'send', restart = false) {
    if (controller || !writable || !assessment.value || !input.value.trim()) return;
    if (!navigator.onLine) { setBanner('الاتصال بالشبكة منقطع.', true); return; }
    if (!current) {
      const text = input.value;
      startConversation();
      input.value = text;
    }
    const conversation = current!;
    const text = input.value.trim();
    if (restart || !pending || pending.text !== text || pending.assessment !== assessment.value) {
      pending = { id: crypto.randomUUID(), text, assessment: assessment.value };
    }
    const operation = pending;
    if (phase === 'send' && operation.result?.mode !== 'PREFLIGHT') return;
    if (phase === 'send') operation.finalAttempt = true;
    const request = new AbortController();
    const epoch = sequence;
    controller = request;
    const outgoing = operation.result?.safe_text ?? text;
    const size = new TextEncoder().encode(conversation.history.map(turn => turn.content).join('') + text).byteLength;
    const history = size <= 2350 ? conversation.history : [];
    setBanner(phase === 'review' ? 'جارٍ التحقق من المدخلات والمخاطر…' : 'جارٍ تنفيذ الطلب المحكوم…');
    retry.hidden = true;
    renderList();
    sync();
    try {
      const result = await post<ChatResult>('secure-chat', {
        text, mode: 'live', phase, operation_id: operation.id, conversation_id: conversation.id,
        ...(history.length ? { history, context_receipt: conversation.receipt } : {}),
        assessment_id: operation.assessment,
        ...(catalog.scenarioId ? { synthetic: { scenario_id: catalog.scenarioId, parameters: { topic: topic.value, detail: detail.value } } } : {}),
      }, request.signal);
      if (request.signal.aborted || epoch !== sequence) return;
      lastEvidence = operation.result = result;
      if (['GOVERNANCE_BLOCKED', 'PREFLIGHT'].includes(result.mode)) {
        if (result.mode === 'GOVERNANCE_BLOCKED' && !result.approval_id) input.value = '';
        showReview(result, text);
      } else {
        const prompt: Turn = { role: 'user', content: outgoing };
        const reply: Turn = { role: 'assistant', content: result.reply };
        conversation.turns.push({ turn: prompt }, { turn: reply, evidence: result });
        if (conversation.turns.length > 24) conversation.turns.splice(0, 2);
        conversation.history = result.context_receipt ? [prompt, reply] : [];
        conversation.receipt = result.context_receipt;
        conversation.draft = input.value = '';
        if (result.model) modelStatus('النموذج متصل', true);
        clearReview();
        renderMessages();
        renderFollowUps();
      }
      setBanner('');
      get('chatScroll').scrollTop = get('chatScroll').scrollHeight;
    } catch (error) {
      if (epoch !== sequence) return;
      const failure = error as Error & { code?: string; status?: number };
      if (request.signal.aborted) {
        setBanner('أُلغي انتظار الرد. قد تكون المعالجة بدأت بالفعل.');
        retry.hidden = false;
      } else if (failure.status === 401 || failure.code === 'SESSION_REQUIRED' || failure.code === 'TRIAL_READ_ONLY' || failure.status === 410) {
        reset();
        setAccess(tenant, false, 'الكتابة غير متاحة');
        setBanner(failure.message, true);
      } else {
        if (phase === 'send') modelStatus('اتصال النموذج غير متحقق');
        setBanner(failure.message || 'تعذر إكمال الطلب.', true);
        retry.hidden = ['CHAT_ALREADY_DISPATCHED', 'PROCESSING_ENVELOPE_NOT_APPROVED'].includes(failure.code ?? '');
        if (failure.code === 'CHAT_ALREADY_DISPATCHED') {
          clearReview();
          renderMessages();
          retry.hidden = true;
        }
      }
    } finally {
      if (controller === request) controller = undefined;
      renderList();
      renderFollowUps();
      sync();
    }
  }

  function reset() {
    sequence++;
    controller?.abort();
    controller = undefined;
    current = undefined;
    lastEvidence = undefined;
    conversations.length = 0;
    input.value = search.value = '';
    if (drawer.open) closeDrawer();
    get('drawerBody').replaceChildren();
    get('toast').textContent = '';
    modelStatus('اتصال النموذج غير متحقق');
    setBanner('');
    clearReview();
    renderMessages();
    renderList();
    sync();
  }

  function setAccess(workspace: string | null, allowed: boolean, label: string) {
    if (workspace !== tenant || (!allowed && writable)) reset();
    tenant = workspace;
    writable = allowed;
    get('trialStatusPill').textContent = label;
    if (!allowed) setBanner('المحادثة للقراءة فقط. لا يمكن إرسال رسائل.');
    sync();
  }

  const narrow = matchMedia('(max-width: 960px)');
  showNav(!narrow.matches);
  narrow.addEventListener('change', event => showNav(!event.matches));
  get('toggleNavBtn').addEventListener('click', () => {
    showNav(nav.inert);
    if (!nav.inert && narrow.matches) search.focus();
  });
  get('collapseNavInnerBtn').addEventListener('click', () => showNav(false));
  get('toggleEvidenceBtn').addEventListener('click', () => drawer.open ? closeDrawer() : showDrawer());
  get('closeDrawerBtn').addEventListener('click', closeDrawer);
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !drawer.open && !nav.inert && narrow.matches) showNav(false);
  });
  get('newChatBtn').addEventListener('click', () => {
    startConversation();
    if (matchMedia('(max-width: 960px)').matches) showNav(false);
    input.focus();
  });
  topic.addEventListener('change', applyScenario);
  detail.addEventListener('change', applyScenario);
  applyScenario();
  search.addEventListener('input', renderList);
  get('stopBtn').addEventListener('click', () => controller?.abort());
  retry.addEventListener('click', () => void submit(pending?.finalAttempt ? 'send' : 'review'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    void submit('review', !pending);
  });
  input.addEventListener('input', () => {
    clearReview();
    renderMessages();
    sync();
  });
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (!sendButton.disabled && !controller) form.requestSubmit();
  });
  assessment.addEventListener('change', () => { clearReview(); renderMessages(); sync(); });
  for (const prompt of root.querySelectorAll<HTMLButtonElement>('[data-prompt]')) {
    prompt.addEventListener('click', () => {
      if (!writable || controller) return;
      input.value = prompt.dataset.prompt ?? '';
      input.dispatchEvent(new Event('input'));
      input.focus();
    });
  }
  window.addEventListener('offline', () => { modelStatus('انقطع الاتصال'); setBanner('الاتصال بالشبكة منقطع.', true); });
  window.addEventListener('online', () => { modelStatus('اتصال النموذج غير متحقق'); setBanner('عاد اتصال الشبكة.'); });
  window.addEventListener('pagehide', reset);
  renderList();
  sync();

  return {
    reset,
    setAccess,
    updateAssessments(assets: Asset[], assessments: Assessment[]) {
      const previous = assessment.value;
      const names = new Map(assets.map(asset => [asset.id, asset.name]));
      assessment.replaceChildren(new Option('اختر تقييمًا محفوظًا', ''), ...assessments.map(item =>
        new Option(`${names.get(item.asset_id) ?? 'أصل التجربة'} · ${item.risk_level} · ${item.score}/9`, item.id)));
      assessment.value = previous;
      sync();
    },
  };
}
