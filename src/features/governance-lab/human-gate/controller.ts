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
  advisoryIsStale, advisorySnapshotFor, authorityView, decisionAlternativesView, decisionIntelligenceFacts,
  decisionReadinessView, evidenceSummaryView, executiveSummaryFacts, governanceIndicators,
  hasPendingInformation, missingInformationView, policyContextView, riskContextView, sourceProductLabel,
} from './presentation';
import type { AdvisoryContextSnapshot, DecisionAlternativeId } from './presentation';
import { revealAigasSurface } from '../../../scripts/aigas-motion';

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
  // R12.8.2-G-D15: level + previewed alternative ride along with the approval
  // selection (same namespaced store). Drafts/reasons are never persisted.
  let level: 1 | 2 = (!requestedApproval && loadSelection('human-gate')?.level === '2') ? 2 : 1;
  let selectedAlternative: DecisionAlternativeId | null = null;
  let selectedRiskCell: string | null = null;
  let advisoryContext: AdvisoryContextSnapshot | null = null;
  const openImplications = new Set<DecisionAlternativeId>();
  if (!requestedApproval) {
    const alt = loadSelection('human-gate')?.alternative;
    if (alt === 'approve' || alt === 'reject' || alt === 'information') selectedAlternative = alt;
  }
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

  // --- R12.8.2-G-D15 Level-2 Decision Context -------------------------------
  const levelView1 = root.querySelector<HTMLElement>('[data-hg-level-view="1"]');
  const levelView2 = root.querySelector<HTMLElement>('[data-hg-level-view="2"]');
  const dcIntelligence = root.querySelector<HTMLElement>('[data-hg-dc-intelligence]');
  const dcInfoState = root.querySelector<HTMLElement>('[data-hg-dc-info-state]');
  const dcInfoNotes = root.querySelector<HTMLElement>('[data-hg-dc-info-notes]');
  const dcAuthState = root.querySelector<HTMLElement>('[data-hg-dc-auth-state]');
  const dcAuthNote = root.querySelector<HTMLElement>('[data-hg-dc-auth-note]');
  const dcRiskFacts = root.querySelector<HTMLElement>('[data-hg-dc-risk-facts]');
  const dcRiskViz = root.querySelector<HTMLElement>('[data-hg-dc-risk-viz]');
  const dcRiskMissing = root.querySelector<HTMLElement>('[data-hg-dc-risk-missing]');
  const dcRiskLinkHost = root.querySelector<HTMLElement>('[data-hg-dc-risk-link-host]');
  const dcMatrix = root.querySelector<HTMLElement>('[data-hg-dc-matrix]');
  const dcBars = root.querySelector<HTMLElement>('[data-hg-dc-bars]');
  const dcRiskInspector = root.querySelector<HTMLElement>('[data-hg-dc-risk-inspector]');
  const dcRiskClear = root.querySelector<HTMLButtonElement>('[data-hg-dc-risk-clear]');
  const dcPolicy = root.querySelector<HTMLElement>('[data-hg-dc-policy]');
  const dcPolicyNote = root.querySelector<HTMLElement>('[data-hg-dc-policy-note]');
  const dcAlternatives = root.querySelector<HTMLElement>('[data-hg-dc-alternatives]');
  const dcCompareBody = root.querySelector<HTMLElement>('[data-hg-dc-compare-body]');
  const dcImplications = root.querySelector<HTMLElement>('[data-hg-dc-implications]');
  const dcMissing = root.querySelector<HTMLElement>('[data-hg-dc-missing]');
  const dcEvidence = root.querySelector<HTMLElement>('[data-hg-dc-evidence]');
  const dcAdvisoryButton = root.querySelector<HTMLButtonElement>('[data-hg-advisory-l2]');
  const dcAdvisoryResult = root.querySelector<HTMLElement>('[data-hg-dc-advisory-result]');
  const dcProvenance = root.querySelector<HTMLElement>('[data-hg-dc-provenance]');
  const dcAdvisoryStale = root.querySelector<HTMLElement>('[data-hg-dc-advisory-stale]');
  const dcHandoffSummary = root.querySelector<HTMLElement>('[data-hg-dc-handoff-summary]');
  const dcSelectedAlt = root.querySelector<HTMLElement>('[data-hg-dc-selected-alt]');
  const dcHeading = root.querySelector<HTMLElement>('[data-hg-dc-heading]');

  function persistSelection() {
    if (selectedId) saveSelection('human-gate', {
      approvalId: selectedId, level: String(level), alternative: selectedAlternative ?? undefined,
    });
  }

  function setLevel(next: 1 | 2, focus = true) {
    level = next;
    if (levelView1) levelView1.hidden = next !== 1;
    if (levelView2) levelView2.hidden = next !== 2;
    for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-hg-level-btn]'))) {
      const active = button.dataset.hgLevelBtn === String(next);
      button.classList.toggle('hg-level-current', active);
      if (active) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
    }
    persistSelection();
    const surface = next === 2 ? levelView2 : levelView1;
    if (surface) revealAigasSurface(surface);
    if (focus) {
      if (next === 2) dcHeading?.focus({ preventScroll: false });
      else requestTitle.focus({ preventScroll: false });
    }
  }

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
    if (dcAdvisoryButton) dcAdvisoryButton.disabled = advisoryButton.disabled;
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
    advisoryContext = null;
    advisoryResult.removeAttribute('aria-busy');
    advisoryResult.textContent = 'لم تُطلب توصية بعد.';
    if (dcAdvisoryResult) {
      dcAdvisoryResult.removeAttribute('aria-busy');
      dcAdvisoryResult.textContent = 'لم تُطلب توصية بعد.';
    }
    if (dcProvenance) dcProvenance.textContent = '';
    if (dcAdvisoryStale) dcAdvisoryStale.hidden = true;
  }

  function setSelected(id: string, focus = false) {
    closeConfirmation();
    unavailableApproval = false;
    if (selectedId !== id) {
      clearAdvisory();
      selectedAlternative = null;
    }
    selectedId = id;
    selectedRiskCell = null;
    persistSelection();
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

  const dcCategoryLabels: Record<string, string> = {
    recorded: 'حقائق مسجّلة', deterministic: 'نتائج حتمية مسجّلة', missing: 'معلومات غير مسجّلة', unknown: 'غير معروف',
  };

  function renderDecisionContext(approval: Approval | null) {
    if (!dcIntelligence) return;
    const unknown = approval ? unconfirmedDecisions.has(approval.id) : false;
    // Intelligence summary, categories never merged.
    const groups = new Map<string, Array<{ label: string; value: string }>>();
    for (const fact of decisionIntelligenceFacts(approval)) {
      groups.set(fact.category, [...(groups.get(fact.category) ?? []), fact]);
    }
    dcIntelligence.replaceChildren(...[...groups.entries()].map(([category, facts]) => {
      const group = element('div', 'hg-dc-cat');
      group.append(element('h5', undefined, dcCategoryLabels[category] ?? category));
      const list = element('dl', 'hg-dc-cat-facts');
      list.replaceChildren(...facts.map(fact => factRow(fact.label, fact.value)));
      group.append(list);
      return group;
    }));
    // Readiness: information readiness separate from reviewer eligibility.
    const readiness = decisionReadinessView(approval, writable, unknown);
    if (dcInfoState) {
      dcInfoState.textContent = readiness.informationState === 'available'
        ? 'المعلومات الأساسية متاحة' : readiness.informationState === 'partial'
          ? 'جزئية — توجد فجوات مسجّلة أدناه' : 'ناقصة في عناصر جوهرية';
      dcInfoState.dataset.state = readiness.informationState;
    }
    dcInfoNotes?.replaceChildren(...readiness.informationNotes.map(note => element('li', undefined, note)));
    if (dcAuthState) {
      dcAuthState.textContent = readiness.authorityState === 'eligible'
        ? 'مخول لاتخاذ القرار الآن' : readiness.authorityState === 'information-only'
          ? 'القرار غير متاح؛ طلب المعلومات متاح' : 'غير مخول حاليًا';
      dcAuthState.dataset.state = readiness.authorityState;
    }
    if (dcAuthNote) dcAuthNote.textContent = readiness.blockText ?? 'يمكنك استعمال مسار القرار في نظرة المراجعة عند الاستعداد.';
    renderRiskContext(approval);
    // Policy context.
    const policy = policyContextView(approval);
    dcPolicy?.replaceChildren(
      factRow('مراجع السياسات/القواعد المسجّلة', policy.references.length ? policy.references.join(' · ') : 'لا مرجع مسجّل.'),
      factRow('النتائج المسجّلة', policy.findings.length ? policy.findings.join(' · ') : 'لا نتيجة مسجّلة.'),
      factRow('قيود مانعة حالية', policy.restrictions.length ? policy.restrictions.join(' · ') : 'لا قيد مسجّل.'),
      factRow('متطلبات مراجعة مسجّلة', policy.requirements.length ? policy.requirements.join(' · ') : 'لا متطلب مسجّل إضافي.'),
    );
    if (dcPolicyNote) dcPolicyNote.textContent = policy.note;
    renderAlternatives(approval, unknown);
    // Missing information.
    dcMissing?.replaceChildren(...missingInformationView(approval).map(item => {
      const li = element('li');
      const tag = element('span', 'hg-dc-tag', item.kind === 'required' ? 'مطلوبة' : item.kind === 'unavailable' ? 'غير مسجّلة' : 'داعمة اختيارية');
      li.append(tag, document.createTextNode(item.text));
      return li;
    }));
    // Evidence summary (approval id is never presented as a ledger event id).
    dcEvidence?.replaceChildren(...evidenceSummaryView(approval).map(item => {
      const li = element('li');
      li.append(element('strong', undefined, item.title));
      li.append(element('span', undefined, item.detail));
      if (item.meta) li.append(element('span', 'hg-evidence-meta', item.meta));
      if (item.kind === 'event' && approval) {
        const event = approval.events.find(candidate => candidate.event_type === item.title);
        const href = event ? ledgerEventLink(event.id) : null;
        if (href) {
          const link = element('a', 'hg-inline-link', 'فتح الحدث في سجل الأدلة');
          link.href = href;
          li.append(link);
        }
      }
      return li;
    }));
    if (!evidenceSummaryView(approval).length) {
      dcEvidence?.replaceChildren(element('li', 'hg-empty', 'اختر طلبًا لعرض الأدلة المرتبطة المسجّلة.'));
    }
    // Human authority handoff summary.
    const view = authorityView(approval, writable, unknown);
    if (dcHandoffSummary) {
      dcHandoffSummary.textContent = !approval ? 'اختر طلبًا لعرض أهليتك.'
        : view.canDecideNow ? 'أنت مخول بتسجيل اعتماد أو رفض عبر مسار القرار القائم بعد مراجعة هذا السياق.'
          : view.canRequestInformation ? 'القرار غير متاح لك الآن، بينما يمكنك طلب معلومات إضافية عبر مسارها القائم.'
            : `لا إجراء متاح لك الآن.${view.blockText ? ' ' + view.blockText : ''}`;
    }
    if (dcSelectedAlt) {
      const alt = decisionAlternativesView(approval, writable, unknown)
        .find(item => item.id === selectedAlternative);
      dcSelectedAlt.textContent = alt ? alt.label : 'لا شيء محدد';
    }
    if (dcAdvisoryStale && advisoryContext && advisoryIsStale(advisoryContext, approval)) {
      dcAdvisoryStale.hidden = false;
    }
  }

  function renderRiskContext(approval: Approval | null) {
    const risk = riskContextView(approval);
    dcRiskFacts?.replaceChildren();
    if (dcRiskLinkHost) dcRiskLinkHost.replaceChildren();
    if (!risk.available) {
      if (dcRiskViz) dcRiskViz.hidden = true;
      if (dcRiskMissing) dcRiskMissing.textContent = risk.missingNotes.join(' ');
      return;
    }
    if (dcRiskMissing) dcRiskMissing.textContent = risk.missingNotes.join(' ');
    dcRiskFacts?.replaceChildren(
      factRow('معرف التقييم', risk.assessmentId ?? '—'),
      factRow('الأصل المرتبط', risk.assetLabel ?? 'غير مسجّل'),
      factRow('الاحتمالية المسجّلة', String(risk.likelihood)),
      factRow('الأثر المسجّل', String(risk.impact)),
      factRow('الدرجة المسجّلة', `${risk.score}/9`),
      factRow('المستوى المسجّل', risk.levelLabel ?? '—'),
      factRow('منهجية التقييم', risk.methodVersion ?? '—'),
      factRow('تاريخ التقييم', risk.createdAt ? shortTime(risk.createdAt) : '—'),
      ...(risk.residual ? [factRow('الخطر المتبقي المسجّل', `${risk.residual.levelLabel} · ${risk.residual.score}/9 · الاحتمالية ${risk.residual.likelihood} · الأثر ${risk.residual.impact}`)] : []),
      ...(risk.controls ? [factRow('الضوابط المسجّلة', risk.controls)] : []),
      ...(risk.effectiveness ? [factRow('فعالية الضوابط المسجّلة', risk.effectiveness)] : []),
      ...(risk.treatment ? [factRow('المعالجة المسجّلة', risk.treatment)] : []),
    );
    if (dcRiskLinkHost && risk.assessmentId) {
      const href = assessmentLink(risk.assessmentId);
      if (href) {
        const link = element('a', 'hg-inline-link', 'فتح التقييم ومحاكاة E-RE-03 في محرك المخاطر');
        link.href = href;
        dcRiskLinkHost.append(link);
      }
    }
    renderRiskViz(risk);
  }

  function renderRiskViz(risk: ReturnType<typeof riskContextView>) {
    if (!dcRiskViz || !dcMatrix || !dcBars) return;
    dcRiskViz.hidden = false;
    const inherentKey = `${risk.likelihood}-${risk.impact}`;
    const residualKey = risk.residual ? `${risk.residual.likelihood}-${risk.residual.impact}` : null;
    const cells: HTMLElement[] = [];
    for (let impact = 3; impact >= 1; impact -= 1) {
      for (let likelihood = 1; likelihood <= 3; likelihood += 1) {
        const key = `${likelihood}-${impact}`;
        const marks: string[] = [];
        if (key === inherentKey) marks.push('الخطر الكامن');
        if (key === residualKey) marks.push('الخطر المتبقي');
        const cell = element('button', 'hg-dc-cell');
        cell.type = 'button';
        cell.dataset.hgRiskCell = key;
        cell.setAttribute('aria-pressed', String(selectedRiskCell === key));
        if (key === inherentKey) cell.dataset.inherent = 'true';
        if (key === residualKey) cell.dataset.residual = 'true';
        cell.setAttribute('aria-label', `احتمالية ${likelihood} وأثر ${impact}`
          + (marks.length ? ` — ${marks.join(' و')}` : ' — لا قيمة مسجلة'));
        cell.textContent = marks.length ? marks.join(' + ') : `${likelihood}×${impact}`;
        cells.push(cell);
      }
    }
    dcMatrix.replaceChildren(...cells);
    const bar = (label: string, score: number | null, levelLabel: string | null) => {
      const row = element('div', 'hg-dc-bar-row');
      row.append(element('span', 'hg-dc-bar-label', label));
      const track = element('span', 'hg-dc-bar-track');
      const fill = element('span', 'hg-dc-bar-fill');
      fill.style.inlineSize = score == null ? '0%' : `${Math.round((score / 9) * 100)}%`;
      track.append(fill);
      row.append(track);
      row.append(element('span', 'hg-dc-bar-value', score == null ? 'غير مسجل' : `${levelLabel ?? ''} · ${score}/9`));
      return row;
    };
    dcBars.replaceChildren(
      bar('الخطر الكامن', risk.score, risk.levelLabel),
      bar('الخطر المتبقي', risk.residual?.score ?? null, risk.residual?.levelLabel ?? null),
    );
    if (dcRiskClear) dcRiskClear.hidden = !selectedRiskCell;
    updateRiskInspector(risk);
  }

  function updateRiskInspector(risk: ReturnType<typeof riskContextView>) {
    if (!dcRiskInspector) return;
    if (!selectedRiskCell) {
      dcRiskInspector.textContent = 'لم يُختر موضع بعد. القيم أعلاه مسجّلة في التقييم المرتبط.';
      return;
    }
    const [likelihood, impact] = selectedRiskCell.split('-').map(Number);
    const findings: string[] = [];
    if (likelihood === risk.likelihood && impact === risk.impact) {
      findings.push(`الخطر الكامن المسجّل: ${risk.levelLabel} · ${risk.score}/9 عند احتمالية ${risk.likelihood} وأثر ${risk.impact}`);
    }
    if (risk.residual && likelihood === risk.residual.likelihood && impact === risk.residual.impact) {
      findings.push(`الخطر المتبقي المسجّل: ${risk.residual.levelLabel} · ${risk.residual.score}/9 عند احتمالية ${risk.residual.likelihood} وأثر ${risk.residual.impact}`);
    }
    dcRiskInspector.textContent = findings.length
      ? findings.join(' — ') + ` · المصدر: التقييم ${risk.assessmentId ?? ''} (${risk.methodVersion ?? ''}).`
      : `احتمالية ${likelihood} وأثر ${impact}: لا قيمة كامنة أو متبقية مسجّلة عند هذا الموضع في التقييم المرتبط.`;
  }

  function renderAlternatives(approval: Approval | null, unknown: boolean) {
    const alternatives = decisionAlternativesView(approval, writable, unknown);
    dcAlternatives?.replaceChildren(...alternatives.map(alternative => {
      const article = element('article', 'hg-dc-alt');
      article.dataset.hgAlt = alternative.id;
      const toggle = element('button', 'hg-dc-alt-toggle');
      toggle.type = 'button';
      toggle.dataset.hgAltToggle = alternative.id;
      toggle.setAttribute('aria-pressed', String(selectedAlternative === alternative.id));
      toggle.append(element('strong', undefined, alternative.label));
      toggle.append(element('span', 'hg-dc-alt-state',
        alternative.eligible ? 'متاح الآن' : (alternative.unavailableReason ?? 'غير متاح الآن')));
      article.append(toggle);
      const details = element('details', 'hg-dc-alt-details');
      details.open = openImplications.has(alternative.id);
      details.addEventListener('toggle', () => {
        if (details.open) openImplications.add(alternative.id);
        else openImplications.delete(alternative.id);
      });
      const summary = element('summary', undefined, 'الشروط والآثار المؤكدة');
      details.append(summary);
      const condList = element('ul', 'hg-dc-list');
      condList.replaceChildren(...alternative.conditions.map(text => element('li', undefined, text)));
      const implList = element('ul', 'hg-dc-list');
      implList.replaceChildren(...alternative.implications.map(item => element('li', undefined, item.text)));
      details.append(element('p', 'hg-dc-note', 'الشروط اللازمة:'), condList);
      details.append(element('p', 'hg-dc-note', 'الآثار المؤكدة من السلوك الخادمي:'), implList);
      article.append(details);
      return article;
    }));
    dcCompareBody?.replaceChildren(...alternatives.map(alternative => {
      const row = element('tr');
      row.append(element('th', undefined, alternative.label));
      row.lastElementChild?.setAttribute('scope', 'row');
      row.append(element('td', undefined, alternative.eligible ? 'متاح الآن' : (alternative.unavailableReason ?? 'غير متاح')));
      row.append(element('td', undefined, alternative.implications.map(item => item.text).join(' ')));
      return row;
    }));
    if (dcImplications) {
      const chosen = alternatives.find(item => item.id === selectedAlternative);
      dcImplications.replaceChildren();
      if (chosen) {
        const box = element('div', 'hg-dc-impl-box');
        box.append(element('h5', undefined, `تبعات معاينة: ${chosen.label}`));
        const list = element('ul', 'hg-dc-list');
        list.replaceChildren(...chosen.implications.map(item => element('li', undefined, item.text)));
        box.append(list);
        box.append(element('p', 'hg-dc-note',
          'هذه تبعات مؤكدة من عقد الخادم الحالي. أي أثر تشغيلي خارجي غير منصوص عليه هنا غير مُدّعى. الاختيار هنا لا يعبّئ قرارك النهائي.'));
        dcImplications.append(box);
      }
    }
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
    renderDecisionContext(approval);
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

  // One governed advisory request, started only by an explicit click from
  // either level. Local interaction with the rendered output never re-calls
  // the model, and the response is bound to the approval it was asked for.
  async function requestAdvisory(target: HTMLElement) {
    const approval = selected();
    if (!approval || !writable || approval.derived_status !== 'PENDING' || asking()) return;
    const request = {};
    advisoryRequest = request;
    advisoryContext = advisorySnapshotFor(approval);
    const requestedId = approval.id;
    target.setAttribute('aria-busy', 'true');
    advisoryResult.setAttribute('aria-busy', 'true');
    if (dcAdvisoryResult) dcAdvisoryResult.setAttribute('aria-busy', 'true');
    if (dcAdvisoryStale) dcAdvisoryStale.hidden = true;
    syncControls();
    target.textContent = 'جارٍ طلب التوصية من النموذج…';
    try {
      const result = await services.post<{
        advisory: { recommendation: string; considerations: string };
        inference_id: string; model: string; evidence_hash: string; authority: 'ADVISORY_ONLY';
        intelligence?: { rich_output?: import('../../../scripts/ai-response-renderer').RichOutput };
        generative_ui?: import('../../../scripts/ai-response-renderer').GenerativeUi;
      }>(`approvals/${approval.id}/advisory`, {});
      if (advisoryRequest !== request || !root.isConnected) return;
      // A response for a previous selection is never shown under a new one.
      if (selectedId !== requestedId) return;
      if (result.generative_ui) {
        renderGenerativeUI(target, result.generative_ui, { reveal: true, richFallback: result.intelligence?.rich_output });
      } else if (result.intelligence?.rich_output) {
        renderRichResponse(target, result.intelligence.rich_output, { reveal: true });
      } else {
        target.textContent = [
          `توصية استشارية (لا تمنح قرارًا): ${result.advisory.recommendation}`,
          `اعتبارات: ${result.advisory.considerations}`,
          `النموذج ${result.model} · المرجع ${result.inference_id}`,
          `البصمة ${result.evidence_hash}`,
          `السلطة ${result.authority}`,
        ].join('\n');
      }
      if (dcProvenance) {
        dcProvenance.textContent = advisoryContext
          ? `سياق الاستشارة: الطلب REQ-${shortId(advisoryContext.approvalId).toUpperCase()}`
            + ` · التقييم ${advisoryContext.assessmentId ? shortId(advisoryContext.assessmentId) : 'غير مرتبط'}`
            + ` · النموذج ${result.model} · مرجع الاستدلال ${shortId(result.inference_id)} · سلطة استشارية فقط`
          : '';
      }
      if (dcAdvisoryStale && advisoryIsStale(advisoryContext, selected())) dcAdvisoryStale.hidden = false;
      await services.refresh();
    } catch (cause) {
      if (advisoryRequest === request && selectedId === requestedId) {
        target.textContent = (cause as Error).message;
      }
    } finally {
      if (advisoryRequest === request) {
        advisoryRequest = undefined;
        advisoryResult.removeAttribute('aria-busy');
        if (dcAdvisoryResult) dcAdvisoryResult.removeAttribute('aria-busy');
        if (target !== advisoryResult && target !== dcAdvisoryResult) target.removeAttribute('aria-busy');
        syncControls();
      }
    }
  }

  advisoryButton.addEventListener('click', () => { void requestAdvisory(advisoryResult); });
  dcAdvisoryButton?.addEventListener('click', () => {
    if (dcAdvisoryResult) void requestAdvisory(dcAdvisoryResult);
  });

  // Level navigation (D15): levels 1-2 are in-place views of the same case;
  // level 3 jumps to the existing information-request workspace in Level 1.
  for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-hg-level-btn]'))) {
    button.addEventListener('click', () => setLevel(button.dataset.hgLevelBtn === '2' ? 2 : 1));
  }
  for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-hg-goto-level]'))) {
    button.addEventListener('click', () => {
      const target = button.dataset.hgGotoLevel;
      if (target === '2') setLevel(2);
      else if (target === '1') setLevel(1);
      else if (target === '3') {
        setLevel(1, false);
        const panel = root.querySelector<HTMLElement>('[data-info-request-panel]');
        const select = root.querySelector<HTMLSelectElement>('[data-info-request-approval]');
        panel?.scrollIntoView({ block: 'start' });
        select?.focus({ preventScroll: true });
      }
    });
  }
  if (level === 2) setLevel(2, false);

  // Alternative preview selection is local only: it never touches the
  // decision radios, the rationale, or any server state.
  dcAlternatives?.addEventListener('click', event => {
    const toggle = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-hg-alt-toggle]');
    if (!toggle) return;
    const id = toggle.dataset.hgAltToggle as DecisionAlternativeId;
    selectedAlternative = selectedAlternative === id ? null : id;
    persistSelection();
    renderDecisionContext(selected());
    dcAlternatives?.querySelector<HTMLButtonElement>(`[data-hg-alt-toggle="${id}"]`)?.focus({ preventScroll: true });
  });
  dcMatrix?.addEventListener('click', event => {
    const cell = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-hg-risk-cell]');
    if (!cell?.dataset.hgRiskCell) return;
    selectedRiskCell = selectedRiskCell === cell.dataset.hgRiskCell ? null : cell.dataset.hgRiskCell;
    renderRiskContext(selected());
    const refreshed = dcMatrix.querySelector<HTMLButtonElement>(`[data-hg-risk-cell="${selectedRiskCell ?? ''}"]`);
    refreshed?.focus({ preventScroll: true });
  });
  dcRiskClear?.addEventListener('click', () => {
    selectedRiskCell = null;
    renderRiskContext(selected());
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
      if (previous && current && previous.id !== current.id) selectedAlternative = null;
      if (current) persistSelection();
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
