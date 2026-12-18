import { riskLabels, scenarios } from './types';
import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import type { Advisory, Assessment, Asset, RiskScore, WorkspaceServices } from './types';

const scoreText = (score: RiskScore) => `${riskLabels[score.risk_level]} · ${score.score}/9`;
const axesText = (score: RiskScore) => `الاحتمالية ${score.likelihood} · الأثر ${score.impact}`;

export function mountRisk(root: HTMLElement, services: WorkspaceServices) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const write = (id: string, value: string) => { get(id).textContent = value; };
  const form = root.querySelector<HTMLFormElement>('[data-assess-form]')!;
  const asset = get<HTMLSelectElement>('assess-asset');
  const description = get<HTMLTextAreaElement>('use-case-input');
  const likelihood = get<HTMLSelectElement>('assess-likelihood');
  const impact = get<HTMLSelectElement>('assess-impact');
  const error = get('risk-error');
  const advisory = get<HTMLButtonElement>('risk-advisory');
  const cells = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-risk-choice]'));
  const chips = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-preset]'));
  const history = root.querySelector<HTMLOListElement>('[data-assessment-history]')!;
  let assets: Asset[] = [];
  let assessments: Assessment[] = [];
  let current: Assessment | undefined;
  let writable = false;
  let saving = false;
  let asking = false;

  function showError(message = '') {
    error.textContent = message;
    error.hidden = !message;
  }

  function syncControls() {
    for (const control of Array.from(form.elements)) {
      if (control instanceof HTMLButtonElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
        control.disabled = saving || !writable;
      }
    }
    asset.disabled = saving || !assets.length;
    for (const chip of chips) chip.disabled = saving || !writable;
    form.querySelector<HTMLButtonElement>('[type=submit]')!.disabled = saving || !writable || !asset.value;
    advisory.disabled = asking || saving || !writable;
    get('risk-review').hidden = !writable || !current
      || (current.risk_level !== 'HIGH' && current.details?.residual?.risk_level !== 'HIGH');
  }

  function syncMatrix() {
    for (const cell of cells) {
      const selected = cell.dataset.riskChoice === `${likelihood.value}-${impact.value}`;
      cell.classList.toggle('selected', selected);
      cell.setAttribute('aria-pressed', String(selected));
    }
  }

  function selectCell(nextLikelihood: string, nextImpact: string) {
    likelihood.value = nextLikelihood;
    impact.value = nextImpact;
    syncMatrix();
  }

  function list(target: HTMLElement, lines: string[]) {
    target.replaceChildren(...lines.map(line => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    }));
  }

  function render() {
    const selected = assets.find(item => item.id === asset.value);
    const records = assessments.filter(item => item.asset_id === selected?.id);
    const [latest, previous] = records;
    if (current?.id !== latest?.id) write('risk-advisory-result', '');
    current = latest;
    write('risk-asset-meta', selected ? `${selected.purpose} · ${selected.data_class} · نسخة الأصل ${selected.version}` : '');
    get('risk-empty').hidden = !!current;
    get('risk-result').hidden = !current;
    get('risk-result-tools').hidden = !current;
    write('risk-status', current ? 'تقييم محفوظ' : assets.length ? 'بانتظار التنفيذ' : 'أضف أصلًا للبدء');
    for (const cell of cells) {
      if (current && cell.dataset.riskChoice === `${current.likelihood}-${current.impact}`) cell.setAttribute('aria-current', 'true');
      else cell.removeAttribute('aria-current');
    }
    if (current) {
      write('risk-tier', riskLabels[current.risk_level]);
      write('risk-score', `${current.score}/9`);
      const details = current.details;
      write('risk-saved-description', details?.description ?? selected?.purpose ?? 'تقييم محفوظ');
      write('risk-saved-axes', `الخطر الكامن · ${axesText(current)}`);
      write('risk-next-step', current.risk_level === 'HIGH' || details?.residual?.risk_level === 'HIGH'
        ? 'يتطلب الخطر المرتفع مراجعة بشرية.' : 'حُفظ التقييم وفق منهجية المصفوفة.');
      list(get('risk-factors'), [
        ...(details?.controls ? [`الضوابط الحالية · ${details.controls}`] : []),
        ...(details?.effectiveness ? [`فاعلية الضوابط · ${details.effectiveness}`] : []),
        ...(details?.residual ? [`الخطر المتبقي · ${scoreText(details.residual)} · ${axesText(details.residual)}`] : []),
        ...(details?.treatment ? [`المعالجة · ${details.treatment}`] : []),
        `نسخة الأصل ${current.asset_version} · ${current.method_version}`,
      ]);
      get('risk-comparison').hidden = !previous;
      if (previous) {
        write('risk-current', scoreText(current));
        write('risk-current-meta', [axesText(current), current.details?.description].filter(Boolean).join(' · '));
        write('risk-previous', scoreText(previous));
        write('risk-previous-meta', [axesText(previous), previous.details?.description].filter(Boolean).join(' · '));
        const delta = current.score - previous.score;
        write('risk-delta', delta === 0 ? 'الدرجة ثابتة' : `تغيّر الدرجة ${delta > 0 ? '+' : ''}${delta}`);
      }
      list(history, records.map((record, index) => `التقييم ${records.length - index} · ${scoreText(record)} · نسخة الأصل ${record.asset_version} · ${new Date(record.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' })}`));
    }
    syncControls();
  }

  cells.forEach(cell => cell.addEventListener('click', () => {
    const [l, i] = cell.dataset.riskChoice!.split('-');
    selectCell(l, i);
  }));
  likelihood.addEventListener('change', syncMatrix);
  impact.addEventListener('change', syncMatrix);
  asset.addEventListener('change', render);
  description.addEventListener('input', () => chips.forEach(chip => chip.setAttribute('aria-pressed', 'false')));
  chips.forEach((chip, index) => chip.addEventListener('click', () => {
    const preset = scenarios[index];
    description.value = preset.description;
    selectCell(String(preset.likelihood), String(preset.impact));
    chips.forEach(item => item.setAttribute('aria-pressed', String(item === chip)));
    showError();
  }));
  form.addEventListener('reset', () => {
    const selected = asset.value;
    queueMicrotask(() => {
      asset.value = selected;
      chips.forEach((chip, index) => chip.setAttribute('aria-pressed', String(index === 0)));
      syncMatrix();
      showError();
    });
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || !writable) return;
    const values = new FormData(form);
    const field = (key: string) => String(values.get(key) ?? '').trim();
    if (field('description').length < 2) {
      showError('اكتب وصفًا لحالة الاستخدام الاصطناعية.');
      description.focus();
      return;
    }
    const residualLikelihood = field('residual_likelihood');
    const residualImpact = field('residual_impact');
    if (Boolean(residualLikelihood) !== Boolean(residualImpact)) {
      showError('اختر الاحتمالية والأثر معًا لتقدير الخطر المتبقي.');
      return;
    }
    if (residualLikelihood && field('effectiveness').length < 2) {
      showError('اكتب مبرر تقدير فاعلية الضوابط قبل حفظ الخطر المتبقي.');
      return;
    }
    saving = true;
    showError();
    syncControls();
    write('risk-status', 'جارٍ حفظ التقييم…');
    try {
      const { assessment } = await services.post<{ assessment: Assessment }>('assessments', {
        asset_id: field('asset_id'), likelihood: Number(field('likelihood')), impact: Number(field('impact')),
        details: {
          description: field('description'),
          controls: field('controls') || null,
          effectiveness: field('effectiveness') || null,
          treatment: field('treatment') || null,
          residual: residualLikelihood ? { likelihood: Number(residualLikelihood), impact: Number(residualImpact) } : null,
        },
      });
      assessments = [assessment, ...assessments];
      render();
      await services.refresh();
    } catch (cause) {
      showError((cause as Error).message);
      write('risk-status', 'تعذر حفظ التقييم');
    } finally {
      saving = false;
      syncControls();
    }
  });

  advisory.addEventListener('click', async () => {
    if (!current || asking || !writable) return;
    const id = current.id;
    asking = true;
    syncControls();
    write('risk-advisory-result', 'جارٍ طلب التوصيات…');
    try {
      const response = await services.post<{ advisory: Advisory; intelligence?: { rich_output?: import('../../../scripts/ai-response-renderer').RichOutput }; generative_ui?: import('../../../scripts/ai-response-renderer').GenerativeUi }>('risk-advisory', { assessment_id: id });
      const result = response.advisory;
      if (current?.id === id) {
        const target = get('risk-advisory-result');
        if (response.generative_ui) {
          renderGenerativeUI(target, response.generative_ui);
        } else if (response.intelligence?.rich_output) {
          renderRichResponse(target, response.intelligence.rich_output);
        } else {
          write('risk-advisory-result', `توصيات استشارية من النموذج · ${result.explanation} · الضوابط: ${result.controls} · المعالجة: ${result.treatment}`);
        }
      }
      await services.refresh();
    } catch (cause) {
      if (current?.id === id) write('risk-advisory-result', (cause as Error).message);
    } finally {
      asking = false;
      syncControls();
    }
  });

  get('risk-ledger').addEventListener('click', () => { if (current) services.openEvidence(current.id); });
  get('risk-review').addEventListener('click', () => { if (current) services.prepareReview(current); });

  return {
    setWritable(value: boolean) { writable = value; syncControls(); },
    update(nextAssets: Asset[], nextAssessments: Assessment[]) {
      assets = nextAssets;
      assessments = nextAssessments;
      const selected = asset.value;
      asset.replaceChildren(...assets.map(item => new Option(item.name, item.id)));
      if (assets.some(item => item.id === selected)) asset.value = selected;
      render();
    },
  };
}
