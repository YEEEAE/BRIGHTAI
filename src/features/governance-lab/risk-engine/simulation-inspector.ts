import type { Assessment, WorkspaceServices } from './types';
import { formatSimulationScore as score, formatSimulationReview as review, simulationRequiresReview as reviewRequired, type Scenario } from './simulation-model';

export function renderSimulationInspector(
  root: HTMLElement, inspector: HTMLElement, baseline: Assessment, scenario: Scenario,
  services: WorkspaceServices, isActive: () => boolean,
) {
  const { result, number, assumption: note } = scenario;
  const limits = 'المحاكاة الحتمية لا تنشئ حدثًا مستقلًا في السجل. الأدلة المعروضة مرتبطة بالتقييم المحفوظ.';
  const heading = document.createElement('h4');
  heading.textContent = `السيناريو ${number} · نتيجة حتمية`;
  const reference = document.createElement('bdi');
  reference.textContent = baseline.id;
  inspector.append(heading, 'التقييم المرجعي ', reference);

  const comparison = document.createElement('dl');
  for (const [label, value, risk] of [
    ['التقييم المحفوظ', score(baseline), baseline.risk_level],
    ['السيناريو المحدد', score(result.proposed), result.proposed.risk_level],
    ['فرق الدرجة', String(result.delta), ''],
  ]) {
    const pair = document.createElement('div');
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = value;
    if (risk) detail.dataset.risk = risk;
    pair.append(term, detail);
    comparison.append(pair);
  }
  inspector.append(comparison);

  const actions = document.createElement('div');
  actions.className = 'risk-sim-actions';
  const feedback = document.createElement('p');
  feedback.setAttribute('role', 'status');
  for (const [id, label] of [
    ['E-RE-02', 'توصيات الضوابط للتقييم'],
    ['E-RE-05', 'تخطيط معالجة التقييم'],
  ] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary';
    button.textContent = label;
    button.addEventListener('click', () => {
      if (!isActive()) return;
      const drawer = inspector.closest<HTMLDialogElement>('dialog');
      const error = services.openScenarioCapability(id, number);
      feedback.textContent = error ?? '';
      if (!error && drawer?.open) {
        drawer.close();
        requestAnimationFrame(() => document.querySelector<HTMLElement>(
          '#lab-capabilities input:not([type="hidden"]), #lab-capabilities select, #lab-capabilities textarea',
        )?.focus());
      }
    });
    actions.append(button);
  }
  inspector.append(actions, feedback);

  for (const [title, lines] of [
    ['المعاملات والافتراض', [
      `الاحتمالية ${baseline.likelihood} ← ${result.proposed.likelihood} · الأثر ${baseline.impact} ← ${result.proposed.impact}`,
      note || 'لم يُضف افتراض نصي.',
    ]],
    ['الضوابط وتقدير الفاعلية', [
      baseline.details?.controls || 'لم توثّق ضوابط في التقييم.',
      baseline.details?.effectiveness || 'مبرر تقدير الفاعلية غير متوفر.',
      'درجة السيناريو مبنية على الاحتمالية والأثر فقط.',
    ]],
    ['المراجعة البشرية', [
      root.querySelector('#risk-review-status')?.textContent || 'حالة المراجعة الفعلية غير متاحة.',
      `المراجعة الافتراضية ${review(reviewRequired(result.proposed))}`,
    ]],
    ['الأدلة وحدود الاستخدام', [limits, 'تُستخدم النتيجة لمقارنة الافتراضات قبل اتخاذ قرار المعالجة.']],
  ] as const) {
    const group = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = title;
    group.append(summary);
    for (const line of lines) {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      group.append(paragraph);
    }
    inspector.append(group);
  }
}
