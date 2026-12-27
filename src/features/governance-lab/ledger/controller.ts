import { bindAnalyticalNavigation, captureRecoveryFocus, captureResourceView, LabRequestError } from '../shared/interaction';
import { cancelAigasReveal, revealAigasSurface } from '../../../scripts/aigas-motion';
import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import { hasContextParam, payloadResourceLinks, readContextParam, recordedAssessmentId } from '../shared/contextual-navigation';
import { loadSelection, saveSelection } from '../shared/selection-store';
import { mountExercise } from './exercise';
import { ledgerEventDisplay, ledgerEventLabel } from './event-labels';
import type { LedgerEntry } from './types';

const STORAGE_KEY = 'ledger';

const ledgerTime = new Intl.DateTimeFormat('ar-SA', {
  timeZone: 'Asia/Riyadh', calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short',
});
const stamp = (value: string) => {
  const time = Date.parse(value);
  return Number.isFinite(time) ? ledgerTime.format(new Date(time)) : 'التاريخ غير متوفر';
};

const PAYLOAD_FIELDS: Array<[string, string]> = [
  ['معرّف الربط', 'correlation_id'],
  ['طلب المراجعة', 'approval_id'],
  ['تقييم المخاطر', 'assessment_id'],
  ['مسار العمل', 'workflow_id'],
  ['مستوى المخاطر', 'risk_level'],
  ['القرار', 'decision'],
  ['القاعدة', 'rule'],
  ['السياسة', 'policy'],
  ['الحالة', 'status'],
  ['الفاعل', 'actor'],
];

export function mountLedger(root: HTMLElement, { call, post }: {
  call: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: object) => Promise<T>;
}) {
  mountExercise(root);
  const ledgerList = root.querySelector<HTMLElement>('[data-ledger-list]')!;
  const track = root.querySelector<HTMLElement>('[data-event-track]')!;
  bindAnalyticalNavigation(track, 'button[aria-controls]', 'both');
  const chainResult = root.querySelector<HTMLElement>('[data-chain-result]')!;
  const contextPanel = root.querySelector<HTMLElement>('[data-ledger-context]');
  const contextState = root.querySelector<HTMLElement>('[data-ledger-context-state]');
  const contextBody = root.querySelector<HTMLElement>('[data-ledger-context-body]');
  const setResult = (element: HTMLElement, value: string) => { element.textContent = value; };

  const ledgerSearch = root.querySelector<HTMLInputElement>('[data-ledger-search]');
  const ledgerSearchSubmit = root.querySelector<HTMLButtonElement>('[data-ledger-search-submit]');
  const ledgerSearchStatus = root.querySelector<HTMLElement>('[data-ledger-search-status]');
  const ledgerType = root.querySelector<HTMLSelectElement>('[data-ledger-type]');
  const ledgerClear = root.querySelector<HTMLButtonElement>('[data-ledger-clear]')!;
  const ledgerPage = root.querySelector<HTMLElement>('[data-ledger-page]');
  const ledgerPrev = root.querySelector<HTMLButtonElement>('[data-ledger-prev]');
  const ledgerNext = root.querySelector<HTMLButtonElement>('[data-ledger-next]');
  let ledgerEntries: LedgerEntry[] = [];
  let baseEntries: LedgerEntry[] = [];
  let serverSearchActive = false;
  const advisoryPending = new Set<string>();
  let ledgerPageIndex = 0;
  let writable = false;
  let selectedEventId: string | null = null;
  let restoredSelection = false;
  let selectionNotice = '';

  const entryById = (id: string | null) => id
    ? baseEntries.find(entry => entry.id === id) ?? ledgerEntries.find(entry => entry.id === id) ?? null
    : null;

  function persistSelection() {
    if (selectedEventId) saveSelection(STORAGE_KEY, { eventId: selectedEventId });
    else saveSelection(STORAGE_KEY, null);
  }

  function syncSelectionMarkers() {
    for (const button of ledgerList.querySelectorAll<HTMLButtonElement>('[data-ledger-event]')) {
      const active = button.dataset.ledgerEvent === selectedEventId;
      button.setAttribute('aria-pressed', String(active));
      const row = button.closest('li');
      if (row) {
        if (active) row.dataset.selected = 'true';
        else delete row.dataset.selected;
        const jump = row.querySelector<HTMLElement>('.ledger-context-jump');
        if (jump) jump.hidden = !active;
      }
    }
  }

  function fact(dl: HTMLElement, label: string, value: string, mono = false) {
    const line = document.createElement('div');
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = value;
    if (mono) detail.dir = 'ltr';
    line.append(term, detail);
    dl.append(line);
  }

  function renderContext(reveal = false) {
    if (!contextPanel || !contextState || !contextBody) return;
    const entry = entryById(selectedEventId);
    if (!entry) {
      selectedEventId = null;
      cancelAigasReveal(contextBody);
      contextPanel.hidden = !selectionNotice;
      contextBody.replaceChildren();
      contextState.textContent = selectionNotice || 'لم يُحدَّد حدث بعد. اختر حدثًا من التسلسل الزمني لعرض سياقه.';
      return;
    }
    contextPanel.hidden = false;
    const hiddenByFilter = !ledgerEntries.some(item => item.id === entry.id && matchesLedgerFilters(item));
    contextState.textContent = hiddenByFilter
      ? 'الحدث المحدد خارج نتائج التصفية الحالية؛ ما زال سياقه معروضًا من البيانات المصرح بها فقط.'
      : `الحدث المحدد: ${ledgerEventDisplay(entry.event_type)} · #${entry.sequence_no}`;

    const sameEvent = contextBody.dataset.eventId === entry.id;
    const previousDisclosure = contextBody.querySelector<HTMLDetailsElement>('.ledger-context__more');
    const disclosureOpen = sameEvent && previousDisclosure?.open;
    const restoreContext = sameEvent ? captureResourceView(contextBody, ['data-view-key', 'href']) : null;
    contextBody.dataset.eventId = entry.id;
    contextBody.dataset.eventType = entry.event_type;
    contextBody.replaceChildren();

    const identity = document.createElement('div');
    identity.className = 'ledger-context__identity';
    const title = document.createElement('strong');
    title.textContent = ledgerEventDisplay(entry.event_type);
    const code = document.createElement('code');
    code.dir = 'ltr';
    code.textContent = entry.id;
    identity.append(title, code);
    contextBody.append(identity);

    const facts = document.createElement('dl');
    facts.className = 'ledger-context__facts';
    fact(facts, 'نوع الحدث', `${ledgerEventDisplay(entry.event_type)} · ${entry.event_type}`, true);
    fact(facts, 'التسلسل', `#${entry.sequence_no}`);
    fact(facts, 'الوقت', stamp(entry.created_at));
    if (entry.created_by) fact(facts, 'معرف الفاعل المسجل', entry.created_by, true);
    fact(facts, 'البصمة', entry.hash, true);
    contextBody.append(facts);

    const more = document.createElement('details');
    more.className = 'ledger-context__more';
    more.open = disclosureOpen === true;
    const moreSummary = document.createElement('summary');
    moreSummary.dataset.viewKey = 'event-detail';
    moreSummary.textContent = 'المعرّفات والبصمات وتفاصيل الحمولة';
    const moreFacts = document.createElement('dl');
    moreFacts.className = 'ledger-context__facts';
    fact(moreFacts, 'البصمة السابقة', entry.previous_hash ?? 'غير متوفرة', true);
    fact(moreFacts, 'خوارزمية السلسلة', entry.hash_profile, true);
    for (const [label, key] of PAYLOAD_FIELDS) {
      const value = entry.payload?.[key];
      if (typeof value !== 'string' && typeof value !== 'number') continue;
      fact(moreFacts, label, String(value), typeof value === 'string' && /^[A-Za-z0-9._:-]+$/.test(value) && /[a-z]/.test(value) && /[-_:.]/.test(value));
    }
    more.append(moreSummary, moreFacts);
    contextBody.append(more);

    const related = document.createElement('div');
    related.className = 'ledger-context__related';
    const heading = document.createElement('h4');
    heading.textContent = 'الموارد المرتبطة المسجلة';
    related.append(heading);
    const links = payloadResourceLinks(entry.payload, entry.event_type);
    for (const item of links) {
      const link = document.createElement('a');
      link.className = 'ledger-context__link';
      link.href = item.href;
      link.textContent = item.label;
      related.append(link);
    }
    const correlation = entry.payload?.correlation_id;
    if (typeof correlation === 'string' && correlation.trim()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-secondary';
      button.dataset.viewKey = 'related-events';
      button.textContent = 'عرض الأحداث المرتبطة بمعرّف الربط';
      button.addEventListener('click', () => {
        filterLedger(correlation);
        ledgerSearch?.focus();
      });
      related.append(button);
    }
    if (!links.length && !(typeof correlation === 'string' && correlation.trim())) {
      const empty = document.createElement('p');
      empty.className = 'meta';
      empty.textContent = 'لا توجد موارد أخرى مرتبطة مسجلة في حمولة هذا الحدث.';
      related.append(empty);
    }
    contextBody.append(related);

    const note = document.createElement('p');
    note.className = 'ledger-context__note';
    note.textContent = 'اختيار الحدث لا يعتبر تحققًا من سلامة السلسلة ولا موافقة على مراجعة. التحقق يتم صراحةً بأمر «تحقق من السلسلة»، والانتقال إلى أي مورد يخضع لصلاحيات المنتج المستقبِل.';
    contextBody.append(note);
    restoreContext?.();

    if (reveal) revealAigasSurface(contextBody);
  }

  function selectEntry(entry: LedgerEntry, options: { reveal?: boolean; jump?: boolean } = {}) {
    if (selectedEventId === entry.id) return;
    selectionNotice = '';
    selectedEventId = entry.id;
    persistSelection();
    if (options.jump) {
      if (ledgerSearch && ledgerSearch.value) ledgerSearch.value = '';
      if (ledgerType && ledgerType.value) ledgerType.value = '';
      serverSearchActive = false;
      if (ledgerSearchStatus) ledgerSearchStatus.textContent = '';
      ledgerEntries = baseEntries.slice().reverse();
      const index = ledgerEntries.findIndex(item => item.id === entry.id);
      ledgerPageIndex = Math.max(0, Math.floor(index / 10));
      refreshLedgerPage();
    } else {
      syncSelectionMarkers();
    }
    renderContext(options.reveal !== false);
  }

  function restoreSelection() {
    if (restoredSelection) return;
    restoredSelection = true;
    const explicitEvent = hasContextParam('event');
    const explicitAssessment = hasContextParam('assessment');
    const reference = readContextParam('ledger', 'event');
    const assessment = readContextParam('ledger', 'assessment');
    const stored = explicitEvent || explicitAssessment ? null : loadSelection(STORAGE_KEY);
    const entry = explicitEvent
      ? baseEntries.find(item => item.id === reference || item.hash === reference)
      : explicitAssessment
        ? baseEntries.find(item => assessment && recordedAssessmentId(item.event_type, item.payload) === assessment)
        : entryById(stored?.eventId ?? null);
    if (entry) {
      selectEntry(entry, { reveal: false, jump: true });
    } else if (explicitEvent || explicitAssessment || stored) {
      selectionNotice = explicitAssessment && !explicitEvent
        ? 'لا يوجد حدث مرتبط بهذا التقييم ضمن السجل المتاح.'
        : 'الحدث المحدد غير متاح ضمن السجل الحالي.';
      persistSelection();
      renderContext();
    }
  }

  function row(entry: LedgerEntry): HTMLLIElement {
    const item = document.createElement('li');
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'ledger-event-select';
    select.dataset.ledgerEvent = entry.id;
    select.setAttribute('aria-pressed', String(entry.id === selectedEventId));
    if (entry.id === selectedEventId) item.dataset.selected = 'true';
    const title = document.createElement('b');
    title.textContent = `#${entry.sequence_no} · ${ledgerEventDisplay(entry.event_type)}`;
    const date = document.createElement('span');
    date.className = 'meta';
    date.textContent = stamp(entry.created_at);
    select.append(title, date);
    select.addEventListener('click', () => selectEntry(entry, { reveal: true }));
    item.append(select);
    const jump = document.createElement('a');
    jump.className = 'ledger-context-jump';
    jump.href = '#ledger-context-title';
    jump.textContent = 'عرض سياق الحدث';
    jump.hidden = entry.id !== selectedEventId;
    item.append(jump);
    return item;
  }

  function renderLedger(entries: LedgerEntry[]) {
    ledgerEntries = entries.slice().reverse();

    if (!ledgerType) return;
    const type = ledgerType.value;
    const types = Array.from(new Set(entries.map(entry => entry.event_type))).sort();
    ledgerType.replaceChildren(new Option('كل الأحداث', ''),
      ...types.map(value => new Option(ledgerEventLabel(value), value)));
    if (types.includes(type)) ledgerType.value = type;
    refreshLedgerPage();
  }

  function matchesLedgerFilters(entry: LedgerEntry): boolean {
    if (ledgerType?.value && entry.event_type !== ledgerType.value) return false;
    const query = ledgerSearch?.value.trim().toLowerCase() ?? '';
    return [entry.id, entry.event_type, entry.hash, entry.sequence_no, entry.payload?.correlation_id,
      entry.payload?.approval_id, entry.payload?.assessment_id, entry.payload?.operation_id, entry.payload?.asset_id]
      .some(value => String(value ?? '').toLowerCase().includes(query));
  }

  function refreshLedgerPage() {
    if (!ledgerSearch || !ledgerType || !ledgerPrev || !ledgerNext || !ledgerPage) return;
    ledgerClear.hidden = !ledgerSearch.value.trim() && !ledgerType.value;
    const entries = ledgerEntries.filter(matchesLedgerFilters);
    const pageSize = 10;
    const pages = Math.max(1, Math.ceil(entries.length / pageSize));
    ledgerPageIndex = Math.min(Math.max(0, ledgerPageIndex), pages - 1);
    ledgerPrev.disabled = ledgerPageIndex === 0;
    ledgerNext.disabled = ledgerPageIndex >= pages - 1;
    ledgerPage.textContent = entries.length ? `${ledgerPageIndex + 1} / ${pages} · ${entries.length} حدث` : 'لا توجد أحداث مطابقة.';
    const visible = entries.slice(ledgerPageIndex * pageSize, (ledgerPageIndex + 1) * pageSize);
    const openEvents = new Set(Array.from(ledgerList.querySelectorAll<HTMLDetailsElement>('details[open]'), item => item.id));
    const restoreList = captureResourceView(ledgerList, 'data-ledger-disclosure');
    const restoreTrack = captureResourceView(track, 'aria-controls');
    track.replaceChildren();
    track.hidden = !visible.length;
    ledgerList.replaceChildren(...visible.map(entry => {
      const item = row(entry);
      const details = document.createElement('details');
      const title = document.createElement('summary');
      title.textContent = 'تفاصيل الدليل';
      title.setAttribute('aria-label', 'تفاصيل الدليل رقم ' + entry.sequence_no);
      details.id = 'event-' + entry.sequence_no;
      details.open = openEvents.has(details.id);
      title.dataset.ledgerDisclosure = entry.id;
      const step = document.createElement('button');
      step.type = 'button';
      step.textContent = '#' + entry.sequence_no + ' · ' + ledgerEventDisplay(entry.event_type);
      step.dir = 'ltr';
      step.setAttribute('aria-controls', details.id);
      step.setAttribute('aria-expanded', String(details.open));
      details.addEventListener('toggle',()=>step.setAttribute('aria-expanded',String(details.open)));
      step.addEventListener('click',()=>{
        details.open = !details.open;
        if (details.open) title.focus({ preventScroll: true });
      });
      track.prepend(step);
      details.append(title);
      const fields = document.createElement('dl');
      for (const [key, value] of Object.entries({
        'معرّف الحدث': entry.id,
        'بصمة الحدث': entry.hash,
        'البصمة السابقة': entry.previous_hash,
        'خوارزمية السلسلة': entry.hash_profile,
        'معرّف الربط': entry.payload?.correlation_id,
        'طلب المراجعة': entry.payload?.approval_id,
        'تقييم المخاطر': entry.payload?.assessment_id,
        'مستوى المخاطر': entry.payload?.risk_level,
        'معرّف القاعدة': entry.payload?.rule,
        'المزوّد': entry.payload?.provider,
        'النموذج': entry.payload?.model,
        'الكمون بالمللي ثانية': entry.payload?.latency_ms,
        'نتيجة التحقق من المخطط': entry.payload?.schema,
        'القرار': entry.payload?.decision,
        'السياسة': entry.payload?.policy,
      })) {
        if (typeof value !== 'string' && typeof value !== 'number') continue;
        const label = document.createElement('dt');
        const field = document.createElement('dd');
        label.textContent = key;
        field.textContent = String(value);
        field.dir = 'auto';
        fields.append(label, field);
      }
      details.append(fields);
      if (typeof entry.payload?.correlation_id === 'string') {
        const related = document.createElement('button');
        related.type = 'button';
        related.className = 'btn-secondary';
        related.textContent = 'عرض الأحداث المرتبطة';
        related.addEventListener('click', () => {
          filterLedger(String(entry.payload?.correlation_id));
          ledgerSearch?.focus();
        });
        details.append(related);
      }
      const explain = document.createElement('button');
      explain.className = 'btn-secondary';
      explain.type = 'button';
      explain.dataset.ledgerAdvisory = entry.id;
      explain.textContent = 'شرح استشاري عبر النموذج';
      const explanation = document.createElement('div');
      explanation.setAttribute('role', 'status');
      explain.disabled = !writable || advisoryPending.has(entry.id);
      explain.addEventListener('click', async () => {
        if (!writable || advisoryPending.has(entry.id)) return;
        advisoryPending.add(entry.id);
        explain.disabled = true;
        explanation.textContent = 'جارٍ طلب شرح فئة الدليل…';
        try {
          const result = await post<{ explanation: string; intelligence?: { rich_output?: import('../../../scripts/ai-response-renderer').RichOutput }; generative_ui?: import('../../../scripts/ai-response-renderer').GenerativeUi }>('ledger/advisory', { event_id: entry.id });
          if (!explanation.isConnected || !writable) return;
          if (result.generative_ui) {
            renderGenerativeUI(explanation, result.generative_ui, { reveal: true, richFallback: result.intelligence?.rich_output });
          } else if (result.intelligence?.rich_output) {
            renderRichResponse(explanation, result.intelligence.rich_output, { reveal: true });
          } else {
            explanation.textContent = 'شرح استشاري: ' + result.explanation;
          }
        } catch (error) {
          if (explanation.isConnected) explanation.textContent = (error as Error).message;
        } finally {
          advisoryPending.delete(entry.id);
          const current = Array.from(ledgerList.querySelectorAll<HTMLButtonElement>('[data-ledger-advisory]'))
            .find(button => button.dataset.ledgerAdvisory === entry.id);
          if (current) current.disabled = !writable;
        }
      });
      details.append(explain, explanation);
      item.append(details);
      return item;
    }));
    restoreList();
    restoreTrack();
    renderContext(false);
  }
  let searchGeneration = 0;
  let searchRetryAt = 0;
  let failedQuery = '';
  let searching = false;
  function resetLedgerPage() {
    searchGeneration++;
    if (searching && ledgerSearchStatus) {
      ledgerSearchStatus.textContent = '';
      delete ledgerSearchStatus.dataset.presentationState;
    }
    ledgerPageIndex = 0;
    refreshLedgerPage();
  }
  function filterLedger(reference: string) {
    if (!ledgerSearch || !ledgerType) return;
    if (serverSearchActive) {
      serverSearchActive = false;
      if (ledgerSearchStatus) ledgerSearchStatus.textContent = '';
      renderLedger(baseEntries);
    }
    ledgerSearch.value = reference;
    ledgerType.value = '';
    resetLedgerPage();
  }
  async function runServerSearch() {
    if (!ledgerSearch || !ledgerSearchStatus || searching) return;
    const query = ledgerSearch.value.trim();
    if (!query) { filterLedger(''); return; }
    if (query === failedQuery && Date.now() < searchRetryAt) return;
    const trigger = document.activeElement === ledgerSearch ? ledgerSearch : ledgerSearchSubmit;
    const restoreFocus = trigger ? captureRecoveryFocus(trigger) : null;
    const generation = ++searchGeneration;
    searching = true;
    if (ledgerSearchSubmit) ledgerSearchSubmit.disabled = true;
    ledgerSearchStatus.dataset.presentationState = query === failedQuery ? 'recovering' : 'loading';
    ledgerSearchStatus.textContent = 'جارٍ البحث في سجل الأدلة المحفوظة…';
    try {
      const result = await post<{ entries: LedgerEntry[]; count: number; search?: { filters?: Record<string, unknown> } }>('ledger/search', { query });
      if (generation !== searchGeneration) return;
      serverSearchActive = true;
      failedQuery = '';
      ledgerSearchStatus.dataset.presentationState = 'ready';
      ledgerSearchStatus.textContent = `نتائج بحث الخادم: ${result.count} حدث مطابق. البحث حتمي بمرشحات مصرح بها ولا يستخدم نموذجًا.`;
      renderLedger(result.entries);
    } catch (error) {
      if (generation === searchGeneration) {
        searchRetryAt = error instanceof LabRequestError ? error.retryAt ?? 0 : 0;
        failedQuery = query;
        ledgerSearchStatus.dataset.presentationState = error instanceof LabRequestError && [401, 403].includes(error.status ?? 0)
          ? 'restricted' : 'failed';
        ledgerSearchStatus.textContent = (error as Error).message;
      }
    } finally {
      searching = false;
      if (ledgerSearchSubmit) ledgerSearchSubmit.disabled = false;
      if (generation === searchGeneration) restoreFocus?.(trigger);
      else restoreFocus?.();
    }
  }
  ledgerSearchSubmit?.addEventListener('click', () => { void runServerSearch(); });
  ledgerSearch?.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); void runServerSearch(); }
  });
  ledgerClear.addEventListener('click', () => {
    filterLedger('');
    ledgerSearch?.focus();
  });
  ledgerSearch?.addEventListener('input', resetLedgerPage);
  ledgerType?.addEventListener('change', resetLedgerPage);
  ledgerPrev?.addEventListener('click', () => { ledgerPageIndex--; refreshLedgerPage(); });
  ledgerNext?.addEventListener('click', () => { ledgerPageIndex++; refreshLedgerPage(); });
  let chainPresentation = 0;
  function action(selector: string, waiting: string, execute: () => Promise<string>, opener?: HTMLButtonElement) {
    const button = root.querySelector<HTMLButtonElement>(selector)!;
    button.addEventListener('click', async () => {
      const presentation = ++chainPresentation;
      button.disabled = true;
      opener?.setAttribute('aria-disabled', 'true');
      cancelAigasReveal(chainResult);
      setResult(chainResult, waiting);
      chainResult.dataset.presentationState = 'loading';
      button.setAttribute('aria-busy', 'true');
      try {
        const result = await execute();
        if (presentation === chainPresentation && chainResult.isConnected) {
          setResult(chainResult, result);
          chainResult.dataset.presentationState = 'ready';
          revealAigasSurface(chainResult);
        }
      } catch (error) {
        if (presentation === chainPresentation) {
          setResult(chainResult, (error as Error).message);
          chainResult.dataset.presentationState = 'failed';
        }
      } finally {
        button.removeAttribute('aria-busy');
        opener?.removeAttribute('aria-disabled');
        button.disabled = false;
      }
    });
  }

  action('[data-verify-chain]', 'جارٍ التحقق من السجل المحفوظ…', async () => {
    const result = await call<{ state: string; reason: string; checked: number; index?: number; head?: string }>('ledger/verify');
    const failure = result.index === undefined ? '' : ` · موضع التعارض #${result.index + 1}`;
    return `${result.state} · ${result.reason} · عدد الإيصالات المفحوصة ${result.checked}${failure}`;
  });

  const exportDialog = root.querySelector<HTMLDialogElement>('[data-export-dialog]')!;
  const exportButton = root.querySelector<HTMLButtonElement>('[data-export-report]')!;
  root.querySelector('[data-export-cancel]')!.addEventListener('click',()=>exportDialog.close());
  exportButton.addEventListener('click', () => {
    if (!exportDialog.open && exportButton.getAttribute('aria-disabled') !== 'true') exportDialog.showModal();
  });
  root.querySelector('[data-export-confirm]')!.addEventListener('click',()=>exportDialog.close());
  action('[data-export-confirm]', 'جارٍ تجهيز التقرير…', async () => {
    const result = await call<{ report: unknown; digest: string }>('report');
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'brightai-trial-report.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return `نُزّل التقرير · ${result.digest.slice(0, 16)}…`;
  }, exportButton);

  return {
    update(entries: LedgerEntry[], canWrite: boolean) {
      if (!restoredSelection) selectionNotice = '';
      const unchanged = restoredSelection && writable === canWrite && baseEntries.length === entries.length
        && baseEntries.every((entry, index) => entry.id === entries[index].id && entry.hash === entries[index].hash);
      writable = canWrite;
      baseEntries = entries;
      if (unchanged) return;
      if (serverSearchActive) {
        if (ledgerSearchStatus) ledgerSearchStatus.textContent = 'تحدّث السجل الأساسي. أعد البحث لتحديث نتائجه المعروضة.';
        return;
      }
      serverSearchActive = false;
      if (ledgerSearchStatus) ledgerSearchStatus.textContent = '';
      if (selectedEventId && !entries.some(entry => entry.id === selectedEventId)) {
        selectionNotice = 'الحدث المحدد لم يعد متاحًا ضمن السجل الحالي.';
        selectedEventId = null;
        persistSelection();
      }
      renderLedger(entries);
      restoreSelection();
    },
    setUnavailable(message: string) {
      searchGeneration++;
      serverSearchActive = false;
      baseEntries = [];
      writable = false;
      selectedEventId = null;
      restoredSelection = false;
      selectionNotice = message;
      renderLedger([]);
      renderContext();
    },
    filter: filterLedger,
  };
}
