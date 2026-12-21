import { captureResourceView } from '../shared/interaction';
import { cancelAigasReveal, revealAigasSurface } from '../../../scripts/aigas-motion';
import { renderRecordedLineChart } from '../../../scripts/ai-response-renderer';
import { evaluateRisk } from '../../../engines/governance/index.mjs';
import { loadSelection, saveSelection } from '../shared/selection-store';
import { riskLabels, type Assessment, type Asset, type RiskScore } from './types';

export const requiresReview = (record: Assessment) =>
  record.risk_level === 'HIGH' || record.details?.residual?.risk_level === 'HIGH';

type CellSelection = { likelihood: number; impact: number };

const date = new Intl.DateTimeFormat('ar-SA', {
  calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh',
});
const stamp = (value: string) => Number.isFinite(Date.parse(value)) ? date.format(new Date(value)) : 'التاريخ غير متوفر';
const label = (score?: RiskScore | null) => score ? `${riskLabels[score.risk_level]} · ${score.score}/9` : 'غير مقيّم';
const STORAGE_KEY = 'risk-engine';

export function mountExplorer(root: HTMLElement, onSelect: (record?: Assessment) => void, simulation: Pick<ReturnType<typeof import('./simulation').mountSimulation>, 'pickCell' | 'markers' | 'isOpen'>) {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const asset = get<HTMLSelectElement>('[data-risk-explore-asset]');
  const level = get<HTMLSelectElement>('[data-risk-level]');
  const version = get<HTMLSelectElement>('[data-risk-version]');
  const review = get<HTMLSelectElement>('[data-risk-review-filter]');
  const inherent = get<HTMLInputElement>('[data-risk-inherent]');
  const residual = get<HTMLInputElement>('[data-risk-residual]');
  const clear = get<HTMLButtonElement>('[data-risk-clear-cell]');
  const toggle = get<HTMLButtonElement>('[data-risk-inspector-toggle]');
  const inspector = get('[data-risk-inspector-content]');
  const dock = get('[data-risk-inspector-dock]');
  const drawer = get<HTMLDialogElement>('[data-risk-drawer]');
  const drawerBody = get('[data-risk-drawer-body]');
  const modeChip = get('[data-risk-mode]');
  const selectionState = get('[data-risk-selection-state]');
  const cellContext = get('[data-risk-cell-context]');
  const cellTitle = get('[data-risk-cell-title]');
  const cellMode = get('[data-risk-cell-mode]');
  const cellFacts = get<HTMLDListElement>('[data-risk-cell-facts]');
  const cellRelated = get('[data-risk-cell-related]');
  const cellClear = get<HTMLButtonElement>('[data-risk-cell-clear]');
  const cellFilterButton = get<HTMLButtonElement>('[data-risk-filter-cell]');
  const desktop = window.matchMedia('(min-width: 1280px)');
  const cells = [...root.querySelectorAll<HTMLButtonElement>('[data-explore-cell]')];
  let items: Assessment[] = [];
  let assetNames = new Map<string, string>();
  let selected: string | undefined;
  let selectedCell: CellSelection | null = null;
  let cellFilter = '';
  let unavailable = '';
  let freshnessNotice = '';
  let notice = '';
  let visibleInMatrix: Assessment[] = [];
  let active: Assessment | undefined;
  let revealedCellKey = '';

  function cellKey() {
    return selectedCell ? `${selectedCell.likelihood}-${selectedCell.impact}` : '';
  }

  function persist() {
    const empty = !selected && !selectedCell && !cellFilter && !asset.value
      && !level.value && !version.value && !review.value;
    if (empty) { saveSelection(STORAGE_KEY, null); return; }
    const selection = {
      assessmentId: selected ?? '',
      assetId: asset.value,
      level: level.value,
      version: version.value,
      review: review.value,
      cellFilter,
      likelihood: selectedCell?.likelihood ?? 0,
      impact: selectedCell?.impact ?? 0,
    };
    saveSelection(STORAGE_KEY, selection);
  }

  function setNotice(text: string) {
    notice = text;
    render();
  }

  function row(record: Assessment, history = false) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const heading = document.createElement('strong');
    const metadata = document.createElement('small');
    const identifier = document.createElement('bdi');
    button.type = 'button';
    button.dataset.assessmentId = record.id;
    button.className = 'risk-record';
    if (record.id === selected) button.setAttribute('aria-current', 'true');
    identifier.textContent = record.id;
    heading.textContent = history ? stamp(record.created_at) : record.details?.description || 'تقييم محفوظ';
    metadata.textContent = history
      ? `نسخة الأصل ${record.asset_version} · ${record.method_version}`
      : `${label(record)} · احتمالية ${record.likelihood} · أثر ${record.impact} · متبقٍ: ${label(record.details?.residual)} · نسخة الأصل ${record.asset_version} · ${stamp(record.created_at)} · ${requiresReview(record) ? 'المراجعة مطلوبة' : 'المراجعة غير مطلوبة وفق الدرجة'}`;
    button.append(heading, metadata, identifier);
    if (history) {
      const series: [string, RiskScore | null | undefined, boolean][] = [
        ['الكامن', record, inherent.checked], ['المتبقي', record.details?.residual, residual.checked],
      ];
      for (const [name, score, visible] of series) {
        if (!visible) continue;
        const line = document.createElement('span');
        line.className = 'risk-series';
        line.textContent = `${name} · ${label(score)}`;
        if (score) {
          const bar = document.createElement('meter');
          bar.min = 0;
          bar.max = 9;
          bar.value = score.score;
          bar.setAttribute('aria-label', name);
          line.append(bar);
        }
        button.append(line);
      }
    }
    button.addEventListener('click', () => {
      selected = record.id;
      selectedCell = null;
      notice = '';
      if (!asset.value) {
        asset.value = record.asset_id;
        updateVersions();
      }
      if (history && !isVisible(record)) {
        level.value = version.value = review.value = cellFilter = '';
      }
      render();
      persist();
      const selector = history ? '[data-assessment-history]' : '[data-risk-register]';
      get(selector).querySelector<HTMLElement>('[aria-current=true]')?.focus();
    });
    item.append(button);
    return item;
  }

  function matches(record: Assessment) {
    return (!asset.value || record.asset_id === asset.value) &&
      (!level.value || record.risk_level === level.value) &&
      (!version.value || String(record.asset_version) === version.value) &&
      (!review.value || requiresReview(record) === (review.value === 'required'));
  }

  function isVisible(record: Assessment) {
    return matches(record) && (!cellFilter || cellFilter === `${record.likelihood}-${record.impact}`);
  }

  function renderMatrix() {
    const open = simulation.isOpen();
    if (modeChip) {
      modeChip.dataset.mode = open ? 'simulation' : 'explore';
      modeChip.textContent = open
        ? 'وضع محاكاة السيناريو — اختيار الخلية يعدّل معاملات المسودة دون حفظ أو استدعاء النموذج.'
        : 'وضع الاستكشاف — اختيار الخلية تحليل فقط دون حفظ أو تصفية أو تشغيل.';
    }
    get('[data-risk-matrix-help]').textContent = open
      ? 'اختر خلية لتعديل معاملات المسودة. تظهر علامات التقييم والنتيجة بجوار عدد السجلات.'
      : 'الاحتمالية أفقيًا والأثر عموديًا. اختر خلية لعرض سياقها في الفاحص، أو استخدم زر التصفية داخل السياق لتصفية السجل.';
    const inherentKey = active ? `${active.likelihood}-${active.impact}` : '';
    const residualKey = active?.details?.residual ? `${active.details.residual.likelihood}-${active.details.residual.impact}` : '';
    const chosen = open ? '' : cellKey();
    for (const cell of cells) {
      const key = cell.dataset.exploreCell!;
      const count = visibleInMatrix.filter(record => key === `${record.likelihood}-${record.impact}`).length;
      const markers = active ? [
        key === inherentKey ? 'الكامن' : '',
        key === residualKey ? 'المتبقي' : '',
      ].filter(Boolean) : [];
      const scenario = open ? simulation.markers(key) : [];
      const selectedHere = !open && key === chosen;
      cell.querySelector('[data-cell-count]')!.textContent =
        [unavailable || (count ? `${count} تقييم` : 'خالٍ'), ...markers, ...scenario, selectedHere ? 'محدد' : ''].join(' · ');
      cell.setAttribute('aria-pressed', String(open ? scenario.includes('المسودة') : selectedHere));
      if (selectedHere) cell.dataset.selected = 'true';
      else delete cell.dataset.selected;
      if (!open && key === inherentKey) cell.dataset.highlight = 'inherent';
      else if (!open && key === residualKey) cell.dataset.highlight = 'residual';
      else delete cell.dataset.highlight;
      cell.disabled = Boolean(unavailable);
    }
    renderCellContext();
  }

  function fact(dl: HTMLElement, name: string, value: string, mono = false) {
    const line = document.createElement('div');
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = name;
    detail.textContent = value;
    if (mono) detail.dir = 'ltr';
    line.append(term, detail);
    dl.append(line);
    return detail;
  }

  function renderCellContext() {
    if (!cellContext || !cellTitle || !cellMode || !cellFacts || !cellRelated || !cellFilterButton) return;
    if (!selectedCell || simulation.isOpen()) {
      cancelAigasReveal(cellContext);
      revealedCellKey = '';
      cellContext.hidden = true;
      cellFacts.replaceChildren();
      cellRelated.replaceChildren();
      cellFilterButton.hidden = true;
      return;
    }
    const { likelihood, impact } = selectedCell;
    const cell = evaluateRisk({ likelihood, impact }) as { score: number; risk_level: 'LOW' | 'MEDIUM' | 'HIGH'; risk_label: string };
    const key = cellKey();
    const related = visibleInMatrix.filter(record => `${record.likelihood}-${record.impact}` === key);
    cellContext.hidden = false;
    const changed = revealedCellKey !== key;
    revealedCellKey = key;
    if (changed) revealAigasSurface(cellContext);
    cellTitle.textContent = `خلية احتمالية ${likelihood} × أثر ${impact}`;
    cellMode.textContent = 'السياق المحدد · وضع الاستكشاف (قراءة تحليلية فقط)';
    cellFacts.replaceChildren();
    fact(cellFacts, 'الاحتمالية', String(likelihood));
    fact(cellFacts, 'الأثر', String(impact));
    fact(cellFacts, 'الدرجة', `${cell.score}/9`, true);
    fact(cellFacts, 'التصنيف', `${cell.risk_label} (${cell.risk_level})`);
    fact(cellFacts, 'المراجعة وفق الدرجة', cell.risk_level === 'HIGH' ? 'الخطر المرتفع يتطلب مراجعة بشرية.' : 'المراجعة غير مطلوبة وفق الدرجة.');
    fact(cellFacts, 'عدد التقييمات المرتبطة', unavailable || String(related.length));
    cellClear.hidden = false;
    cellFilterButton.hidden = false;
    cellFilterButton.disabled = cellFilter === key;
    cellFilterButton.textContent = cellFilter === key ? 'الفلتر مطبّق على هذه الخلية' : 'تصفية السجل بهذه الخلية';
    cellRelated.replaceChildren();
    const heading = document.createElement('h5');
    heading.textContent = `التقييمات المرتبطة في هذه الخلية (${unavailable ? '—' : related.length})`;
    cellRelated.append(heading);
    if (unavailable) {
      const message = document.createElement('p');
      message.className = 'risk-context__empty';
      message.textContent = unavailable;
      cellRelated.append(message);
      return;
    }
    if (!related.length) {
      const message = document.createElement('p');
      message.className = 'risk-context__empty';
      message.textContent = 'لا توجد تقييمات محفوظة في هذه الخلية ضمن الفلاتر الحالية. الخلية الفارغة ليست خطأً تشغيليًا ولا تُنشئ تقييمًا.';
      cellRelated.append(message);
      return;
    }
    const list = document.createElement('ul');
    list.className = 'risk-context__list';
    for (const record of related) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'risk-context__item';
      if (record.id === selected) button.setAttribute('aria-current', 'true');
      const strong = document.createElement('strong');
      strong.textContent = record.details?.description || 'تقييم محفوظ';
      const meta = document.createElement('small');
      meta.textContent = `${label(record)} · ${stamp(record.created_at)} · متبقٍ: ${label(record.details?.residual)}`;
      button.append(strong, meta);
      button.addEventListener('click', () => {
        selectedCell = null;
        selected = record.id;
        notice = '';
        render();
        persist();
        get('[data-risk-register]').querySelector<HTMLElement>('[aria-current=true]')?.focus();
      });
      item.append(button);
      list.append(item);
    }
    cellRelated.append(list);
  }

  function renderFilters() {
    const bar = get('[data-risk-active-filters]');
    bar.replaceChildren();
    const entries = [
      [asset, 'الأصل'], [level, 'المستوى'], [version, 'النسخة'], [review, 'المراجعة'],
    ] as const;
    const add = (text: string, remove: () => void) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-secondary';
      button.textContent = text;
      button.addEventListener('click', () => {
        remove();
        render();
        persist();
        asset.focus();
      });
      bar.append(button);
    };
    for (const [control, title] of entries) {
      if (!control.value) continue;
      add(`إزالة فلتر ${title} · ${control.selectedOptions[0]?.text}`, () => {
        control.value = '';
        if (control === asset) updateVersions();
      });
    }
    if (cellFilter) add(`إزالة فلتر الخلية · ${cellFilter}`, () => { cellFilter = ''; });
    bar.hidden = !bar.childElementCount;
    if (!bar.hidden) add('مسح جميع الفلاتر', () => {
      asset.value = level.value = version.value = review.value = cellFilter = '';
      updateVersions();
    });
  }

  function render() {
    const records = items.filter(record => record.asset_id === asset.value);
    visibleInMatrix = items.filter(matches);
    const visible = visibleInMatrix.filter(isVisible);
    active = visible.find(record => record.id === selected);
    clear.hidden = !cellFilter;
    const selectedHidden = Boolean(selected && items.some(record => record.id === selected) && !active);
    if (selectionState) {
      const message = notice || (selectedHidden ? 'التقييم المحدد خارج نطاق العرض الحالي؛ عدّل الفلاتر أو ألغِ التحديد.' : '');
      selectionState.hidden = !message;
      selectionState.textContent = message;
    }
    renderFilters();
    get('[data-risk-register-status]').textContent = unavailable || freshnessNotice || (visible.length
      ? `${visible.length} تقييم معروض${selected && !active ? ' · التقييم المحدد خارج نطاق العرض' : ''}`
      : items.length ? '0 تقييم يطابق الفلاتر الحالية.' : 'لا توجد تقييمات محفوظة ضمن البيانات المتاحة.');
    get('[data-risk-register]').replaceChildren(...visible.map(record => row(record)));
    get('[data-risk-history-status]').textContent = records.length > 1
      ? 'الدرجات المسجلة للأصل مرتبة زمنيًا حسب السجل المعروض.'
      : unavailable || (records.length ? 'تتوفر قراءة واحدة لهذا الأصل.' : asset.value ? 'لا تتوفر قراءات لهذا الأصل.' : 'اختر أصلًا لعرض تاريخه.');
    const ordered = records.slice().reverse();
    get('[data-assessment-history]').replaceChildren(...ordered.map(record => row(record, true)));
    const chart = get('[data-risk-history-chart]');
    const activePoint = document.activeElement;
    const chartKey = activePoint instanceof SVGElement && chart.contains(activePoint)
      ? activePoint.getAttribute('data-selection-key') : null;
    chart.replaceChildren();
    const selectRecord = (id: string) => {
      const row = get('[data-assessment-history]').querySelector<HTMLButtonElement>(`button[data-assessment-id="${CSS.escape(id)}"]`);
      row?.click();
    };
    const history = ordered.map(record => ({
      id: record.id, timestamp: stamp(record.created_at), score: record.score,
    }));
    if (history.length > 1 && inherent.checked) {
      renderRecordedLineChart(chart, 'الخطر الكامن', history, selectRecord, active?.id);
    }
    const residualHistory = ordered.flatMap((record, index) => record.details?.residual
      ? [{ ...history[index], score: record.details.residual.score }] : []);
    if (residualHistory.length > 1 && residual.checked) {
      renderRecordedLineChart(chart, 'الخطر المتبقي', residualHistory, selectRecord, active?.id);
    }
    if (chartKey && document.activeElement === document.body) {
      chart.querySelector<SVGElement>(`[data-selection-key="${CSS.escape(chartKey)}"]`)?.focus({ preventScroll: true });
    }
    get('[data-risk-inspected-asset]').textContent = active ? (assetNames.get(active.asset_id) ?? '') : '';
    renderCellContext();
    onSelect(active);
    renderMatrix();
  }

  function updateVersions() {
    const versions = [...new Set(items.filter(item => !asset.value || item.asset_id === asset.value).map(item => item.asset_version))];
    const previous = version.value;
    version.replaceChildren(new Option('جميع النسخ', ''), ...versions.map(value => new Option(String(value), String(value))));
    if (versions.includes(Number(previous))) version.value = previous;
  }

  function selectLinkedAssessment(id: string): boolean {
    const record = items.find(item => item.id === id);
    if (!record) return false;
    const optionExists = [...asset.options].some(option => option.value === record.asset_id);
    asset.value = optionExists ? record.asset_id : '';
    updateVersions();
    level.value = version.value = review.value = cellFilter = '';
    selected = id;
    selectedCell = null;
    notice = '';
    render();
    persist();
    return true;
  }

  function restoreSelection(): boolean {
    const stored = loadSelection(STORAGE_KEY) as {
      assessmentId?: unknown;
      assetId?: unknown;
      level?: unknown;
      version?: unknown;
      review?: unknown;
      cellFilter?: unknown;
      likelihood?: unknown;
      impact?: unknown;
    } | null;
    if (!stored) return false;
    let applied = false;
    const assetId = typeof stored.assetId === 'string' ? stored.assetId : '';
    if (assetId && [...asset.options].some(option => option.value === assetId)) {
      asset.value = assetId;
      applied = true;
    } else if (!assetId) {
      asset.value = '';
    }
    updateVersions();
    const levelValue = typeof stored.level === 'string' && ['LOW', 'MEDIUM', 'HIGH'].includes(stored.level) ? stored.level : '';
    if (levelValue && [...level.options].some(option => option.value === levelValue)) { level.value = levelValue; applied = true; }
    const versionValue = typeof stored.version === 'string' && [...version.options].some(option => option.value === stored.version) ? stored.version : '';
    if (versionValue) { version.value = versionValue; applied = true; }
    const reviewValue = typeof stored.review === 'string' && ['required', 'optional'].includes(stored.review) ? stored.review : '';
    if (reviewValue) { review.value = reviewValue; applied = true; }
    if (typeof stored.cellFilter === 'string' && /^[1-3]-[1-3]$/.test(stored.cellFilter)) { cellFilter = stored.cellFilter; applied = true; }
    selectedCell = null;
    selected = undefined;
    if (typeof stored.assessmentId === 'string' && items.some(record => record.id === stored.assessmentId)) {
      selected = stored.assessmentId;
      applied = true;
    } else if (typeof stored.likelihood === 'number' && typeof stored.impact === 'number'
      && [1, 2, 3].includes(stored.likelihood) && [1, 2, 3].includes(stored.impact)) {
      selectedCell = { likelihood: stored.likelihood, impact: stored.impact };
      applied = true;
    }
    if (applied) render();
    return applied;
  }

  asset.addEventListener('change', () => {
    cellFilter = '';
    selectedCell = null;
    notice = '';
    updateVersions();
    render();
    persist();
  });
  for (const control of [level, version, review]) control.addEventListener('change', () => { render(); persist(); });
  for (const control of [inherent, residual]) control.addEventListener('change', render);
  for (const cell of cells) cell.addEventListener('click', () => {
    const [l, i] = cell.dataset.exploreCell!.split('-').map(Number);
    if (simulation.pickCell(l, i)) return;
    const same = selectedCell?.likelihood === l && selectedCell?.impact === i;
    selectedCell = same ? null : { likelihood: l, impact: i };
    if (selectedCell) selected = undefined;
    notice = '';
    render();
    persist();
  });
  clear.addEventListener('click', () => {
    cells.find(cell => cell.dataset.exploreCell === cellFilter)?.focus();
    cellFilter = '';
    render();
    persist();
  });
  cellClear?.addEventListener('click', () => {
    const key = cellKey();
    selectedCell = null;
    notice = '';
    render();
    persist();
    if (key) cells.find(cell => cell.dataset.exploreCell === key)?.focus();
  });
  cellFilterButton?.addEventListener('click', () => {
    if (!selectedCell) return;
    cellFilter = cellKey();
    render();
    persist();
    clear.focus();
  });
  for (const cell of cells) {
    cell.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const [likelihood, impact] = cell.dataset.exploreCell!.split('-').map(Number);
      const rtl = getComputedStyle(cell).direction === 'rtl';
      const keys: Record<string, [number, number]> = {
        ArrowUp: [likelihood + 1, impact],
        ArrowDown: [likelihood - 1, impact],
        ArrowLeft: [likelihood, impact + (rtl ? 1 : -1)],
        ArrowRight: [likelihood, impact + (rtl ? -1 : 1)],
      };
      const offset = keys[event.key];
      const next = offset ? cells.find(item => item.dataset.exploreCell === offset.join('-'))
        : event.key === 'Home' ? cells[0] : event.key === 'End' ? cells[cells.length - 1] : undefined;
      if (!next || next.disabled || next.hidden) return;
      event.preventDefault();
      next.focus({ preventScroll: true });
    });
  }
  let restoreDrawerOnNarrow = false;
  function openDrawer() {
    if (desktop.matches || drawer.open) return;
    restoreDrawerOnNarrow = true;
    const restore = captureResourceView(inspector, ['data-view-key', 'href']);
    drawerBody.append(inspector);
    drawer.showModal();
    restore();
    toggle.setAttribute('aria-expanded', 'true');
    revealAigasSurface(inspector);
  }
  toggle.addEventListener('click', openDrawer);
  drawer.addEventListener('cancel', () => { restoreDrawerOnNarrow = false; });
  drawer.querySelector('form[method="dialog"]')?.addEventListener('submit', () => { restoreDrawerOnNarrow = false; });
  drawer.addEventListener('close', () => {
    if (drawer.open) return;
    if (!desktop.matches) restoreDrawerOnNarrow = false;
    cancelAigasReveal(inspector);
    const restore = captureResourceView(inspector, ['data-view-key', 'href']);
    dock.append(inspector);
    restore();
    toggle.setAttribute('aria-expanded', 'false');
    if (!desktop.matches && document.activeElement === document.body) toggle.focus({ preventScroll: true });
  });
  desktop.addEventListener('change', () => {
    const active = document.activeElement;
    if (!desktop.matches) {
      if (restoreDrawerOnNarrow) {
        openDrawer();
        return;
      }
      if (inspector.contains(active) && toggle.getClientRects().length) toggle.focus({ preventScroll: true });
      return;
    }
    if (!drawer.open) return;
    const restore = captureResourceView(inspector, ['data-view-key', 'href']);
    drawer.close();
    dock.append(inspector);
    restore();
    if (active instanceof HTMLElement && inspector.contains(active) && active.getClientRects().length) {
      active.focus({ preventScroll: true });
    }
  });

  return {
    renderMatrix,
    setNotice,
    selectLinkedAssessment,
    restoreSelection,
    clearSelection() {
      selected = undefined;
      selectedCell = null;
      cellFilter = '';
      notice = '';
      render();
      persist();
    },
    selectionState() {
      return {
        assessmentId: selected ?? null,
        cell: selectedCell ? { ...selectedCell } : null,
        cellFilter,
      };
    },
    update(assets: Asset[], assessments: Assessment[], saved?: Assessment, status = '', allowUnlistedAssets = true, freshness = '') {
      const previous = asset.value;
      unavailable = status;
      freshnessNotice = freshness;
      assetNames = new Map(assets.map(item => [item.id, item.name]));
      items = assessments.filter(record => allowUnlistedAssets || assets.some(item => item.id === record.asset_id))
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      asset.replaceChildren(new Option('جميع الأصول', ''), ...assets.map(item => new Option(item.name, item.id)));
      const desired = saved?.asset_id ?? previous;
      if (assets.some(item => item.id === desired)) asset.value = desired;
      if (saved) {
        selected = saved.id;
        selectedCell = null;
        notice = '';
        level.value = version.value = review.value = cellFilter = '';
        persist();
      }
      if (selected && !items.some(record => record.id === selected)) {
        selected = undefined;
        notice = status || 'التقييم المحدد لم يعد متاحًا ضمن البيانات الحالية.';
      }
      updateVersions();
      render();
    },
  };
}
