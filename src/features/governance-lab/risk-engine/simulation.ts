import { cancelAigasReveal, revealAigasSurface } from '../../../scripts/aigas-motion';
import { evaluateRisk } from '../../../engines/governance/index.mjs';
import { renderComparisonTable, renderGenerativeUI } from '../../../scripts/ai-response-renderer';
import type { Assessment, RiskScore, WorkspaceServices } from './types';

import { renderSimulationInspector } from './simulation-inspector';
import {
  consistentScore, formatSimulationReview as review, formatSimulationScore as score,
  point, simulationRequiresReview as reviewRequired, type Scenario, type SimulationResult,
} from './simulation-model';

export function mountSimulation(root: HTMLElement, services: WorkspaceServices, updateMatrix: () => void) {
  const get = <T extends HTMLElement = HTMLElement>(key: string) => root.querySelector<T>(`[data-sim-${key}]`)!;
  const toggle = get<HTMLButtonElement>('toggle');
  const body = root.querySelector<HTMLElement>('#risk-sim-body')!;
  const form = get<HTMLFormElement>('form');
  const likelihood = form.elements.namedItem('likelihood') as HTMLSelectElement;
  const impact = form.elements.namedItem('impact') as HTMLSelectElement;
  const assumption = form.elements.namedItem('assumption') as HTMLTextAreaElement;
  const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!;
  const select = get<HTMLSelectElement>('select');
  let baseline: Assessment | undefined;
  let revision = '';
  let pending: { revision: string; source: Assessment; proposed: ReturnType<typeof axes>; note: string } | undefined;
  let restricted = false;
  let sequence = 0;
  let scenarios: Scenario[] = [];
  let selected: Scenario | undefined;
  let message = '';

  const axes = () => ({
    likelihood: Number(likelihood.value) as RiskScore['likelihood'],
    impact: Number(impact.value) as RiskScore['impact'],
  });

  function refreshDraft() {
    if (!baseline) return;
    const preview = evaluateRisk(axes()) as RiskScore;
    get('preview').textContent = `معاينة محلية · ${score(preview)} · المراجعة في السيناريو ${review(reviewRequired(preview))}`;
    const differs = selected && (point(selected.result.proposed) !== point(preview) || selected.assumption !== assumption.value.trim());
    const status = get('status');
    status.dataset.presentationState = pending ? 'loading' : restricted ? 'restricted' : differs ? 'stale' : 'ready';
    status.toggleAttribute('data-aigas-stale', Boolean(differs) && !pending);
    status.textContent = pending ? 'جارٍ انتظار نتيجة المحاكاة…'
      : [message, differs ? 'النتيجة المعروضة تخص معاملات أو افتراضًا مختلفًا عن المسودة الحالية.' : ''].filter(Boolean).join(' ');
    submit.disabled = Boolean(pending) || restricted;
    form.setAttribute('aria-busy', String(Boolean(pending)));
    updateMatrix();
  }

  function showResults() {
    const output = get('output');
    output.replaceChildren();
    get('comparison').replaceChildren();
    get('results').hidden = !selected || body.hidden;
    const inspector = root.querySelector<HTMLElement>('[data-sim-inspector]')!;
    inspector.replaceChildren();
    inspector.hidden = body.hidden;
    if (body.hidden || !baseline) return;
    if (!selected) {
      inspector.textContent = 'مسودة محاكاة · اختر المعاملات ثم شغّل السيناريو لعرض النتيجة هنا.';
      return;
    }

    const { result } = selected;
    renderSimulationInspector(root, inspector, baseline, selected, services,
      () => selected?.result === result && !body.hidden);

    const metrics = (risk: RiskScore) => [String(risk.likelihood), String(risk.impact), score(risk)];
    renderComparisonTable(get('comparison'), [
      'الحالة', 'الاحتمالية', 'الأثر', 'الدرجة والتصنيف', 'فرق الدرجة', 'المراجعة', 'الافتراض المحلي',
    ], [
      ['التقييم المحفوظ', ...metrics(baseline), '—', review(baseline.risk_level === 'HIGH' || baseline.details?.residual?.risk_level === 'HIGH'), '—'],
      ...scenarios.map(item => {
        const { proposed, delta } = item.result;
        return [`السيناريو ${item.number}`, ...metrics(proposed),
          delta > 0 ? `+${delta}` : String(delta), review(reviewRequired(proposed)), item.assumption || '—'];
      }),
    ], scenarios.indexOf(selected) + 1);

    if (result.generative_ui) {
      renderGenerativeUI(output, result.generative_ui, {
        executeAction: action => action.action_id === 'risk-engine.assess' && selected?.result === result && !body.hidden
          ? services.executeCapabilityAction(action)
          : Promise.resolve({ ok: false, message: 'لم يعد الإجراء متاحًا لهذا السيناريو.' }),
        inspectChartSelection: true,
        onAnalyticalSelect(selection) {
          if (selection.cell) setPoint(selection.cell.likelihood, selection.cell.impact);
        },
      });
    }
  }

  function setPoint(nextLikelihood: number, nextImpact: number) {
    likelihood.value = String(nextLikelihood);
    impact.value = String(nextImpact);
    refreshDraft();
  }

  function setMode(open: boolean) {
    if (!open) {
      cancelAigasReveal(body);
      cancelAigasReveal(get('results'));
    }
    body.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'العودة إلى مصفوفة التقييمات' : 'استكشاف سيناريو';
    showResults();
    refreshDraft();
  }

  toggle.addEventListener('click', () => {
    if (!baseline) return;
    setMode(Boolean(body.hidden));
    if (!body.hidden) {
      likelihood.focus();
      revealAigasSurface(body);
    }
  });
  form.addEventListener('input', refreshDraft);
  get('reset').addEventListener('click', () => {
    if (!baseline) return;
    assumption.value = '';
    setPoint(baseline.likelihood, baseline.impact);
  });
  select.addEventListener('change', () => {
    selected = scenarios.find(item => String(item.number) === select.value);
    showResults();
    refreshDraft();
    revealAigasSurface(get('results'));
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!baseline || pending || restricted || body.hidden) return;
    const source = baseline;
    const proposed = axes();
    const note = assumption.value.trim();
    const request = { revision, source, proposed, note };
    pending = request;
    message = '';
    refreshDraft();
    try {
      const result = await services.post<SimulationResult>('capabilities', {
        capability_id: 'E-RE-03', resource_id: source.id,
        proposed_likelihood: proposed.likelihood, proposed_impact: proposed.impact,
      });
      if (pending !== request || revision !== request.revision) return;
      if (result.capability_id !== 'E-RE-03' || result.mode !== 'DETERMINISTIC' || result.model_used !== false
        || result.deterministic?.assessment_id !== source.id
        || result.deterministic.method_version !== source.method_version
        || result.deterministic.stored_score !== source.score || result.deterministic.stored_risk_level !== source.risk_level
        || result.deterministic.assessment_mutated !== false || result.control_effectiveness_applied !== false
        || point(result.baseline) !== point(source) || result.baseline.score !== source.score
        || result.baseline.risk_level !== source.risk_level
        || result.proposed?.likelihood !== proposed.likelihood || result.proposed?.impact !== proposed.impact
        || !consistentScore(result.baseline) || !consistentScore(result.proposed)
        || result.delta !== result.proposed.score - result.baseline.score) {
        message = 'تعذر مطابقة النتيجة مع نسخة التقييم ومعاملات الطلب. حدّث مساحة العمل قبل المحاولة.';
        return;
      }
      selected = { number: ++sequence, assumption: note, result };
      scenarios = [...scenarios, selected].slice(-6);
      select.replaceChildren(...scenarios.map(item => new Option(`السيناريو ${item.number}`, String(item.number))));
      select.value = String(selected.number);
      message = 'اكتملت المحاكاة الحتمية.';
      showResults();
      revealAigasSurface(get('results'));
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 401) {
        (services as WorkspaceServices & { expireSession?: () => void }).expireSession?.();
        return;
      }
      if (pending !== request || revision !== request.revision) return;
      restricted = status === 403 || status === 404;
      if (restricted) {
        selected = undefined;
        scenarios = [];
        select.replaceChildren();
        showResults();
      }
      message = restricted ? 'لم يعد التقييم أو تنفيذ المحاكاة متاحًا. حدّث مساحة العمل.'
        : status === 429 ? 'بلغت حد الطلبات. انتظر قبل المحاولة.'
        : 'تعذر تأكيد نتيجة المحاكاة. يمكنك تشغيلها مجددًا بإجراء صريح.';
    } finally {
      if (pending === request) {
        pending = undefined;
        refreshDraft();
      }
    }
  });

  return {
    update(record?: Assessment) {
      const next = record ? JSON.stringify([record.id, record.asset_id, record.asset_version,
        record.method_version, record.created_at, record.likelihood, record.impact, record.score, record.risk_level, record.details]) : '';
      baseline = record;
      if (revision === next) {
        showResults();
        return;
      }
      pending = undefined;
      const reopened = !body.hidden && Boolean(record);
      revision = next;
      selected = undefined;
      scenarios = [];
      select.replaceChildren();
      assumption.value = '';
      restricted = false;
      message = reopened ? 'تغيّر التقييم المرجعي. شغّل المحاكاة للحصول على نتيجة لهذا التقييم.' : 'لم يُشغّل السيناريو بعد.';
      toggle.disabled = !record;
      const context = get('context');
      context.replaceChildren();
      if (record) {
        for (const [label, value] of [
          ['التقييم', record.id], ['الأصل', record.asset_id], ['النسخة', String(record.asset_version)],
          ['المنهجية', record.method_version],
          ['التاريخ', new Date(record.created_at).toLocaleDateString('ar-SA', { calendar: 'gregory' })],
          ['الكامن', score(record)], ['المتبقي', record.details?.residual ? score(record.details.residual) : 'غير مقيّم'],
        ]) {
          const tag = document.createElement('bdi');
          tag.textContent = value;
          context.append(`${label} `, tag, ' ');
        }
        likelihood.value = String(record.likelihood);
        impact.value = String(record.impact);
      } else {
        context.textContent = 'اختر تقييمًا محفوظًا ظاهرًا في السجل لبدء المحاكاة.';
        if (body.contains(document.activeElement)) root.querySelector<HTMLElement>('[data-risk-register-status]')?.focus();
      }
      setMode(reopened);
    },
    pickCell(l: number, i: number) {
      if (body.hidden || !baseline) return false;
      setPoint(l, i);
      return true;
    },
    markers(key: string) {
      if (body.hidden || !baseline) return [];
      return [
        key === point(axes()) ? 'المسودة' : '',
        key === point(selected?.result.proposed) ? `السيناريو ${selected?.number}` : '',
      ].filter(Boolean);
    },
    isOpen: () => !body.hidden,
  };
}
