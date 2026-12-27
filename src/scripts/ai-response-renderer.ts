
// R12.7.1 — Safe client renderer for validated rich AI outputs v2.
//
// Accepts only the server-validated rich-output contract; creates DOM nodes and
// text via textContent. No innerHTML, no eval, no model-controlled event
// handlers or API calls. The only interaction is copying plain text/hashes.

import { bindAnalyticalNavigation, captureResourceView } from '../features/governance-lab/shared/interaction.ts';

export const ALLOWED_RENDERER_ACTIONS = Object.freeze(['copy_text']);

type Severity = 'low' | 'medium' | 'high' | 'critical';
type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type RichBlock =
  | { type: 'summary'; text: string }
  | { type: 'finding'; title: string; description: string; severity: Severity; evidence_refs: string[] }
  | { type: 'table'; columns: string[]; rows: string[][] }
  | { type: 'recommendations'; items: string[] }
  | { type: 'checklist'; items: string[] }
  | { type: 'key_values'; items: { label: string; value: string }[] }
  | { type: 'timeline'; items: { label: string; detail: string | null; timestamp?: string | null }[] }
  | { type: 'evidence'; references: string[] }
  | { type: 'limitations'; items: string[] }
  | { type: 'markdown_section'; heading: string; level?: 2 | 3; paragraphs: string[]; bullets?: string[] }
  | { type: 'code_block'; language: string; code: string; caption?: string }
  | { type: 'math_expression'; expression: string; description?: string }
  | { type: 'comparison_table'; caption?: string; columns: string[]; rows: string[][]; highlight_row?: number | null }
  | { type: 'metric_group'; title?: string; metrics: { label: string; value: string; unit?: string; delta?: string; trend?: 'up' | 'down' | 'flat' | null; note?: string }[] }
  | { type: 'bar_chart'; title?: string; unit?: string; source?: string; categories: string[]; series: { name: string; values: number[] }[] }
  | { type: 'line_chart'; title?: string; unit?: string; source?: string; categories: string[]; series: { name: string; values: number[] }[] }
  | { type: 'risk_matrix'; title?: string; scale: 3 | 5; points: { id: string; label: string; likelihood: number; impact: number; level: RiskLevel; kind: 'inherent' | 'residual' | 'control' }[] }
  | { type: 'risk_comparison'; title?: string; rows: { risk: string; inherent_level: RiskLevel; residual_level: RiskLevel | null; likelihood: number; impact: number; score?: number | null; residual_likelihood?: number | null; residual_impact?: number | null }[] }
  | { type: 'threat_finding'; id?: string; title: string; description: string; severity: Severity; rule_id?: string; rule_version?: string; evidence_refs: string[]; explanation?: string; remediation?: string }
  | { type: 'redaction_comparison'; action: string; before_label?: string; after_label?: string; redactions: { kind: string; count: number }[]; safe_excerpt?: string | null; note?: string }
  | { type: 'decision_comparison'; title?: string; authority_note: string; recommended?: string | null; options: { option: string; label?: string; arguments_for: string[]; arguments_against: string[]; conditions?: string[]; risk_impact?: string; availability?: "AVAILABLE" | "UNAVAILABLE"; evidence_refs?: string[] }[] }
  | { type: 'evidence_graph'; title?: string; nodes: { id: string; label: string; kind: string; hash?: string | null; verified?: boolean }[]; edges: { from: string; to: string; relation: string }[] }
  | { type: 'flow_diagram'; title?: string; steps: { id: string; label: string; status?: string; detail?: string }[]; edges: { from: string; to: string; label?: string }[] }
  | { type: 'architecture_diagram'; title?: string; layers: { name: string; components: { id: string; label: string; kind?: string }[] }[]; connections: { from: string; to: string; label?: string }[] }
  | { type: 'event_timeline'; title?: string; events: { sequence?: number | null; timestamp?: string | null; event_type?: string; label: string; detail?: string | null; hash?: string | null; product?: string }[] }
  | { type: 'prioritized_recommendations'; title?: string; items: { priority: string; title: string; action: string; rationale?: string; impact?: string; effort?: string; evidence_refs?: string[]; owner_role?: string }[] }
  | { type: 'mitigation_plan'; title?: string; steps: { title: string; detail: string; priority?: string; status?: string; owner?: string; verification?: string; phase?: string }[] }
  | { type: 'expandable_details'; title: string; paragraphs?: string[]; bullets?: string[]; code?: { language: string; code: string }; default_open?: boolean }
  | { type: 'evidence_citations'; citations: { reference: string; label?: string; verification?: string; event_type?: string; sequence?: number | null }[] }
  | { type: 'related_operations'; items: { product: string; operation: string; label: string; workflow_id?: string | null; correlation_id?: string | null; evidence_ref?: string | null }[] }
  | { type: 'control_cards'; title?: string; items: { title: string; detail: string; kind: string; effectiveness?: string; status?: string }[] }
  | { type: 'evidence_gap'; title?: string; gaps: string[]; present_evidence?: string[] }
  | { type: 'review_questions'; title?: string; questions: string[] };

export type RichOutput = {
  schema_version: string;
  title: string;
  summary: string;
  blocks: RichBlock[];
  limitations: string[];
};

const SVG_NS = 'http://www.w3.org/2000/svg';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svg(tag: string, attrs: Record<string, string | number> = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function copyButton(label: string, value: string) {
  const button = element('button', 'ai-rich-copy', label);
  button.type = 'button';
  button.addEventListener('click', () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).then(() => {
        button.textContent = 'نُسخ';
        setTimeout(() => { button.textContent = label; }, 1200);
      }).catch(() => {});
    }
  });
  return button;
}

function heading(text: string, className: string, tag: 'strong' | 'h3' | 'h4' = 'strong') {
  return element(tag, className, text);
}

function bulletList(items: string[] | undefined, className: string) {
  const list = element('ul', className);
  for (const item of items ?? []) list.append(element('li', '', item));
  return list;
}

function severityLabel(value: Severity) {
  return value === 'critical' ? 'خطورة حرجة' : value === 'high' ? 'خطورة مرتفعة'
    : value === 'medium' ? 'خطورة متوسطة' : 'خطورة منخفضة';
}

function refsNode(refs: string[]) {
  const wrap = element('div', 'ai-rich-refs');
  for (const ref of refs) wrap.append(element('code', 'ai-rich-ref', ref));
  return wrap;
}

function tableNode(columns: string[], rows: string[][], caption?: string, highlightRow?: number | null, ctx: BlockContext | null = null) {
  const wrapper = element('div', 'ai-rich-table-wrap');
  wrapper.tabIndex = 0;
  wrapper.setAttribute('role', 'region');
  wrapper.setAttribute('aria-label', caption ?? 'جدول بيانات قابل للتمرير أفقيًا');
  const state: { sortColumn: number; direction: 'asc' | 'desc' | 'none'; query: string } = {
    sortColumn: -1, direction: 'none', query: '',
  };
  if (rows.length > 10 || (ctx?.onSelect && rows.length > 1)) {
    const toolbar = element('div', 'ai-rich-table-toolbar');
    const filter = element('input', 'ai-rich-table-filter');
    filter.type = 'search';
    filter.placeholder = 'تصفية الصفوف…';
    filter.setAttribute('aria-label', 'تصفية صفوف الجدول');
    filter.addEventListener('input', () => {
      state.query = filter.value.trim();
      rebuild();
    });
    toolbar.append(filter);
    wrapper.append(toolbar);
  }
  const table = element('table', 'ai-rich-table');
  if (caption) {
    const cap = element('caption', 'ai-rich-caption', caption);
    table.append(cap);
  }
  const head = element('thead');
  const headRow = element('tr');
  columns.forEach((column, index) => {
    const th = element('th');
    th.scope = 'col';
    const button = element('button', 'ai-rich-sort', column);
    button.type = 'button';
    button.addEventListener('click', () => {
      if (state.sortColumn === index) {
        state.direction = state.direction === 'asc' ? 'desc' : state.direction === 'desc' ? 'none' : 'asc';
      } else {
        state.sortColumn = index;
        state.direction = 'asc';
      }
      rebuild();
    });
    th.append(button);
    headRow.append(th);
  });
  head.append(headRow);
  const body = element('tbody');
  table.append(head, body);
  wrapper.append(table);

  const rowNodes = new Map<number, HTMLTableRowElement>();

  function rebuild() {
    // Filtering is presentation-only over already-authorized rows.
    const visible = rows
      .map((row, originalIndex) => ({ row, originalIndex }))
      .filter(({ row }) => (state.query
        ? row.some(cell => String(cell ?? '').toLowerCase().includes(state.query.toLowerCase()))
        : true));
    if (state.sortColumn >= 0 && state.direction !== 'none') {
      const index = state.sortColumn;
      visible.sort((a, b) => {
        const left = String(a.row[index] ?? '');
        const right = String(b.row[index] ?? '');
        const leftNumber = Number(left.replace(/[^\d.-]/g, ''));
        const rightNumber = Number(right.replace(/[^\d.-]/g, ''));
        const numeric = !ctx && left.trim() !== '' && right.trim() !== '' && Number.isFinite(leftNumber) && Number.isFinite(rightNumber);
        const compare = numeric ? leftNumber - rightNumber : left.localeCompare(right, 'ar');
        return state.direction === 'asc' ? compare : -compare;
      });
    }
    headRow.querySelectorAll('th').forEach((th, index) => {
      const active = state.sortColumn === index && state.direction !== 'none';
      th.setAttribute('aria-sort', active ? (state.direction === 'asc' ? 'ascending' : 'descending') : 'none');
    });
    body.querySelector('.ai-rich-table-empty')?.remove();
    for (const row of rowNodes.values()) row.hidden = true;
    if (!visible.length) {
      const tr = element('tr', 'ai-rich-table-empty');
      const td = element('td', '', 'لا توجد صفوف مطابقة.');
      td.colSpan = columns.length;
      tr.append(td);
      body.append(tr);
      return;
    }
    for (const { row, originalIndex } of visible) {
      const existing = rowNodes.get(originalIndex);
      if (existing) {
        existing.hidden = false;
        body.append(existing);
        continue;
      }
      const tr = element('tr');
      if (highlightRow === originalIndex) tr.className = 'is-highlight';
      for (let i = 0; i < columns.length; i += 1) {
        const cell = element(i === 0 && ctx?.onSelect ? 'th' : 'td', '', row[i] || '—');
        if (i === 0 && ctx?.onSelect) {
          cell.setAttribute('scope', 'row');
          const label = row[0] || `بديل ${originalIndex + 1}`;
          const button = detailButton(ctx, `row-${originalIndex}`, label, 'comparison',
            columns.map((title, index) => ({ label: title, value: row[index] || 'غير متاح' })).concat({ label: 'حالة التوفر', value: 'غير محددة' }));
          if (button) cell.replaceChildren(button);
        }
        tr.append(cell);
      }
      rowNodes.set(originalIndex, tr);
      body.append(tr);
    }
  }
  rebuild();
  return wrapper;
}

function selectionVisualizationId(ctx: BlockContext | null | undefined): string {
  if (!ctx) return '';
  return `${ctx.messageId}::${ctx.blockIndex}::${ctx.blockType}`;
}

function selectionMatches(ctx: BlockContext | null | undefined, elementId: string): boolean {
  if (!ctx?.selected) return false;
  return ctx.selected.visualizationId === selectionVisualizationId(ctx) && ctx.selected.elementId === elementId;
}

function markSelectable(node: HTMLElement | SVGElement, ctx: BlockContext | null | undefined, elementId: string, active: boolean) {
  if (!ctx?.onSelect) return;
  node.setAttribute('data-selection-key', `${selectionVisualizationId(ctx)}::${elementId}`);
  if (node instanceof HTMLElement || node instanceof SVGElement) node.setAttribute('aria-pressed', String(active));
}

function detailButton(
  ctx: BlockContext | null, elementId: string, label: string,
  kind: 'comparison' | 'artifact', details: NonNullable<AnalyticalSelection['details']>,
  evidenceRefs?: string[],
) {
  if (!ctx?.onSelect) return null;
  const button = element('button', 'ai-rich-detail-select', label);
  button.type = 'button';
  markSelectable(button, ctx, elementId, selectionMatches(ctx, elementId));
  button.addEventListener('click', () => ctx.onSelect?.({
    kind, elementId, label, details, evidenceRefs,
    messageId: ctx.messageId, blockIndex: ctx.blockIndex, blockType: ctx.blockType,
    visualizationId: selectionVisualizationId(ctx),
  }));
  return button;
}

export function renderComparisonTable(target: HTMLElement, columns: string[], rows: string[][], selectedRow: number) {
  target.replaceChildren(tableNode(columns, rows, 'مقارنة التقييم والسيناريوهات', selectedRow));
}

export function renderRecordedLineChart(
  target: HTMLElement, title: string, records: readonly { id: string; timestamp: string; score: number }[],
  selectRecord: (id: string) => void,
  selectedId?: string,
) {
  const block = {
    type: 'line_chart', title, categories: records.map(record => record.timestamp), unit: '/9',
    source: 'التقييمات المحفوظة', series: [{ name: title, values: records.map(record => record.score) }],
  } as const;
  const chart = chartNode({ ...block, series: [...block.series] }, {
    messageId: title, blockIndex: 0, blockType: block.type,
    selected: selectedId ? { messageId: title, visualizationId: `${title}::0::line_chart`, elementId: `point:0:${selectedId}` } : null,
    datumIds: records.map(record => record.id),
    onSelect: point => { if (point.resourceId) selectRecord(point.resourceId); },
  });
  target.append(chart);
}

function chartBinding(ctx: BlockContext | null, series: string, category: string, value: number, unit?: string) {
  const matches = ctx?.bindings?.filter(binding => binding.semantic === 'chart.value'
    && binding.series === series && binding.category === category && binding.value_type === 'number'
    && binding.value === value && (binding.unit ?? '') === (unit ?? '') && binding.resource_id) ?? [];
  return matches.length === 1 ? matches[0] : null;
}

function chartNode(block: Extract<RichBlock, { type: 'bar_chart' | 'line_chart' }>, ctx: BlockContext | null = null) {
  const section = element('figure', 'ai-rich-chart');
  section.dataset.chart = block.type;
  if (block.title) section.append(heading(block.title, 'ai-rich-chart-title'));
  const all = block.series.flatMap(entry => entry.values);
  const max = Math.max(1, ...all.map(Math.abs));
  const visualizationId = selectionVisualizationId(ctx);
  const pointControls = element('div', 'ai-rich-point-controls');
  if (block.type === 'bar_chart') {
    const plot = element('div', 'ai-rich-bars');
    block.categories.forEach((category, index) => {
      const group = element('div', 'ai-rich-bar-group');
      block.series.forEach((entry, seriesIndex) => {
        const value = entry.values[index];
        if (!Number.isFinite(value)) return;
        const bar = ctx?.onSelect ? element('button', 'ai-rich-bar') : element('div', 'ai-rich-bar');
        if (bar instanceof HTMLButtonElement) bar.type = 'button';
        bar.style.height = `${Math.max(2, (Math.abs(value) / max) * 100)}%`;
        bar.title = `${entry.name}: ${value}${block.unit ?? ''}`;
        bar.dataset.series = String(seriesIndex);
        bar.setAttribute('aria-label', `${category} ${entry.name} ${value}${block.unit ?? ''}`);
        const elementId = `bar:${index}:${seriesIndex}`;
        if (ctx?.onSelect) {
          const active = selectionMatches(ctx, elementId);
          markSelectable(bar, ctx, elementId, active);
          const emit = () => {
            const binding = chartBinding(ctx, entry.name, category, value, block.unit);
            ctx.onSelect?.({
              kind: 'chart-bar', messageId: ctx.messageId, visualizationId,
              blockIndex: ctx.blockIndex, blockType: ctx.blockType, elementId,
              label: `${category} · ${entry.name}`,
              resourceId: binding?.resource_id, dataRevision: binding ? ctx.revision : null,
              details: binding ? [{ label: 'مرجع المصدر', value: binding.ref }, ...(binding.period ? [{ label: 'الفترة', value: binding.period }] : [])] : [],
              chart: { series: entry.name, category, value, unit: block.unit, source: block.source },
            });
          };
          bar.addEventListener('click', emit);
          const touchBar = element('button', 'ai-rich-chart-toggle', bar.getAttribute('aria-label') ?? category);
          touchBar.type = 'button';
          touchBar.dataset.series = String(seriesIndex);
          touchBar.addEventListener('click', emit);
          pointControls.append(touchBar);
        }
        group.append(bar);
      });
      const label = element('span', 'ai-rich-bar-label', category);
      group.append(label);
      plot.append(group);
    });
    section.append(plot);
  } else {
    const width = 300, height = 120, pad = 10;
    const canvas = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: ctx?.onSelect ? 'group' : 'img', 'aria-label': block.title ?? 'مخطط خطي' });
    canvas.classList.add('ai-rich-line-svg');
    block.series.forEach((entry, seriesIndex) => {
      const coords = entry.values.map((value, index) => {
        const x = pad + (index / Math.max(1, entry.values.length - 1)) * (width - pad * 2);
        const y = height - pad - ((value + max) / (2 * max)) * (height - pad * 2);
        return { x, y, value, index };
      });
      const points = coords.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
      canvas.append(svg('polyline', {
        points, fill: 'none', 'stroke-width': 2,
        'data-series': seriesIndex, class: 'ai-rich-line',
      }));
      if (ctx?.onSelect) {
        for (const point of coords) {
          const category = block.categories[point.index] ?? String(point.index);
          const resourceId = ctx.datumIds?.[point.index];
          const elementId = `point:${seriesIndex}:${resourceId ?? point.index}`;
          const active = selectionMatches(ctx, elementId);
          const dot = svg('circle', {
            cx: point.x.toFixed(1), cy: point.y.toFixed(1), r: 3.4,
            class: 'ai-rich-line-point', 'data-series': seriesIndex, tabindex: 0, role: 'button',
            'aria-label': `${entry.name} — ${category}: ${point.value}${block.unit ?? ''}`,
          });
          markSelectable(dot, ctx, elementId, active);
          const binding = chartBinding(ctx, entry.name, category, point.value, block.unit);
          const emit = () => ctx.onSelect?.({
            kind: 'chart-point', messageId: ctx.messageId, visualizationId,
            blockIndex: ctx.blockIndex, blockType: ctx.blockType, elementId,
            label: `${category} · ${entry.name}`,
            resourceId: resourceId ?? binding?.resource_id, dataRevision: binding ? ctx.revision : null,
            details: binding ? [{ label: 'مرجع المصدر', value: binding.ref }, ...(binding.period ? [{ label: 'الفترة', value: binding.period }] : [])] : [],
            chart: { series: entry.name, category, value: point.value, unit: block.unit, source: block.source },
          });
          dot.addEventListener('click', emit);
          dot.addEventListener('keydown', event => {
            const key = (event as KeyboardEvent).key;
            if (key !== 'Enter' && key !== ' ') return;
            event.preventDefault();
            emit();
          });
          const touchPoint = element('button', 'ai-rich-chart-toggle', dot.getAttribute('aria-label') ?? category);
          touchPoint.type = 'button';
          touchPoint.dataset.series = String(seriesIndex);
          touchPoint.addEventListener('click', emit);
          pointControls.append(touchPoint);
          canvas.append(dot);
        }
      }
    });
    section.append(canvas);
  }
  const legend = element('figcaption', 'ai-rich-chart-legend');
  if (block.series.length > 1) {
    const toggles = element('div', 'ai-rich-chart-toggles');
    block.series.forEach((entry, seriesIndex) => {
      const toggle = element('button', 'ai-rich-chart-toggle', entry.name);
      toggle.type = 'button';
      toggle.setAttribute('aria-pressed', 'true');
      toggle.addEventListener('click', () => {
        const pressed = toggle.getAttribute('aria-pressed') === 'true';
        toggle.setAttribute('aria-pressed', String(!pressed));
        section.querySelectorAll(`[data-series="${seriesIndex}"]`).forEach(node => {
          node.toggleAttribute('hidden', pressed);
        });
      });
      toggles.append(toggle);
    });
    legend.append(toggles);
  }
  legend.append(element('span', 'ai-rich-chart-meta',
    `${block.series.map(entry => entry.name).join(' · ')}${block.unit ? ` (${block.unit})` : ''}${block.source ? ` — ${block.source}` : ''}`));
  section.append(legend);
  const details = element('details', 'ai-rich-chart-data');
  details.append(element('summary', '', 'بيانات المخطط'));
  details.append(tableNode(['الفئة', ...block.series.map(entry => entry.name)],
    block.categories.map((category, index) => [category, ...block.series.map(entry => String(entry.values[index] ?? 'غير متوفرة'))])));
  if (pointControls.childElementCount) details.append(pointControls);
  section.append(details);
  if (ctx?.onSelect) bindAnalyticalNavigation(section, '[data-selection-key]');
  return section;
}

function riskMatrixNode(block: Extract<RichBlock, { type: 'risk_matrix' }>, ctx: BlockContext | null = null) {
  const section = element('section', 'ai-rich-matrix');
  if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
  const visualizationId = selectionVisualizationId(ctx);
  const detail = element('p', 'ai-rich-detail');
  detail.setAttribute('aria-live', 'polite');
  const describePoint = (point: Extract<RichBlock, { type: 'risk_matrix' }>['points'][number]) => {
    const levelLabel = RISK_LEVEL_LABELS[point.level] ?? point.level;
    const kindLabel = RISK_KIND_LABELS[point.kind] ?? point.kind;
    return `${point.label} — احتمال ${point.likelihood} × أثر ${point.impact} · المستوى ${point.level} (${levelLabel}) · النوع ${point.kind} (${kindLabel})`;
  };
  const initialPoint = ctx?.selected
    ? block.points.find(point => selectionMatches(ctx, `risk:${point.id}:${point.likelihood}:${point.impact}`))
    : undefined;
  detail.textContent = block.points.length
    ? (initialPoint ? describePoint(initialPoint) : 'اختر نقطة من المصفوفة لعرض تفاصيلها.')
    : 'لا توجد نقاط مخاطر في هذه المصفوفة.';
  const grid = element('div', 'ai-rich-matrix-grid');
  grid.setAttribute('role', 'group');
  bindAnalyticalNavigation(grid, '.ai-rich-matrix-point, .ai-rich-matrix-cell-btn');
  grid.setAttribute('aria-label', `مصفوفة المخاطر ${block.scale} في ${block.scale}: الأعمدة للأثر من 1 إلى ${block.scale}، والصفوف للاحتمالية من ${block.scale} إلى 1`);
  grid.style.setProperty('--ai-rich-matrix-columns', String(block.scale));
  grid.append(element('span', 'ai-rich-matrix-axis ai-rich-matrix-corner', 'احتمالية / أثر'));
  for (let impact = 1; impact <= block.scale; impact += 1) {
    const columnLabel = element('span', 'ai-rich-matrix-axis', `أثر ${impact}`);
    grid.append(columnLabel);
  }
  const clearPressed = () => {
    grid.querySelectorAll('.ai-rich-matrix-point, .ai-rich-matrix-cell-btn').forEach(node => {
      node.setAttribute('aria-pressed', 'false');
    });
    grid.querySelectorAll('.ai-rich-matrix-cell').forEach(node => {
      node.removeAttribute('data-selected');
    });
  };
  for (let likelihood = block.scale; likelihood >= 1; likelihood -= 1) {
    grid.append(element('span', 'ai-rich-matrix-axis ai-rich-matrix-axis-row', `احتمالية ${likelihood}`));
    for (let impact = 1; impact <= block.scale; impact += 1) {
      const cell = element('div', 'ai-rich-matrix-cell');
      cell.setAttribute('role', 'group');
      const points = block.points.filter(point => point.likelihood === likelihood && point.impact === impact);
      const cellId = `cell:${likelihood}:${impact}`;
      const cellSelected = Boolean(ctx?.selected && selectionMatches(ctx, cellId));
      if (points.length) {
        cell.dataset.level = points[0].level;
        if (cellSelected) cell.dataset.selected = 'true';
        for (const point of points) {
          const levelLabel = RISK_LEVEL_LABELS[point.level] ?? point.level;
          const kindLabel = RISK_KIND_LABELS[point.kind] ?? point.kind;
          const elementId = `risk:${point.id}:${point.likelihood}:${point.impact}`;
          const active = selectionMatches(ctx, elementId);
          const button = element('button', 'ai-rich-matrix-point', point.label);
          button.type = 'button';
          button.setAttribute('aria-pressed', String(active));
          button.setAttribute('aria-label', `${point.label}: احتمال ${point.likelihood} × أثر ${point.impact}، مستوى ${levelLabel}، ${kindLabel}`);
          markSelectable(button, ctx, elementId, active);
          button.dataset.cellKey = cellId;
          button.addEventListener('click', () => {
            clearPressed();
            button.setAttribute('aria-pressed', 'true');
            cell.dataset.selected = 'true';
            detail.textContent = describePoint(point);
            ctx?.onSelect?.({
              kind: 'risk-point', messageId: ctx.messageId, visualizationId,
              blockIndex: ctx.blockIndex, blockType: ctx.blockType, elementId,
              label: point.label,
              cell: { likelihood, impact },
              point: { id: point.id, label: point.label, likelihood: point.likelihood, impact: point.impact, level: point.level, kind: point.kind },
            });
          });
          cell.append(button);
        }
      } else if (ctx?.onSelect) {
        // An empty cell is selectable only to report that no risk is recorded
        // there — it never fabricates a point.
        const empty = element('button', 'ai-rich-matrix-cell-btn', 'لا مخاطر');
        empty.type = 'button';
        empty.setAttribute('aria-pressed', String(cellSelected));
        empty.setAttribute('aria-label', `احتمالية ${likelihood} × أثر ${impact}: لا توجد مخاطر مسجلة في هذه الخلية`);
        markSelectable(empty, ctx, cellId, cellSelected);
        empty.addEventListener('click', () => {
          clearPressed();
          empty.setAttribute('aria-pressed', 'true');
          cell.dataset.selected = 'true';
          detail.textContent = `احتمالية ${likelihood} × أثر ${impact} — لا توجد مخاطر مسجلة في هذه الخلية.`;
          ctx.onSelect?.({
            kind: 'risk-cell', messageId: ctx.messageId, visualizationId,
            blockIndex: ctx.blockIndex, blockType: ctx.blockType, elementId: cellId,
            label: `خلية احتمالية ${likelihood} × أثر ${impact}`,
            cell: { likelihood, impact },
          });
        });
        cell.append(empty);
      }
      cell.setAttribute('aria-label', `احتمالية ${likelihood} × أثر ${impact}${points.length ? `: ${points.map(p => `${p.label} (${p.level})`).join('، ')}` : ' — لا نقاط'}`);
      grid.append(cell);
    }
  }
  const viewport = element('div', 'ai-rich-matrix-viewport');
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', 'مصفوفة المخاطر — منطقة قابلة للتمرير الأفقي');
  viewport.append(grid);
  section.append(viewport, detail);
  const list = element('ul', 'ai-rich-matrix-legend');
  for (const point of block.points) {
    const item = element('li');
    const swatch = element('span', 'ai-rich-matrix-swatch');
    swatch.dataset.level = point.level;
    swatch.setAttribute('aria-hidden', 'true');
    item.append(swatch, element('span', '', `${point.label}: احتمال ${point.likelihood} × أثر ${point.impact} = ${RISK_LEVEL_LABELS[point.level] ?? point.level} (${RISK_KIND_LABELS[point.kind] ?? point.kind})`));
    list.append(item);
  }
  section.append(list);
  return section;
}

function riskComparisonNode(block: Extract<RichBlock, { type: 'risk_comparison' }>) {
  const section = element('section', 'ai-rich-risk-comparison');
  if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
  const wrap = element('div', 'ai-rich-table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', block.title ?? 'مقارنة الخطر الكامن والمتبقي');
  const table = element('table', 'ai-rich-table ai-rich-risk-table');
  const columns = ['الخطر', 'الخطر الكامن', 'الخطر المتبقي', 'الاحتمالية × الأثر', 'الدرجة'];
  const head = element('thead');
  const headRow = element('tr');
  for (const column of columns) {
    const th = element('th', '', column);
    th.scope = 'col';
    headRow.append(th);
  }
  head.append(headRow);
  const body = element('tbody');
  const levelCell = (level: RiskLevel | null) => {
    const td = element('td');
    if (!level) {
      td.textContent = '—';
      return td;
    }
    const chip = element('span', 'ai-rich-level-chip', RISK_LEVEL_LABELS[level] ?? level);
    chip.dataset.level = level;
    chip.title = level;
    td.append(chip);
    return td;
  };
  for (const row of block.rows) {
    const tr = element('tr');
    tr.append(element('th', '', row.risk));
    tr.querySelector('th')!.scope = 'row';
    tr.append(levelCell(row.inherent_level), levelCell(row.residual_level ?? null));
    const movement = row.residual_likelihood != null
      ? `${row.likelihood}×${row.impact} ← ${row.residual_likelihood}×${row.residual_impact ?? row.impact}`
      : `${row.likelihood}×${row.impact}`;
    const rangeCell = element('td', '', movement);
    rangeCell.dir = 'ltr';
    rangeCell.style.textAlign = 'start';
    tr.append(rangeCell, element('td', 'ai-rich-numeric', row.score != null ? String(row.score) : '—'));
    body.append(tr);
  }
  table.append(head, body);
  wrap.append(table);
  section.append(wrap);
  return section;
}

function graphNode(block: Extract<RichBlock, { type: 'evidence_graph' | 'flow_diagram' | 'architecture_diagram' }>) {
  const section = element('section', 'ai-rich-graph');
  if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
  if (block.type === 'evidence_graph') {
    const nodes = element('ul', 'ai-rich-graph-nodes');
    for (const node of block.nodes) {
      const item = element('li', 'ai-rich-graph-node');
      item.dataset.kind = node.kind;
      item.append(element('strong', '', node.label), element('span', 'ai-rich-graph-kind', node.kind));
      if (node.hash) item.append(element('code', 'ai-rich-ref', node.hash));
      if (node.verified) item.append(element('span', 'ai-rich-verified', 'متحقق'));
      nodes.append(item);
    }
    const edges = element('ul', 'ai-rich-graph-edges');
    for (const edge of block.edges) edges.append(element('li', '', `${edge.from} → ${edge.to} (${edge.relation})`));
    section.append(nodes, edges);
  } else if (block.type === 'flow_diagram') {
    const list = element('ol', 'ai-rich-flow');
    for (const step of block.steps) {
      const item = element('li', 'ai-rich-flow-step');
      item.dataset.status = step.status ?? 'pending';
      item.append(element('strong', '', step.label));
      if (step.status) item.append(element('span', 'ai-rich-chip', step.status));
      if (step.detail) item.append(element('span', 'ai-rich-flow-detail', step.detail));
      list.append(item);
    }
    section.append(list);
    if (block.edges.length) {
      const edges = element('ul', 'ai-rich-graph-edges');
      for (const edge of block.edges) edges.append(element('li', '', `${edge.from} → ${edge.to}${edge.label ? ` (${edge.label})` : ''}`));
      section.append(edges);
    }
  } else {
    for (const layer of block.layers) {
      const row = element('div', 'ai-rich-layer');
      row.append(heading(layer.name, 'ai-rich-layer-name'));
      const chips = element('div', 'ai-rich-chips');
      for (const component of layer.components) chips.append(element('span', 'ai-rich-chip', component.label));
      row.append(chips);
      section.append(row);
    }
    if (block.connections.length) {
      const edges = element('ul', 'ai-rich-graph-edges');
      for (const edge of block.connections) edges.append(element('li', '', `${edge.from} → ${edge.to}${edge.label ? ` (${edge.label})` : ''}`));
      section.append(edges);
    }
  }
  return section;
}

function renderBlock(block: RichBlock, ctx: BlockContext | null = null): HTMLElement {
  try {
    return renderBlockContent(block, ctx);
  } catch {
    const notice = element('p', 'ai-gu-invalid', 'تعذر عرض هذا الجزء من النتيجة.');
    notice.dataset.presentationState = 'invalid-block';
    return notice;
  }
}

function renderBlockContent(block: RichBlock, ctx: BlockContext | null): HTMLElement {
  switch (block.type) {
    case 'summary':
      return element('p', 'ai-rich-summary', block.text);
    case 'finding': {
      const article = element('article', 'ai-rich-finding');
      article.dataset.severity = block.severity;
      article.append(
        heading(block.title, 'ai-rich-finding-title'),
        element('p', 'ai-rich-finding-desc', block.description),
        element('span', 'ai-rich-severity', severityLabel(block.severity)),
      );
      if (block.evidence_refs.length) article.append(refsNode(block.evidence_refs));
      return article;
    }
    case 'table':
      return tableNode(block.columns, block.rows);
    case 'comparison_table':
      return tableNode(block.columns, block.rows, block.caption, ctx?.onSelect ? null : block.highlight_row, ctx);
    case 'recommendations': {
      const list = element('ul', 'ai-rich-recommendations');
      for (const item of block.items) list.append(element('li', '', item));
      return list;
    }
    case 'checklist': {
      const list = element('ul', 'ai-rich-checklist');
      for (const item of block.items) list.append(element('li', '', item));
      return list;
    }
    case 'key_values': {
      const dl = element('dl', 'ai-rich-kv');
      for (const item of block.items) {
        const group = element('div', 'ai-rich-kv-row');
        group.append(element('dt', '', item.label), element('dd', '', item.value));
        dl.append(group);
      }
      return dl;
    }
    case 'timeline': {
      const list = element('ol', 'ai-rich-timeline');
      for (const item of block.items) {
        const li = element('li');
        li.append(heading(item.label, ''));
        if (item.timestamp) li.append(element('span', 'ai-rich-timeline-time', item.timestamp));
        if (item.detail) li.append(element('span', 'ai-rich-timeline-detail', item.detail));
        list.append(li);
      }
      return list;
    }
    case 'event_timeline': {
      const section = element('section', 'ai-rich-event-timeline');
      if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
      const detail = element('p', 'ai-rich-detail');
      detail.setAttribute('aria-live', 'polite');
      const list = element('ol', 'ai-rich-timeline');
      if (ctx?.onSelect) bindAnalyticalNavigation(list, '.ai-rich-event-toggle', 'both');
      block.events.forEach((event, index) => {
        const elementId = `event:${index}`;
        const active = selectionMatches(ctx, elementId);
        const describe = () => [event.timestamp, event.event_type, event.product, event.detail, event.hash]
          .filter(Boolean).join(' · ') || event.label;
        const li = element('li', 'ai-rich-event');
        const toggle = element('button', 'ai-rich-event-toggle', `${event.sequence ?? '—'} · ${event.label}`);
        toggle.type = 'button';
        toggle.setAttribute('aria-pressed', String(active));
        markSelectable(toggle, ctx, elementId, active);
        if (active) detail.textContent = describe();
        toggle.addEventListener('click', () => {
          list.querySelectorAll('.ai-rich-event-toggle').forEach(node => node.setAttribute('aria-pressed', 'false'));
          toggle.setAttribute('aria-pressed', 'true');
          detail.textContent = describe();
          if (ctx?.onSelect) {
            ctx.onSelect({
              kind: 'timeline-event', messageId: ctx.messageId, visualizationId: selectionVisualizationId(ctx),
              blockIndex: ctx.blockIndex, blockType: ctx.blockType, elementId,
              label: event.label, details: [{ label: 'تفاصيل الحدث', value: describe() }],
              evidenceRefs: event.hash ? [event.hash] : [],
            });
          }
        });
        li.append(toggle);
        if (event.timestamp || event.event_type) li.append(element('span', 'ai-rich-timeline-time', [event.timestamp, event.event_type, event.product].filter(Boolean).join(' · ')));
        if (event.detail) li.append(element('span', 'ai-rich-timeline-detail', event.detail));
        if (event.hash) li.append(element('code', 'ai-rich-ref', event.hash));
        list.append(li);
      });
      section.append(list, detail);
      return section;
    }
    case 'evidence': {
      const list = element('ul', 'ai-rich-evidence');
      for (const ref of block.references) {
        const li = element('li');
        li.append(element('code', 'ai-rich-ref', ref), copyButton('نسخ البصمة', ref));
        list.append(li);
      }
      return list;
    }
    case 'limitations': {
      const section = element('section', 'ai-rich-limitations');
      section.append(heading('الحدود', ''), bulletList(block.items, 'ai-rich-limitations-list'));
      return section;
    }
    case 'markdown_section': {
      const section = element('section', 'ai-rich-section');
      section.append(heading(block.heading, 'ai-rich-section-title', block.level === 3 ? 'h4' : 'h3'));
      for (const paragraph of block.paragraphs) section.append(element('p', '', paragraph));
      if (block.bullets?.length) section.append(bulletList(block.bullets, 'ai-rich-bullets'));
      return section;
    }
    case 'code_block': {
      const figure = element('figure', 'ai-rich-code');
      if (block.caption) figure.append(element('figcaption', 'ai-rich-caption', `${block.caption} · ${block.language}`));
      const pre = element('pre');
      pre.dir = 'ltr';
      pre.append(element('code', `language-${block.language}`, block.code));
      figure.append(pre);
      return figure;
    }
    case 'math_expression': {
      const figure = element('figure', 'ai-rich-math');
      figure.append(element('code', 'ai-rich-math-expr', block.expression));
      if (block.description) figure.append(element('figcaption', 'ai-rich-caption', block.description));
      return figure;
    }
    case 'metric_group': {
      const section = element('section', 'ai-rich-metrics');
      if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
      const grid = element('div', 'ai-rich-metric-grid');
      if (ctx?.onSelect) bindAnalyticalNavigation(grid, '.ai-rich-metric-select', 'both');
      const visualizationId = selectionVisualizationId(ctx);
      block.metrics.forEach((metric, index) => {
        const card = element('div', 'ai-rich-metric');
        card.append(element('span', 'ai-rich-metric-label', metric.label));
        const valueText = `${metric.value}${metric.unit ? ` ${metric.unit}` : ''}`;
        if (ctx?.onSelect) {
          const elementId = `metric:${index}`;
          const active = selectionMatches(ctx, elementId);
          const select = element('button', 'ai-rich-metric-value ai-rich-metric-select', valueText);
          select.type = 'button';
          select.setAttribute('aria-pressed', String(active));
          select.setAttribute('aria-label', `${metric.label}: ${valueText}`);
          markSelectable(select, ctx, elementId, active);
          select.addEventListener('click', () => {
            section.querySelectorAll('.ai-rich-metric-select').forEach(node => node.setAttribute('aria-pressed', 'false'));
            select.setAttribute('aria-pressed', 'true');
            ctx.onSelect?.({
              kind: 'metric', messageId: ctx.messageId, visualizationId,
              blockIndex: ctx.blockIndex, blockType: ctx.blockType, elementId,
              label: metric.label,
              metric: { label: metric.label, value: metric.value, ...(metric.unit ? { unit: metric.unit } : {}) },
            });
          });
          card.append(select);
        } else {
          card.append(element('strong', 'ai-rich-metric-value', valueText));
        }
        if (metric.delta) card.append(element('span', `ai-rich-metric-delta is-${metric.trend ?? 'flat'}`, metric.delta));
        if (metric.note) card.append(element('span', 'ai-rich-metric-note', metric.note));
        grid.append(card);
      });
      section.append(grid);
      return section;
    }
    case 'bar_chart':
    case 'line_chart':
      return chartNode(block, ctx);
    case 'risk_matrix':
      return riskMatrixNode(block, ctx);
    case 'risk_comparison':
      return riskComparisonNode(block);
    case 'threat_finding': {
      const article = element('article', 'ai-rich-finding ai-rich-threat');
      article.dataset.severity = block.severity;
      article.append(heading(block.title, 'ai-rich-finding-title'), element('p', 'ai-rich-finding-desc', block.description),
        element('span', 'ai-rich-severity', severityLabel(block.severity)));
      if (block.rule_id) article.append(element('span', 'ai-rich-chip', `${block.rule_id}${block.rule_version ? `@${block.rule_version}` : ''}`));
      if (block.explanation) article.append(element('p', 'ai-rich-threat-explanation', block.explanation));
      if (block.remediation) article.append(element('p', 'ai-rich-threat-remediation', `المعالجة: ${block.remediation}`));
      if (block.evidence_refs.length) article.append(refsNode(block.evidence_refs));
      return article;
    }
    case 'redaction_comparison': {
      const section = element('section', 'ai-rich-redaction');
      section.append(heading('مقارنة التنقيح', 'ai-rich-subtitle'), element('span', 'ai-rich-chip', block.action));
      if (block.redactions.length) {
        section.append(tableNode(['النوع', 'العدد'], block.redactions.map(item => [item.kind, String(item.count)]), block.before_label ? `${block.before_label} → ${block.after_label ?? ''}` : undefined));
      }
      if (block.safe_excerpt) {
        const pre = element('pre', 'ai-rich-redacted-preview');
        pre.dir = 'auto';
        pre.textContent = block.safe_excerpt;
        section.append(pre);
      }
      if (block.note) section.append(element('p', 'ai-rich-note', block.note));
      return section;
    }
    case 'decision_comparison': {
      const section = element('section', 'ai-rich-decision');
      if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
      section.append(element('p', 'ai-rich-authority', block.authority_note));
      const grid = element('div', 'ai-rich-decision-grid');
      if (ctx?.onSelect && block.options.some(option => option.availability === 'AVAILABLE')
        && block.options.some(option => option.availability !== 'AVAILABLE')) {
        const label = element('label', 'ai-rich-decision-filter', 'عرض البدائل');
        const filter = element('select');
        for (const [value, title] of [['all', 'جميع البدائل'], ['available', 'المتاحة للعرض']]) {
          const item = element('option', '', title);
          item.value = value;
          filter.append(item);
        }
        label.append(filter);
        section.append(label);
        filter.addEventListener('change', () => {
          [...grid.children].forEach((child, index) => {
            child.toggleAttribute('hidden', filter.value === 'available'
              && block.options[index]?.availability !== 'AVAILABLE');
          });
        });
      }
      for (const option of block.options) {
        const card = element('article', 'ai-rich-decision-card');
        card.dataset.option = option.option;
        const title = heading(option.label ?? option.option, 'ai-rich-decision-title');
        const button = detailButton(ctx, `option-${grid.childElementCount}`, option.label ?? option.option, 'comparison', [
          { label: 'معرّف البديل', value: option.option },
          { label: 'حالة التوفر', value: option.availability === 'AVAILABLE' ? 'متاح للعرض'
            : option.availability === 'UNAVAILABLE' ? 'غير متاح' : 'غير محددة' },
          ...option.arguments_for.map(value => ({ label: 'ميزة', value })),
          ...option.arguments_against.map(value => ({ label: 'قيد', value })),
          ...(option.conditions ?? []).map(value => ({ label: 'شرط', value })),
          ...(option.risk_impact ? [{ label: 'أثر المخاطر', value: option.risk_impact }] : []),
        ], option.evidence_refs);
        if (button) title.replaceChildren(button);
        card.append(title);
        if (option.availability) card.append(element('p', 'ai-rich-authority',
          option.availability === 'AVAILABLE' ? 'متاح للعرض' : 'غير متاح'));
        if (option.evidence_refs?.length) card.append(element('p', 'ai-rich-authority', 'دليل مرتبط بالبديل'));
        if (option.arguments_for.length) {
          card.append(heading('مؤيد', 'ai-rich-arg-title'), bulletList(option.arguments_for, 'ai-rich-arg-for'));
        }
        if (option.arguments_against.length) {
          card.append(heading('معارض', 'ai-rich-arg-title'), bulletList(option.arguments_against, 'ai-rich-arg-against'));
        }
        if (option.conditions?.length) {
          card.append(heading('شروط', 'ai-rich-arg-title'), bulletList(option.conditions, 'ai-rich-conditions'));
        }
        grid.append(card);
      }
      section.append(grid);
      return section;
    }
    case 'evidence_graph':
    case 'flow_diagram':
    case 'architecture_diagram':
      return graphNode(block);
    case 'prioritized_recommendations': {
      const section = element('section', 'ai-rich-prioritized');
      if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
      const list = element('ol', 'ai-rich-rec-list');
      for (const item of block.items) {
        const li = element('li', 'ai-rich-rec-item');
        li.dataset.priority = item.priority;
        li.append(element('span', 'ai-rich-chip', item.priority), heading(item.title, ''),
          element('p', '', item.action));
        if (item.rationale) li.append(element('span', 'ai-rich-note', item.rationale));
        if (item.evidence_refs?.length) li.append(refsNode(item.evidence_refs));
        list.append(li);
      }
      section.append(list);
      return section;
    }
    case 'mitigation_plan': {
      const section = element('section', 'ai-rich-plan');
      if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
      const list = element('ol', 'ai-rich-plan-list');
      for (const step of block.steps) {
        const li = element('li', 'ai-rich-plan-step');
        if (step.priority) li.append(element('span', 'ai-rich-chip', step.priority));
        if (step.status) li.append(element('span', 'ai-rich-chip', step.status));
        li.append(heading(step.title, ''), element('p', '', step.detail));
        if (step.verification) li.append(element('span', 'ai-rich-note', `التحقق: ${step.verification}`));
        list.append(li);
      }
      section.append(list);
      return section;
    }
    case 'expandable_details': {
      const details = element('details', 'ai-rich-details');
      if (block.default_open) details.open = true;
      details.append(element('summary', '', block.title));
      for (const paragraph of block.paragraphs ?? []) details.append(element('p', '', paragraph));
      if (block.bullets?.length) details.append(bulletList(block.bullets, 'ai-rich-bullets'));
      if (block.code) {
        const pre = element('pre');
        pre.dir = 'ltr';
        pre.append(element('code', `language-${block.code.language}`, block.code.code));
        details.append(pre);
      }
      return details;
    }
    case 'evidence_citations': {
      if (!block.citations.length) {
        const notice = element('p', 'ai-gu-invalid', 'مراجع الأدلة غير متاحة لهذا الجزء.');
        notice.dataset.presentationState = 'evidence-unavailable';
        return notice;
      }
      const list = element('ul', 'ai-rich-evidence');
      for (const citation of block.citations) {
        if (typeof citation?.reference !== 'string' || !citation.reference.trim()) {
          const notice = element('li', 'ai-gu-invalid', 'مرجع الدليل غير متاح.');
          notice.dataset.presentationState = 'evidence-unavailable';
          list.append(notice);
          continue;
        }
        const li = element('li');
        li.append(element('code', 'ai-rich-ref', citation.reference));
        if (citation.label) li.append(element('span', 'ai-rich-note', citation.label));
        if (citation.verification) li.append(element('span', `ai-rich-verified is-${citation.verification.toLowerCase()}`, citation.verification));
        li.append(copyButton('نسخ البصمة', citation.reference));
        list.append(li);
      }
      return list;
    }
    case 'related_operations': {
      const list = element('ul', 'ai-rich-related');
      for (const item of block.items) {
        const li = element('li');
        li.append(element('span', 'ai-rich-chip', item.product), heading(item.label, ''),
          element('span', 'ai-rich-note', item.operation));
        if (item.workflow_id) li.append(element('code', 'ai-rich-ref', item.workflow_id));
        if (item.correlation_id) li.append(element('code', 'ai-rich-ref', item.correlation_id));
        list.append(li);
      }
      return list;
    }
    case 'control_cards': {
      const section = element('section', 'ai-rich-controls');
      if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
      const grid = element('div', 'ai-rich-control-grid');
      for (const item of block.items) {
        const card = element('article', 'ai-rich-control-card');
        card.dataset.kind = item.kind;
        card.append(heading(item.title, ''), element('p', '', item.detail), element('span', 'ai-rich-chip', item.kind));
        if (item.effectiveness) card.append(element('span', 'ai-rich-note', item.effectiveness));
        grid.append(card);
      }
      section.append(grid);
      return section;
    }
    case 'evidence_gap': {
      const section = element('section', 'ai-rich-gaps');
      if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
      section.append(heading('فجوات', 'ai-rich-arg-title'), bulletList(block.gaps, 'ai-rich-arg-against'));
      if (block.present_evidence?.length) {
        section.append(heading('أدلة حاضرة', 'ai-rich-arg-title'));
        const list = element('ul', 'ai-rich-evidence');
        for (const ref of block.present_evidence) {
          const li = element('li');
          li.append(element('code', 'ai-rich-ref', ref));
          list.append(li);
        }
        section.append(list);
      }
      return section;
    }
    case 'review_questions': {
      const section = element('section', 'ai-rich-questions');
      if (block.title) section.append(heading(block.title, 'ai-rich-subtitle'));
      const list = element('ul', 'ai-rich-checklist');
      for (const question of block.questions) list.append(element('li', '', question));
      section.append(list);
      return section;
    }
    default: {
      const notice = element('p', 'ai-gu-invalid', 'هذا الجزء من النتيجة غير مدعوم في العرض الحالي.');
      notice.dataset.presentationState = 'unsupported-block';
      return notice;
    }
  }
}

export function renderRichResponse(target: HTMLElement, rich: RichOutput, options: GenerativeUiRenderOptions = {}): void {
  if (!rich || typeof rich.title !== 'string' || !Array.isArray(rich.blocks)) {
    const error = element('p', 'ai-gu-invalid', 'تعذر عرض المخرج الغني.');
    error.setAttribute('role', 'status');
    target.replaceChildren(error);
    return;
  }
  const root = element('div', 'ai-rich-root');
  root.dataset.schemaVersion = rich.schema_version;
  const header = element('header', 'ai-rich-header');
  header.append(heading(rich.title, 'ai-rich-title'), element('span', 'ai-rich-badge', 'مخرج استدلال محكوم'));
  root.append(header);
  rich.blocks.forEach((block, index) => {
    const ctx = block && typeof block.type === 'string' ? interactiveBlockContext(options, block, index) : null;
    root.append(ctx ? wrapBlock(block, '', ctx) : renderBlock(block));
  });
  if (root.querySelector('.ai-gu-invalid')) {
    root.dataset.presentationState = 'partial';
    const notice = element('p', 'ai-gu-state', 'عُرضت الأجزاء المتاحة من المخرج.');
    notice.setAttribute('role', 'status');
    header.after(notice);
  }
  target.replaceChildren(root);
  if (options.reveal) root.dataset.aigasReveal = '';
  target.classList.add('ai-rich');
}

// ── R12.8.2-F.1 Generative UI runtime renderer ──────────────────────────────
// Consumes the server-validated `aigas-generative-ui-v1` contract: renders the
// rich blocks through the same trusted block renderers, composes them according
// to `presentation.layout`, shows truthful status/provenance and turns
// EXECUTABLE governed actions into real controls backed by an authorization
// callback (never a model-supplied endpoint).

export type GenerativeUiAction = {
  action_id: string;
  label: string;
  reason: string;
  parameters?: Record<string, unknown>;
  requires_confirmation: boolean;
  executable: boolean;
  availability: 'EXECUTABLE' | 'RECOMMENDATION_ONLY' | 'UNAVAILABLE';
};

export type GenerativeUiBinding = {
  ref: string; path: string; value: string | number | boolean; value_type: string; group?: string;
  field?: string; semantic?: string; context?: string; resource_id?: string | null; unit?: string | null;
  source?: string; product?: string; source_id?: string; series?: string | null; category?: string | null;
  period?: string | null;
};

export type GenerativeUi = {
  schema_version: string;
  contract?: string;
  response_id?: string;
  product?: string;
  capability_id: string;
  operation_id?: string;
  status: string;
  presentation: { intent: string; layout: string; components: string[] };
  rich_output: RichOutput;
  data_refs?: string[];
  data_bindings?: GenerativeUiBinding[];
  evidence_refs?: string[];
  actions?: GenerativeUiAction[];
  limitations?: string[];
};

export type AnalyticalSelectionKind = 'timeline-event' | 'risk-cell' | 'risk-point' | 'metric' | 'chart-point' | 'chart-bar' | 'comparison' | 'artifact' | 'recommendation';

// R12.8.2-G-D05 — analytical selection descriptor emitted by trusted blocks.
// It carries only values already validated in the rendered Generative UI
// contract (point, binding or chart datum); no inference runs on interaction.
export type AnalyticalSelection = {
  kind: AnalyticalSelectionKind;
  messageId: string;
  visualizationId: string;
  blockIndex: number;
  blockType: string;
  elementId: string;
  label?: string;
  details?: { label: string; value: string }[];
  evidenceRefs?: string[];
  cell?: { likelihood: number; impact: number };
  point?: { id: string; label: string; likelihood: number; impact: number; level: RiskLevel; kind: 'inherent' | 'residual' | 'control' };
  metric?: { label: string; value: string; unit?: string };
  chart?: { series?: string; category?: string; value?: number; unit?: string; source?: string };
  resourceId?: string | null;
  dataRevision?: string | null;
};

export type AnalyticalSelectionState = { messageId: string; visualizationId: string; elementId: string } | null;

export type GenerativeUiActionOutcome = { ok: boolean; message: string; focusTarget?: HTMLElement | null; outcomeUnknown?: boolean };
export type GenerativeUiRenderOptions = {
  reveal?: boolean;
  richFallback?: RichOutput;
  executeAction?: (action: GenerativeUiAction) => Promise<GenerativeUiActionOutcome>;
  onActionComplete?: (action: GenerativeUiAction, outcome: GenerativeUiActionOutcome) => void;
  messageId?: string;
  selected?: AnalyticalSelectionState;
  onAnalyticalSelect?: (selection: AnalyticalSelection) => void;
  inspectChartSelection?: boolean;
};

type BlockContext = {
  datumIds?: readonly string[];
  bindings?: readonly GenerativeUiBinding[];
  revision?: string;
  messageId: string;
  blockIndex: number;
  blockType: string;
  selected: AnalyticalSelectionState;
  onSelect?: (selection: AnalyticalSelection) => void;
};

const PRODUCT_LABELS: Record<string, string> = {
  firewall: 'جدار حماية الذكاء الاصطناعي',
  'risk-engine': 'محرك المخاطر',
  'human-gate': 'البوابة البشرية',
  ledger: 'سجل الأدلة',
  'secure-chat': 'الدردشة الآمنة',
  kernel: 'نواة AIGAS',
};
const RISK_LEVEL_LABELS: Record<string, string> = {
  LOW: 'منخفض', MEDIUM: 'متوسط', HIGH: 'مرتفع', CRITICAL: 'حرج',
};
const RISK_KIND_LABELS: Record<string, string> = {
  inherent: 'كامن', residual: 'متبقي', control: 'ضابط',
};

const LAYOUT_LABELS: Record<string, string> = {
  single_column: 'عرض مباشر',
  summary_detail: 'ملخص وتفاصيل',
  grid: 'شبكة تحليلية',
  comparison: 'مقارنة',
  timeline_detail: 'خط زمني وتفاصيل',
  graph_inspector: 'مستكشف العلاقات',
  report_sections: 'تقرير مقسم',
  form: 'نموذج إدخال',
  workflow_steps: 'خطوات سير العمل',
  metric_group: 'لوحة مؤشرات',
};
const INTENT_LABELS: Record<string, string> = {
  analyze: 'تحليل', investigate: 'تحقيق', compare: 'مقارنة', decide: 'دعم قرار',
  simulate: 'محاكاة', report: 'تقرير', form: 'نموذج', explain: 'شرح', workflow: 'سير عمل',
};
const STATUS_LABELS: Record<string, string> = {
  COMPLETED: 'مكتمل', BLOCKED: 'محجوب', FAILED: 'فشل', PENDING_REVIEW: 'بانتظار مراجعة',
  RESTRICTED: 'مقيّد', EMPTY: 'فارغ', ERROR: 'خطأ',
};
const TIMELINE_TYPES = new Set(['event_timeline', 'timeline']);
const GRAPH_TYPES = new Set(['evidence_graph', 'flow_diagram', 'architecture_diagram']);
const FLOW_TYPES = new Set(['flow_diagram']);
const COMPARE_TYPES = new Set(['comparison_table', 'decision_comparison', 'risk_comparison', 'table']);
const METRIC_TYPES = new Set(['metric_group', 'key_values']);

function wrapBlock(block: RichBlock, extraClass = '', ctx: BlockContext | null = null): HTMLElement {
  const wrap = element('div', `ai-gu-block${extraClass ? ` ${extraClass}` : ''}`);
  wrap.dataset.blockType = block.type;
  const content = renderBlock(block, ctx);
  if (content.classList.contains('ai-gu-invalid')) return content;
  const artifactLabel = block.type === 'markdown_section' ? 'قسم من التقرير'
    : block.type === 'code_block' ? 'معاينة نصية للكود' : null;
  if (ctx?.onSelect && artifactLabel) {
    const disclosure = element('details', 'ai-rich-artifact');
    disclosure.dataset.viewKey = `artifact:${ctx.blockIndex}`;
    const title = block.type === 'markdown_section' ? block.heading
      : block.type === 'code_block' ? block.caption || block.language : artifactLabel;
    disclosure.append(element('summary', '', title), content);
    const inspect = detailButton(ctx, 'artifact', 'فحص سياق المخرج', 'artifact', [
      { label: 'عنوان المخرج', value: title },
      { label: 'نوع المخرج', value: artifactLabel },
    ]);
    if (inspect) disclosure.append(inspect);
    wrap.append(disclosure);
  } else {
    wrap.append(content);
  }
  return wrap;
}

function renderGovernedActions(ui: GenerativeUi, options: GenerativeUiRenderOptions): HTMLElement | null {
  const actions = Array.isArray(ui.actions) ? ui.actions : [];
  if (!actions.length) return null;
  const section = element('section', 'ai-gu-actions');
  section.setAttribute('aria-label', 'إجراءات محكومة');
  section.append(heading('إجراءات محكومة', 'ai-gu-subtitle'));
  const executableAllowed = ui.status === 'COMPLETED';
  for (const action of actions) {
    const row = element('div', 'ai-gu-action');
    row.dataset.actionId = action.action_id;
    row.dataset.availability = action.availability;
    const head = element('div', 'ai-gu-action-head');
    head.append(
      element('span', 'ai-gu-chip', action.availability === 'EXECUTABLE' && executableAllowed ? 'قابل للتنفيذ' : action.availability === 'UNAVAILABLE' ? 'غير متاح' : 'توصية'),
      heading(action.label, 'ai-gu-action-label'),
    );
    row.append(head);
    if (action.reason) row.append(element('span', 'ai-gu-action-reason', action.reason));
    const canRun = executableAllowed && action.executable === true && action.availability === 'EXECUTABLE' && typeof options.executeAction === 'function';
    if (!canRun) {
      row.append(element('span', 'ai-gu-action-note', action.availability === 'UNAVAILABLE'
        ? 'الإجراء غير متاح في هذه الحالة.'
        : 'توصية فقط — لا يُنفّذ تلقائيًا ويتطلب إجراءً بشريًا مستقلًا.'));
      section.append(row);
      continue;
    }
    const result = element('span', 'ai-gu-action-result');
    result.setAttribute('role', 'status');
    let busy = false;
    const pending = element('p', 'ai-gu-action-pending');
    pending.setAttribute('role', 'status');
    const run = async () => {
      if (busy || !row.isConnected) return;
      busy = true;
      runButton.disabled = true;
      confirmButton.disabled = true;
      cancelButton.disabled = true;
      result.textContent = confirmBox.open ? '' : 'جارٍ معالجة الإجراء…';
      delete result.dataset.ok;
      controls.setAttribute('aria-busy', 'true');
      if (confirmBox.open) pending.textContent = 'جارٍ معالجة الإجراء المؤكد…';
      if (confirmBox.open) pending.focus({ preventScroll: true });
      let focusTarget: HTMLElement | null | undefined;
      let outcomeUnknown = false;
      try {
        const outcome = await options.executeAction!(action);
        focusTarget = outcome.focusTarget;
        outcomeUnknown = outcome.outcomeUnknown === true;
        result.textContent = outcome.message;
        result.dataset.ok = String(outcome.ok);
        if (row.isConnected) options.onActionComplete?.(action, outcome);
      } catch (error) {
        outcomeUnknown = Boolean((error as { unknownOutcome?: boolean } | null)?.unknownOutcome);
        result.textContent = error instanceof Error ? error.message : 'تعذر تنفيذ الإجراء.';
        result.dataset.ok = 'false';
      } finally {
        const active = document.activeElement;
        const ownsFocus = active === document.body || active === runButton || confirmBox.contains(active);
        busy = false;
        runButton.disabled = outcomeUnknown;
        confirmButton.disabled = false;
        cancelButton.disabled = false;
        controls.removeAttribute('aria-busy');
        pending.textContent = '';
        if (confirmBox.open && confirmBox.isConnected) confirmBox.close();
        if (ownsFocus && focusTarget?.isConnected && focusTarget.getClientRects().length &&
          !focusTarget.matches(':disabled, [aria-disabled="true"]')) {
          focusTarget.focus({ preventScroll: true });
        } else if (ownsFocus && (outcomeUnknown || result.dataset.ok === 'false') && result.isConnected) {
          result.tabIndex = -1;
          result.focus({ preventScroll: true });
        }
      }
    };
    const runButton = element('button', 'btn btn-secondary ai-gu-action-run', action.requires_confirmation ? 'مراجعة الإجراء' : 'تنفيذ الإجراء');
    runButton.type = 'button';
    const confirmBox = element('dialog', 'ai-gu-action-dialog');
    confirmBox.dataset.aigasDialog = '';
    confirmBox.setAttribute('aria-label', `تأكيد الإجراء: ${action.label}`);
    const confirmation = element('div', 'ai-gu-action-confirm');
    confirmation.append(heading(action.label, 'ai-gu-action-label'));
    if (action.reason) confirmation.append(element('p', 'ai-gu-action-reason', action.reason));
    const resource = action.parameters?.resource_id;
    if (action.action_id === 'human-gate.request-information') {
      const effect = element('p', 'ai-gu-confirm-text', 'يرسل طلب معلومات للمراجعة ويتطلب صلاحية اتخاذ القرار. تبقى الموافقة بيد المراجع البشري.');
      confirmation.append(effect);
      if (typeof resource === 'string' && resource) {
        const target = element('p', 'ai-gu-confirm-text', 'طلب المراجعة ');
        target.append(element('bdi', '', resource));
        confirmation.append(target);
      }
      const questions = action.parameters?.questions;
      if (Array.isArray(questions)) {
        const list = element('ul', 'ai-gu-confirm-text');
        for (const question of questions.filter((item): item is string => typeof item === 'string').slice(0, 10)) {
          list.append(element('li', '', question));
        }
        confirmation.append(list);
      }
    } else if (action.action_id === 'firewall.policy-draft' || action.action_id === 'risk-engine.assess') {
      confirmation.append(element('p', 'ai-gu-confirm-text', 'يفتح نموذج القدرة لمراجعة المدخلات قبل إرسال طلب مستقل.'));
    }
    pending.tabIndex = -1;
    const confirmDescription = element('span', 'ai-gu-confirm-text', 'يتطلب هذا الإجراء تأكيدًا صريحًا قبل التنفيذ.');
    confirmation.append(confirmDescription);
    const confirmationLabel = action.action_id === 'human-gate.request-information'
      ? 'أرسل طلب المعلومات'
      : action.action_id === 'firewall.policy-draft' || action.action_id === 'risk-engine.assess'
        ? 'افتح نموذج المراجعة'
        : `نفّذ ${action.label}`;
    const confirmButton = element('button', 'btn btn-primary ai-gu-action-confirm-run', confirmationLabel);
    confirmButton.type = 'button';
    const cancelButton = element('button', 'btn btn-secondary ai-gu-action-cancel', 'إلغاء');
    cancelButton.type = 'button';
    confirmation.append(confirmButton, cancelButton, pending);
    confirmBox.append(confirmation);
    if (action.requires_confirmation) {
      runButton.setAttribute('aria-haspopup', 'dialog');
      cancelButton.autofocus = true;
      runButton.addEventListener('click', () => {
        if (confirmBox.open) return;
        confirmBox.showModal();
      });
      confirmBox.addEventListener('cancel', event => {
        if (busy) event.preventDefault();
      });
      cancelButton.addEventListener('click', () => confirmBox.close());
      confirmButton.addEventListener('click', () => { void run(); });
    } else {
      runButton.addEventListener('click', () => { void run(); });
    }
    const controls = element('div', 'ai-gu-action-controls');
    controls.append(runButton, confirmBox);
    row.append(controls, result);
    section.append(row);
  }
  return section;
}

function interactiveBlockContext(options: GenerativeUiRenderOptions, block: RichBlock, index: number, ui?: GenerativeUi): BlockContext | null {
  if (!options.onAnalyticalSelect && !options.selected) return null;
  return {
    bindings: ui?.data_bindings,
    revision: ui?.response_id,
    messageId: options.messageId ?? 'message',
    blockIndex: index,
    blockType: block.type,
    selected: options.selected ?? null,
    onSelect: options.onAnalyticalSelect,
  };
}

export function renderGenerativeUI(target: HTMLElement, ui: GenerativeUi, options: GenerativeUiRenderOptions = {}): void {
  try {
    if (ui && typeof ui.rich_output?.title === 'string' && ui.presentation
      && Array.isArray(ui.rich_output.blocks) && Object.hasOwn(STATUS_LABELS, ui.status)) {
      renderStructuredResponse(target, ui, options);
      return;
    }
  } catch {
    // The structured surface is built off-DOM, so no partial actions are mounted.
  }
  const fallback = options.richFallback;
  if (fallback && Array.isArray(fallback.blocks)) {
    renderRichResponse(target, fallback, options);
    return;
  }
  const error = element('p', 'ai-gu-invalid', 'تعذر عرض النتيجة المنظمة.');
  error.setAttribute('role', 'status');
  target.replaceChildren(error);
}

function renderStructuredResponse(target: HTMLElement, ui: GenerativeUi, options: GenerativeUiRenderOptions) {
  const externalSelection = Boolean(options.onAnalyticalSelect);
  if (!externalSelection || options.inspectChartSelection) {
    const originalOptions = options;
    options = {
      ...originalOptions,
      onAnalyticalSelect(selection) {
        originalOptions.onAnalyticalSelect?.(selection);
        const chart = selection.kind === 'chart-bar' || selection.kind === 'chart-point';
        if (originalOptions.onAnalyticalSelect && !chart) {
          inspector.hidden = true;
          return;
        }
        root.querySelectorAll<HTMLElement | SVGElement>('[data-selection-key]').forEach(item => {
          const active = item.getAttribute('data-selection-key') === `${selection.visualizationId}::${selection.elementId}`;
          item.setAttribute('aria-pressed', String(active));
        });
        inspector.replaceChildren();
        const heading = element('strong', '', selection.label ?? 'العنصر المحدد');
        inspector.append(heading);
        const facts = element('dl', 'ai-gu-selection-facts');
        const rows = [
          ['السلسلة', selection.chart?.series], ['الفئة', selection.chart?.category],
          ['القيمة', selection.chart?.value], ['الوحدة', selection.chart?.unit],
          ['المصدر', selection.chart?.source], ['المورد', selection.resourceId],
          ['معرّف الاستجابة', selection.dataRevision],
          ...(selection.details ?? []).map(detail => [detail.label, detail.value]),
        ];
        for (const [label, value] of rows) {
          if (value === null || value === undefined || value === '') continue;
          const term = element('dt', '', String(label));
          const detail = element('dd', '', String(value));
          facts.append(term, detail);
        }
        inspector.append(facts);
        if (selection.evidenceRefs?.length) {
          const references = element('ul', 'ai-rich-evidence');
          for (const reference of selection.evidenceRefs) references.append(element('li', '', reference));
          inspector.append(references);
        }
        if (!selection.resourceId && (selection.kind === 'chart-bar' || selection.kind === 'chart-point')) {
          inspector.append(element('p', '', 'لا توجد علاقة مورد محددة لهذه النقطة في بيانات الاستجابة.'));
        }
        if (!externalSelection && chart) {
          const clear = element('button', 'ai-rich-chart-toggle', 'امسح اختيار المخطط');
          clear.type = 'button';
          clear.addEventListener('click', () => {
            const selected = root.querySelector<HTMLElement | SVGElement>('[data-selection-key][aria-pressed="true"]');
            selected?.setAttribute('aria-pressed', 'false');
            const plot = selected?.closest<HTMLElement>('.ai-rich-chart');
            inspector.hidden = true;
            inspector.replaceChildren();
            const target = selected && !selected.closest('[hidden]') ? selected
              : plot?.querySelector<HTMLElement>('summary');
            target?.focus({ preventScroll: true });
          });
          inspector.append(clear);
        }
        inspector.hidden = false;
      },
    };
  }
  const layout = typeof ui.presentation.layout === 'string' ? ui.presentation.layout : 'single_column';
  const intent = typeof ui.presentation.intent === 'string' ? ui.presentation.intent : 'analyze';
  const root = element('div', 'ai-gu-root');
  const inspector = element('aside', 'ai-gu-selection-inspector');
  inspector.hidden = true;
  inspector.setAttribute('aria-live', 'polite');
  root.append(inspector);
  root.dataset.layout = layout;
  root.dataset.intent = intent;
  root.dataset.status = ui.status;
  root.dataset.capability = ui.capability_id;

  const header = element('header', 'ai-gu-header');
  const titleRow = element('div', 'ai-gu-title-row');
  titleRow.append(heading(ui.rich_output.title, 'ai-gu-title', 'h3'));
  const badges = element('div', 'ai-gu-badges');
  const productLabel = ui.product ? PRODUCT_LABELS[ui.product] : undefined;
  if (productLabel) badges.append(element('span', 'ai-gu-chip ai-gu-product', productLabel));
  badges.append(
    element('span', 'ai-gu-chip', INTENT_LABELS[intent] ?? intent),
    element('span', 'ai-gu-chip', LAYOUT_LABELS[layout] ?? layout),
    element('span', `ai-gu-chip ai-gu-status is-${ui.status.toLowerCase()}`, STATUS_LABELS[ui.status] ?? ui.status),
  );
  titleRow.append(badges);
  header.append(titleRow);
  const meta = element('p', 'ai-gu-meta');
  meta.dir = 'ltr';
  meta.textContent = `${ui.capability_id}${ui.operation_id ? ` · ${ui.operation_id}` : ''}`;
  header.append(meta);
  root.append(header);

  const blockIndexes = new Map<RichBlock, number>();
  const blocks = ui.rich_output.blocks.filter((block, index) => {
    if (!block || typeof block.type !== 'string') return false;
    blockIndexes.set(block, index);
    return true;
  });
  const omittedBlocks = blocks.length !== ui.rich_output.blocks.length;
  const ctxFor = (block: RichBlock) => interactiveBlockContext(options, block, blockIndexes.get(block) ?? 0, ui);
  const summaryBlocks = blocks.filter(block => block.type === 'summary');
  const limitationBlocks = blocks.filter(block => block.type === 'limitations');
  const rest = blocks.filter(block => block.type !== 'summary' && block.type !== 'limitations');

  for (const block of summaryBlocks) root.append(renderBlock(block));

  const body = element('div', 'ai-gu-body');
  body.dataset.layout = layout;
  if (!rest.length) {
    if (ui.status === 'EMPTY' || ui.status === 'RESTRICTED') {
      body.append(element('p', 'ai-gu-state', ui.status === 'RESTRICTED'
        ? 'عرض مقيّد: لم تُعرض قيم غير متحققة.'
        : 'لا توجد بيانات مصنفة لعرضها.'));
    }
  } else if (layout === 'summary_detail') {
    const detail = element('div', 'ai-gu-detail');
    for (const block of rest) detail.append(wrapBlock(block, '', ctxFor(block)));
    body.append(detail);
  } else if (layout === 'grid') {
    const grid = element('div', 'ai-gu-grid');
    for (const block of rest) grid.append(wrapBlock(block, 'ai-gu-cell', ctxFor(block)));
    body.append(grid);
  } else if (layout === 'comparison') {
    const compare = rest.filter(block => COMPARE_TYPES.has(block.type));
    const others = rest.filter(block => !COMPARE_TYPES.has(block.type));
    const compareWrap = element('div', 'ai-gu-compare');
    const compareGrid = element('div', 'ai-gu-compare-grid');
    for (const block of compare) compareGrid.append(wrapBlock(block, '', ctxFor(block)));
    compareWrap.append(compareGrid);
    for (const block of others) compareWrap.append(wrapBlock(block, 'ai-gu-compare-notes', ctxFor(block)));
    body.append(compareWrap);
  } else if (layout === 'timeline_detail') {
    const timeline = rest.filter(block => TIMELINE_TYPES.has(block.type));
    const detailBlocks = rest.filter(block => !TIMELINE_TYPES.has(block.type));
    const timelineWrap = element('div', 'ai-gu-timeline');
    for (const block of timeline) timelineWrap.append(wrapBlock(block, '', ctxFor(block)));
    const detail = element('aside', 'ai-gu-detail');
    detail.setAttribute('aria-label', 'تفاصيل الحدث');
    for (const block of detailBlocks) detail.append(wrapBlock(block, '', ctxFor(block)));
    body.append(timelineWrap, detail);
  } else if (layout === 'graph_inspector') {
    const graph = rest.filter(block => GRAPH_TYPES.has(block.type));
    const inspectorBlocks = rest.filter(block => !GRAPH_TYPES.has(block.type));
    const graphWrap = element('div', 'ai-gu-graph');
    for (const block of graph) graphWrap.append(wrapBlock(block, '', ctxFor(block)));
    const inspector = element('aside', 'ai-gu-inspector');
    inspector.setAttribute('aria-label', 'مفتش العقد');
    for (const block of inspectorBlocks) inspector.append(wrapBlock(block, '', ctxFor(block)));
    body.append(graphWrap, inspector);
  } else if (layout === 'report_sections') {
    for (const block of rest) {
      if (block.type === 'markdown_section') {
        const article = wrapBlock(block, 'ai-gu-report-section', ctxFor(block));
        article.setAttribute('role', 'article');
        body.append(article);
      } else {
        body.append(wrapBlock(block, 'ai-gu-report-support', ctxFor(block)));
      }
    }
  } else if (layout === 'workflow_steps') {
    const flow = rest.filter(block => FLOW_TYPES.has(block.type));
    const others = rest.filter(block => !FLOW_TYPES.has(block.type));
    const steps = element('div', 'ai-gu-steps');
    for (const block of flow) steps.append(wrapBlock(block, '', ctxFor(block)));
    for (const block of others) steps.append(wrapBlock(block, 'ai-gu-workflow-detail', ctxFor(block)));
    body.append(steps);
  } else if (layout === 'form') {
    const form = element('div', 'ai-gu-form');
    for (const block of rest) form.append(wrapBlock(block, '', ctxFor(block)));
    body.append(form);
  } else if (layout === 'metric_group') {
    const metrics = rest.filter(block => METRIC_TYPES.has(block.type));
    const others = rest.filter(block => !METRIC_TYPES.has(block.type));
    const metricWrap = element('div', 'ai-gu-metrics');
    for (const block of metrics) metricWrap.append(wrapBlock(block, '', ctxFor(block)));
    const detail = element('div', 'ai-gu-metric-detail');
    for (const block of others) detail.append(wrapBlock(block, '', ctxFor(block)));
    body.append(metricWrap, detail);
  } else {
    for (const block of rest) body.append(wrapBlock(block, '', ctxFor(block)));
  }
  if (body.childNodes.length) root.append(body);

  const limitationsList = Array.isArray(ui.limitations) ? ui.limitations : [];
  if (limitationBlocks.length || limitationsList.length) {
    const limitSection = element('section', 'ai-gu-limitations');
    limitSection.append(heading('الحدود', 'ai-gu-subtitle'));
    for (const block of limitationBlocks) limitSection.append(renderBlock(block));
    if (limitationsList.length) {
      const list = element('ul', 'ai-rich-limitations-list');
      for (const item of limitationsList) list.append(element('li', '', item));
      limitSection.append(list);
    }
    root.append(limitSection);
  }

  const suppliedBindings = Array.isArray(ui.data_bindings) ? ui.data_bindings : [];
  const bindings = suppliedBindings.filter(binding => binding && typeof binding.path === 'string');
  const omittedBindings = bindings.length !== suppliedBindings.length ||
    (ui.data_bindings != null && !Array.isArray(ui.data_bindings));
  if (bindings.length) {
    const details = element('details', 'ai-gu-bindings');
    details.dataset.viewKey = 'response-bindings';
    details.append(element('summary', '', `مصادر القيم الموثّقة (${bindings.length})`));
    const list = element('ul', 'ai-gu-bindings-list');
    for (const binding of bindings.slice(0, 32)) {
      const item = element('li', 'ai-gu-binding');
      item.dir = 'auto';
      const field = typeof binding.field === 'string' && binding.field ? binding.field : String(binding.path).split('.').pop();
      item.append(
        element('span', 'ai-gu-binding-field', field ?? ''),
        element('span', 'ai-gu-binding-value', `= ${String(binding.value).slice(0, 120)}`),
        element('code', 'ai-rich-ref ai-gu-binding-path', binding.path),
      );
      if (typeof binding.semantic === 'string' && binding.semantic) {
        item.append(element('code', 'ai-gu-binding-semantic', binding.semantic));
      }
      list.append(item);
    }
    details.append(list);
    root.append(details);
  }

  if (omittedBlocks || omittedBindings || root.querySelector('.ai-gu-invalid')) {
    root.dataset.presentationState = 'partial';
    const notice = element('p', 'ai-gu-invalid', 'عُرضت الأجزاء المتاحة. الإجراءات المحكومة متوقفة لهذه النتيجة.');
    notice.setAttribute('role', 'status');
    header.after(notice);
  } else {
    const actionsSection = renderGovernedActions(ui, options);
    if (actionsSection) root.append(actionsSection);
  }

  const previous = target.querySelector<HTMLElement>(':scope > .ai-gu-root');
  const responseId = ui.response_id;
  if (responseId) root.dataset.responseId = responseId;
  const sameResponse = Boolean(responseId && previous?.dataset.responseId === responseId);
  const restore = sameResponse ? captureResourceView(target, ['data-selection-key', 'href']) : null;
  target.replaceChildren(root);
  restore?.();
  if (options.reveal && !sameResponse) root.dataset.aigasReveal = '';
  target.classList.add('ai-rich');
}
