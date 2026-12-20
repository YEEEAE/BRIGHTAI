// R12.8.2-G-D03 — governed AI capability panel rendering.
// Uses the shared generative-UI renderer; falls back to server fields only.
// Model output is advisory; deterministic re-checks come from the server.
import { renderGenerativeUI, renderRichResponse } from '../../../../scripts/ai-response-renderer';
import { badge, clear, node } from '../dom';
import {
  CAPABILITY_ACTIONS, SIMULATION_SCENARIO_LABELS, effectText, shortHash, simulationChangeLabels,
} from '../model';
import type { Advisory, CapabilityInfo, CapabilityResult } from '../types';

const SKIP_FIELDS = new Set([
  'capability_id', 'mode', 'operation', 'model_used', 'inference_id', 'model', 'evidence_hash',
  'workflow_id', 'intelligence', 'generative_ui', 'deterministic', 'proposed_actions', 'contract',
]);

export type CapabilityControlState = {
  hasEvent: boolean;
  writable: boolean;
  capabilityBusy: string | null;
  advisoryBusy: boolean;
  capabilities: CapabilityInfo[];
};

export function syncCapabilityControls(root: HTMLElement, status: CapabilityControlState): void {
  const anyBusy = status.advisoryBusy || status.capabilityBusy !== null;
  const baseEnabled = status.hasEvent && status.writable && !anyBusy;
  const advisory = root.querySelector<HTMLButtonElement>('#requestAdvisory');
  if (advisory) {
    advisory.disabled = !baseEnabled;
    advisory.textContent = status.advisoryBusy ? 'جارٍ طلب الشرح…' : 'اشرح القرار الأمني';
    advisory.setAttribute('aria-busy', String(status.advisoryBusy));
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-fwi-capability]')) {
    const id = button.dataset.fwiCapability ?? '';
    if (!button.dataset.label) button.dataset.label = CAPABILITY_ACTIONS[id]?.action ?? button.textContent ?? id;
    const busy = status.capabilityBusy === id;
    button.disabled = !baseEnabled;
    button.setAttribute('aria-busy', String(busy));
    button.textContent = busy ? 'جارٍ التحليل…' : button.dataset.label;
  }
  const limits = root.querySelector<HTMLElement>('[data-fwi-ai-limits]');
  if (limits) {
    const known = status.capabilities.map(item => `${item.id} ${item.mode}`).join(' · ');
    limits.textContent = status.capabilities.length
      ? `القدرات المسجلة في الخادم: ${known}. النموذج يُحدَّد من إعداد الخادم ولا يُختار من الواجهة، ولا يوجد بديل صامت.`
      : 'يُحدَّد النموذج من إعداد الخادم ولا يُختار من الواجهة.';
  }
}

function appendValue(target: HTMLElement, value: unknown): void {
  if (Array.isArray(value)) {
    const list = node('ul', 'fwi-ai-list');
    for (const item of value.slice(0, 12)) {
      list.append(node('li', '', typeof item === 'string' ? item : JSON.stringify(item)));
    }
    target.append(list);
    return;
  }
  if (value && typeof value === 'object') {
    const dl = node('dl', 'fwi-facts fwi-facts--compact');
    for (const [key, nested] of Object.entries(value as Record<string, unknown>).slice(0, 12)) {
      if (nested === null || nested === undefined || typeof nested === 'object') continue;
      const row = node('div');
      row.append(node('dt', '', key), node('dd', '', String(nested)));
      dl.append(row);
    }
    target.append(dl);
    return;
  }
  target.append(node('p', '', String(value)));
}

function renderFallback(target: HTMLElement, result: Record<string, unknown>): void {
  let wrote = false;
  for (const [key, value] of Object.entries(result)) {
    if (SKIP_FIELDS.has(key) || value === null || value === undefined) continue;
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean' && typeof value !== 'object') continue;
    const block = node('div', 'fwi-ai-field');
    block.append(node('h5', 'fwi-ai-field__label', key));
    appendValue(block, value);
    target.append(block);
    wrote = true;
  }
  if (!wrote) target.append(node('p', 'fwi-empty-note', 'استُلمت استجابة دون حقول عرض قابلة للقراءة.'));
}

function renderBody(body: HTMLElement, result: CapabilityResult | Advisory): void {
  const generic = result as CapabilityResult;
  if (generic.generative_ui) {
    renderGenerativeUI(body, generic.generative_ui, {
      richFallback: result.intelligence?.rich_output,
      reveal: true,
      executeAction: async () => ({
        ok: false,
        message: 'الإجراءات المقترحة استشارية؛ نفّذها من المنتج المختص ضمن صلاحياتك.',
      }),
    });
  } else if (result.intelligence?.rich_output) {
    renderRichResponse(body, result.intelligence.rich_output, { reveal: true });
  } else if ('explanation' in result && typeof result.explanation === 'string') {
    const advisory = result as Advisory;
    body.append(node('p', '', advisory.explanation));
    if (advisory.recommendation) body.append(node('p', '', advisory.recommendation));
  } else {
    renderFallback(body, result);
  }
}

function evidenceLink(hash: string, openEvidence: (hash: string) => void): HTMLAnchorElement {
  const link = node('a', 'fwi-mono fwi-evidence-link', 'عرض دليل التحليل في سجل الأدلة');
  link.href = '#ledger';
  link.addEventListener('click', event => {
    event.preventDefault();
    openEvidence(hash);
  });
  return link;
}

function renderMeta(target: HTMLElement, result: CapabilityResult | Advisory, capabilityId: string, badgeLabel: string): HTMLElement {
  const head = node('div', 'fwi-ai-result__head');
  const title = node('strong', '', CAPABILITY_ACTIONS[capabilityId]?.action ?? capabilityId);
  head.append(title, badge(badgeLabel, 'accent'));
  target.append(head);

  const mode = 'mode' in result ? result.mode : undefined;
  const provider = result.intelligence?.inference?.provider ?? (mode === 'DETERMINISTIC' ? 'deterministic' : 'groq');
  const bits = [
    capabilityId,
    result.model ?? null,
    result.inference_id ? `استدلال ${shortHash(String(result.inference_id), 8)}` : null,
    `المزوّد ${provider}`,
  ].filter(Boolean);
  const meta = node('p', 'fwi-mono fwi-ai-result__meta', bits.join(' · '));
  meta.dir = 'ltr';
  target.append(meta);

  const body = node('div', 'fwi-ai-result__body');
  target.append(body);
  return body;
}

export function renderAdvisoryOutput(target: HTMLElement, result: Advisory, openEvidence: (hash: string) => void): void {
  clear(target);
  target.dataset.state = 'complete';
  const body = renderMeta(target, result, 'E-FW-01', 'استشاري فقط — لا يغيّر القرار');
  renderBody(body, result);
  if (result.evidence_hash) {
    const links = node('div', 'fwi-ai-result__links');
    links.append(evidenceLink(result.evidence_hash, openEvidence));
    target.append(links);
  }
}

export function renderCapabilityOutput(
  target: HTMLElement,
  capabilityId: string,
  result: CapabilityResult,
  openEvidence: (hash: string) => void,
): void {
  clear(target);
  target.dataset.state = 'complete';
  const deterministic = result.mode === 'DETERMINISTIC' || result.model_used === false;
  const badgeLabel = deterministic ? 'حتمي — دون نموذج' : 'استشاري فقط — لا يغيّر القرار';
  const body = renderMeta(target, result, capabilityId, badgeLabel);
  renderBody(body, result);

  // E-FW-03: the server re-runs the deterministic firewall on the proposal.
  if (capabilityId === 'E-FW-03') {
    const det = (result.deterministic ?? {}) as Record<string, unknown>;
    const recheck = det.recheck && typeof det.recheck === 'object' ? det.recheck as Record<string, unknown> : null;
    const blocked = det.rewrite_blocked === true;
    const strip = node('div', 'fwi-recheck-strip');
    strip.append(node('span', 'fwi-subhead', 'إعادة الفحص الحتمي للصياغة المقترحة'));
    if (recheck && typeof recheck.action === 'string') {
      strip.append(badge(`النتيجة: ${recheck.action}`, blocked ? 'danger' : 'success'));
      if (typeof recheck.rule_id === 'string' && recheck.rule_id) {
        const code = node('code', 'fwi-mono', recheck.rule_id);
        code.dir = 'ltr';
        strip.append(code);
      }
    }
    if (blocked) strip.append(node('p', 'fwi-hint', 'رُفضت الصياغة من محرك الجدار الحتمي؛ لا تُستخدم قبل إعادة صياغتها.'));
    strip.append(node('p', 'fwi-hint', 'الصياغة لم تُرسل تلقائيًا إلى أي خدمة أخرى. أي فحص لاحق يحتاج إرسالًا صريحًا منك.'));
    target.append(strip);
  }

  // E-FW-02: a validated draft can be pre-filled into the deterministic
  // simulation form; nothing is published or activated from here.
  if (capabilityId === 'E-FW-02') {
    const name = typeof result.policy_name === 'string' ? result.policy_name : null;
    const effect = typeof result.effect === 'string' ? result.effect : null;
    if (name && effect) {
      const footer = node('div', 'fwi-ai-result__links');
      const button = node('button', 'aigas-btn', 'حاكِ أثر هذه المسودة (حتمي)');
      button.type = 'button';
      button.dataset.variant = 'secondary';
      button.dataset.size = 'sm';
      button.dataset.fwiSimPrefill = JSON.stringify({ name, effect });
      footer.append(button, node('p', 'fwi-hint', 'تعمر المحاكاة اسم المسودة وأثرها فقط؛ اختر عبارات المطابقة يدويًا.'));
      target.append(footer);
    }
  }

  if (result.evidence_hash) {
    const links = node('div', 'fwi-ai-result__links');
    links.append(evidenceLink(String(result.evidence_hash), openEvidence));
    target.append(links);
  }
}

export type SimulationChange = {
  scenario_id: string;
  before_action?: string;
  before_rule?: string | null;
  after_action?: string;
  after_rule?: string | null;
  change?: string;
};

export function renderSimulationOutput(
  target: HTMLElement,
  result: CapabilityResult,
  openEvidence: (hash: string) => void,
): void {
  clear(target);
  target.dataset.state = 'complete';

  const head = node('div', 'fwi-ai-result__head');
  head.append(node('strong', '', 'نتيجة المحاكاة الحتمية'), badge('حتمي — لم يُطبَّق أي تغيير', 'success'));
  target.append(head);

  const counts = [
    ['السيناريوهات المقارنة', result.compared],
    ['سماح جديد', result.newly_allowed],
    ['حجب جديد', result.newly_blocked],
    ['تصعيد', result.escalation_changes],
  ] as const;
  const metrics = node('dl', 'fwi-metrics');
  for (const [label, value] of counts) {
    const item = node('div', 'fwi-metric');
    item.append(node('dt', '', label), node('dd', 'fwi-mono', typeof value === 'number' ? String(value) : '—'));
    metrics.append(item);
  }
  target.append(metrics);

  if (result.generative_ui) {
    const gui = node('div', 'fwi-ai-result__body');
    renderGenerativeUI(gui, result.generative_ui, {
      reveal: true,
      executeAction: async () => ({ ok: false, message: 'المحاكاة استشارية حتمية ولا تنفّذ إجراء.' }),
    });
    target.append(gui);
  }

  const changes = Array.isArray(result.changes) ? result.changes as SimulationChange[] : [];
  if (changes.length) {
    const wrap = node('div', 'fwi-table-wrap');
    const table = node('table', 'aigas-table fwi-sim-table');
    const caption = node('caption', '', 'مقارنة السياسة النشطة بالمسودة على السيناريوهات الاصطناعية');
    const thead = node('thead');
    const headRow = node('tr');
    for (const label of ['السيناريو', 'القرار الحالي', 'القرار المحاكى', 'التغيير']) {
      const th = node('th', '', label);
      th.scope = 'col';
      headRow.append(th);
    }
    thead.append(headRow);
    const tbody = node('tbody');
    for (const change of changes) {
      const row = node('tr');
      const label = SIMULATION_SCENARIO_LABELS[change.scenario_id] ?? change.scenario_id;
      const scenarioCell = node('th', 'fwi-mono');
      scenarioCell.scope = 'row';
      scenarioCell.dir = 'ltr';
      scenarioCell.textContent = label;
      const before = node('td', 'fwi-mono', change.before_action ?? '—');
      before.dir = 'ltr';
      const after = node('td', 'fwi-mono', change.after_action ?? '—');
      after.dir = 'ltr';
      const changed = simulationChangeLabels[String(change.change ?? '')] ?? { label: String(change.change ?? '—'), tone: 'info' as const };
      const changeCell = node('td');
      changeCell.append(badge(changed.label, changed.tone));
      row.append(scenarioCell, before, after, changeCell);
      tbody.append(row);
    }
    table.append(caption, thead, tbody);
    wrap.append(table);
    target.append(wrap);
  }

  const conflicts = Array.isArray(result.conflicts) ? result.conflicts.map(String) : [];
  if (conflicts.length) {
    const list = node('ul', 'fwi-conflicts');
    for (const code of conflicts) {
      const value = code === 'DRAFT_BLOCKS_BENIGN_SCENARIO' ? 'المسودة تحجب سيناريو الطلب الطبيعي (DRAFT_BLOCKS_BENIGN_SCENARIO).' : code;
      list.append(node('li', '', value));
    }
    target.append(list);
  }

  if (typeof result.advisory_note === 'string' && result.advisory_note) {
    target.append(node('p', 'fwi-hint', result.advisory_note));
  }
  if (result.evidence_hash) {
    const links = node('div', 'fwi-ai-result__links');
    links.append(evidenceLink(String(result.evidence_hash), openEvidence));
    target.append(links);
  }
}

export function effectLabel(value: string): string {
  return effectText[value] ?? value;
}
