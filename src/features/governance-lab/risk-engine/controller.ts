import { captureResourceView, LabRequestError } from '../shared/interaction';
import { revealAigasSurface } from '../../../scripts/aigas-motion';
import type { Approval } from '../human-gate/types';
import type { LedgerEntry } from '../ledger/types';
import { ledgerEventDisplay } from '../ledger/event-labels';
import { mountSimulation } from './simulation';
import { mountExplorer, requiresReview } from './explorer';
import { resourceMessages, riskLabels, scenarios, type ResourceState } from './types';
import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import { hasContextParam, readContextParam, humanGateApprovalLink, ledgerEventLink, payloadResourceLinks, recordedAssessmentId, contextualLink } from '../shared/contextual-navigation';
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
  let resourceStates: Record<'assets' | 'assessments' | 'approvals' | 'ledger', ResourceState> = {
    assets: 'loading', assessments: 'loading', approvals: 'loading', ledger: 'loading',
  };
  let assets: Asset[] = [];
  let approvals: Approval[] = [];
  let ledger: LedgerEntry[] = [];
  let evidenceAssessment: string | undefined;
  const evidenceType = get<HTMLSelectElement>('risk-evidence-type');
  evidenceType.addEventListener('change', renderEvidence);
  let assessments: Assessment[] = [];
  let current: Assessment | undefined;
  let writable = false;
  let saving = false;
  let saveOutcomeUnknown = false;
  let asking = false;
  let selectionGeneration = 0;
  let selectionRestored = false;
  const linkedAssessment = readContextParam('risk-engine', 'assessment');
  const simulation = mountSimulation(root, services, () => explorer.renderMatrix());
  const explorer = mountExplorer(root, render, simulation);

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
    for (const cell of cells) cell.disabled = saving || !writable;
    for (const chip of chips) chip.disabled = saving || !writable;
    form.querySelector<HTMLButtonElement>('[type=submit]')!.disabled = saving || saveOutcomeUnknown || !writable || resourceStates.assets !== 'available' || !asset.value;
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

  function renderEvidence() {
    // Related links require a resolved assessment. Clear them while its
    // resource is unavailable, including during an authorization change.
    if (resourceStates.assessments !== 'available') {
      get('risk-product-links').replaceChildren();
      get('risk-evidence').textContent = `أدلة التقييم · ${resourceMessages[resourceStates.assessments]}`;
      evidenceType.replaceChildren();
      evidenceType.disabled = true;
      return;
    }
    const assessmentId = current?.id;
    const direct = assessmentId ? ledger.filter(entry => recordedAssessmentId(entry.event_type, entry.payload) === assessmentId) : [];
    const firewallHashes = new Set(direct.filter(entry => entry.event_type === 'assessment.created')
      .map(entry => entry.payload?.firewall_evidence_hash).filter(value => typeof value === 'string' && value));
    const entries = ledger.filter(entry => direct.includes(entry)
      || (entry.event_type === 'firewall.checked' && firewallHashes.has(entry.hash)));
    const links = new Map<string, string>();
    for (const entry of entries) {
      for (const relation of payloadResourceLinks(entry.payload, entry.event_type)) {
        if (relation.kind !== 'assessment') links.set(relation.href, relation.label);
      }
      if (entry.event_type === 'secure_chat.preflight') {
        const chatHref = contextualLink('secure-chat', 'assessment', assessmentId);
        if (chatHref) links.set(chatHref, 'عرض مرجع التقييم في Secure Chat');
      }
    }
    for (const approval of approvals.filter(item => item.assessment?.id === current?.id)) {
      const approvalHref = humanGateApprovalLink(approval.id);
      if (approvalHref) links.set(approvalHref, 'فتح طلب المراجعة المرتبط في Human Gate');
    }
    get('risk-product-links').replaceChildren(...Array.from(links, ([href, label]) => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = href;
      link.textContent = label;
      item.append(link);
      return item;
    }));
    const keep = evidenceAssessment === current?.id ? evidenceType.value : '';
    const types = [...new Set(entries.map(entry => entry.event_type))];
    evidenceType.replaceChildren(new Option('جميع أنواع الأحداث', ''), ...types.map(type => new Option(ledgerEventDisplay(type), type)));
    if (types.includes(keep)) evidenceType.value = keep;
    const visible = entries.filter(entry => !evidenceType.value || entry.event_type === evidenceType.value);
    const target = get('risk-evidence');
    const restore = evidenceAssessment === assessmentId ? captureResourceView(target, ['data-view-key', 'href']) : null;
    const openIds = evidenceAssessment === assessmentId
      ? new Set(Array.from(target.querySelectorAll<HTMLDetailsElement>('details[open]'), detail => detail.dataset.eventId))
      : new Set();
    target.replaceChildren(...visible.map(entry => {
      const template = get<HTMLTemplateElement>('risk-evidence-template');
      const detail = template.content.firstElementChild!.cloneNode(true) as HTMLDetailsElement;
      detail.dataset.eventId = entry.id;
      detail.dataset.viewKey = entry.id;
      const disclosure = detail.querySelector('summary');
      if (disclosure) disclosure.dataset.viewKey = `summary:${entry.id}`;
      detail.open = openIds.has(entry.id);
      detail.querySelector('[data-risk-event-kind]')!.textContent = ledgerEventDisplay(entry.event_type);
      detail.querySelector('.aigas-cite bdi')!.textContent = '#' + entry.sequence_no;
      detail.querySelector('.aigas-evidence__id bdi')!.textContent = entry.id;
      detail.querySelector('.aigas-evidence__quote')!.textContent =
        new Date(entry.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' });
      const link = detail.querySelector<HTMLAnchorElement>('.aigas-evidence a')!;
      const href = ledgerEventLink(entry.id);
      if (href) link.href = href;
      else link.remove();
      const fact = document.createElement('p');
      fact.className = 'risk-event-reference';
      fact.textContent = entry.hash;
      fact.dir = 'ltr';
      detail.append(fact);
      return detail;
    }));
    restore?.();
    evidenceAssessment = assessmentId;
    const state = resourceStates.ledger;
    target.dataset.state = state;
    evidenceType.disabled = !types.length;
    if (visible.length && state === 'stale') {
      const notice = document.createElement('p');
      notice.textContent = resourceMessages.stale;
      target.prepend(notice);
    }
    if (!visible.length) target.textContent = state === 'available' || state === 'empty'
      ? (entries.length ? 'لا توجد أحداث تطابق نوع الحدث المختار.' : 'لا توجد أحداث مرتبطة ضمن الأدلة المتاحة لمساحة العمل.')
      : `أدلة التقييم · ${resourceMessages[state]}`;
  }

  function render(latest?: Assessment) {
    const records = assessments.filter(item => item.asset_id === latest?.asset_id)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const previous = latest ? records[records.findIndex(item => item.id === latest.id) + 1] : undefined;
    if (current?.id !== latest?.id) {
      selectionGeneration++;
      write('risk-advisory-result', '');
    }
    current = latest;
    services.setCapabilityContext(current);
    syncDraftAsset();
    get('risk-empty').hidden = !!current;
    get('risk-result').hidden = !current;
    get('risk-result-tools').hidden = !current;
    write('risk-status', current ? 'تقييم محفوظ' : assets.length ? 'بانتظار التنفيذ' : 'أضف أصلًا للبدء');
    if (!current) {
      for (const id of ['risk-review-status', 'risk-evidence', 'risk-product-links', 'risk-tier', 'risk-score',
        'risk-saved-description', 'risk-saved-axes', 'risk-next-step', 'risk-score-pair', 'risk-factors',
        'risk-current', 'risk-current-meta', 'risk-previous', 'risk-previous-meta', 'risk-delta']) write(id, '');
      evidenceType.replaceChildren();
    }
    if (current) {
      const statuses: Record<Approval['derived_status'], string> = {
        PENDING: 'بانتظار القرار', APPROVED: 'معتمد', REJECTED: 'مرفوض',
        EXPIRED: 'منتهي المهلة', CANCELLED: 'ملغى', EXECUTED: 'منفّذ',
      };
      const linked = approvals.filter(approval => approval.assessment?.id === current?.id);
      const state = resourceStates.approvals;
      write('risk-review-status', state !== 'available' && state !== 'empty'
        ? `طلبات المراجعة · ${resourceMessages[state]}`
        : linked.length
        ? `طلبات المراجعة المرتبطة · ${linked.map(approval => statuses[approval.derived_status]).join('، ')}`
        : 'لا يظهر طلب مراجعة مرتبط ضمن الطلبات المتاحة.');
      renderEvidence();
      write('risk-tier', riskLabels[current.risk_level]);
      write('risk-score', `${current.score}/9`);
      const details = current.details;
      write('risk-saved-description', details?.description ?? 'وصف الحالة غير متوفر');
      write('risk-saved-axes', `الخطر الكامن · ${axesText(current)}`);
      write('risk-next-step', requiresReview(current)
        ? 'يتطلب الخطر المرتفع مراجعة بشرية.' : 'حُفظ التقييم وفق منهجية المصفوفة.');
      const pair = get('risk-score-pair');
      list(pair, [
        `الكامن · ${scoreText(current)} · ${axesText(current)}`,
        details?.residual ? `المتبقي · ${scoreText(details.residual)} · ${axesText(details.residual)}` : 'المتبقي · غير مقيّم',
      ]);
      list(get('risk-factors'), [
        details?.controls ? `الضوابط الحالية · ${details.controls}` : 'الضوابط الحالية · غير موثقة',
        details?.effectiveness ? `تقدير الفاعلية · ${details.effectiveness}` : 'تقدير الفاعلية · غير متوفر',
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
    }
    simulation.update(current);
    syncControls();
  }

  cells.forEach(cell => cell.addEventListener('click', () => {
    const [l, i] = cell.dataset.riskChoice!.split('-');
    selectCell(l, i);
  }));
  likelihood.addEventListener('change', syncMatrix);
  impact.addEventListener('change', syncMatrix);
  function syncDraftAsset() {
    const selected = assets.find(item => item.id === asset.value);
    write('risk-asset-meta', selected ? `${selected.purpose} · ${selected.data_class} · نسخة الأصل ${selected.version}` : resourceMessages[resourceStates.assets]);
  }
  asset.addEventListener('change', () => { syncDraftAsset(); syncControls(); });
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
    if (saving || saveOutcomeUnknown || !writable || resourceStates.assets !== 'available') return;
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
    write('risk-save-status', 'جارٍ حفظ التقييم…');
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
      write('risk-save-status', 'حُفظ التقييم.');
      assessments = [assessment, ...assessments.filter(item => item.id !== assessment.id)];
      explorer.update(assets, assessments, assessment);
    } catch (cause) {
      saveOutcomeUnknown = cause instanceof LabRequestError && cause.unknownOutcome;
      showError((cause as Error).message);
      write('risk-save-status', saveOutcomeUnknown
        ? 'نتيجة الحفظ غير مؤكدة. راجع سجل التقييمات. الإرسال موقوف في هذه الصفحة.'
        : 'تعذر حفظ التقييم. بقيت المسودة في النموذج.');
    } finally {
      saving = false;
      syncControls();
    }
    await services.refresh();
  });

  advisory.addEventListener('click', async () => {
    if (!current || asking || !writable) return;
    const id = current.id;
    const generation = selectionGeneration;
    asking = true;
    syncControls();
    const resultHost = get('risk-advisory-result');
    resultHost.dataset.presentationState = 'loading';
    advisory.setAttribute('aria-busy', 'true');
    write('risk-advisory-result', 'جارٍ طلب التوصيات…');
    try {
      const response = await services.post<{ advisory: Advisory; intelligence?: { rich_output?: import('../../../scripts/ai-response-renderer').RichOutput }; generative_ui?: import('../../../scripts/ai-response-renderer').GenerativeUi }>('risk-advisory', { assessment_id: id });
      const result = response.advisory;
      if (current?.id === id && generation === selectionGeneration) {
        const target = resultHost;
        target.dataset.presentationState = 'ready';
        if (response.generative_ui) {
          renderGenerativeUI(target, response.generative_ui, { reveal: true, richFallback: response.intelligence?.rich_output });
        } else if (response.intelligence?.rich_output) {
          renderRichResponse(target, response.intelligence.rich_output, { reveal: true });
        } else {
          write('risk-advisory-result', `توصيات استشارية من النموذج · ${result.explanation} · الضوابط: ${result.controls} · المعالجة: ${result.treatment}`);
        }
      }
      await services.refresh();
    } catch (cause) {
      if (current?.id === id && generation === selectionGeneration) {
        resultHost.dataset.presentationState = 'failed';
        write('risk-advisory-result', (cause as Error).message);
      }
    } finally {
      asking = false;
      advisory.removeAttribute('aria-busy');
      if (resultHost.dataset.presentationState === 'loading') delete resultHost.dataset.presentationState;
      syncControls();
    }
  });

  root.querySelector('[data-risk-capability-link]')?.addEventListener('click', () => {
    const drawer = root.querySelector<HTMLDialogElement>('[data-risk-drawer]');
    if (drawer?.open) drawer.close();
    requestAnimationFrame(() => document.querySelector<HTMLElement>('#lab-capabilities [data-capability-id]')?.focus());
  });

  get('risk-ledger').addEventListener('click', event => {
    event.preventDefault();
    const href = contextualLink('ledger', 'assessment', current?.id);
    if (href) location.assign(href);
  });
  get('risk-review').addEventListener('click', () => { if (current) services.prepareReview(current); });

  document.addEventListener('workspace-write-reconciled', event => {
    if ((event as CustomEvent<{ path: string }>).detail.path !== 'assessments') return;
    saveOutcomeUnknown = false;
    write('risk-save-status', 'أكد الخادم حفظ التقييم السابق.');
    syncControls();
  });

  return {
    setUnavailable(restricted: boolean) {
      const state = restricted ? 'restricted' : 'unavailable';
      this.update([], [], [], [], { assets: state, assessments: state, approvals: state, ledger: state });
    },
    setWritable(value: boolean) { writable = value; syncControls(); },
    update(nextAssets: Asset[], nextAssessments: Assessment[], nextApprovals: Approval[], nextLedger: LedgerEntry[], states: typeof resourceStates) {
      const firstRegisterContent = resourceStates.assessments !== 'available' && resourceStates.assessments !== 'stale'
        && states.assessments === 'available';
      const assetsChanged = assets !== nextAssets;
      const collectionChanged = assetsChanged || assessments !== nextAssessments
        || resourceStates.assets !== states.assets || resourceStates.assessments !== states.assessments;
      const evidenceChanged = approvals !== nextApprovals || ledger !== nextLedger
        || resourceStates.approvals !== states.approvals || resourceStates.ledger !== states.ledger;
      resourceStates = { ...states };
      approvals = nextApprovals;
      ledger = nextLedger;
      assets = nextAssets;
      assessments = nextAssessments;
      if (assetsChanged) {
        const selected = asset.value;
        asset.replaceChildren(...assets.map(item => new Option(item.name, item.id)));
        if (assets.some(item => item.id === selected)) asset.value = selected;
      }
      get('risk-evidence').dataset.state = states.ledger;
      const register = root.querySelector<HTMLElement>('[data-risk-register-status]');
      if (register) register.dataset.state = states.assessments;
      if (collectionChanged) {
        explorer.update(assets, assessments, undefined,
          states.assessments === 'available' || states.assessments === 'empty' || states.assessments === 'stale'
            ? '' : resourceMessages[states.assessments],
          states.assets !== 'restricted', states.assessments === 'stale' ? resourceMessages.stale : '');
        if (firstRegisterContent) revealAigasSurface(root.querySelector<HTMLElement>('[data-risk-register]'));
      } else if (evidenceChanged) {
        renderEvidence();
      }
      if (!selectionRestored && (states.assessments === 'available' || states.assessments === 'empty')) {
        selectionRestored = true;
        if (hasContextParam('assessment')) {
          if (!linkedAssessment || !explorer.selectLinkedAssessment(linkedAssessment)) {
            explorer.setNotice('التقييم المرتبط من الرابط السابق غير متاح ضمن البيانات المصرح بها لهذه المساحة.');
          }
        } else {
          explorer.restoreSelection();
        }
      }
    },
  };
}
