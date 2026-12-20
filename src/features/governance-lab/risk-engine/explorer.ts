import { cancelAigasReveal, revealAigasSurface } from '../../../scripts/aigas-motion';
import { renderRecordedLineChart } from '../../../scripts/ai-response-renderer';
import { riskLabels, type Assessment, type Asset, type RiskScore } from './types';

export const requiresReview = (record: Assessment) =>
  record.risk_level === 'HIGH' || record.details?.residual?.risk_level === 'HIGH';

const date = new Intl.DateTimeFormat('ar-SA', {
  calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh',
});
const stamp = (value: string) => Number.isFinite(Date.parse(value)) ? date.format(new Date(value)) : 'التاريخ غير متوفر';
const label = (score?: RiskScore | null) => score ? `${riskLabels[score.risk_level]} · ${score.score}/9` : 'غير مقيّم';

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
  const desktop = window.matchMedia('(min-width: 1280px)');
  const cells = [...root.querySelectorAll<HTMLButtonElement>('[data-explore-cell]')];
  let items: Assessment[] = [];
  let assetNames = new Map<string, string>();
  let selected: string | undefined;
  let cellFilter = '';
  let unavailable = '';
  let visibleInMatrix: Assessment[] = [];
  let active: Assessment | undefined;

  function row(record: Assessment, history = false) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const heading = document.createElement('strong');
    const metadata = document.createElement('small');
    const identifier = document.createElement('bdi');
    button.type = 'button';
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
      if (!asset.value) {
        asset.value = record.asset_id;
        updateVersions();
      }
      if (history && !isVisible(record)) {
        level.value = version.value = review.value = cellFilter = '';
      }
      render();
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
    get('[data-risk-matrix-help]').textContent = open
      ? 'اختر خلية لتعديل معاملات المسودة. تظهر علامات التقييم والنتيجة بجوار عدد السجلات.'
      : 'الاحتمالية أفقيًا والأثر عموديًا. اختر خلية لتصفية السجل.';
    for (const cell of cells) {
      const key = cell.dataset.exploreCell!;
      const count = visibleInMatrix.filter(record => key === `${record.likelihood}-${record.impact}`).length;
      const markers = active ? [
        key === `${active.likelihood}-${active.impact}` ? 'الكامن' : '',
        key === `${active.details?.residual?.likelihood}-${active.details?.residual?.impact}` ? 'المتبقي' : '',
      ].filter(Boolean) : [];
      const scenario = simulation.markers(key);
      cell.querySelector('[data-cell-count]')!.textContent =
        [unavailable || (count ? `${count} تقييم` : 'خالٍ'), ...markers, ...scenario].join(' · ');
      cell.setAttribute('aria-pressed', String(open ? scenario.includes('المسودة') : key === cellFilter));
      cell.disabled = Boolean(unavailable);
    }
  }

  function renderFilters() {
    const bar = get('[data-risk-active-filters]');
    bar.replaceChildren();
    const entries = [
      [asset, 'الأصل'], [level, 'المستوى'], [version, 'النسخة'], [review, 'المراجعة'],
    ] as const;
    const add = (label: string, remove: () => void) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-secondary';
      button.textContent = label;
      button.addEventListener('click', () => {
        remove();
        render();
        asset.focus();
      });
      bar.append(button);
    };
    for (const [control, label] of entries) {
      if (!control.value) continue;
      add(`إزالة فلتر ${label} · ${control.selectedOptions[0]?.text}`, () => {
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
    renderFilters();
    get('[data-risk-register-status]').textContent = unavailable || (visible.length
      ? `${visible.length} تقييم معروض${selected && !active ? ' · التقييم المحدد خارج نطاق العرض' : ''}`
      : items.length ? '0 تقييم يطابق الفلاتر الحالية.' : 'لا توجد تقييمات محفوظة ضمن البيانات المتاحة.');
    get('[data-risk-register]').replaceChildren(...visible.map(record => row(record)));
    get('[data-risk-history-status]').textContent = records.length > 1
      ? 'الدرجات المسجلة للأصل مرتبة زمنيًا حسب السجل المعروض.'
      : unavailable || (records.length ? 'تتوفر قراءة واحدة لهذا الأصل.' : asset.value ? 'لا تتوفر قراءات لهذا الأصل.' : 'اختر أصلًا لعرض تاريخه.');
    const ordered = records.slice().reverse();
    get('[data-assessment-history]').replaceChildren(...ordered.map(record => row(record, true)));
    const chart = get('[data-risk-history-chart]');
    chart.replaceChildren();
    const selectPoint = (index: number) => {
      get('[data-assessment-history]').children[index]?.querySelector('button')?.click();
    };
    if (ordered.length > 1 && inherent.checked) {
      renderRecordedLineChart(chart, 'الخطر الكامن', ordered.map(record => stamp(record.created_at)), ordered.map(record => record.score), selectPoint);
    }
    if (ordered.length > 1 && residual.checked && ordered.every(record => record.details?.residual)) {
      renderRecordedLineChart(chart, 'الخطر المتبقي', ordered.map(record => stamp(record.created_at)), ordered.map(record => record.details!.residual!.score), selectPoint);
    }
    get('[data-risk-inspected-asset]').textContent = active ? (assetNames.get(active.asset_id) ?? '') : '';
    onSelect(active);
    renderMatrix();
  }

  function updateVersions() {
    const versions = [...new Set(items.filter(item => !asset.value || item.asset_id === asset.value).map(item => item.asset_version))];
    const previous = version.value;
    version.replaceChildren(new Option('جميع النسخ', ''), ...versions.map(value => new Option(String(value), String(value))));
    if (versions.includes(Number(previous))) version.value = previous;
  }

  asset.addEventListener('change', () => {
    cellFilter = '';
    updateVersions();
    render();
  });
  for (const control of [level, version, review, inherent, residual]) control.addEventListener('change', render);
  for (const cell of cells) cell.addEventListener('click', () => {
    const [l, i] = cell.dataset.exploreCell!.split('-').map(Number);
    if (simulation.pickCell(l, i)) return;
    cellFilter = cellFilter === cell.dataset.exploreCell ? '' : cell.dataset.exploreCell!;
    render();
  });
  clear.addEventListener('click', () => {
    cells.find(cell => cell.dataset.exploreCell === cellFilter)?.focus();
    cellFilter = '';
    render();
  });
  toggle.addEventListener('click', () => {
    drawerBody.append(inspector);
    drawer.showModal();
    toggle.setAttribute('aria-expanded', 'true');
    revealAigasSurface(inspector);
  });
  drawer.addEventListener('close', () => {
    cancelAigasReveal(inspector);
    dock.append(inspector);
    toggle.setAttribute('aria-expanded', 'false');
    if (!desktop.matches && document.activeElement === document.body) toggle.focus({ preventScroll: true });
  });
  desktop.addEventListener('change', () => {
    if (desktop.matches && drawer.open) drawer.close();
  });

  return {
    renderMatrix,
    update(assets: Asset[], assessments: Assessment[], saved?: Assessment, status = '', allowUnlistedAssets = true) {
      const previous = asset.value;
      unavailable = status;
      assetNames = new Map(assets.map(item => [item.id, item.name]));
      items = assessments.filter(record => allowUnlistedAssets || assets.some(item => item.id === record.asset_id))
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      asset.replaceChildren(new Option('جميع الأصول', ''), ...assets.map(item => new Option(item.name, item.id)));
      const desired = saved?.asset_id ?? previous;
      if (assets.some(item => item.id === desired)) asset.value = desired;
      if (saved) {
        selected = saved.id;
        level.value = version.value = review.value = cellFilter = '';
      }
      if (!items.some(record => record.id === selected)) selected = undefined;
      updateVersions();
      render();
    },
  };
}
