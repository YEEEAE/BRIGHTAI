// R12.8.2-G-D02 — kernel visualization builders.
// DOM is built with createElement/textContent only; server data never becomes
// HTML. The workflow figure renders only the transitions the server returned.

import {
  stateText, productText, formatDate, type WorkflowDetail, type WorkflowStep,
} from './model';
import { revealAigasSurface } from '../../../scripts/aigas-motion';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgNode<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string> = {}) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function el<K extends keyof HTMLElementTagNameMap>(name: K, className?: string, text?: string) {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export type FlowSelectionHandler = (index: number) => void;

export function renderWorkflowFlow(
  figure: HTMLElement,
  detail: WorkflowDetail | null,
  selectedStep: number | null,
  onSelect: FlowSelectionHandler,
) {
  const svgHost = figure.querySelector<HTMLElement>('[data-workflow-flow]');
  const stagesHost = figure.querySelector<HTMLElement>('[data-workflow-stages]');
  const stateNode = figure.querySelector<HTMLElement>('[data-workflow-visual-state]');
  if (!svgHost || !stagesHost) return;

  const steps = (detail?.workflow.steps ?? []).filter((step): step is WorkflowStep => Boolean(step));
  const currentState = detail?.workflow.state ?? null;
  svgHost.replaceChildren();
  stagesHost.replaceChildren();
  onSelectSafeReset(figure);

  if (!detail) {
    figure.dataset.state = 'idle';
    if (stateNode) stateNode.textContent = 'اختر مسار عمل لعرض انتقالاته المسجلة.';
    return;
  }

  if (!steps.length) {
    figure.dataset.state = 'empty';
    if (stateNode) stateNode.textContent = 'لا توجد انتقالات مسجلة بعد. الحالة الحالية معروضة من الخادم فقط.';
    const item = el('li', 'kops-stage-item');
    const chip = el('span', 'kops-stage kops-stage--static');
    chip.append(el('span', 'kops-stage__title', stateText(currentState)));
    chip.append(el('span', 'kops-stage__meta', 'الحالة الحالية · لا انتقالات مسجلة'));
    item.append(chip);
    stagesHost.append(item);
    return;
  }

  figure.dataset.state = 'ready';
  if (stateNode) stateNode.textContent = `${steps.length} انتقالًا مسجّلًا في سجل مسار العمل.`;

  const totalWidth = Math.max(560, steps.length * 152 + 64);
  const height = 148;
  const svg = svgNode('svg', {
    viewBox: `0 0 ${totalWidth} ${height}`,
    width: String(totalWidth),
    height: String(height),
    class: 'kops-flow__svg',
    role: 'img',
    'aria-label': `مخطط انتقالات مسار العمل: ${steps.length} انتقالًا ينتهي بالحالة ${stateText(currentState)}.`,
    preserveAspectRatio: 'xMinYMin meet',
  });
  svg.append(svgNode('title', {}));
  const title = svg.querySelector('title');
  if (title) title.textContent = 'مخطط انتقالات مسار العمل';
  const desc = svgNode('desc');
  desc.textContent = steps
    .map((step, index) => `انتقال ${index + 1}: من ${stateText(step.from)} إلى ${stateText(step.state)} عبر ${productText(step.product)}.`)
    .join(' ');
  svg.append(desc);

  const nodeW = 126;
  const nodeH = 68;
  const gap = 26;
  const y = 40;
  const xFor = (index: number) => totalWidth - 16 - nodeW - index * (nodeW + gap);

  // RTL flow: the first transition sits at the inline-start (right) side.
  steps.forEach((step, index) => {
    const x = xFor(index);
    const selected = selectedStep === index;
    const isCurrent = index === steps.length - 1;
    svg.append(svgNode('rect', {
      x: String(x), y: String(y), width: String(nodeW), height: String(nodeH), rx: '6',
      fill: isCurrent ? 'var(--aigas-primary-container)' : 'var(--aigas-surface)',
      stroke: selected ? 'var(--aigas-primary)' : isCurrent ? 'var(--aigas-primary-line)' : 'var(--aigas-line-strong)',
      'stroke-width': selected ? '2.4' : '1.2',
    }));
    const stateLine = svgNode('text', {
      x: String(x + nodeW / 2), y: String(y + 26), 'text-anchor': 'middle',
      class: 'kops-flow__state',
    });
    stateLine.textContent = stateText(step.state).slice(0, 18);
    svg.append(stateLine);
    const metaLine = svgNode('text', {
      x: String(x + nodeW / 2), y: String(y + 45), 'text-anchor': 'middle',
      class: 'kops-flow__meta',
    });
    metaLine.textContent = `${productText(step.product)} · ${String(step.step ?? '')}`.slice(0, 26);
    svg.append(metaLine);
    const numberLine = svgNode('text', {
      x: String(x + nodeW / 2), y: String(y + 61), 'text-anchor': 'middle',
      class: 'kops-flow__index',
    });
    numberLine.textContent = `انتقال ${index + 1}`;
    svg.append(numberLine);

    if (index < steps.length - 1) {
      const arrowX1 = x - 4;
      const arrowX2 = x - gap + 4;
      const midY = y + nodeH / 2;
      svg.append(svgNode('line', {
        x1: String(arrowX1), y1: String(midY), x2: String(arrowX2), y2: String(midY),
        class: 'kops-flow__edge', 'aria-hidden': 'true',
      }));
      const tip = svgNode('path', {
        d: `M ${arrowX2} ${midY} l 7 -5 l 0 10 z`, class: 'kops-flow__tip', 'aria-hidden': 'true',
      });
      svg.append(tip);
    }
  });
  svgHost.append(svg);

  steps.forEach((step, index) => {
    const item = el('li', 'kops-stage-item');
    const button = el('button', 'kops-stage');
    button.type = 'button';
    button.dataset.flowStep = String(index);
    button.setAttribute('aria-pressed', selectedStep === index ? 'true' : 'false');
    const indexNode = el('span', 'kops-stage__index', String(index + 1).padStart(2, '0'));
    const titleNode = el('span', 'kops-stage__title',
      step.from ? `من ${stateText(step.from)} إلى ${stateText(step.state)}` : stateText(step.state));
    const productBits = [productText(step.product), step.step ? String(step.step) : null].filter(Boolean).join(' · ');
    const metaNode = el('span', 'kops-stage__meta', productBits || '—');
    const timeNode = el('span', 'kops-stage__time', formatDate(step.created_at));
    button.append(indexNode, titleNode, metaNode, timeNode);
    if (step.reason_code) button.append(el('span', 'kops-stage__reason', `السبب: ${stateText(step.reason_code)}`));
    if (selectedStep === index) button.dataset.selected = 'true';
    button.addEventListener('click', () => onSelect(index));
    item.append(button);
    stagesHost.append(item);
  });
}

function onSelectSafeReset(figure: HTMLElement) {
  figure.dataset.selectedStep = '';
}

export type DistributionRow = { key: string; label: string; count: number };

export function renderDistribution(
  host: HTMLElement | null,
  rows: DistributionRow[] | null,
  options: { emptyText: string; restrictedText?: string; errorText?: string },
) {
  if (!host) return;
  const stateNode = host.querySelector<HTMLElement>('[data-viz-state]');
  const list = host.querySelector<HTMLElement>('[data-viz-list]');
  if (!list) return;
  const firstContent = host.dataset.state === 'loading';
  list.replaceChildren();

  if (rows === null) {
    host.dataset.state = 'loading';
    if (stateNode) stateNode.textContent = 'جارٍ تحميل المؤشر…';
    return;
  }
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (!total) {
    host.dataset.state = 'empty';
    if (stateNode) stateNode.textContent = options.emptyText;
    return;
  }
  host.dataset.state = 'ready';
  if (stateNode) stateNode.textContent = `الإجمالي ${total}.`;
  const max = Math.max(...rows.map(row => row.count), 1);
  for (const row of rows) {
    const item = el('li', 'kops-bar');
    item.dataset.key = row.key;
    item.append(el('span', 'kops-bar__label', row.label));
    const track = el('span', 'kops-bar__track');
    track.setAttribute('aria-hidden', 'true');
    const fill = el('span', 'kops-bar__fill');
    fill.style.setProperty('inline-size', `${Math.max(6, Math.round((row.count / max) * 100))}%`);
    track.append(fill);
    item.append(track);
    item.append(el('span', 'kops-bar__value', String(row.count)));
    list.append(item);
  }
  if (firstContent) revealAigasSurface(list);
}

export function renderEmptyState(host: HTMLElement | null, text: string, state = 'empty') {
  if (!host) return;
  host.dataset.state = state;
  host.textContent = text;
}
