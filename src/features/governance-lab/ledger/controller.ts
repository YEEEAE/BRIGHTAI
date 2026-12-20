import { cancelAigasReveal, revealAigasSurface } from '../../../scripts/aigas-motion';
import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import { mountExercise } from './exercise';
import { ledgerEventDisplay, ledgerEventLabel } from './event-labels';
import type { LedgerEntry } from './types';

export function mountLedger(root: HTMLElement, { call, post }: {
  call: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: object) => Promise<T>;
}) {
  mountExercise(root);
  const ledgerList = root.querySelector<HTMLElement>('[data-ledger-list]')!;
  const track = root.querySelector<HTMLElement>('[data-event-track]')!;
  const chainResult = root.querySelector<HTMLElement>('[data-chain-result]')!;
  const setResult = (element: HTMLElement, value: string) => { element.textContent = value; };

  function item(primary: string, meta: string) {
    const row = document.createElement('li');
    const title = document.createElement('b');
    const date = document.createElement('span');
    title.textContent = primary;
    date.textContent = meta;
    date.className = 'meta';
    row.append(title, date);
    return row;
  }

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
  let ledgerPageIndex = 0;
  let writable = false;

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

  function refreshLedgerPage() {
    if (!ledgerSearch || !ledgerType || !ledgerPrev || !ledgerNext || !ledgerPage) return;
    const query = ledgerSearch.value.trim().toLowerCase();
    ledgerClear.hidden = !query && !ledgerType.value;
    const entries = ledgerEntries.filter(entry =>
      (!ledgerType.value || entry.event_type === ledgerType.value) &&
      [entry.id, entry.event_type, entry.hash, entry.sequence_no, entry.payload?.correlation_id, entry.payload?.approval_id, entry.payload?.assessment_id, entry.payload?.operation_id, entry.payload?.asset_id]
        .some(value => String(value ?? '').toLowerCase().includes(query)));
    const pageSize = 10;
    const pages = Math.max(1, Math.ceil(entries.length / pageSize));
    ledgerPageIndex = Math.min(Math.max(0, ledgerPageIndex), pages - 1);
    ledgerPrev.disabled = ledgerPageIndex === 0;
    ledgerNext.disabled = ledgerPageIndex >= pages - 1;
    ledgerPage.textContent = entries.length ? `${ledgerPageIndex + 1} / ${pages} · ${entries.length} حدث` : 'لا توجد أحداث مطابقة.';
    const visible = entries.slice(ledgerPageIndex * pageSize, (ledgerPageIndex + 1) * pageSize);
    track.replaceChildren();
    track.hidden = !visible.length;
    ledgerList.replaceChildren(...visible.map(entry => {
      const row = item(`#${entry.sequence_no} · ${ledgerEventDisplay(entry.event_type)}`,
        new Date(entry.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', calendar: 'gregory' }));
      const details = document.createElement('details');
      const title = document.createElement('summary');
      title.textContent = 'تفاصيل الدليل';
      title.setAttribute('aria-label', 'تفاصيل الدليل رقم ' + entry.sequence_no);
      details.id = 'event-' + entry.sequence_no;
      const step = document.createElement('button');
      step.type = 'button';
      step.textContent = '#' + entry.sequence_no + ' · ' + ledgerEventDisplay(entry.event_type);
      step.dir = 'ltr';
      step.setAttribute('aria-controls', details.id);
      step.setAttribute('aria-expanded','false');
      details.addEventListener('toggle',()=>step.setAttribute('aria-expanded',String(details.open)));
      step.addEventListener('click',()=>{
        details.open = !details.open;
        if (details.open) title.focus();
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
      explain.textContent = 'شرح استشاري عبر النموذج';
      const explanation = document.createElement('div');
      explanation.setAttribute('role', 'status');
      explain.disabled = !writable;
      explain.addEventListener('click', async () => {
        explain.disabled = true;
        explanation.textContent = 'جارٍ طلب شرح فئة الدليل…';
        try {
          const result = await post<{ explanation: string; intelligence?: { rich_output?: import('../../../scripts/ai-response-renderer').RichOutput }; generative_ui?: import('../../../scripts/ai-response-renderer').GenerativeUi }>('ledger/advisory', { event_id: entry.id });
          if (result.generative_ui) {
            renderGenerativeUI(explanation, result.generative_ui, { reveal: true });
          } else if (result.intelligence?.rich_output) {
            renderRichResponse(explanation, result.intelligence.rich_output, { reveal: true });
          } else {
            explanation.textContent = 'شرح استشاري: ' + result.explanation;
          }
        } catch (error) {
          explanation.textContent = (error as Error).message;
        } finally {
          explain.disabled = !writable;
        }
      });
      details.append(explain, explanation);
      row.append(details);
      return row;
    }));
  }
  function resetLedgerPage() { ledgerPageIndex = 0; refreshLedgerPage(); }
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
    if (!ledgerSearch || !ledgerSearchStatus) return;
    const query = ledgerSearch.value.trim();
    if (!query) { filterLedger(''); return; }
    ledgerSearchSubmit && (ledgerSearchSubmit.disabled = true);
    ledgerSearchStatus.textContent = 'جارٍ البحث في سجل الأدلة المحفوظة…';
    try {
      const result = await post<{ entries: LedgerEntry[]; count: number; search?: { filters?: Record<string, unknown> } }>('ledger/search', { query });
      serverSearchActive = true;
      ledgerSearchStatus.textContent = `نتائج بحث الخادم: ${result.count} حدث مطابق. البحث حتمي بمرشحات مصرح بها ولا يستخدم نموذجًا.`;
      renderLedger(result.entries);
    } catch (error) {
      ledgerSearchStatus.textContent = (error as Error).message;
    } finally {
      if (ledgerSearchSubmit) ledgerSearchSubmit.disabled = false;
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
  function action(selector: string, waiting: string, execute: () => Promise<string>) {
    const button = root.querySelector<HTMLButtonElement>(selector)!;
    button.addEventListener('click', async () => {
      const presentation = ++chainPresentation;
      button.disabled = true;
      cancelAigasReveal(chainResult);
      setResult(chainResult, waiting);
      button.setAttribute('aria-busy', 'true');
      try {
        const result = await execute();
        if (presentation === chainPresentation && chainResult.isConnected) {
          setResult(chainResult, result);
          revealAigasSurface(chainResult);
        }
      } catch (error) {
        if (presentation === chainPresentation) setResult(chainResult, (error as Error).message);
      } finally {
        button.removeAttribute('aria-busy');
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
  exportButton.addEventListener('click',()=>exportDialog.showModal());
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
  });

  return {
    update(entries: LedgerEntry[], canWrite: boolean) {
      writable = canWrite;
      baseEntries = entries;
      serverSearchActive = false;
      if (ledgerSearchStatus) ledgerSearchStatus.textContent = '';
      renderLedger(entries);
    },
    filter: filterLedger,
  };
}
