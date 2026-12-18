import { scenarios } from './types';
import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import type { Advisory, FirewallAction, Inspection, LedgerEntry, Scenario, Span, WorkspaceServices } from './types';

const decisions = {
  ALLOW: { state: 'allowed', label: 'السماح', treatment: 'يمكن متابعة العمل في حدود سياسة التجربة.' },
  BLOCK: { state: 'blocked', label: 'الحجب', treatment: 'احذف سبب الحجب ثم أعد الفحص.' },
  REDACT: { state: 'redacted', label: 'التنقيح', treatment: 'راجع النص المنقّح قبل استخدامه.' },
  WARN: { state: 'review', label: 'تحذير', treatment: 'راجع التحذير قبل استخدام النص.' },
  ESCALATE: { state: 'review', label: 'يتطلب مراجعة بشرية', treatment: 'أوقف استخدام النص إلى حين المراجعة.' },
} as const;
const severityLabels = { high: 'عالية', med: 'متوسطة', low: 'منخفضة' };
const icons: Record<string, string> = {
  allowed: 'M4 12l5 5L20 6',
  blocked: 'M6 6l12 12M18 6L6 18',
  redacted: 'M4 19h16M6 14l9-9 4 4-9 9H6z',
  review: 'M12 8v5m0 4h.01M12 3 2 21h20z',
  neutral: 'M12 7v5l3 2M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20',
};

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const value = document.createElement(tag);
  value.textContent = text;
  value.className = className;
  return value;
}

function highlight(target: HTMLElement, text: string, spans: Span[], className: string) {
  target.replaceChildren();
  const merged: Span[] = [];
  for (const [start, end] of spans.slice().sort((a, b) => a[0] - b[0])) {
    if (start < 0 || end > text.length || end <= start) continue;
    const previous = merged.at(-1);
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
  }
  let offset = 0;
  for (const [start, end] of merged) {
    target.append(text.slice(offset, start), node('mark', text.slice(start, end), className));
    offset = end;
  }
  target.append(text.slice(offset));
}

export function mountFirewall(root: HTMLElement, services: WorkspaceServices) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const write = (id: string, value: string) => { get(id).textContent = value; };
  const editor = get<HTMLTextAreaElement>('check-text');
  const inspect = get<HTMLButtonElement>('inspectBtn');
  const advisory = get<HTMLButtonElement>('requestAdvisory');
  const copy = get<HTMLButtonElement>('copySanitizedBtn');
  const card = get('decisionCard');
  const historySearch = get<HTMLInputElement>('historySearch');
  const historyFilter = get<HTMLSelectElement>('historyFilter');
  const chips = [...root.querySelectorAll<HTMLButtonElement>('[data-scenario]')];
  let scenario: Scenario = 'normal';
  let writable = false;
  let pending = false;
  let explaining = false;
  let comparison: { result: Inspection; text: string } | undefined;
  let retry: { request_id: string; text: string; scenario: Scenario } | undefined;
  let history: LedgerEntry[] = [];

  function syncControls() {
    editor.readOnly = !writable || pending;
    inspect.disabled = !writable || pending;
    advisory.disabled = !writable || pending || explaining || !comparison;
    get<HTMLButtonElement>('resetBtn').disabled = pending;
    for (const chip of chips) chip.disabled = pending;
    copy.disabled = !comparison?.result.redacted_text;
  }

  function setCard(state: string, title: string, description: string, operationState: string) {
    card.className = 'decision-card state-' + state;
    card.dataset.operationState = operationState;
    get('decisionBadge').querySelector('path')!.setAttribute('d', icons[state]);
    write('decisionTitle', title);
    write('decisionSummary', description);
    get('inputPanelCard').classList.toggle('flagged-frame', ['blocked', 'redacted', 'review'].includes(state));
  }

  function setModel(code = '', message = 'تحليل استشاري اختياري بعد تسجيل قرار السياسة.', model?: string) {
    const verified = Boolean(model);
    get('modelStatusBanner').classList.toggle('connected', verified);
    get('headerModelDot').classList.toggle('disconnected', !verified);
    get('headerModelDot').classList.toggle('verified', verified);
    write('headerModelText', model ? 'النموذج: ' + model : 'النموذج: ' + (code ? message : 'لم يُختبر'));
    write('modelStatusCode', code);
    write('modelStatusMsg', message);
    write('localAnalysisStatus', verified ? 'استجابة موثّقة' : (code ? 'لا توجد استجابة موثّقة' : 'بانتظار الطلب'));
  }

  function updateCount() {
    write('charCounter', editor.value.length + ' / ' + editor.maxLength);
  }

  function renderFindings(result?: Inspection) {
    const findings = result?.findings ?? [];
    write('findingsCount', String(findings.length));
    const rows = findings.map((finding, index) => {
      const row = node('div', '', 'finding-row');
      const trigger = node('button', '', 'finding-trigger');
      trigger.type = 'button';
      trigger.setAttribute('aria-expanded', 'false');
      const detail = node('div', '', 'finding-details');
      detail.id = 'firewall-finding-' + index;
      trigger.setAttribute('aria-controls', detail.id);
      const meta = node('span', '', 'finding-meta');
      const arrow = node('span', '▾');
      arrow.setAttribute('aria-hidden', 'true');
      meta.append(node('span', severityLabels[finding.severity], 'sev-tag sev-' + finding.severity), arrow);
      trigger.append(node('span', finding.name), meta);
      const fields = [
        ['الموقع', finding.spans.length ? 'تطابق (' + finding.spans.length + ')' : 'المحتوى'],
        ['القاعدة', finding.rule_id + ' · v' + finding.rule_version],
        ['المعالجة الموصى بها', decisions[result!.check.action].treatment],
      ];
      for (const [label, text] of fields) {
        const field = node('div', '', 'detail-kv');
        field.append(node('span', label), node('strong', text));
        detail.append(field);
      }
      trigger.addEventListener('click', () => {
        trigger.setAttribute('aria-expanded', String(row.classList.toggle('open')));
      });
      row.append(trigger, detail);
      return row;
    });
    get('findingsList').replaceChildren(...(rows.length ? rows : [
      node('div', result ? 'لم تسجّل السياسة تنبيهات لهذا الفحص.' : 'تظهر التنبيهات بعد الفحص.', 'empty-state'),
    ]));
  }

  function renderComparison() {
    const before = get('beforeBody');
    const after = get('afterBody');
    before.textContent = after.textContent = '—';
    if (!comparison) return;
    const { result, text } = comparison;
    highlight(before, text, result.findings.flatMap(finding => finding.spans), 'span-sensitive');
    if (result.redacted_text !== null) {
      const safe = result.redacted_text;
      const spans: Span[] = [...safe.matchAll(/\[بيانات منقحة\]|\[نص منقّح\]/g)]
        .map(match => [match.index!, match.index! + match[0].length]);
      highlight(after, safe, spans, 'span-masked');
    } else if (result.check.action === 'ALLOW') {
      after.textContent = text;
    } else {
      after.replaceChildren(node('span', 'لا يوجد نص متاح بعد المعالجة.', 'span-removed'));
    }
  }

  function evidenceLink(link: HTMLAnchorElement, hash: string) {
    link.href = '#ledger';
    link.onclick = () => services.openEvidence(hash);
  }

  function renderInspection(result?: Inspection, text = '') {
    comparison = result ? { result, text } : undefined;
    const action = result?.check.action;
    const display = action ? decisions[action] : undefined;
    setCard(display?.state ?? 'neutral', display ? display.label + ' · ' + action : 'بانتظار الفحص',
      result?.check.reason ?? 'ستظهر نتيجة السياسة بعد فحص المحتوى.', result ? 'complete' : 'idle');
    write('decisionTime', result ? time(result.checked_at) : '—');
    write('polDecision', action === 'ESCALATE' ? 'REVIEW · ESCALATE' : action ?? '—');
    write('polReason', result?.check.reason ?? '—');
    write('polApplied', result?.check.rule_id ?? '—');
    write('polAction', display?.treatment ?? '—');
    write('polRuleVer', result ? 'v' + result.check.rule_version : '—');
    write('polTraceId', result?.operation_id ?? '—');
    const link = get<HTMLAnchorElement>('inspectionEvidence');
    link.hidden = !result;
    link.textContent = result?.evidence_hash ?? '';
    if (result) evidenceLink(link, result.evidence_hash);
    renderComparison();
    renderFindings(result);
    write('localInferenceRef', '—');
    write('localExplanation', '');
    setModel();
    syncControls();
  }

  function loadScenario(key: Scenario) {
    scenario = key;
    const fixture = scenarios[key];
    get<HTMLInputElement>('senderInput').value = fixture.sender;
    get<HTMLInputElement>('subjectInput').value = fixture.subject;
    editor.value = fixture.text;
    for (const chip of chips) {
      const selected = chip.dataset.scenario === key;
      chip.classList.toggle('active', selected);
      chip.setAttribute('aria-pressed', String(selected));
    }
    retry = undefined;
    updateCount();
    write('editorStateLabel', writable ? 'الحالة: جاهز للتحرير' : 'الحالة: قراءة فقط');
    renderInspection();
  }

  function requestError(error: unknown) {
    const timeout = error instanceof DOMException && error.name === 'TimeoutError';
    if (timeout) return { code: 'TIMEOUT', message: 'انتهت مهلة الاتصال. أعد المحاولة للتحقق من نفس الطلب.' };
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'ERROR';
    const message = error instanceof Error ? error.message : 'تعذر إكمال الطلب.';
    return { code, message };
  }

  function time(value: string) {
    return new Date(value).toLocaleTimeString('en-GB', { hour12: false, timeZone: 'Asia/Riyadh' });
  }

  function renderHistory() {
    const query = historySearch.value.trim().toLowerCase();
    const rows = history.flatMap(entry => {
      if (entry.event_type !== 'firewall.checked') return [];
      const action = entry.payload?.action as FirewallAction;
      if (!Object.hasOwn(decisions, action)) return [];
      const display = decisions[action];
      if (historyFilter.value !== 'all' && display.state !== historyFilter.value) return [];
      const key = String(entry.payload?.scenario ?? '');
      const label = Object.hasOwn(scenarios, key) ? scenarios[key as Scenario].label : 'فحص محتوى';
      const operationId = String(entry.payload?.operation_id ?? entry.hash);
      if (query && ![operationId, entry.hash, label, action].some(value => value.toLowerCase().includes(query))) return [];
      const row = node('div', '', 'history-row');
      const link = node('a', 'عرض الدليل', 'mini-btn');
      evidenceLink(link, entry.hash);
      row.append(node('span', operationId, 'mono'), node('span', label),
        node('span', display.label + ' · ' + action, 'history-decision state-' + display.state),
        node('span', time(entry.created_at), 'mono'), link);
      return [row];
    });
    get('historyList').replaceChildren(...(rows.length ? rows : [
      node('div', 'لا توجد سجلات مطابقة.', 'empty-state'),
    ]));
  }

  inspect.addEventListener('click', async () => {
    if (!writable || pending) return;
    const text = editor.value;
    renderInspection();
    if (!text.trim()) {
      setCard('neutral', 'محتوى فارغ', 'أدخل نصًا في المحرر لبدء الفحص.', 'empty');
      editor.focus();
      return;
    }
    retry ??= { request_id: crypto.randomUUID(), text, scenario };
    const request = retry;
    pending = true;
    syncControls();
    setCard('neutral', 'جارٍ الفحص', 'جارٍ تطبيق سياسة مساحة التجربة.', 'pending');
    write('editorStateLabel', 'الحالة: جارٍ الفحص');
    try {
      const result = await services.post<Inspection>('firewall-checks', request, AbortSignal.timeout(15_000));
      retry = undefined;
      renderInspection(result, text);
      write('editorStateLabel', 'الحالة: اكتمل الفحص');
      await services.refresh();
    } catch (error) {
      const { code, message } = requestError(error);
      setCard('neutral', 'تعذّر الفحص', message, code === 'NETWORK' ? 'network' : code.toLowerCase());
      write('editorStateLabel', 'الحالة: بقي النص في المحرر');
      if (code === 'TRIAL_READ_ONLY') setWritable(false);
      if (!['NETWORK', 'TIMEOUT', 'ERROR', 'RATE_LIMITED'].includes(code)) retry = undefined;
    } finally {
      pending = false;
      syncControls();
    }
  });

  advisory.addEventListener('click', async () => {
    const current = comparison;
    if (!current || !writable || explaining) return;
    explaining = true;
    syncControls();
    write('localExplanation', 'جارٍ طلب شرح استشاري…');
    try {
      const result = await services.post<Advisory>('firewall-advisory', { operation_id: current.result.operation_id });
      if (current !== comparison) return;
      const provider = result.intelligence?.inference?.provider ?? 'groq';
      setModel(provider.toUpperCase(), 'استُلم شرح استشاري من النموذج.', result.model);
      write('localInferenceRef', result.inference_id);
      const link = node('a', 'عرض دليل التحليل في Ledger');
      evidenceLink(link, result.evidence_hash);
      const target = get('localExplanation');
      if (result.generative_ui) {
        renderGenerativeUI(target, result.generative_ui);
        target.append(link);
      } else if (result.intelligence?.rich_output) {
        renderRichResponse(target, result.intelligence.rich_output);
        target.append(link);
      } else {
        target.replaceChildren(node('p', result.explanation), node('p', result.recommendation), link);
      }
      await services.refresh();
    } catch (error) {
      if (current !== comparison) return;
      const { code, message } = requestError(error);
      setModel(code, code === 'PROVIDER_TIMEOUT' ? 'انتهت مهلة النموذج' : 'التحليل غير متاح');
      write('localExplanation', message);
      if (code === 'TRIAL_READ_ONLY') setWritable(false);
    } finally {
      explaining = false;
      syncControls();
    }
  });

  function setView(unified: boolean) {
    get('comparisonGrid').classList.toggle('unified', unified);
    for (const [id, active] of [['viewSideBtn', !unified], ['viewUnifiedBtn', unified]] as const) {
      get(id).classList.toggle('active', active);
      get(id).setAttribute('aria-pressed', String(active));
    }
  }

  get('viewSideBtn').addEventListener('click', () => setView(false));
  get('viewUnifiedBtn').addEventListener('click', () => setView(true));
  get('resetBtn').addEventListener('click', () => { loadScenario('normal'); setView(false); });
  for (const chip of chips) chip.addEventListener('click', () => loadScenario(chip.dataset.scenario as Scenario));
  editor.addEventListener('input', () => {
    retry = undefined;
    if (comparison) renderInspection();
    write('editorStateLabel', 'الحالة: قيد التحرير');
    updateCount();
  });
  copy.addEventListener('click', async () => {
    const text = comparison?.result.redacted_text;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = 'تم النسخ';
    } catch {
      copy.textContent = 'تعذّر النسخ';
    }
    window.setTimeout(() => { copy.textContent = 'نسخ النص المنقح'; }, 1400);
  });
  get('toggleTechMetaBtn').addEventListener('click', () => {
    const drawer = get('techMetaDrawer');
    drawer.hidden = !drawer.hidden;
    drawer.classList.toggle('open', !drawer.hidden);
    get('toggleTechMetaBtn').setAttribute('aria-expanded', String(!drawer.hidden));
  });
  historySearch.addEventListener('input', renderHistory);
  historyFilter.addEventListener('change', renderHistory);

  function setWritable(value: boolean) {
    writable = value;
    write('systemState', value ? 'جاهز' : 'قراءة فقط');
    if (!pending) write('editorStateLabel', value ? 'الحالة: جاهز للتحرير' : 'الحالة: قراءة فقط');
    syncControls();
  }

  loadScenario('normal');
  setView(false);
  renderHistory();
  return {
    setWritable,
    setHistory(entries: LedgerEntry[]) {
      history = entries;
      renderHistory();
    },
  };
}
