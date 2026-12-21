import { bindAnalyticalNavigation, captureRecoveryFocus, captureResourceView, LabRequestError } from '../shared/interaction';
import { loadSelection, saveSelection } from '../shared/selection-store';
import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import { assessmentLink, hasContextParam, ledgerEventLink, readContextParam, recordedApprovalId } from '../shared/contextual-navigation';
import {
  blockLabels, decisionLabels, eventLabels, firewallLabels, reviewReasonLabels,
  riskLabels, statusLabels,
} from './types';
import type {
  Approval, Assessment, Asset, Decision, FirewallEvidence, ReviewStatus, WorkspaceServices,
} from './types';
import {
  authorityView, executiveSummaryFacts, governanceIndicators, hasPendingInformation, sourceProductLabel,
} from './presentation';

type HumanGateServices = WorkspaceServices & {
  prepareReview?: (assessment: Assessment) => void;
};

const reviewTime = new Intl.DateTimeFormat('ar-SA', {
  timeZone: 'Asia/Riyadh', calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short',
});

const shortTime = (value: string | null | undefined) => value ? reviewTime.format(new Date(value)) : '—';
const shortId = (value: string) => value.slice(0, 8);
const reasonList = (codes: string[]) => codes.map(code => reviewReasonLabels[code] ?? code);

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function mountHumanGate(root: HTMLElement, services: HumanGateServices) {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;

  const form = get<HTMLFormElement>('[data-hg-review-form]');
  const requestId = get('[data-hg-request-id]');
  const requestTag = get('[data-hg-request-tag]');
  const requestTitle = get<HTMLElement>('[data-hg-request-title]');
  const requestSummary = get('[data-hg-request-summary]');
  const evidenceLabel = get('[data-hg-evidence-label]');
  const evidenceBody = get('[data-hg-evidence-body]');
  const rationale = get<HTMLTextAreaElement>('[data-hg-rationale]');
  const error = get('[data-hg-error]');
  const submit = get<HTMLButtonElement>('[data-hg-submit]');
  const reset = get<HTMLButtonElement>('[data-hg-reset]');
  const stateTag = get('[data-hg-state-tag]');
  const outcome = get('[data-hg-outcome]');
  const transitionList = get<HTMLOListElement>('[data-hg-transition-list]');
  const advisoryButton = get<HTMLButtonElement>('[data-hg-advisory]');
  const advisoryResult = get('[data-hg-advisory-result]');
  const chips = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-hg-scenario]'));
  const decisionInputs = Array.from(root.querySelectorAll<HTMLInputElement>('[data-hg-decision]'));

  const count = get('[data-hg-count]');
  const search = get<HTMLInputElement>('[data-hg-search]');
  const statusFilter = get<HTMLSelectElement>('[data-hg-status-filter]');
  const clear = get<HTMLButtonElement>('[data-hg-clear]');
  const empty = get('[data-hg-empty]');
  const queue = get<HTMLElement>('[data-approvals]');
  bindAnalyticalNavigation(queue, '[data-approval-select]', 'vertical');
  const eventList = get<HTMLElement>('[data-hg-event-list]');
  const relatedHost = root.querySelector<HTMLElement>('[data-hg-related]');

  const createForm = get<HTMLFormElement>('[data-approval-form]');
  const createTitle = get<HTMLInputElement>('#approval-title');
  const createDescription = get<HTMLTextAreaElement>('#approval-description');
  const createAsset = get<HTMLSelectElement>('[data-approval-asset]');
  const createAssessment = get<HTMLSelectElement>('[data-approval-assessment]');
  const createResult = get('[data-approval-result]');

  const unconfirmedDecisions = new Set<string>();
  let unconfirmedCreation = false;
  let staleQueue = false;
  let approvals: Approval[] = [];
  let assets: Asset[] = [];
  let assessments: Assessment[] = [];
  let role: string | null = null;
  let writable = false;
  let selectedId: string | null = null;
  const linkedApproval = readContextParam('human-gate', 'approval');
  let requestedApproval = hasContextParam('approval');
  let unavailableApproval = false;
  let storedApproval = requestedApproval ? null : loadSelection('human-gate')?.approvalId;
  let deciding = false;
  let advisoryRequest: object | undefined;
  const asking = () => advisoryRequest !== undefined;
  let creating = false;
  let supportingDataIssue = '';

  const loadState = get<HTMLElement>('[data-hg-load-state]');
  const caseId = root.querySelector<HTMLElement>('[data-hg-case-id]');
  const caseTitle = root.querySelector<HTMLElement>('[data-hg-case-title]');
  const caseStatus = root.querySelector<HTMLElement>('[data-hg-case-status]');
  const caseSource = root.querySelector<HTMLElement>('[data-hg-case-source]');
  const caseCreated = root.querySelector<HTMLElement>('[data-hg-case-created]');
  const caseExpires = root.querySelector<HTMLElement>('[data-hg-case-expires]');
  const caseReview = root.querySelector<HTMLElement>('[data-hg-case-review]');
  const indicatorsHost = root.querySelector<HTMLElement>('[data-hg-indicators]');
  const summaryFacts = root.querySelector<HTMLElement>('[data-hg-summary-facts]');
  const authorityFacts = root.querySelector<HTMLElement>('[data-hg-authority-facts]');
  const refreshButton = root.querySelector<HTMLButtonElement>('[data-hg-refresh]');
  const confirmDialog = root.querySelector<HTMLDialogElement>('[data-hg-confirm-dialog]');
  const confirmFacts = root.querySelector<HTMLElement>('[data-hg-confirm-facts]');
  const confirmOk = root.querySelector<HTMLButtonElement>('[data-hg-confirm-ok]');
  const confirmCancel = root.querySelector<HTMLButtonElement>('[data-hg-confirm-cancel]');
  let pendingConfirmation: { approvalId: string; decision: Decision; reason: string } | null = null;
  const selected = () => approvals.find(item => item.id === selectedId) ?? null;

  function showError(message = '') {
    error.textContent = message;
    delete error.dataset.presentationState;
  }

  function blockText(approval: Approval | null) {
    if (!approval) return 'اختر طلبًا لعرض التفاصيل.';
    return approval.review_block ? blockLabels[approval.review_block] ?? approval.review_block : '';
  }

  function syncControls() {
    const approval = selected();
    const busy = deciding || asking() || creating;
    const canDecide = writable && !staleQueue && !!approval && approval.can_decide && approval.derived_status === 'PENDING' && !busy && !unconfirmedDecisions.has(approval.id);
    submit.disabled = !canDecide;
    const decision = decisionInputs.find(input => input.checked)?.value;
    submit.textContent = deciding ? 'جارٍ تسجيل القرار…' : decision === 'APPROVE' ? 'سجّل قرار الاعتماد'
      : decision === 'REJECT' ? 'سجّل قرار الرفض' : 'سجّل القرار المحدد';
    reset.disabled = busy;
    for (const input of decisionInputs) input.disabled = !canDecide;
    rationale.disabled = !approval || approval.derived_status !== 'PENDING' || !writable || deciding;
    advisoryButton.disabled = !writable || !approval || approval.derived_status !== 'PENDING' || busy;
    createForm.setAttribute('aria-busy', String(creating));
    for (const control of Array.from(createForm.elements)) {
      if (control instanceof HTMLButtonElement || control instanceof HTMLInputElement
        || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
        control.disabled = creating || (unconfirmedCreation && control instanceof HTMLButtonElement) || !writable || Boolean(supportingDataIssue);
      }
    }
    for (const chip of chips) chip.disabled = busy || !approvals.length;
  }

  function clearAdvisory() {
    advisoryRequest = undefined;
    advisoryResult.removeAttribute('aria-busy');
    advisoryResult.textContent = 'لم تُطلب توصية بعد.';
  }

  function setSelected(id: string, focus = false) {
    closeConfirmation();
    unavailableApproval = false;
    saveSelection('human-gate', { approvalId: id });
    if (selectedId !== id) clearAdvisory();
    selectedId = id;
    deciding = false;
    showError(blockText(selected()));
    for (const input of decisionInputs) input.checked = false;
    rationale.value = '';
    render();
    if (focus) requestTitle.focus({ preventScroll: false });
  }

  function renderRequest(approval: Approval | null) {
    const scope = approval?.id ?? '';
    const restore = scope && evidenceBody.dataset.approvalId === scope
      ? captureResourceView(evidenceBody, 'href') : null;
    const disclosure = evidenceBody.closest('details');
    if (disclosure && evidenceBody.dataset.approvalId !== scope) disclosure.open = false;
    evidenceBody.dataset.approvalId = scope;
    if (!approval) {
      requestId.textContent = '—';
      requestTag.textContent = '—';
      requestTitle.textContent = 'جارٍ تحميل طلبات المراجعة…';
      requestSummary.textContent = 'تُقرأ الطلبات من محرك Human Gate في مساحة التجربة.';
      evidenceLabel.textContent = 'فتح الأدلة الداعمة';
      evidenceBody.replaceChildren(element('div', 'evidence-item', 'لا بيانات بعد. حمّل الطلبات من الخادم.'));
      stateTag.textContent = 'بانتظار التسجيل';
      relatedHost?.replaceChildren();
      if (relatedHost) relatedHost.hidden = true;
      return;
    }
    const status = approval.derived_status;
    requestId.textContent = 'REQ-' + shortId(approval.id).toUpperCase();
    requestTag.textContent = [
      approval.seeded ? 'سيناريو اصطناعي نظامي' : 'طلب عضو',
      approval.scenario ? approval.scenario : null,
      `${statusLabels[status] ?? status}`,
    ].filter(Boolean).join(' · ');
    requestTitle.textContent = approval.title;
    requestSummary.textContent = approval.description
      ?? 'لا يوجد وصف إضافي مسجّل لهذا الطلب. راجع الأدلة المرتبطة أدناه قبل القرار.';
    renderRelated(approval);
    evidenceLabel.textContent = `فتح الأدلة الداعمة (${approval.events.length} أحداث مرتبطة)`;
    renderEvidence(approval);
    restore?.();
    stateTag.textContent = approval.decision
      ? `مسجّل: ${decisionLabels[approval.decision] ?? approval.decision}`
      : statusLabels[status] ?? status;
    renderTransitions(approval);
  }

  function approvalLedgerLink(approval: Approval) {
    const event = approval.events.find(item => item.event_type === 'approval.requested'
      && recordedApprovalId(item.event_type, item.payload) === approval.id);
    return ledgerEventLink(event?.id);
  }

  function renderRelated(approval: Approval) {
    if (!relatedHost) return;
    relatedHost.replaceChildren();
    const links: HTMLAnchorElement[] = [];
    const assessmentHref = approval.assessment ? assessmentLink(approval.assessment.id) : null;
    if (assessmentHref) {
      const link = element('a', 'hg-inline-link', 'عرض التقييم المرتبط في محرك المخاطر');
      link.href = assessmentHref;
      links.push(link);
    }
    const ledgerHref = approvalLedgerLink(approval);
    if (ledgerHref) {
      const link = element('a', 'hg-inline-link', 'فتح حدث إنشاء الطلب في سجل الأدلة');
      link.href = ledgerHref;
      links.push(link);
    }
    if (!ledgerHref) relatedHost.append(element('span', undefined, 'لا يتوفر حدث إنشاء مرتبط بهذا الطلب.'));
    for (const link of links) relatedHost.append(link);
    relatedHost.hidden = false;
  }

  function evidenceItem(title: string, text: string, meta?: string) {
    const item = element('div', 'evidence-item');
    item.append(element('strong', undefined, title));
    item.append(document.createTextNode(text));
    if (meta) item.append(element('span', 'hg-evidence-meta', meta));
    return item;
  }

  function renderEvidence(approval: Approval) {
    const nodes: HTMLElement[] = [];
    if (approval.asset) {
      nodes.push(evidenceItem(
        'الأصل المرتبط',
        approval.asset.purpose,
        `${approval.asset.name} · التصنيف ${approval.asset.data_class} · النسخة ${approval.asset.version}`,
      ));
    }
    if (approval.assessment) {
      const assessment = approval.assessment;
      const residual = assessment.details?.residual;
      nodes.push(evidenceItem(
        'تقييم المخاطر',
        [
          `المستوى ${riskLabels[assessment.risk_level] ?? assessment.risk_level} · الدرجة ${assessment.score}/9`,
          `الاحتمالية ${assessment.likelihood} · الأثر ${assessment.impact}`,
          residual ? `الخطر المتبقي ${riskLabels[residual.risk_level] ?? residual.risk_level} · ${residual.score}/9` : null,
          assessment.details?.treatment ? `المعالجة: ${assessment.details.treatment}` : null,
        ].filter(Boolean).join(' — '),
        `${assessment.method_version} · ${shortTime(assessment.created_at)}`,
      ));
    }
    if (approval.firewall) {
      const firewall = approval.firewall;
      nodes.push(firewallItem(firewall));
    }
    const reasons = reasonList(approval.review_reasons);
    if (reasons.length) {
      nodes.push(evidenceItem('أسباب الإحالة إلى مراجعة بشرية', reasons.join(' · ')));
    }
    nodes.push(evidenceItem(
      'حدود القرار',
      'القرار يسجّل حالة الطلب فقط. لا ينفّذ إجراءً خارجيًا ولا يمنح صلاحية تنفيذ.',
    ));
    evidenceBody.replaceChildren(...nodes);
  }

  function firewallItem(firewall: FirewallEvidence) {
    const detail = [
      `القرار ${firewallLabels[firewall.action] ?? firewall.action}`,
      firewall.rule_id ? `القاعدة ${firewall.rule_id}` : null,
      firewall.rule_version != null ? `النسخة ${firewall.rule_version}` : null,
      firewall.reason ? `السبب: ${firewall.reason}` : null,
    ].filter(Boolean).join(' · ');
    const item = evidenceItem('فحص جدار الحماية', detail, `بصمة الدليل ${firewall.evidence_hash}`);
    return item;
  }

  function renderTransitions(approval: Approval) {
    const current = approval.derived_status;
    for (const item of Array.from(transitionList.querySelectorAll<HTMLLIElement>('li[data-dynamic]'))) item.remove();
    for (const item of Array.from(transitionList.querySelectorAll<HTMLLIElement>('li'))) {
      if (item.dataset.state === current) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    }
    if (!['PENDING', 'APPROVED', 'REJECTED'].includes(current)) {
      const note = element('li', undefined, `${statusLabels[current] ?? current} — لا انتقال متاح`);
      note.dataset.state = current;
      note.dataset.dynamic = 'true';
      note.setAttribute('aria-current', 'step');
      transitionList.append(note);
    }
  }

  function renderOutcome(approval: Approval | null) {
    outcome.replaceChildren();
    if (!approval) {
      outcome.append(reasonItem('1', 'pending', 'لم يُسجّل قرار بعد', 'اختر طلبًا من القائمة، افتح الأدلة، ثم سجّل قرارك.'));
      return;
    }
    if (approval.decision) {
      const body = [
        `الحالة ${statusLabels[approval.derived_status] ?? approval.derived_status}`,
        `الفاعل ${approval.decided_by ? (approval.decided_by === approval.requested_by ? 'مقدم الطلب' : 'مراجع مسجّل') : 'غير مسجّل'}`,
        `الوقت ${shortTime(approval.decided_at)}`,
        approval.reason ? `المبرّر: ${approval.reason}` : null,
      ].filter(Boolean).join(' · ');
      outcome.append(reasonItem('✓', undefined, `القرار المسجّل: ${decisionLabels[approval.decision] ?? approval.decision}`, body));
      return;
    }
    if (approval.derived_status !== 'PENDING') {
      outcome.append(reasonItem('•', 'pending', statusLabels[approval.derived_status] ?? approval.derived_status, 'لا يمكن تسجيل قرار جديد على هذا الطلب.'));
      return;
    }
    if (approval.review_block) {
      outcome.append(reasonItem('!', 'pending', 'القرار غير متاح لهذا الحساب', blockLabels[approval.review_block] ?? approval.review_block));
      return;
    }
    outcome.append(reasonItem('1', 'pending', 'بانتظار قرارك', 'افتح الأدلة الداعمة، اختر (اعتماد / رفض)، واكتب المبرّر ثم اضغط «تسجيل القرار».'));
  }

  function reasonItem(node: string, state: string | undefined, title: string, description: string) {
    const item = element('li', 'reason-item');
    item.append(element('span', `step-node${state ? ' ' + state : ''}`, node));
    const body = element('div');
    body.append(element('span', 'reason-title', title));
    body.append(element('span', 'reason-desc', description));
    item.append(body);
    return item;
  }

  function factRow(term: string, value: string) {
    const row = element('div', 'hg-fact');
    row.append(element('dt', undefined, term), element('dd', undefined, value));
    return row;
  }

  function closeConfirmation() {
    pendingConfirmation = null;
    if (confirmDialog?.open) confirmDialog.close();
  }

  function renderCaseHeader(approval: Approval | null) {
    if (!caseId) return;
    if (!approval) {
      caseId.textContent = '—';
      if (caseTitle) caseTitle.textContent = 'اختر طلبًا من طابور المراجعات.';
      if (caseStatus) caseStatus.textContent = '—';
      if (caseSource) caseSource.textContent = '—';
      if (caseCreated) caseCreated.textContent = '—';
      if (caseExpires) caseExpires.textContent = '—';
      if (caseReview) caseReview.textContent = '—';
      return;
    }
    caseId.textContent = 'REQ-' + shortId(approval.id).toUpperCase();
    if (caseTitle) caseTitle.textContent = approval.title;
    if (caseStatus) {
      caseStatus.textContent = statusLabels[approval.derived_status] ?? approval.derived_status;
      caseStatus.dataset.status = approval.derived_status;
    }
    if (caseSource) caseSource.textContent = sourceProductLabel(approval);
    if (caseCreated) caseCreated.textContent = shortTime(approval.created_at);
    if (caseExpires) caseExpires.textContent = approval.expires_at ? shortTime(approval.expires_at) : 'غير مسجل';
    if (caseReview) {
      caseReview.textContent = approval.decision
        ? 'محسوم: ' + (decisionLabels[approval.decision] ?? approval.decision)
        : approval.derived_status === 'PENDING' ? 'قيد المراجعة البشرية' : (statusLabels[approval.derived_status] ?? approval.derived_status);
    }
  }

  function renderIndicators(approval: Approval | null) {
    if (!indicatorsHost) return;
    indicatorsHost.replaceChildren(...governanceIndicators(approval).map(indicator => {
      const cell = element('div', 'hg-indicator');
      cell.append(element('span', 'hg-indicator-label', indicator.label));
      const value = element('span', 'hg-indicator-value', indicator.value);
      if (!indicator.available) value.dataset.unavailable = 'true';
      cell.append(value);
      if (indicator.code) {
        const code = element('span', 'hg-indicator-code', indicator.code);
        code.dir = 'ltr';
        cell.append(code);
      }
      return cell;
    }));
  }

  function renderSummary(approval: Approval | null) {
    if (!summaryFacts) return;
    summaryFacts.replaceChildren(...executiveSummaryFacts(approval).map(fact => factRow(fact.label, fact.value)));
  }

  function renderAuthority(approval: Approval | null) {
    if (!authorityFacts) return;
    const view = authorityView(approval, writable, approval ? unconfirmedDecisions.has(approval.id) : false);
    const rows: Array<[string, string]> = [
      ['هل أنت مخوّل بالمراجعة؟', view.canDecideNow ? 'نعم — يمكنك تسجيل قرار الآن.' : view.decided ? 'الطلب محسوم.' : 'لا — راجع سبب الإيقاف أدناه.'],
      ['اعتماد / رفض', view.canDecideNow ? 'مسموح الآن.' : 'غير متاح الآن.'],
      ['طلب معلومات إضافية', view.canRequestInformation ? 'مسموح الآن.' : view.pendingInfo ? 'يوجد طلب معلومات مفتوح.' : 'غير متاح الآن.'],
      ['الإجراءات المسموح بها', view.allowedActions.length ? view.allowedActions.join(' · ') : 'لا إجراء متاح الآن.'],
      ['هل الطلب قابل للقرار؟', approval?.derived_status === 'PENDING' && !view.decided ? 'نعم، ما زال معلقًا.' : 'لا.'],
      ['معلومات ناقصة معلّقة؟', view.pendingInfo ? 'يوجد طلب معلومات مفتوح.' : 'لا يوجد طلب معلومات مفتوح مسجل.'],
      ['عملية قيد التنفيذ أو غير مؤكدة؟', deciding ? 'جارٍ تسجيل قرار…' : view.unknownOutcome ? 'نتيجة محاولة سابقة غير مؤكدة.' : 'لا توجد.'],
    ];
    if (!view.canDecideNow && approval?.review_block) {
      rows.push(['سبب عدم إتاحة القرار', blockLabels[approval.review_block] ?? approval.review_block]);
    } else if (view.blockText && !view.canDecideNow) rows.push(['سبب عدم الإتاحة', view.blockText]);
    authorityFacts.replaceChildren(...rows.map(([term, value]) => factRow(term, value)));
  }

  function renderProgressCards(approval: Approval | null) {
    const setState = (level: string, href: string | null, label: string) => {
      const host = root.querySelector<HTMLElement>(`[data-hg-level-state="${level}"]`);
      if (!host) return;
      host.replaceChildren();
      if (href) {
        const link = element('a', 'hg-inline-link', label);
        link.href = href;
        host.append(link);
      } else host.textContent = label;
    };
    if (!approval) {
      setState('2', null, 'اختر طلبًا أولًا.');
      setState('3', null, 'اختر طلبًا أولًا.');
      setState('4', null, 'اختر طلبًا أولًا.');
      return;
    }
    const assessmentHref = approval.assessment ? assessmentLink(approval.assessment.id) : null;
    setState('2', assessmentHref, assessmentHref ? 'فتح التقييم المرتبط في محرك المخاطر' : 'لا يوجد تقييم مرتبط بهذا الطلب.');
    setState('3', '#hg-info-request', 'فتح طلب المعلومات في هذه المساحة');
    const ledgerHref = approvalLedgerLink(approval);
    setState('4', ledgerHref, ledgerHref ? 'فتح حدث إنشاء الطلب في سجل الأدلة' : 'لا يتوفر حدث إنشاء مرتبط.');
  }

  function renderQueue() {
    const query = search.value.trim().toLowerCase();
    const status = statusFilter.value;
    const filtered = approvals.filter(approval => {
      if (status && approval.derived_status !== status) return false;
      if (!query) return true;
      return [approval.id, approval.title, approval.description, approval.scenario, approval.status]
        .some(value => String(value ?? '').toLowerCase().includes(query));
    });
    count.textContent = `${filtered.length} / ${approvals.length}`;
    clear.hidden = !query && !status;
    empty.hidden = !loadState.hidden || !approvals.length || filtered.length > 0;
    const restoreView = captureResourceView(queue, 'data-approval-select');
    queue.replaceChildren(...filtered.map(queueItem));
    restoreView();
    if (!approvals.length && loadState.hidden) {
      queue.replaceChildren(element('li', 'hg-empty', 'لا توجد طلبات داخل مساحة التجربة بعد.'));
    }
  }

  function queueItem(approval: Approval): HTMLLIElement {
    const item = element('li');
    if (approval.id === selectedId) {
      item.dataset.selected = 'true';
      item.setAttribute('aria-current', 'true');
    }

    const head = element('div', 'hg-queue-head');
    head.append(element('p', 'hg-queue-title', approval.title));
    const pill = element('span', 'hg-status-pill', statusLabels[approval.derived_status] ?? approval.derived_status);
    pill.dataset.status = approval.derived_status;
    head.append(pill);
    item.append(head);

    const meta = element('p', 'hg-queue-meta', [
      `REQ-${shortId(approval.id).toUpperCase()}`,
      approval.assessment ? `${riskLabels[approval.assessment.risk_level] ?? approval.assessment.risk_level} · ${approval.assessment.score}/9` : 'بدون تقييم مرتبط',
      `ينتهي ${shortTime(approval.expires_at)}`,
      approval.requested_by ? (approval.is_requester ? 'أنت مقدم الطلب' : 'مقدم الطلب عضو آخر') : 'طلب نظامي اصطناعي',
    ].join(' · '));
    item.append(meta);

    const reasons = reasonList(approval.review_reasons);
    if (reasons.length) item.append(element('p', 'hg-queue-meta', reasons.join(' · ')));
    if (hasPendingInformation(approval)) {
      const badge = element('span', 'hg-pending-info-badge', 'معلومات مطلوبة معلّقة');
      item.append(badge);
    }

    const timeline = element('ol', 'hg-review-timeline');
    timeline.setAttribute('aria-label', 'مراحل الطلب المسجلة');
    const created = element('li', undefined, `أُنشئ الطلب · ${shortTime(approval.created_at)}`);
    timeline.append(created);
    if (approval.decided_at) {
      timeline.append(element('li', undefined, `قرار بشري: ${statusLabels[approval.derived_status] ?? approval.derived_status} · ${shortTime(approval.decided_at)}`));
    }
    if (approval.is_requester) timeline.append(element('li', undefined, 'فصل المهام: لا يعتمد مقدم الطلب طلبه'));
    item.append(timeline);

    const actions = element('div', 'hg-queue-actions');
    const selectButton = element('button', 'btn-secondary', 'راجع الطلب');
    selectButton.type = 'button';
    selectButton.dataset.approvalSelect = approval.id;
    selectButton.addEventListener('click', () => setSelected(approval.id, true));
    actions.append(selectButton);
    const ledgerHref = approvalLedgerLink(approval);
    if (ledgerHref) {
      const ledgerLink = element('a', 'hg-inline-link', 'حدث إنشاء الطلب');
      ledgerLink.href = ledgerHref;
      actions.append(ledgerLink);
    }
    item.append(actions);

    return item;
  }

  function renderEvents(approval: Approval | null) {
    if (!approval) {
      eventList.replaceChildren(element('li', 'hg-empty', 'اختر طلبًا لعرض أحداثه المرتبطة.'));
      return;
    }
    const events = approval.events.slice().sort((a, b) => b.sequence_no - a.sequence_no);
    if (!events.length) {
      eventList.replaceChildren(element('li', 'hg-empty', 'لا أحداث مسجّلة لهذا الطلب بعد.'));
      return;
    }
    const sameRequest = eventList.dataset.approvalId === approval.id;
    const openEvents = new Set(sameRequest
      ? Array.from(eventList.querySelectorAll<HTMLDetailsElement>('details[open]'), item => item.dataset.eventId)
      : []);
    eventList.dataset.approvalId = approval.id;
    eventList.replaceChildren(...events.map(event => {
      const item = element('li');
      const details = element('details');
      details.dataset.eventId = event.id;
      details.open = openEvents.has(event.id);
      const head = element('summary', 'hg-event-head');
      head.textContent = `#${event.sequence_no} · ${eventLabels[event.event_type] ?? event.event_type} · ${shortTime(event.created_at)}`;
      details.append(head);
      const identity = element('bdi', 'hg-event-hash', event.id);
      identity.dir = 'ltr';
      const hash = element('bdi', 'hg-event-hash', event.hash);
      hash.dir = 'ltr';
      const direct = recordedApprovalId(event.event_type, event.payload) === approval.id;
      details.append(element('p', 'hg-event-time', direct ? 'حدث مسجّل على الطلب' : 'حدث مرتبط ضمن دليل الطلب'));
      for (const [label, value] of [
        ['نوع الحدث', event.event_type],
        ['الحالة المسجّلة', event.payload?.status ?? event.payload?.state],
        ['القرار المسجّل', event.payload?.decision],
      ]) {
        if (typeof value === 'string') details.append(element('p', 'hg-event-time', `${label} · ${value}`));
      }
      details.append(identity, hash);
      const href = ledgerEventLink(event.id);
      if (href) {
        const link = element('a', 'hg-inline-link', 'فتح الحدث في سجل الأدلة');
        link.href = href;
        details.append(link);
      }
      item.append(details);
      return item;
    }));
  }

  function syncChips(approval: Approval | null) {
    const key = approval?.scenario ?? null;
    for (const chip of chips) {
      const active = key != null && chip.dataset.hgScenario === key;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    }
  }

  function render() {
    const approval = selected();
    syncChips(approval);
    renderCaseHeader(approval);
    renderIndicators(approval);
    renderSummary(approval);
    renderAuthority(approval);
    renderProgressCards(approval);
    renderRequest(approval);
    renderOutcome(approval);
    renderEvents(approval);
    renderQueue();
    syncControls();
  }

  function updateCreateOptions() {
    const previousAsset = createAsset.value;
    createAsset.replaceChildren(
      new Option('بدون أصل مرتبط', ''),
      ...assets.map(asset => new Option(asset.name, asset.id)),
    );
    if (assets.some(asset => asset.id === previousAsset)) createAsset.value = previousAsset;
    renderCreateAssessments();
  }

  function renderCreateAssessments() {
    const previous = createAssessment.value;
    const options = assessments.filter(assessment => !createAsset.value || assessment.asset_id === createAsset.value);
    createAssessment.replaceChildren(
      new Option('بدون تقييم مرتبط', ''),
      ...options.map(assessment => new Option(
        `${riskLabels[assessment.risk_level] ?? assessment.risk_level} · ${assessment.score}/9 · ${shortId(assessment.id)}`,
        assessment.id,
      )),
    );
    if (options.some(assessment => assessment.id === previous)) createAssessment.value = previous;
  }

  createAsset.addEventListener('change', () => {
    renderCreateAssessments();
    const assessment = assessments.find(item => item.id === createAssessment.value);
    if (assessment && assessment.asset_id !== createAsset.value) createAssessment.value = '';
  });

  for (const input of decisionInputs) {
    input.addEventListener('change', () => {
      showError(blockText(selected()));
      syncControls();
    });
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const approval = selected();
    if (!approval || deciding || staleQueue || unconfirmedDecisions.has(approval.id)) return;
    if (!approval.can_decide || approval.derived_status !== 'PENDING' || !writable) {
      showError(blockText(approval) || 'القرار غير متاح لهذا الحساب.');
      return;
    }
    const decision = decisionInputs.find(input => input.checked)?.value as Decision | undefined;
    if (!decision) {
      showError('اختر أحد القرارات (اعتماد أو رفض) قبل التسجيل.');
      return;
    }
    const reason = rationale.value.trim();
    if (reason.length < 2) {
      showError('اكتب مبرّر القرار قبل التسجيل.');
      rationale.focus();
      return;
    }
    // Confirmation gate: the decision is summarized against the currently
    // selected approval before anything is posted. Changing selection closes
    // the dialog and drops the pending payload (see setSelected).
    if (confirmDialog && confirmFacts && confirmOk) {
      pendingConfirmation = { approvalId: approval.id, decision, reason };
      confirmFacts.replaceChildren(
        factRow('معرف الطلب', 'REQ-' + shortId(approval.id).toUpperCase()),
        factRow('عنوان الطلب', approval.title),
        factRow('حالة الطلب الآن', statusLabels[approval.derived_status] ?? approval.derived_status),
        factRow('القرار المراد تسجيله', decisionLabels[decision] ?? decision),
        factRow('المبرّر', reason),
      );
      if (!confirmDialog.open) confirmDialog.showModal();
      confirmOk.focus();
      return;
    }
    await executeDecision(approval, decision, reason);
  });

  confirmOk?.addEventListener('click', async () => {
    const pending = pendingConfirmation;
    closeConfirmation();
    if (!pending) return;
    const approval = selected();
    if (!approval || approval.id !== pending.approvalId || approval.derived_status !== 'PENDING'
      || !approval.can_decide || deciding || unconfirmedDecisions.has(approval.id)) {
      showError('تغيّر الطلب أو حالته؛ أُلغي التأكيد القديم. راجع الطلب الحالي قبل تسجيل أي قرار.');
      return;
    }
    await executeDecision(approval, pending.decision, pending.reason);
  });

  confirmCancel?.addEventListener('click', () => {
    closeConfirmation();
    submit.focus();
  });

  confirmDialog?.addEventListener('cancel', () => {
    pendingConfirmation = null;
    submit.focus();
  });

  async function executeDecision(approval: Approval, decision: Decision, reason: string) {
    const trigger = submit;
    const restoreDecisionFocus = captureRecoveryFocus(trigger);
    deciding = true;
    form.dataset.presentationState = 'loading';
    form.setAttribute('aria-busy', 'true');
    showError('');
    syncControls();
    try {
      const result = await services.post<{
        approval: { status: ReviewStatus; decision: Decision; reason: string; decided_at: string; scenario?: { decision: string; mode: string; rule?: string | null } };
      }>(`approvals/${approval.id}/decision`, { decision, reason });
      if (selectedId !== approval.id) {
        await services.refresh();
        return;
      }
      const scenario = result.approval.scenario;
      stateTag.textContent = `تم التسجيل: ${decisionLabels[result.approval.decision] ?? result.approval.decision}`;
      showError('');
      if (scenario) {
        outcome.prepend(reasonItem('✓', undefined, 'فحص Secure Chat بعد الاعتماد', `${decisionLabels[scenario.decision as Decision] ?? scenario.decision} · مراجعة أولية بالسياسة؛ إكمال المحادثة من Secure Chat`));
      }
      await services.refresh();
    } catch (cause) {
      if (cause instanceof LabRequestError && cause.unknownOutcome) unconfirmedDecisions.add(approval.id);
      await services.refresh().catch(() => undefined);
      if (selectedId === approval.id) {
        showError((cause as Error).message);
        error.dataset.presentationState = unconfirmedDecisions.has(approval.id) ? 'unknown-outcome' : 'failed';
      }
    } finally {
      deciding = false;
      form.removeAttribute('aria-busy');
      if (form.dataset.presentationState === 'loading') delete form.dataset.presentationState;
      syncControls();
      if (selectedId === approval.id) {
        error.tabIndex = -1;
        restoreDecisionFocus(error.textContent ? error : submit, requestTitle);
      } else {
        restoreDecisionFocus();
      }
    }
  }

  reset.addEventListener('click', () => {
    if (selectedId) setSelected(selectedId);
    else render();
    requestTitle.focus({ preventScroll: true });
  });

  advisoryButton.addEventListener('click', async () => {
    const approval = selected();
    if (!approval || !writable || approval.derived_status !== 'PENDING' || asking()) return;
    const request = {};
    advisoryRequest = request;
    advisoryResult.setAttribute('aria-busy', 'true');
    syncControls();
    advisoryResult.textContent = 'جارٍ طلب التوصية من النموذج…';
    try {
      const result = await services.post<{
        advisory: { recommendation: string; considerations: string };
        inference_id: string; model: string; evidence_hash: string; authority: 'ADVISORY_ONLY';
        intelligence?: { rich_output?: import('../../../scripts/ai-response-renderer').RichOutput };
        generative_ui?: import('../../../scripts/ai-response-renderer').GenerativeUi;
      }>(`approvals/${approval.id}/advisory`, {});
      if (advisoryRequest !== request || !root.isConnected) return;
      if (result.generative_ui) {
        renderGenerativeUI(advisoryResult, result.generative_ui, { reveal: true, richFallback: result.intelligence?.rich_output });
      } else if (result.intelligence?.rich_output) {
        renderRichResponse(advisoryResult, result.intelligence.rich_output, { reveal: true });
      } else {
        advisoryResult.textContent = [
          `توصية استشارية (لا تمنح قرارًا): ${result.advisory.recommendation}`,
          `اعتبارات: ${result.advisory.considerations}`,
          `النموذج ${result.model} · المرجع ${result.inference_id}`,
          `البصمة ${result.evidence_hash}`,
          `السلطة ${result.authority}`,
        ].join('\n');
      }
      await services.refresh();
    } catch (cause) {
      if (advisoryRequest === request) advisoryResult.textContent = (cause as Error).message;
    } finally {
      if (advisoryRequest === request) {
        advisoryRequest = undefined;
        advisoryResult.removeAttribute('aria-busy');
        syncControls();
      }
    }
  });

  chips.forEach(chip => chip.addEventListener('click', () => {
    const key = chip.dataset.hgScenario ?? '';
    const match = approvals.find(approval => approval.scenario === key);
    if (match) {
      for (const item of chips) {
        item.classList.toggle('active', item === chip);
        item.setAttribute('aria-pressed', String(item === chip));
      }
      setSelected(match.id, true);
    } else {
      showError('هذا السيناريو غير موجود داخل مساحة التجربة الحالية؛ أنشئ الطلب أو أعد تحميل المساحة.');
    }
  }));

  refreshButton?.addEventListener('click', () => { void services.refresh(); });
  search.addEventListener('input', renderQueue);
  statusFilter.addEventListener('change', renderQueue);
  clear.addEventListener('click', () => {
    search.value = '';
    statusFilter.value = '';
    renderQueue();
    search.focus();
  });
  createForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (creating || unconfirmedCreation || !writable) return;
    const title = createTitle.value.trim();
    if (title.length < 2) {
      createResult.textContent = 'اكتب عنوانًا للطلب بحرفين على الأقل.';
      createTitle.focus();
      return;
    }
    const description = createDescription.value.trim();
    creating = true;
    createResult.textContent = 'جارٍ إنشاء الطلب…';
    syncControls();
    try {
      const result = await services.post<{ approval: Approval }>('approvals', {
        title,
        description: description || null,
        asset_id: createAsset.value || null,
        assessment_id: createAssessment.value || null,
      });
      createResult.textContent = 'أُرسل الطلب للمراجعة.';
      createForm.reset();
      renderCreateAssessments();
      await services.refresh();
      if (result.approval?.id) setSelected(result.approval.id);
    } catch (cause) {
      unconfirmedCreation = cause instanceof LabRequestError && cause.unknownOutcome;
      createResult.textContent = (cause as Error).message;
    } finally {
      creating = false;
      syncControls();
    }
  });

  // D14.1: a session ending while the confirmation dialog is open must drop
  // the pending payload; the server remains the authority on any new attempt.
  document.addEventListener('workspace-session-ended', () => closeConfirmation());

  document.addEventListener('workspace-write-reconciled', event => {
    const path = (event as CustomEvent<{ path: string }>).detail.path;
    if (path === 'approvals') {
      unconfirmedCreation = false;
      createResult.textContent = 'أكد الخادم حفظ طلب المراجعة السابق.';
    }
    const decision = /^approvals\/([^/]+)\/decision$/.exec(path);
    if (decision) unconfirmedDecisions.delete(decision[1]);
    syncControls();
  });

  return {
    showStaleQueue() {
      staleQueue = true;
      loadState.dataset.state = 'error';
      loadState.hidden = false;
      loadState.textContent = 'تعذر تحديث طلبات المراجعة. تظهر آخر قائمة مقروءة. حدّثها قبل تسجيل قرار.';
      syncControls();
    },
    updateSupporting(nextAssets: Asset[], nextAssessments: Assessment[], issue: string) {
      assets = nextAssets;
      assessments = nextAssessments;
      supportingDataIssue = issue;
      updateCreateOptions();
      syncControls();
    },
    setSupportingDataIssue(message: string) {
      supportingDataIssue = message;
      syncControls();
    },
    setUnavailable(message: string) {
      loadState.dataset.state = 'error';
      approvals = [];
      selectedId = null;
      clearAdvisory();
      loadState.hidden = false;
      loadState.textContent = message;
      render();
      empty.hidden = true;
      showError(message);
    },
    setWritable(value: boolean) {
      if (writable !== value) clearAdvisory();
      writable = value;
      syncControls();
    },
    update(nextApprovals: Approval[], nextAssets: Asset[], nextAssessments: Assessment[], nextRole: string | null) {
      staleQueue = false;
      loadState.dataset.state = 'ready';
      loadState.hidden = true;
      loadState.textContent = '';
      const previous = selected();
      const previousRole = role;
      approvals = nextApprovals;
      assets = nextAssets;
      assessments = nextAssessments;
      role = nextRole;
      updateCreateOptions();
      if (requestedApproval) {
        requestedApproval = false;
        unavailableApproval = !linkedApproval || !approvals.some(item => item.id === linkedApproval);
        if (approvals.some(item => item.id === linkedApproval)) {
          if (selectedId !== linkedApproval) clearAdvisory();
          selectedId = linkedApproval;
          for (const input of decisionInputs) input.checked = false;
          rationale.value = '';
          showError(blockText(selected()));
        }
      }
      if (storedApproval) {
        if (approvals.some(item => item.id === storedApproval)) selectedId = storedApproval;
        storedApproval = null;
      }
      if (!unavailableApproval && !approvals.some(item => item.id === selectedId)) {
        const preferred = approvals.find(item => item.derived_status === 'PENDING') ?? approvals[0] ?? null;
        if (preferred) {
          selectedId = preferred.id;
          for (const input of decisionInputs) input.checked = false;
          rationale.value = '';
          showError(blockText(preferred));
        } else {
          selectedId = null;
        }
      }
      const current = selected();
      // D14.1: a refresh that changes identity, state, or authority while the
      // confirmation dialog is open invalidates the pending confirmation.
      if (pendingConfirmation && (!current || current.id !== pendingConfirmation.approvalId
        || current.derived_status !== 'PENDING' || !current.can_decide)) {
        closeConfirmation();
      }
      if (current) saveSelection('human-gate', { approvalId: current.id });
      if (previousRole !== role || previous?.id !== current?.id
        || previous?.derived_status !== current?.derived_status || previous?.can_decide !== current?.can_decide) {
        clearAdvisory();
      }
      render();
      if (unavailableApproval) showError('طلب المراجعة المحدد في الرابط غير متاح ضمن هذه المساحة.');
    },
    prepareReview(assessment: Assessment) {
      if (!assets.some(asset => asset.id === assessment.asset_id)) return;
      createAsset.value = assessment.asset_id;
      renderCreateAssessments();
      createAssessment.value = assessment.id;
      if (!createTitle.value.trim()) createTitle.value = 'مراجعة تقييم مخاطر';
      createTitle.focus({ preventScroll: true });
    },
    state: () => ({ role, writable, selectedId }),
  };
}
