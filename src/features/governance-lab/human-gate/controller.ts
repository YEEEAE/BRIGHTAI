import { bindAnalyticalNavigation, captureRecoveryFocus, captureResourceView, LabRequestError } from '../shared/interaction';
import { loadSelection, saveSelection } from '../shared/selection-store';
import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import { assessmentLink, firewallCheckLink, hasContextParam, kernelWorkflowLink, ledgerEventLink, readContextParam, recordedApprovalId } from '../shared/contextual-navigation';
import {
  blockLabels, decisionLabels, eventLabels, firewallLabels, reviewReasonLabels,
  riskLabels, statusLabels,
} from './types';
import type {
  Approval, Assessment, Asset, Decision, FirewallEvidence, ReviewStatus, WorkspaceServices,
} from './types';
import {
  advisoryIsStale, advisorySnapshotFor, auditAccountability, auditIdentifiers, auditInferenceMetadata,
  auditPolicyVersions, auditRelationships, auditTimestamps, auditTraceabilityRefs, auditVerificationItems,
  auditVerificationSummary, authorityView, compareEvidence, decisionAlternativesView,
  decisionIntelligenceFacts, decisionReadinessView, evidenceInventory, evidenceKindLabels,
  evidenceSummaryView, executiveSummaryFacts, filterEvidence, governanceIndicators,
  hasPendingInformation, informationLifecycleView, INTEGRITY_NOTES, integrityStateLabels,
  missingInformationView, policyContextView, provenanceLabels, receiptKeyValid, receiptView,
  riskContextView, sanitizedAuditMetadata, sourceProductLabel, timelineView,
} from './presentation';
import type {
  AdvisoryContextSnapshot, AuditNode, DecisionAlternativeId, EvidenceItem, IntegrityState, ReceiptView,
} from './presentation';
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
  let restoredWriteJournal = false;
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
  const storedSelection = requestedApproval ? null : loadSelection('human-gate');
  let storedApproval: string | null = storedSelection?.approvalId ?? null;
  // R12.8.2-G-D15: level + previewed alternative ride along with the approval
  // selection (same namespaced store). Drafts/reasons are never persisted.
  // R12.8.2-G-D16: level 3 restores evidence/event references only; they are
  // revalidated against the selected approval before any use.
  // R12.8.2-G-D17: level 4 restores one opaque audit reference and the
  // metadata disclosure state only; receipt keys are never persisted.
  const storedLevel = storedSelection?.level;
  let level: 1 | 2 | 3 | 4 = storedLevel === '4' ? 4 : storedLevel === '3' ? 3 : storedLevel === '2' ? 2 : 1;
  let selectedAlternative: DecisionAlternativeId | null = null;
  let selectedRiskCell: string | null = null;
  const advisoryContexts = new Map<HTMLElement, AdvisoryContextSnapshot>();
  const openImplications = new Set<DecisionAlternativeId>();
  if (!requestedApproval) {
    const alt = loadSelection('human-gate')?.alternative;
    if (alt === 'approve' || alt === 'reject' || alt === 'information') selectedAlternative = alt;
  }
  let selectedEvidenceRef: string | null = null;
  let selectedEventRef: string | null = null;
  let compareRef: string | null = null;
  let evidenceQuery = '';
  let evidenceKind = '';
  let evidenceSort: 'recent' | 'oldest' | 'kind' = 'recent';
  let inspectorOpen = false;
  let infoSubmitting = false;
  let eiStateText = 'لم يُرسل طلب بعد في هذه المساحة.';
  let eiAdvisoryContext: { approvalId: string; evidenceRef: string | null; integrity: IntegrityState | null } | null = null;
  const unconfirmedInfo = new Set<string>();
  let pendingInfoConfirmation: { approvalId: string; questions: string[]; rationale: string; dueInHours: number | null } | null = null;
  if (!requestedApproval) {
    const stored = loadSelection('human-gate');
    selectedEvidenceRef = stored?.evidenceRef ?? null;
    selectedEventRef = stored?.eventRef ?? null;
    evidenceKind = stored?.evidenceKind ?? '';
  }
  let selectedAuditRef: string | null = storedSelection?.auditRef ?? null;
  let metadataOpen = storedSelection?.metadataOpen !== false;
  let receiptBusy = false;
  let receiptSeq = 0;
  let receiptState: { state: 'IDLE' | 'CHECKING' | 'INVALID' | 'ERROR' | 'DONE'; key: string | null; view: ReceiptView | null; message: string | null } = {
    state: 'IDLE', key: null, view: null, message: null,
  };
  let detailCopyHash: string | null = null;
  let detailCopyId: string | null = null;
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
  const advisoryStale = root.querySelector<HTMLElement>('[data-hg-advisory-stale]');
  const dcAdvisoryStale = root.querySelector<HTMLElement>('[data-hg-dc-advisory-stale]');
  const dcHandoffSummary = root.querySelector<HTMLElement>('[data-hg-dc-handoff-summary]');
  const dcSelectedAlt = root.querySelector<HTMLElement>('[data-hg-dc-selected-alt]');
  const dcHeading = root.querySelector<HTMLElement>('[data-hg-dc-heading]');

  // --- R12.8.2-G-D16 Level-3 Evidence Investigation hosts -------------------
  const levelView3 = root.querySelector<HTMLElement>('[data-hg-level-view="3"]');
  const eiHeading = root.querySelector<HTMLElement>('[data-hg-ei-heading]');
  const eiEvCount = root.querySelector<HTMLElement>('[data-hg-ev-count]');
  const eiEvSearch = root.querySelector<HTMLInputElement>('[data-hg-ev-search]');
  const eiEvKind = root.querySelector<HTMLSelectElement>('[data-hg-ev-kind]');
  const eiEvSort = root.querySelector<HTMLSelectElement>('[data-hg-ev-sort]');
  const eiEvClear = root.querySelector<HTMLButtonElement>('[data-hg-ev-clear]');
  const eiEvEmpty = root.querySelector<HTMLElement>('[data-hg-ev-empty]');
  const eiEvList = root.querySelector<HTMLElement>('[data-hg-ev-list]');
  const eiCompareHost = root.querySelector<HTMLElement>('[data-hg-ev-compare]');
  const eiTimeline = root.querySelector<HTMLElement>('[data-hg-timeline]');
  const eiEventDetail = root.querySelector<HTMLElement>('[data-hg-event-detail]');
  const eiMissing = root.querySelector<HTMLElement>('[data-hg-ei-missing]');
  const eiRequests = root.querySelector<HTMLElement>('[data-hg-ei-requests]');
  const eiEligibility = root.querySelector<HTMLElement>('[data-hg-ei-eligibility]');
  const eiDraftNote = root.querySelector<HTMLElement>('[data-hg-ei-draft-note]');
  const eiQuestions = root.querySelector<HTMLTextAreaElement>('[data-hg-ei-questions]');
  const eiRationale = root.querySelector<HTMLInputElement>('[data-hg-ei-rationale]');
  const eiDue = root.querySelector<HTMLSelectElement>('[data-hg-ei-due]');
  const eiError = root.querySelector<HTMLElement>('[data-hg-ei-error]');
  const eiState = root.querySelector<HTMLElement>('[data-hg-ei-state]');
  const eiSubmit = root.querySelector<HTMLButtonElement>('[data-hg-ei-submit]');
  const eiAdvisoryButton = root.querySelector<HTMLButtonElement>('[data-hg-advisory-l3]');
  const eiAdvisoryResult = root.querySelector<HTMLElement>('[data-hg-ei-advisory-result]');
  const eiProvenance = root.querySelector<HTMLElement>('[data-hg-ei-provenance]');
  const eiAdvisoryStale = root.querySelector<HTMLElement>('[data-hg-ei-advisory-stale]');
  const eiInspectorSlot = root.querySelector<HTMLElement>('[data-hg-inspector-slot]');
  const eiInspector = root.querySelector<HTMLElement>('[data-hg-inspector]');
  const eiInspectorDialog = root.querySelector<HTMLDialogElement>('[data-hg-inspector-dialog]');
  const eiInspHeading = root.querySelector<HTMLElement>('[data-hg-insp-heading]');
  const eiInspEmpty = root.querySelector<HTMLElement>('[data-hg-insp-empty]');
  const eiInspBody = root.querySelector<HTMLElement>('[data-hg-insp-body]');
  const eiInspRef = root.querySelector<HTMLElement>('[data-hg-insp-ref]');
  const eiInspFacts = root.querySelector<HTMLElement>('[data-hg-insp-facts]');
  const eiInspIntegrity = root.querySelector<HTMLElement>('[data-hg-insp-integrity]');
  const eiInspRelations = root.querySelector<HTMLElement>('[data-hg-insp-relations]');
  const eiInspLinks = root.querySelector<HTMLElement>('[data-hg-insp-links]');
  const eiInspAsk = root.querySelector<HTMLButtonElement>('[data-hg-insp-ask]');
  const eiInspCompare = root.querySelector<HTMLButtonElement>('[data-hg-insp-compare]');
  const eiInspClose = root.querySelector<HTMLButtonElement>('[data-hg-insp-close]');
  const eiInfoConfirmDialog = root.querySelector<HTMLDialogElement>('[data-hg-info-confirm-dialog]');
  const eiInfoConfirmFacts = root.querySelector<HTMLElement>('[data-hg-info-confirm-facts]');
  const eiInfoConfirmOk = root.querySelector<HTMLButtonElement>('[data-hg-info-confirm-ok]');
  const eiInfoConfirmCancel = root.querySelector<HTMLButtonElement>('[data-hg-info-confirm-cancel]');
  const eiNarrow = typeof window !== 'undefined' ? window.matchMedia('(max-width: 1100px)') : null;
  if (eiEvList) bindAnalyticalNavigation(eiEvList, '[data-hg-evidence-item]', 'vertical');
  if (eiTimeline) bindAnalyticalNavigation(eiTimeline, '[data-hg-timeline-item]', 'vertical');

  // --- R12.8.2-G-D17 Level-4 Technical Audit & Traceability hosts ----------
  const levelView4 = root.querySelector<HTMLElement>('[data-hg-level-view="4"]');
  const taHeading = root.querySelector<HTMLElement>('[data-hg-ta-heading]');
  const taIdentifiers = root.querySelector<HTMLElement>('[data-hg-ta-identifiers]');
  const taTimestamps = root.querySelector<HTMLElement>('[data-hg-ta-timestamps]');
  const taPolicies = root.querySelector<HTMLElement>('[data-hg-ta-policies]');
  const taIntegrity = root.querySelector<HTMLElement>('[data-hg-ta-integrity]');
  const taAccountability = root.querySelector<HTMLElement>('[data-hg-ta-accountability]');
  const taUnknownOutcome = root.querySelector<HTMLElement>('[data-hg-ta-unknown-outcome]');
  const taVerifyCount = root.querySelector<HTMLElement>('[data-hg-ta-verify-count]');
  const taVerifyFailure = root.querySelector<HTMLElement>('[data-hg-ta-verify-failure]');
  const taVerifyList = root.querySelector<HTMLElement>('[data-hg-ta-verify-list]');
  const taDetailEmpty = root.querySelector<HTMLElement>('[data-hg-ta-detail-empty]');
  const taDetail = root.querySelector<HTMLElement>('[data-hg-ta-detail]');
  const taDetailRef = root.querySelector<HTMLElement>('[data-hg-ta-detail-ref]');
  const taDetailFacts = root.querySelector<HTMLElement>('[data-hg-ta-detail-facts]');
  const taDetailIntegrity = root.querySelector<HTMLElement>('[data-hg-ta-detail-integrity]');
  const taDetailLinks = root.querySelector<HTMLElement>('[data-hg-ta-detail-links]');
  const taCopyHash = root.querySelector<HTMLButtonElement>('[data-hg-ta-copy-hash]');
  const taCopyId = root.querySelector<HTMLButtonElement>('[data-hg-ta-copy-id]');
  const taCopyStatus = root.querySelector<HTMLElement>('[data-hg-ta-copy-status]');
  const taTimeline = root.querySelector<HTMLElement>('[data-hg-ta-timeline]');
  const taNodes = root.querySelector<HTMLElement>('[data-hg-ta-nodes]');
  const taEdges = root.querySelector<HTMLElement>('[data-hg-ta-edges]');
  const taUnconfirmed = root.querySelector<HTMLElement>('[data-hg-ta-unconfirmed]');
  const taLinks = root.querySelector<HTMLElement>('[data-hg-ta-links]');
  const taInference = root.querySelector<HTMLElement>('[data-hg-ta-inference]');
  const taReceiptForm = root.querySelector<HTMLFormElement>('[data-hg-ta-receipt-form]');
  const taReceiptKey = root.querySelector<HTMLInputElement>('[data-hg-ta-receipt-key]');
  const taReceiptCheck = root.querySelector<HTMLButtonElement>('[data-hg-ta-receipt-check]');
  const taReceiptResult = root.querySelector<HTMLElement>('[data-hg-ta-receipt-result]');
  const taMetadataToggle = root.querySelector<HTMLButtonElement>('[data-hg-ta-metadata-toggle]');
  const taMetadataBody = root.querySelector<HTMLElement>('[data-hg-ta-metadata-body]');
  const taMetadataNote = root.querySelector<HTMLElement>('[data-hg-ta-metadata-note]');
  const taSummary = root.querySelector<HTMLElement>('[data-hg-ta-summary]');
  const taExplorer = root.querySelector<HTMLElement>('[data-hg-ta-metadata-explorer]');
  const taGroups = root.querySelector<HTMLElement>('[data-hg-ta-metadata-groups]');
  const taSearch = root.querySelector<HTMLInputElement>('[data-hg-ta-metadata-search]');
  const taMetadataStatus = root.querySelector<HTMLElement>('[data-hg-ta-metadata-status]');
  if (taVerifyList) bindAnalyticalNavigation(taVerifyList, '[data-hg-ta-event]', 'vertical');
  if (taTimeline) bindAnalyticalNavigation(taTimeline, '[data-hg-ta-node]', 'vertical');
  if (taNodes) bindAnalyticalNavigation(taNodes, '[data-hg-ta-node]', 'vertical');

  function persistSelection() {
    if (selectedId) saveSelection('human-gate', {
      approvalId: selectedId, level: String(level), alternative: selectedAlternative ?? undefined,
      evidenceRef: selectedEvidenceRef ?? undefined,
      eventRef: selectedEventRef ?? undefined,
      evidenceKind: evidenceKind || undefined,
      auditRef: selectedAuditRef ?? undefined,
      metadataOpen,
    });
  }

  function setLevel(next: 1 | 2 | 3 | 4, focus = true) {
    if (level !== next) {
      receiptSeq += 1;
      receiptBusy = false;
      receiptState = { state: 'IDLE', key: null, view: null, message: null };
      if (taReceiptKey) taReceiptKey.value = '';
      renderReceipt();
    }
    level = next;
    if (levelView1) levelView1.hidden = next !== 1;
    if (levelView2) levelView2.hidden = next !== 2;
    if (levelView3) levelView3.hidden = next !== 3;
    if (levelView4) levelView4.hidden = next !== 4;
    for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-hg-level-btn]'))) {
      const active = button.dataset.hgLevelBtn === String(next);
      button.classList.toggle('hg-level-current', active);
      if (active) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
    }
    persistSelection();
    const surface = next === 4 ? levelView4 : next === 3 ? levelView3 : next === 2 ? levelView2 : levelView1;
    if (surface) revealAigasSurface(surface);
    if (focus) {
      if (next === 4) taHeading?.focus({ preventScroll: false });
      else if (next === 3) eiHeading?.focus({ preventScroll: false });
      else if (next === 2) dcHeading?.focus({ preventScroll: false });
      else requestTitle.focus({ preventScroll: false });
    }
    if (next !== 3 && eiInspectorDialog?.open) eiInspectorDialog.close();
    if (next === 3) syncInspectorSurface();
    if (next === 4) renderAudit(selected());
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
    if (eiAdvisoryButton) eiAdvisoryButton.disabled = advisoryButton.disabled;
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
    advisoryContexts.clear();
    if (advisoryStale) advisoryStale.hidden = true;
    advisoryResult.removeAttribute('aria-busy');
    advisoryResult.textContent = 'لم تُطلب توصية بعد.';
    if (dcAdvisoryResult) {
      dcAdvisoryResult.removeAttribute('aria-busy');
      dcAdvisoryResult.textContent = 'لم تُطلب توصية بعد.';
    }
    if (dcProvenance) dcProvenance.textContent = '';
    if (dcAdvisoryStale) dcAdvisoryStale.hidden = true;
    eiAdvisoryContext = null;
    if (eiAdvisoryResult) {
      eiAdvisoryResult.removeAttribute('aria-busy');
      eiAdvisoryResult.textContent = 'لم يُطلب شرح بعد.';
    }
    if (eiProvenance) eiProvenance.textContent = '';
    if (eiAdvisoryStale) eiAdvisoryStale.hidden = true;
  }

  function setSelected(id: string, focus = false) {
    closeConfirmation();
    closeInfoConfirmation();
    unavailableApproval = false;
    if (selectedId !== id) {
      clearAdvisory();
      selectedAlternative = null;
      selectedEvidenceRef = null;
      selectedEventRef = null;
      selectedAuditRef = null;
      compareRef = null;
      inspectorOpen = false;
      receiptSeq += 1;
      receiptBusy = false;
      receiptState = { state: 'IDLE', key: null, view: null, message: null };
      if (taReceiptKey) taReceiptKey.value = '';
      if (taCopyStatus) taCopyStatus.textContent = '';
      eiStateText = 'لم يُرسل طلب بعد في هذه المساحة.';
      if (eiError) eiError.textContent = '';
      if (eiQuestions) eiQuestions.value = '';
      if (eiRationale) eiRationale.value = '';
      if (eiDue) eiDue.value = '';
      if (eiDraftNote) eiDraftNote.hidden = true;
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

  function closeInfoConfirmation() {
    pendingInfoConfirmation = null;
    if (eiInfoConfirmDialog?.open) eiInfoConfirmDialog.close();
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
    setState('3', null, approval ? 'متاح في المستوى 3 داخل هذه المساحة.' : 'اختر طلبًا أولًا.');
    setState('4', null, approval ? 'متاح في المستوى 4 داخل هذه المساحة.' : 'اختر طلبًا أولًا.');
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
    if (advisoryStale) advisoryStale.hidden = !advisoryIsStale(advisoryContexts.get(advisoryResult) ?? null, approval);
    if (dcAdvisoryStale && dcAdvisoryResult) {
      dcAdvisoryStale.hidden = !advisoryIsStale(advisoryContexts.get(dcAdvisoryResult) ?? null, approval);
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

  // --- R12.8.2-G-D16 Level-3 Evidence Investigation -------------------------
  // Everything renders from the recorded approval snapshot through
  // textContent/createElement only; selection never posts, and integrity is
  // shown exactly as the presentation derivations computed it.
  function syncInspectorSurface() {
    if (!eiInspector || !eiInspectorSlot || !eiInspectorDialog) return;
    const narrow = Boolean(eiNarrow?.matches);
    if (eiInspClose) eiInspClose.hidden = !narrow;
    if (narrow && inspectorOpen && selectedEvidenceRef) {
      if (eiInspector.parentElement !== eiInspectorDialog) eiInspectorDialog.append(eiInspector);
      if (!eiInspectorDialog.open) eiInspectorDialog.showModal();
    } else {
      if (eiInspector.parentElement !== eiInspectorSlot) eiInspectorSlot.append(eiInspector);
      if (eiInspectorDialog.open) eiInspectorDialog.close();
    }
  }

  function focusSelectedEvidenceButton() {
    if (!eiEvList || !selectedEvidenceRef) return;
    for (const button of Array.from(eiEvList.querySelectorAll<HTMLButtonElement>('[data-hg-evidence-item]'))) {
      if (button.dataset.hgEvidenceItem === selectedEvidenceRef) {
        button.focus({ preventScroll: true });
        return;
      }
    }
  }

  function closeInspector() {
    inspectorOpen = false;
    syncInspectorSurface();
    focusSelectedEvidenceButton();
  }

  function validateEiRefs(approval: Approval, inventory: EvidenceItem[]) {
    if (selectedEvidenceRef && !inventory.some(item => item.ref === selectedEvidenceRef)) {
      selectedEvidenceRef = null;
      inspectorOpen = false;
    }
    if (compareRef && !inventory.some(item => item.ref === compareRef)) compareRef = null;
    const timeline = timelineView(approval);
    if (selectedEventRef && !timeline.some(item => item.ref === selectedEventRef)) selectedEventRef = null;
  }

  function hashSpan(hash: string) {
    const span = element('span', 'hg-hash', hash);
    span.dir = 'ltr';
    return span;
  }

  function renderEvidenceList(inventory: EvidenceItem[]) {
    if (!eiEvList) return;
    const filtered = filterEvidence(inventory, {
      query: evidenceQuery, kind: (evidenceKind || '') as '' | EvidenceItem['kind'], sort: evidenceSort,
    });
    if (eiEvCount) eiEvCount.textContent = `${filtered.length} / ${inventory.length}`;
    if (eiEvEmpty) eiEvEmpty.hidden = filtered.length > 0;
    if (eiEvClear) eiEvClear.hidden = !(selectedEvidenceRef || evidenceQuery || evidenceKind);
    const restore = captureResourceView(eiEvList, 'data-hg-evidence-item');
    eiEvList.replaceChildren(...filtered.map(item => {
      const li = element('li', 'hg-ev-item');
      const button = element('button', 'hg-ev-btn');
      button.type = 'button';
      button.dataset.hgEvidenceItem = item.ref;
      if (item.ref === selectedEvidenceRef) button.setAttribute('aria-current', 'true');
      button.append(element('span', 'hg-ev-btn-title', item.title));
      button.append(element('span', 'hg-ev-btn-detail', item.detail));
      const meta = element('span', 'hg-ev-meta');
      meta.append(element('span', 'hg-tag', evidenceKindLabels[item.kind]));
      meta.append(element('span', 'hg-tag', item.sourceLabel));
      if (item.recordedAt) meta.append(element('span', 'hg-tag', shortTime(item.recordedAt)));
      if (item.availability !== 'available') {
        meta.append(element('span', 'hg-tag', item.availability === 'restricted' ? 'مقيد الارتباط' : 'غير متاح'));
      }
      const integrity = element('span', 'hg-tag', integrityStateLabels[item.integrityState]);
      integrity.dataset.integrity = item.integrityState;
      meta.append(integrity);
      button.append(meta);
      button.addEventListener('click', () => selectEvidence(item.ref));
      li.append(button);
      return li;
    }));
    restore();
  }

  function selectEvidence(ref: string) {
    selectedEvidenceRef = ref;
    inspectorOpen = true;
    persistSelection();
    renderInvestigation(selected());
    syncInspectorSurface();
    if (eiNarrow?.matches && eiInspectorDialog?.open) eiInspHeading?.focus({ preventScroll: true });
    else focusSelectedEvidenceButton();
  }

  function renderInspector(item: EvidenceItem | null) {
    if (!eiInspector) return;
    const hasItem = Boolean(item);
    if (eiInspEmpty) eiInspEmpty.hidden = hasItem;
    if (eiInspBody) eiInspBody.hidden = !hasItem;
    if (!item) return;
    if (eiInspRef) eiInspRef.textContent = item.ref;
    eiInspFacts?.replaceChildren(
      factRow('النوع', evidenceKindLabels[item.kind]),
      factRow('المصدر', item.sourceLabel),
      factRow('المورد المرتبط', item.relatedLabel ?? 'غير مسجّل'),
      factRow('الوصف المسجل', item.detail),
      factRow('وقت التسجيل', item.recordedAt ? shortTime(item.recordedAt) : 'غير مسجّل في العقد'),
      factRow('النسخة المسجلة', item.recordedVersion ?? 'غير مسجّلة'),
      factRow('حالة التوفر', item.availability === 'available' ? 'متاح' : item.availability === 'restricted' ? 'مقيد الارتباط' : 'غير متاح'),
      ...(item.availabilityNote ? [factRow('ملاحظة التوفر', item.availabilityNote)] : []),
      factRow('المنشأ والمصدر الأصلي', provenanceLabels[item.provenance]),
    );
    if (eiInspIntegrity) {
      eiInspIntegrity.replaceChildren();
      const stateLine = element('span');
      stateLine.append(element('strong', undefined, 'حالة السلامة: '), document.createTextNode(integrityStateLabels[item.integrityState]));
      eiInspIntegrity.append(stateLine);
      eiInspIntegrity.append(element('span', undefined, item.integrityNote));
      if (item.integrityHash) {
        const line = element('span');
        line.append(document.createTextNode('البصمة المسجلة: '), hashSpan(item.integrityHash));
        eiInspIntegrity.append(line);
      }
    }
    eiInspRelations?.replaceChildren(...item.relationships.map(text => element('li', undefined, text)));
    if (eiInspLinks) {
      eiInspLinks.replaceChildren();
      const addLink = (href: string | null, label: string) => {
        if (!href) return;
        const link = element('a', 'hg-inline-link', label);
        link.href = href;
        eiInspLinks.append(link);
      };
      if (item.linkKind === 'assessment') addLink(item.linkId ? assessmentLink(item.linkId) : null, 'فتح التقييم المرتبط في محرك المخاطر');
      if (item.linkKind === 'event') addLink(item.linkId ? ledgerEventLink(item.linkId) : null, 'فتح الحدث في سجل الأدلة');
      if (item.linkKind === 'firewall') addLink(item.linkId ? firewallCheckLink(item.linkId) : null, 'فتح فحص جدار الحماية المرتبط');
    }
  }

  function renderCompare(inventory: EvidenceItem[]) {
    if (!eiCompareHost) return;
    eiCompareHost.replaceChildren();
    const first = inventory.find(item => item.ref === compareRef) ?? null;
    const second = inventory.find(item => item.ref === selectedEvidenceRef) ?? null;
    if (!first) return;
    if (!second || first.ref === second.ref) {
      const hint = element('div', 'hg-compare-box');
      hint.append(element('h5', undefined, 'مقارنة الأدلة'));
      hint.append(element('p', 'hg-dc-note',
        'أساس المقارنة محدد. اختر دليلًا آخر من القائمة لمقارنة الحقول والإصدارات والتواريخ جنبًا إلى جنب.'));
      const clear = element('button', 'btn-secondary hg-compare-clear', 'مسح أساس المقارنة');
      clear.type = 'button';
      clear.addEventListener('click', () => {
        compareRef = null;
        persistSelection();
        renderInvestigation(selected());
        focusSelectedEvidenceButton();
      });
      hint.append(clear);
      eiCompareHost.append(hint);
      return;
    }
    const comparison = compareEvidence(first, second);
    const box = element('div', 'hg-compare-box');
    const heading = element('h5', undefined, 'مقارنة الأدلة المحددة');
    const clear = element('button', 'btn-secondary hg-compare-clear', 'مسح المقارنة');
    clear.type = 'button';
    clear.addEventListener('click', () => {
      compareRef = null;
      persistSelection();
      renderInvestigation(selected());
      focusSelectedEvidenceButton();
    });
    box.append(heading);
    box.append(element('p', 'hg-dc-note', comparison.note));
    const wrap = element('div', 'hg-compare-wrap');
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', 'جدول مقارنة الأدلة');
    const table = element('table', 'hg-dc-table');
    const thead = element('thead');
    const headRow = element('tr');
    for (const label of ['الحقل', first.title, second.title]) {
      const th = element('th', undefined, label);
      th.setAttribute('scope', 'col');
      headRow.append(th);
    }
    thead.append(headRow);
    const tbody = element('tbody');
    for (const row of comparison.rows) {
      const tr = element('tr');
      const th = element('th', undefined, row.field);
      th.setAttribute('scope', 'row');
      tr.append(th, element('td', undefined, row.first), element('td', undefined, row.second));
      tbody.append(tr);
    }
    table.append(thead, tbody);
    wrap.append(table);
    box.append(wrap, clear);
    eiCompareHost.append(box);
  }

  function renderTimelineSection(approval: Approval) {
    if (!eiTimeline) return;
    const timeline = timelineView(approval);
    const restore = captureResourceView(eiTimeline, 'data-hg-timeline-item');
    eiTimeline.replaceChildren(...timeline.map(item => {
      const li = element('li');
      const button = element('button', 'hg-timeline-btn');
      button.type = 'button';
      button.dataset.hgTimelineItem = item.ref;
      if (item.ref === selectedEventRef) button.setAttribute('aria-current', 'true');
      const seq = element('span', 'hg-timeline-seq', `#${item.sequenceNo}`);
      seq.dir = 'ltr';
      button.append(seq);
      button.append(element('span', undefined, item.label));
      button.append(element('span', 'hg-ev-btn-detail', shortTime(item.recordedAt)));
      const tag = element('span', 'hg-tag', integrityStateLabels[item.integrityState]);
      tag.dataset.integrity = item.integrityState;
      button.append(tag);
      button.addEventListener('click', () => {
        selectedEventRef = item.ref;
        persistSelection();
        renderInvestigation(selected());
        const host = eiTimeline;
        for (const candidate of Array.from(host.querySelectorAll<HTMLButtonElement>('[data-hg-timeline-item]'))) {
          if (candidate.dataset.hgTimelineItem === item.ref) candidate.focus({ preventScroll: true });
        }
      });
      li.append(button);
      return li;
    }));
    restore();
    if (!timeline.length) {
      eiTimeline.replaceChildren(element('li', 'hg-empty', 'لا أحداث مسجّلة مرتبطة بهذا الطلب بعد.'));
    }
    renderEventDetail(approval);
  }

  function renderEventDetail(approval: Approval) {
    if (!eiEventDetail) return;
    eiEventDetail.replaceChildren();
    const timeline = timelineView(approval);
    const item = timeline.find(entry => entry.ref === selectedEventRef) ?? null;
    if (!item) {
      eiEventDetail.append(element('p', 'hg-dc-note', 'اختر حدثًا من الخط الزمني لعرض تفاصيله المسجلة.'));
      return;
    }
    const event = approval.events.find(candidate => `event:${candidate.id}` === item.ref) ?? null;
    const titleType = element('span', 'hg-event-detail-title');
    titleType.append(element('strong', undefined, `${item.label} · `), document.createTextNode(item.eventType));
    eiEventDetail.append(titleType);
    eiEventDetail.append(
      factRowLike('التسلسل المسجل', `#${item.sequenceNo}`),
      factRowLike('وقت التسجيل', shortTime(item.recordedAt)),
      factRowLike('العلاقة بالطلب', item.direct ? 'مسجّل على الطلب مباشرة وفق حمولة الحدث' : 'مرتبط ضمن أحداث الطلب'),
      factRowLike('النتيجة المسجلة', item.outcomeText ?? 'غير مسجّلة في حمولة الحدث'),
      factRowLike('حالة السلامة', integrityStateLabels[item.integrityState]),
    );
    const hashLine = element('p', 'hg-dc-note');
    hashLine.append(document.createTextNode('بصمة الحدث: '), hashSpan(item.hash));
    eiEventDetail.append(hashLine);
    const prevLine = element('p', 'hg-dc-note');
    prevLine.append(
      document.createTextNode(item.previousHash ? 'بصمة الحدث السابق: ' : 'بصمة الحدث السابق: '),
      item.previousHash ? hashSpan(item.previousHash) : document.createTextNode('لا توجد (أول حدث في السلسلة أو غير معروضة)'),
    );
    eiEventDetail.append(prevLine);
    eiEventDetail.append(element('p', 'hg-dc-note', INTEGRITY_NOTES[item.integrityState]));
    if (event) {
      const href = ledgerEventLink(event.id);
      if (href) {
        const link = element('a', 'hg-inline-link', 'فتح الحدث في سجل الأدلة');
        link.href = href;
        eiEventDetail.append(link);
      }
    }
  }

  function factRowLike(term: string, value: string) {
    const row = element('p', 'hg-dc-note', `${term}: ${value}`);
    return row;
  }

  function renderMissingEi(approval: Approval) {
    if (!eiMissing) return;
    const items = missingInformationView(approval);
    eiMissing.replaceChildren(...items.map(item => {
      const li = element('li');
      const tag = element('span', 'hg-dc-tag',
        item.kind === 'required' ? 'مطلوبة' : item.kind === 'unavailable' ? 'غير مسجّلة' : 'داعمة اختيارية');
      li.append(tag, document.createTextNode(item.text));
      if (item.askDraft) {
        const ask = element('button', 'btn-secondary hg-missing-ask', 'اطلب هذه المعلومة');
        ask.type = 'button';
        ask.addEventListener('click', () => prefillInfoRequest(item.askDraft));
        li.append(ask);
      }
      return li;
    }));
  }

  function renderLifecycleEi(approval: Approval) {
    if (!eiRequests) return;
    const rows = informationLifecycleView(approval);
    eiRequests.replaceChildren();
    if (!rows.length) {
      eiRequests.append(element('p', 'hg-empty', 'لا طلبات معلومات مسجّلة لهذا الطلب بعد.'));
      return;
    }
    const stateLabels: Record<string, string> = {
      OPEN: 'مفتوح', RESPONDED: 'تم الرد', EXPIRED: 'منتهٍ', CANCELLED: 'ملغٍ', UNKNOWN: 'الحالة غير معروفة',
    };
    for (const row of rows) {
      const article = element('article', 'hg-request-item');
      const heading = element('h5', undefined,
        `طلب معلومات · ${stateLabels[row.effectiveState] ?? row.effectiveState}`);
      article.append(heading);
      if (row.questions.length) {
        article.append(element('p', 'hg-dc-note', `الأسئلة: ${row.questions.join(' · ')}`));
      }
      if (row.rationale) article.append(element('p', 'hg-dc-note', `المبرّر المسجّل: ${row.rationale}`));
      article.append(element('p', 'hg-dc-note', `أُنشئ: ${row.respondedAt || row.requestedAt ? shortTime(row.requestedAt) : 'غير مسجّل'}`));
      if (row.dueAt) article.append(element('p', 'hg-dc-note', `المهلة المسجّلة: ${shortTime(row.dueAt)}`));
      if (row.responseText) {
        article.append(element('p', 'hg-dc-note', `الرد المسجّل في ${row.respondedAt ? shortTime(row.respondedAt) : 'وقت غير مسجّل'} (معلومة مقدّمة من مستخدم، ليست توثيقًا تشفيريًا):`));
        const response = element('p', undefined, row.responseText);
        response.dir = 'auto';
        article.append(response);
        if (row.responseEvidenceCount > 0) {
          article.append(element('p', 'hg-dc-note', `مراجع أدلة مذكورة في الرد: ${row.responseEvidenceCount} — لا تُتحقق سلامتها في هذا العرض.`));
        }
      }
      eiRequests.append(article);
    }
  }

  function syncInfoForm(approval: Approval | null) {
    const view = approval ? authorityView(approval, writable, unconfirmedInfo.has(approval.id)) : null;
    const can = Boolean(view?.canRequestInformation && approval && !unconfirmedInfo.has(approval.id) && !staleQueue);
    if (eiEligibility) {
      eiEligibility.textContent = !approval ? 'اختر طلبًا لعرض أهلية طلب المعلومات.'
        : can ? 'أنت مخوّل بفتح طلب معلومات على هذا الطلب الآن؛ سيُسجّل الخادم الطلب دون تغيير حالة الطلب.'
          : view?.pendingInfo ? 'يوجد طلب معلومات مفتوح؛ لا يمكن فتح طلب ثانٍ قبل اكتماله وفق العقد الحالي.'
            : approval && unconfirmedInfo.has(approval.id)
              ? 'نتيجة إرسال سابق غير مؤكدة؛ حدّث البيانات لمراجعة السجل قبل أي طلب جديد.'
              : view?.blockText ?? 'طلب المعلومات غير متاح لهذا الحساب الآن.';
    }
    if (eiSubmit) eiSubmit.disabled = !can || infoSubmitting || deciding || asking();
    for (const field of [eiQuestions, eiRationale, eiDue]) {
      if (field) field.disabled = infoSubmitting;
    }
    if (eiState) eiState.textContent = eiStateText;
  }

  function prefillInfoRequest(draft: string) {
    if (!eiQuestions) return;
    closeInspector();
    const current = eiQuestions.value.trim();
    eiQuestions.value = current && !current.includes(draft) ? `${eiQuestions.value.replace(/\s+$/, '')}\n${draft}` : current || draft;
    if (eiDraftNote) eiDraftNote.hidden = false;
    eiQuestions.scrollIntoView({ block: 'center' });
    eiQuestions.focus({ preventScroll: true });
  }

  function renderInvestigation(approval: Approval | null) {
    if (!eiEvList) return;
    const inventory = approval ? evidenceInventory(approval) : [];
    if (approval) validateEiRefs(approval, inventory);
    if (eiEvKind) {
      const present = [...new Set(inventory.map(item => item.kind))];
      eiEvKind.replaceChildren(
        new Option('كل الأنواع', ''),
        ...present.map(kind => new Option(evidenceKindLabels[kind], kind)),
      );
      eiEvKind.value = present.includes(evidenceKind as EvidenceItem['kind']) ? evidenceKind : '';
      evidenceKind = eiEvKind.value;
    }
    if (eiEvSort) eiEvSort.value = evidenceSort;
    renderEvidenceList(inventory);
    const selectedItem = inventory.find(item => item.ref === selectedEvidenceRef) ?? null;
    renderInspector(selectedItem);
    renderCompare(inventory);
    if (approval) {
      renderTimelineSection(approval);
      renderMissingEi(approval);
      renderLifecycleEi(approval);
    } else {
      eiTimeline?.replaceChildren(element('li', 'hg-empty', 'اختر طلبًا لعرض أحداثه المرتبطة.'));
      if (eiEventDetail) eiEventDetail.replaceChildren(element('p', 'hg-dc-note', 'اختر طلبًا أولًا.'));
      eiMissing?.replaceChildren(element('li', 'hg-empty', 'اختر طلبًا لعرض المعلومات الناقصة.'));
      eiRequests?.replaceChildren();
      if (eiRequests) eiRequests.append(element('p', 'hg-empty', 'اختر طلبًا لعرض طلبات معلوماته.'));
    }
    syncInfoForm(approval);
    if (eiAdvisoryStale) {
      const stale = Boolean(eiAdvisoryContext && approval
        && (advisoryIsStale(eiAdvisoryResult ? advisoryContexts.get(eiAdvisoryResult) ?? null : null, approval)
          || eiAdvisoryContext.approvalId !== approval.id
          || eiAdvisoryContext.evidenceRef !== selectedEvidenceRef
          || eiAdvisoryContext.integrity !== (selectedItem?.integrityState ?? null)));
      eiAdvisoryStale.hidden = !stale;
    }
    syncInspectorSurface();
  }

  // --- R12.8.2-G-D17 Level-4 Technical Audit & Traceability -----------------
  // Everything renders from the recorded approval view through pure
  // derivations; opening, selecting, copying, metadata and the receipt
  // inspector never post a write and never call the advisory model.
  const auditKindLabels: Record<AuditNode['kind'], string> = {
    approval: 'طلب المراجعة',
    asset: 'أصل',
    assessment: 'تقييم مخاطر',
    firewall: 'فحص جدار حماية',
    event: 'حدث سجل',
    'information-request': 'طلب معلومات',
    workflow: 'مسار عمل',
  };
  const chainLinkLabels: Record<string, string> = {
    first: 'أول حدث في السلسلة',
    matched: 'مرتبط ببصمة الحدث السابق',
    mismatch: 'previous_hash لا يطابق السابق',
    unknown: 'الرابط غير متاح',
  };

  function taFact(label: string, value: string, options: { ltr?: boolean; source?: string } = {}) {
    const row = factRow(label, value);
    const dd = row.querySelector('dd');
    if (dd && options.ltr) dd.dir = 'ltr';
    if (dd && options.source) dd.append(element('span', 'hg-ta-source', ` · المصدر: ${options.source}`));
    return row;
  }

  function integrityTag(state: IntegrityState) {
    const tag = element('span', 'hg-tag', integrityStateLabels[state]);
    tag.dataset.integrity = state;
    return tag;
  }

  function renderAuditDetail(
    approval: Approval | null,
    relationships: ReturnType<typeof auditRelationships>,
    verificationItems: ReturnType<typeof auditVerificationItems>,
  ) {
    if (!taDetail || !taDetailEmpty) return;
    const node = selectedAuditRef ? relationships.nodes.find(item => item.ref === selectedAuditRef) ?? null : null;
    const item = selectedAuditRef ? verificationItems.find(entry => entry.ref === selectedAuditRef) ?? null : null;
    if (!node) {
      taDetail.hidden = true;
      taDetailEmpty.hidden = false;
      detailCopyHash = null;
      detailCopyId = null;
      if (taCopyHash) { taCopyHash.disabled = true; taCopyHash.dataset.hgTaCopyValue = ''; }
      if (taCopyId) { taCopyId.disabled = true; taCopyId.dataset.hgTaCopyValue = ''; }
      return;
    }
    taDetailEmpty.hidden = true;
    taDetail.hidden = false;
    if (taDetailRef) taDetailRef.textContent = node.ref;
    const facts: HTMLElement[] = [
      taFact('نوع العقدة', auditKindLabels[node.kind]),
      taFact('العنوان المسجّل', node.label),
      taFact('الوصف المسجّل', node.detail),
      taFact('وقت التسجيل', node.recordedAt ?? 'غير مسجّل', { ltr: Boolean(node.recordedAt) }),
    ];
    if (node.sequenceNo != null) facts.push(taFact('التسلسل المسجّل', `#${node.sequenceNo}`));
    for (const fact of node.facts) facts.push(taFact(fact.label, fact.value, { ltr: fact.ltr }));
    if (item) {
      facts.push(
        taFact('معرّف الحدث', item.eventId, { ltr: true }),
        taFact('المستأجر', item.tenantId ?? 'غير مسجّل', { ltr: Boolean(item.tenantId) }),
        taFact('الفاعل المسجّل', item.actorRef ?? 'غير مسجّل', { ltr: Boolean(item.actorRef) }),
        taFact('إصدار السياسة', item.policyVersion ?? 'غير مسجّل'),
        taFact('المنتج المصدر', item.productOrigin ?? 'غير مسجّل'),
        taFact('موضع التغطية في نتيجة التحقق', item.coveragePosition == null ? 'غير متاح' : String(item.coveragePosition)),
        taFact('حالة السلامة', integrityStateLabels[item.integrityState]),
      );
    }
    taDetailFacts?.replaceChildren(...facts);
    if (taDetailIntegrity) {
      taDetailIntegrity.replaceChildren();
      const state = item?.integrityState ?? node.integrityState;
      if (state) {
        const line = element('span');
        line.append(element('strong', undefined, 'حالة السلامة: '), document.createTextNode(integrityStateLabels[state]));
        taDetailIntegrity.append(line);
        taDetailIntegrity.append(element('span', undefined, item ? item.integrityNote : INTEGRITY_NOTES[state]));
      } else {
        taDetailIntegrity.append(element('span', undefined, 'لا يوجد ادعاء تحقق تشفيري لهذا المورد في العقد الحالي.'));
      }
      if (item) {
        const hashLine = element('span');
        hashLine.append(document.createTextNode('البصمة المسجلة: '), hashSpan(item.hash));
        taDetailIntegrity.append(hashLine);
        const prevLine = element('span');
        prevLine.append(document.createTextNode('بصمة الحدث السابق: '),
          item.previousHash ? hashSpan(item.previousHash) : document.createTextNode('لا توجد'));
        taDetailIntegrity.append(prevLine);
      }
    }
    detailCopyHash = item?.hash ?? null;
    detailCopyId = item?.eventId ?? (node.kind === 'approval' ? approval?.id ?? null
      : node.kind === 'asset' ? approval?.asset?.id ?? null
        : node.kind === 'assessment' ? approval?.assessment?.id ?? null
          : node.kind === 'firewall' ? approval?.firewall?.check_id ?? approval?.firewall?.evidence_event ?? null
            : node.kind === 'workflow' ? node.detail
              : node.ref.split(':').slice(1).join(':') || null);
    if (taCopyHash) {
      taCopyHash.disabled = !detailCopyHash;
      taCopyHash.dataset.hgTaCopyValue = detailCopyHash ?? '';
    }
    if (taCopyId) {
      taCopyId.disabled = !detailCopyId;
      taCopyId.dataset.hgTaCopyValue = detailCopyId ?? '';
    }
    if (taDetailLinks) {
      taDetailLinks.replaceChildren();
      const addLink = (href: string | null, label: string) => {
        if (!href) return;
        const link = element('a', 'hg-inline-link', label);
        link.href = href;
        taDetailLinks.append(link);
      };
      if (node.kind === 'event' && item) addLink(ledgerEventLink(item.eventId), 'فتح الحدث في سجل الأدلة');
      if (node.kind === 'assessment' && approval?.assessment) {
        addLink(assessmentLink(approval.assessment.id), 'فتح التقييم المرتبط في محرك المخاطر');
      }
      if (node.kind === 'firewall' && approval?.firewall?.check_id) {
        addLink(firewallCheckLink(approval.firewall.check_id), 'فتح فحص جدار الحماية المرتبط');
      }
      if (node.kind === 'workflow') addLink(kernelWorkflowLink(node.detail), 'فتح مسار العمل المرتبط في Kernel');
      if (node.kind === 'approval' && approval) addLink(approvalLedgerLink(approval), 'فتح حدث إنشاء الطلب في سجل الأدلة');
    }
  }

  function renderReceipt() {
    if (!taReceiptResult) return;
    if (taReceiptCheck) taReceiptCheck.disabled = receiptBusy;
    if (taReceiptForm) taReceiptForm.setAttribute('aria-busy', String(receiptBusy));
    taReceiptResult.dataset.state = receiptState.state;
    taReceiptResult.removeAttribute('aria-busy');
    if (receiptState.state === 'CHECKING') {
      taReceiptResult.setAttribute('aria-busy', 'true');
      taReceiptResult.textContent = 'جارٍ قراءة الإيصال…';
      return;
    }
    if (receiptState.state === 'IDLE') {
      taReceiptResult.textContent = 'لم يُفحص إيصال بعد.';
      return;
    }
    if (receiptState.state === 'INVALID') {
      taReceiptResult.textContent = receiptState.message ?? 'معرّف الإيصال غير صالح.';
      return;
    }
    if (receiptState.state === 'ERROR') {
      taReceiptResult.textContent = receiptState.message ?? 'تعذر قراءة الإيصال.';
      return;
    }
    const view = receiptState.view;
    if (!view) return;
    const lines: string[] = [];
    if (view.state === 'COMMITTED') {
      lines.push(`الإيصال محفوظ (COMMITTED) · العملية: ${view.operationLabel ?? view.operation} (${view.operation}) · المورد: ${view.resourceId}`);
    } else if (view.state === 'UNCONFIRMED') {
      lines.push('لا يوجد إيصال مطابق (UNCONFIRMED)');
    } else {
      lines.push('استجابة إيصال غير معتمدة');
    }
    lines.push(view.note);
    taReceiptResult.textContent = lines.join(' — ');
  }

  function renderMetadataGroups(view: ReturnType<typeof sanitizedAuditMetadata>) {
    if (!taGroups) return;
    taGroups.replaceChildren();
    if (!view) return;
    const groups: Array<[string, unknown]> = [
      ['الموارد', { identifiers: view.identifiers, resources: view.resources }],
      ['القرار', view.case], ['السياسات', view.policy_versions],
      ['الأحداث', view.events], ['السلامة', view.integrity], ['الاستدلال', view.inference],
    ];
    const query = (taSearch?.value ?? '').trim().toLocaleLowerCase();
    let count = 0;
    for (const [label, data] of groups) {
      const rows: Array<[string, string]> = [];
      const visit = (value: unknown, path: string) => {
        if (value == null) return;
        if (Array.isArray(value)) { value.forEach((item, index) => visit(item, path + '[' + index + ']')); return; }
        if (typeof value === 'object') {
          for (const [key, item] of Object.entries(value)) visit(item, path ? path + '.' + key : key);
          return;
        }
        const text = String(value);
        if (!query || (path + ' ' + text).toLocaleLowerCase().includes(query)) rows.push([path, text]);
      };
      visit(data, '');
      if (!rows.length) continue;
      count += rows.length;
      const details = element('details', 'hg-ta-metadata-group');
      details.open = Boolean(query);
      details.append(element('summary', undefined, label + ' · ' + rows.length));
      const list = element('dl', 'hg-dc-facts hg-ta-facts');
      for (const [path, value] of rows) {
        const row = taFact(path, value, { ltr: true });
        const copy = element('button', 'btn-secondary', 'نسخ');
        copy.type = 'button';
        copy.setAttribute('aria-label', 'نسخ ' + path);
        copy.dataset.hgTaCopyValue = value;
        row.append(copy);
        list.append(row);
      }
      details.append(list);
      taGroups.append(details);
    }
    if (taMetadataStatus) taMetadataStatus.textContent = query ? 'الحقول المطابقة: ' + count : 'افتح مجموعة لاستكشاف الحقول المحكومة.';
  }

  taSearch?.addEventListener('input', () => renderMetadataGroups(sanitizedAuditMetadata(selected())));

  function renderAuditMetadata(approval: Approval | null) {
    if (!taMetadataBody) return;
    if (taMetadataToggle) {
      taMetadataToggle.setAttribute('aria-expanded', String(metadataOpen));
      taMetadataToggle.textContent = metadataOpen ? 'طي الحزمة التقنية' : 'توسيع الحزمة التقنية';
    }
    taMetadataBody.hidden = !metadataOpen;
    if (taExplorer) taExplorer.hidden = !metadataOpen;
    if (!approval) {
      taMetadataBody.textContent = '';
      renderMetadataGroups(null);
      if (taMetadataNote) taMetadataNote.textContent = 'اختر طلبًا لعرض البيانات الوصفية المحكومة.';
      return;
    }
    const view = sanitizedAuditMetadata(approval);
    taMetadataBody.textContent = view ? JSON.stringify(view, null, 2) : '';
    renderMetadataGroups(view);
    if (taMetadataNote) {
      taMetadataNote.textContent = view
        ? `عرض وصفي محكوم (${view.sanitization.version}) — حقول محجوبة أو محذوفة: ${view.sanitization.redacted_field_count}. ${view.sanitization.note}`
        : '';
    }
  }

  function renderAudit(approval: Approval | null) {
    if (!levelView4) return;
    const relationships = auditRelationships(approval);
    if (approval) {
      const validRefs = new Set(relationships.nodes.map(node => node.ref));
      if (selectedAuditRef && !validRefs.has(selectedAuditRef)) {
        selectedAuditRef = null;
        detailCopyHash = null;
        detailCopyId = null;
      }
    }
    const verificationItems = auditVerificationItems(approval);
    const verificationSummary = auditVerificationSummary(approval);
    if (taSummary) {
      const account = auditAccountability(approval);
      taSummary.replaceChildren(
        taFact('الحقائق المسجلة', approval ? String(auditIdentifiers(approval).length) + ' معرّفًا' : 'اختر طلبًا'),
        taFact('التحقق الحتمي', approval ? integrityStateLabels[verificationSummary.state] : 'غير متاح'),
        taFact('القرار البشري', account?.decisionLabel ?? 'لم يُسجّل قرار'),
        taFact('الاستشارة', approval ? String(auditInferenceMetadata(approval).length) + ' سجل استشاري' : 'غير متاح'),
        taFact('حدود التحقق', approval ? verificationSummary.note : 'غير متاح'),
      );
    }

    if (taIdentifiers) {
      const rows = auditIdentifiers(approval);
      taIdentifiers.replaceChildren(...(rows.length
        ? rows.map(item => taFact(item.label, item.value, { ltr: true, source: item.source }))
        : [factRow('المعرّفات', approval ? 'لا معرّفات مسجّلة في عرض الطلب.' : 'اختر طلبًا لعرض المعرّفات المصرّح بها.')]));
    }
    if (taTimestamps) {
      const rows = auditTimestamps(approval);
      taTimestamps.replaceChildren(...(rows.length
        ? rows.map(item => taFact(item.label, item.iso, { ltr: true, source: item.source }))
        : [factRow('الطوابع الزمنية', approval ? 'لا طوابع زمنية مسجّلة.' : 'اختر طلبًا لعرض الطوابع الزمنية.')]));
    }
    if (taPolicies) {
      const rows = auditPolicyVersions(approval);
      taPolicies.replaceChildren(...(rows.length
        ? rows.map(item => taFact(item.label, item.value ?? 'غير مسجّل', {
          ltr: Boolean(item.value), source: item.sources.join(' · ') || undefined,
        }))
        : [factRow('السياسات', 'اختر طلبًا لعرض إصدارات السياسات المسجّلة.')]));
    }
    if (taIntegrity) {
      taIntegrity.replaceChildren();
      taIntegrity.dataset.integrity = verificationSummary.state;
      if (!approval) {
        taIntegrity.append(element('p', 'hg-dc-note', 'اختر طلبًا لعرض مراجع سلامة السجل.'));
      } else {
        const stateLine = element('p', 'hg-ta-state');
        stateLine.append(element('strong', undefined, 'حالة التحقق: '),
          document.createTextNode(integrityStateLabels[verificationSummary.state]));
        taIntegrity.append(stateLine);
        taIntegrity.append(element('p', 'hg-dc-note', verificationSummary.note));
        const facts = element('dl', 'hg-dc-facts hg-ta-facts');
        facts.append(
          taFact('نتيجة محرك السجل', verificationSummary.ledgerState ?? 'غير متاحة'),
          taFact('الصفوف التي تحقق منها المحرك',
            verificationSummary.checked == null ? 'غير متاح' : String(verificationSummary.checked)),
          taFact('موضع التوقف (index)',
            verificationSummary.index == null ? 'لا يوجد' : String(verificationSummary.index)),
          taFact('رأس السلسلة (head)', verificationSummary.head ?? 'غير متاح', { ltr: Boolean(verificationSummary.head) }),
          taFact('أحداث هذا الطلب المغطاة بالتحقق',
            `${verificationSummary.coveredEvents} / ${verificationSummary.totalEvents}`),
          taFact('سبب النتيجة', verificationSummary.reason ?? 'غير مسجّل'),
        );
        if (verificationSummary.failure) {
          facts.append(
            taFact('موضع الكسر', String(verificationSummary.failure.index)),
            taFact('الحدث المكسور', verificationSummary.failure.eventRef ?? 'ليس ضمن أحداث هذا الطلب'),
          );
        }
        taIntegrity.append(facts);
      }
    }
    if (taAccountability) {
      const account = auditAccountability(approval);
      if (!account) {
        taAccountability.replaceChildren(factRow('القرار البشري', 'اختر طلبًا لعرض المساءلة المسجّلة.'));
      } else {
        taAccountability.replaceChildren(
          taFact('حالة الطلب المسجّلة (status)', account.status),
          taFact('الحالة المشتقة المعروضة', statusLabels[account.derivedStatus as ReviewStatus] ?? account.derivedStatus),
          taFact('القرار البشري المسجّل', account.decisionLabel ?? 'لم يُسجّل قرار بشري بعد'),
          taFact('الفاعل الذي سجّل القرار', account.decidedBy ?? 'غير مسجّل', { ltr: Boolean(account.decidedBy) }),
          taFact('مقدّم الطلب', account.requestedBy ?? 'طلب نظامي اصطناعي', { ltr: Boolean(account.requestedBy) }),
          taFact('هل الفاعل هو مقدّم الطلب؟', account.deciderIsRequester == null
            ? 'غير محدد من الحقول المسجّلة'
            : account.deciderIsRequester ? 'نعم — نفس المعرّف المسجّل' : 'لا — فاعل مستقل'),
          taFact('وقت تسجيل القرار', account.decidedAt ?? 'غير مسجّل', { ltr: Boolean(account.decidedAt) }),
          taFact('مبرّر القرار المسجّل', account.reason ?? 'غير مسجّل'),
          taFact('قيد مانع من القرار', account.blockText ?? 'لا قيد مسجّل'),
          taFact('أهلية القرار للحساب الحالي', account.canDecide ? 'متاحة الآن' : 'غير متاحة الآن'),
          taFact('حدث القرار المرتبط', account.decisionEvent
            ? `#${account.decisionEvent.sequenceNo} · ${account.decisionEvent.hash.slice(0, 16)}… · ${integrityStateLabels[account.decisionEvent.integrityState]}`
            : 'لا حدث قرار مسجّل', { ltr: Boolean(account.decisionEvent) }),
        );
      }
    }
    if (taUnknownOutcome) {
      const unknown = Boolean(approval && (unconfirmedDecisions.has(approval.id) || unconfirmedInfo.has(approval.id)))
        || unconfirmedCreation;
      taUnknownOutcome.hidden = !unknown;
      taUnknownOutcome.textContent = unknown
        ? 'توجد محاولة كتابة سابقة بنتيجة غير مؤكدة في هذا التبويب. لا يُعاد الإرسال تلقائيًا؛ يمكن فحص إيصال بمعرّفه الدقيق أدناه أو تحديث البيانات لمراجعة السجل.'
        : '';
    }
    if (taVerifyCount) {
      taVerifyCount.textContent = approval
        ? `${verificationSummary.coveredEvents} / ${verificationItems.length} مغطى`
        : '—';
    }
    if (taVerifyFailure) {
      const failed = verificationSummary.state === 'VERIFICATION_FAILED';
      taVerifyFailure.hidden = !failed;
      taVerifyFailure.textContent = failed ? `فشل التحقق: ${verificationSummary.note}` : '';
    }
    if (taVerifyList) {
      const restore = captureResourceView(taVerifyList, 'data-hg-ta-event');
      taVerifyList.replaceChildren(...(verificationItems.length ? verificationItems.map(item => {
        const li = element('li');
        const button = element('button', 'hg-ev-btn hg-ta-verify-btn');
        button.type = 'button';
        button.dataset.hgTaEvent = item.ref;
        if (item.ref === selectedAuditRef) button.setAttribute('aria-current', 'true');
        const head = element('span', 'hg-ev-btn-title');
        const seq = element('span', 'hg-timeline-seq', `#${item.sequenceNo}`);
        seq.dir = 'ltr';
        head.append(seq, document.createTextNode(` ${item.label}`));
        button.append(head);
        button.append(element('span', 'hg-ev-btn-detail', item.recordedAt));
        button.append(integrityTag(item.integrityState));
        li.append(button);
        return li;
      }) : [element('li', 'hg-empty', approval ? 'لا أحداث مسجّلة لهذا الطلب.' : 'اختر طلبًا لعرض أحداثه للتحقق.')]));
      restore();
    }

    const nodeByRef = new Map(relationships.nodes.map(node => [node.ref, node]));
    if (taTimeline) {
      const restore = captureResourceView(taTimeline, 'data-hg-ta-node');
      taTimeline.replaceChildren(...(relationships.timeline.length ? relationships.timeline.map(entry => {
        const li = element('li');
        const button = element('button', 'hg-timeline-btn hg-ta-timeline-btn');
        button.type = 'button';
        button.dataset.hgTaNode = entry.ref;
        if (entry.ref === selectedAuditRef) button.setAttribute('aria-current', 'true');
        const seq = element('span', 'hg-timeline-seq', `#${entry.sequenceNo}`);
        seq.dir = 'ltr';
        button.append(seq);
        button.append(element('span', undefined, entry.label));
        button.append(element('span', 'hg-ev-btn-detail', shortTime(entry.recordedAt)));
        button.append(element('span', 'hg-tag', chainLinkLabels[entry.chainLink] ?? entry.chainLink));
        button.append(integrityTag(entry.integrityState));
        li.append(button);
        return li;
      }) : [element('li', 'hg-empty', approval ? 'لا أحداث مسجّلة لهذا الطلب.' : 'اختر طلبًا لعرض الخط الزمني.')]));
      restore();
    }
    if (taNodes) {
      const restore = captureResourceView(taNodes, 'data-hg-ta-node');
      taNodes.replaceChildren(...(relationships.nodes.length ? relationships.nodes.map(node => {
        const li = element('li');
        const button = element('button', 'hg-ev-btn hg-ta-node-btn');
        button.type = 'button';
        button.dataset.hgTaNode = node.ref;
        if (node.ref === selectedAuditRef) button.setAttribute('aria-current', 'true');
        button.append(element('span', 'hg-ev-btn-title', `${auditKindLabels[node.kind]} · ${node.label}`));
        button.append(element('span', 'hg-ev-btn-detail', node.detail));
        const meta = element('span', 'hg-ev-meta');
        if (node.recordedAt) meta.append(element('span', 'hg-tag', shortTime(node.recordedAt)));
        if (node.integrityState) meta.append(integrityTag(node.integrityState));
        button.append(meta);
        li.append(button);
        return li;
      }) : [element('li', 'hg-empty', approval ? 'لا عقد مسجّلة.' : 'اختر طلبًا.')]));
      restore();
    }
    if (taEdges) {
      taEdges.replaceChildren(...(relationships.edges.length ? relationships.edges.map(edge => {
        const from = nodeByRef.get(edge.from)?.label ?? edge.from;
        const to = nodeByRef.get(edge.to)?.label ?? edge.to;
        const li = element('li');
        li.append(element('span', 'hg-dc-tag', edge.basis));
        li.append(document.createTextNode(` ${from} ← ${to}`));
        return li;
      }) : [element('li', 'hg-empty', 'لا علاقات مثبتة مسجّلة في بيانات الطلب.')]));
    }
    if (taUnconfirmed) {
      taUnconfirmed.replaceChildren();
      if (relationships.unconfirmed.length) {
        const box = element('div', 'hg-ta-unconfirmed');
        box.append(element('h5', undefined, 'علاقات غير مثبتة (لا تُعرض كعلاقة)'));
        const list = element('ul', 'hg-dc-list');
        list.replaceChildren(...relationships.unconfirmed.map(item => {
          const from = nodeByRef.get(item.from)?.label ?? item.from;
          const to = nodeByRef.get(item.to)?.label ?? item.to;
          return element('li', undefined, `${from} ↔ ${to}: ${item.reason}`);
        }));
        box.append(list);
        taUnconfirmed.append(box);
      }
    }
    if (taLinks) {
      taLinks.replaceChildren();
      if (approval) {
        const refs = auditTraceabilityRefs(approval);
        const seen = new Set<string>();
        const addLink = (href: string | null, label: string) => {
          if (!href || seen.has(href)) return;
          seen.add(href);
          const link = element('a', 'hg-inline-link', label);
          link.href = href;
          taLinks.append(link);
        };
        addLink(assessmentLink(refs.assessmentId), 'فتح التقييم المرتبط في محرك المخاطر');
        addLink(firewallCheckLink(refs.firewallCheckId), 'فتح فحص جدار الحماية المرتبط');
        addLink(ledgerEventLink(refs.ledgerEventId), 'فتح حدث إنشاء الطلب في سجل الأدلة');
        for (const workflowId of refs.workflowIds.slice(0, 8)) {
          addLink(kernelWorkflowLink(workflowId), 'فتح مسار العمل المرتبط في Kernel');
        }
        for (const eventId of refs.eventIds.slice(0, 12)) {
          addLink(ledgerEventLink(eventId), `فتح الحدث ${eventId.slice(0, 8)} في سجل الأدلة`);
        }
      }
    }
    if (taInference) {
      const records = auditInferenceMetadata(approval);
      if (!records.length) {
        taInference.replaceChildren(element('p', 'hg-empty',
          approval ? 'لا استدلال اصطناعي مسجّل لهذا الطلب.' : 'اختر طلبًا لعرض بيانات الاستدلال المسجّلة.'));
      } else {
        taInference.replaceChildren(...records.map(record => {
          const card = element('article', 'hg-request-item hg-ta-inference-card');
          const head = element('div', 'hg-dc-card-head');
          head.append(element('h5', undefined, `استدلال استشاري · الحدث #${record.sequenceNo}`));
          head.append(integrityTag(record.integrityState));
          card.append(head);
          const facts = element('dl', 'hg-dc-facts hg-ta-facts');
          const add = (label: string, value: string | number | null, ltr = false) => {
            if (value === null || value === '') return;
            facts.append(taFact(label, String(value), { ltr }));
          };
          add('مرجع الاستدلال', record.inferenceId, true);
          add('النموذج المخدوم', record.model);
          add('النموذج المطلوب', record.requestedModel);
          add('المزوّد', record.provider);
          add('المنتج / العملية', record.product && record.operation
            ? `${record.product} / ${record.operation}` : record.product ?? record.operation);
          add('إصدار الموجّه', record.promptVersion);
          add('معرّف الموجّه', record.promptId, true);
          add('مكتبة الموجّهات', record.promptLibraryVersion);
          add('بصمة الموجّه', record.promptDigest, true);
          add('بصمة النظام', record.systemDigest, true);
          add('زمن الاستجابة (ms)', record.latencyMs);
          add('رموز الإدخال', record.inputTokens);
          add('رموز الإخراج', record.outputTokens);
          add('المحاولات', record.attempts);
          add('معرّف البوابة', record.gatewayId, true);
          add('بصمة النموذج', record.modelDigest, true);
          add('نتيجة التحقق من المخطط', record.validationResult);
          add('أثر القرار المسجّل', record.decisionEffect);
          add('سلطة الاستدلال المسجّلة', record.authority
            ?? (record.advisoryOnly ? 'استشاري فقط (decision_effect = NONE)' : null));
          add('بصمة المخرجات', record.outputDigest, true);
          add('بصمة الدليل', record.evidenceHash, true);
          add('بصمة السياق', record.contextDigest, true);
          add('رموز السياق', record.contextTokens);
          add('عدد مصادر المعرفة', record.knowledgeSourceCount);
          add('بصمة المعرفة', record.knowledgeDigest, true);
          add('زمن الاسترجاع (ms)', record.retrievalDurationMs);
          add('عدد استدعاءات الأدوات', record.toolCallCount);
          card.append(facts);
          card.append(element('p', 'hg-dc-note', record.advisoryOnly
            ? 'استدلال استشاري فقط: أثر القرار المسجّل لا شيء ولا يمنح إذنًا. لا استدعاء جديد للنموذج من هذا العرض.'
            : 'بيانات مسجّلة من حدث استشارة؛ لا يُستنتج منها أثر قرار غير مسجّل. لا استدعاء جديد للنموذج من هذا العرض.'));
          return card;
        }));
      }
    }
    renderAuditDetail(approval, relationships, verificationItems);
    renderReceipt();
    renderAuditMetadata(approval);
  }

  function selectAuditNode(ref: string) {
    selectedAuditRef = ref;
    if (taCopyStatus) taCopyStatus.textContent = '';
    persistSelection();
    renderAudit(selected());
    const host = root.querySelector<HTMLElement>('[data-hg-level-view="4"]');
    if (!host) return;
    for (const button of Array.from(host.querySelectorAll<HTMLButtonElement>('[data-hg-ta-node], [data-hg-ta-event]'))) {
      if ((button.dataset.hgTaNode ?? button.dataset.hgTaEvent) === ref) {
        button.focus({ preventScroll: true });
        return;
      }
    }
  }

  async function copyAuditValue(button: HTMLButtonElement) {
    const value = button.dataset.hgTaCopyValue ?? '';
    if (!value) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(value);
      if (taCopyStatus) taCopyStatus.textContent = 'نُسخت القيمة إلى الحافظة دون أي استدعاء خارجي.';
    } catch {
      if (taCopyStatus) taCopyStatus.textContent = 'تعذر النسخ من المتصفح؛ يمكن تحديد القيمة يدويًا.';
    }
  }

  async function checkReceipt() {
    if (!taReceiptKey || receiptBusy) return;
    const raw = taReceiptKey.value.trim();
    if (!receiptKeyValid(raw)) {
      receiptState = {
        state: 'INVALID', key: raw || null, view: null,
        message: 'أدخل معرّف إيصال بصيغة UUID صحيحة (8-4-4-4-12). لم يُرسل أي طلب إلى الخادم.',
      };
      renderReceipt();
      taReceiptKey.focus();
      return;
    }
    if (!services.read) {
      receiptState = {
        state: 'ERROR', key: raw, view: null,
        message: 'قراءة الإيصالات غير متاحة في هذه المساحة؛ لم يُنفّذ أي طلب.',
      };
      renderReceipt();
      return;
    }
    receiptBusy = true;
    const seq = ++receiptSeq;
    receiptState = { state: 'CHECKING', key: raw, view: null, message: null };
    renderReceipt();
    try {
      const response = await services.read<unknown>(`receipts/${raw}`);
      if (seq !== receiptSeq || !root.isConnected) return;
      receiptState = { state: 'DONE', key: raw, view: receiptView(response), message: null };
    } catch (cause) {
      if (seq !== receiptSeq || !root.isConnected) return;
      const message = cause instanceof LabRequestError
        ? cause.unknownOutcome
          ? 'نتيجة قراءة الإيصال غير مؤكدة. لا يُعتبر غياب الاستجابة إثباتًا لعدم الحفظ.'
          : cause.message
        : 'تعذر قراءة الإيصال الآن.';
      receiptState = {
        state: 'ERROR', key: raw, view: null,
        message: `${message} لم يُنفّذ أي إرسال متكرر تلقائيًا.`,
      };
    } finally {
      if (seq === receiptSeq) {
        receiptBusy = false;
        renderReceipt();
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
    renderInvestigation(approval);
    renderAudit(approval);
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
    const advisoryContext = advisorySnapshotFor(approval);
    advisoryContexts.delete(target);
    const requestedId = approval.id;
    const requestedEvidenceRef = selectedEvidenceRef;
    const requestedEvidence = target === eiAdvisoryResult
      ? evidenceInventory(approval).find(entry => entry.ref === requestedEvidenceRef) ?? null
      : null;
    target.setAttribute('aria-busy', 'true');
    advisoryResult.setAttribute('aria-busy', 'true');
    if (dcAdvisoryResult) dcAdvisoryResult.setAttribute('aria-busy', 'true');
    if (advisoryStale && target === advisoryResult) advisoryStale.hidden = true;
    if (dcAdvisoryStale && target === dcAdvisoryResult) dcAdvisoryStale.hidden = true;
    if (eiAdvisoryStale && target === eiAdvisoryResult) eiAdvisoryStale.hidden = true;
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
      if (advisoryContext) advisoryContexts.set(target, advisoryContext);
      if (dcProvenance && target === dcAdvisoryResult) {
        dcProvenance.textContent = advisoryContext
          ? `سياق الاستشارة: الطلب REQ-${shortId(advisoryContext.approvalId).toUpperCase()}`
            + ` · التقييم ${advisoryContext.assessmentId ? shortId(advisoryContext.assessmentId) : 'غير مرتبط'}`
            + ` · النموذج ${result.model} · مرجع الاستدلال ${shortId(result.inference_id)} · سلطة استشارية فقط`
          : '';
      }
      const stale = advisoryIsStale(advisoryContext, selected());
      if (advisoryStale && target === advisoryResult) advisoryStale.hidden = !stale;
      if (dcAdvisoryStale && target === dcAdvisoryResult) dcAdvisoryStale.hidden = !stale;
      if (target === eiAdvisoryResult && eiAdvisoryResult) {
        const item = requestedEvidence;
        eiAdvisoryContext = {
          approvalId: requestedId, evidenceRef: requestedEvidenceRef,
          integrity: item?.integrityState ?? null,
        };
        if (eiProvenance) {
          eiProvenance.textContent = `الاستشارة تخص الطلب REQ-${shortId(requestedId).toUpperCase()}`
            + ` · الدليل المحدد عند الطلب ${requestedEvidenceRef ?? 'غير محدد'}`
            + ` · حالة السلامة المعروضة ${item ? integrityStateLabels[item.integrityState] : 'غير متاحة'}`
            + ` · النموذج ${result.model} · مرجع الاستدلال ${shortId(result.inference_id)} · سلطة استشارية فقط`;
        }
        if (eiAdvisoryStale) eiAdvisoryStale.hidden = !advisoryIsStale(advisoryContext, selected())
          && requestedEvidenceRef === selectedEvidenceRef;
      }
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

  // Level navigation (D15/D16/D17): levels 1-4 are in-place views of the same
  // case under the shared header; level 3 is the evidence investigation
  // workspace and level 4 is the technical audit workspace, not jumps to
  // another surface.
  for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-hg-level-btn]'))) {
    button.addEventListener('click', () => {
      const target = button.dataset.hgLevelBtn;
      setLevel(target === '4' ? 4 : target === '3' ? 3 : target === '2' ? 2 : 1);
    });
  }
  for (const button of Array.from(root.querySelectorAll<HTMLButtonElement>('[data-hg-goto-level]'))) {
    button.addEventListener('click', () => {
      const target = button.dataset.hgGotoLevel;
      if (target === '4') setLevel(4);
      else if (target === '3') setLevel(3);
      else if (target === '2') setLevel(2);
      else if (target === '1') setLevel(1);
    });
  }
  if (level !== 1) setLevel(level, false);

  // Level-4 event delegation: selection, copy, receipt inspection and the
  // governed metadata disclosure. None of these handlers post a write or call
  // the advisory model.
  const auditView = levelView4;
  auditView?.addEventListener('click', event => {
    const target = event.target as HTMLElement;
    const nodeButton = target.closest<HTMLButtonElement>('[data-hg-ta-node]');
    if (nodeButton?.dataset.hgTaNode) {
      selectAuditNode(nodeButton.dataset.hgTaNode);
      return;
    }
    const eventButton = target.closest<HTMLButtonElement>('[data-hg-ta-event]');
    if (eventButton?.dataset.hgTaEvent) {
      selectAuditNode(eventButton.dataset.hgTaEvent);
      return;
    }
    const copyButton = target.closest<HTMLButtonElement>('[data-hg-ta-copy-hash], [data-hg-ta-copy-id], [data-hg-ta-copy-value]');
    if (copyButton) {
      void copyAuditValue(copyButton);
    }
  });
  taReceiptForm?.addEventListener('submit', event => {
    event.preventDefault();
    void checkReceipt();
  });
  taMetadataToggle?.addEventListener('click', () => {
    metadataOpen = !metadataOpen;
    persistSelection();
    renderAuditMetadata(selected());
    taMetadataToggle.focus({ preventScroll: true });
  });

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

  // --- R12.8.2-G-D16 Level-3 wiring -----------------------------------------
  // Local only: searching, filtering, selecting and comparing never post.
  // The information-request form is the single write path and always passes
  // through its confirmation dialog with a fresh authority recheck.
  eiEvSearch?.addEventListener('input', () => {
    evidenceQuery = eiEvSearch.value;
    renderInvestigation(selected());
  });
  eiEvKind?.addEventListener('change', () => {
    evidenceKind = eiEvKind.value;
    persistSelection();
    renderInvestigation(selected());
  });
  eiEvSort?.addEventListener('change', () => {
    const value = eiEvSort.value;
    evidenceSort = value === 'oldest' || value === 'kind' ? value : 'recent';
    renderInvestigation(selected());
  });
  eiEvClear?.addEventListener('click', () => {
    evidenceQuery = '';
    evidenceKind = '';
    selectedEvidenceRef = null;
    compareRef = null;
    inspectorOpen = false;
    if (eiEvSearch) eiEvSearch.value = '';
    persistSelection();
    renderInvestigation(selected());
    eiEvSearch?.focus({ preventScroll: true });
  });
  eiInspClose?.addEventListener('click', () => closeInspector());
  eiInspectorDialog?.addEventListener('close', () => {
    if (!inspectorOpen) return;
    inspectorOpen = false;
    syncInspectorSurface();
    focusSelectedEvidenceButton();
  });
  eiNarrow?.addEventListener?.('change', () => syncInspectorSurface());
  eiInspAsk?.addEventListener('click', () => {
    const item = evidenceInventory(selected()).find(entry => entry.ref === selectedEvidenceRef) ?? null;
    if (!item) return;
    const drafts: Record<EvidenceItem['kind'], string> = {
      asset: 'ما بيانات الأصل المرتبط الموثقة حاليًا ونسخته الحالية؟',
      assessment: 'ما أساس تقييم المخاطر المرتبط ومنهجيته ووقت تسجيله؟',
      firewall: 'ما قاعدة فحص جدار الحماية ونسختها وسبب النتيجة المسجلة؟',
      event: `ما تفاصيل الحدث المسجل ${item.relatedLabel ?? ''} المرتبط بهذا الطلب؟`,
      'information-response': 'ما مصدر المعلومة المقدمة في الاستجابة المسجلة لهذا الطلب؟',
    };
    prefillInfoRequest(drafts[item.kind]);
  });
  eiInspCompare?.addEventListener('click', () => {
    if (!selectedEvidenceRef) return;
    compareRef = selectedEvidenceRef;
    persistSelection();
    renderInvestigation(selected());
    focusSelectedEvidenceButton();
  });
  eiAdvisoryButton?.addEventListener('click', () => {
    if (eiAdvisoryResult) void requestAdvisory(eiAdvisoryResult);
  });

  function setEiError(message: string) {
    if (eiError) eiError.textContent = message;
  }

  async function executeInfoRequest(pending: NonNullable<typeof pendingInfoConfirmation>) {
    const approval = selected();
    if (!approval || approval.id !== pending.approvalId || infoSubmitting) return;
    infoSubmitting = true;
    eiStateText = 'جارٍ إرسال طلب المعلومات…';
    setEiError('');
    syncInfoForm(approval);
    syncControls();
    try {
      await services.post(`approvals/${approval.id}/information-requests`, {
        questions: pending.questions,
        rationale: pending.rationale,
        ...(pending.dueInHours ? { due_in_hours: pending.dueInHours } : {}),
      });
      if (selectedId === approval.id) {
        eiStateText = 'تم إنشاء طلب المعلومات المسجل؛ راجع حالته في قائمة الطلبات المسجّلة.';
        if (eiQuestions) eiQuestions.value = '';
        if (eiRationale) eiRationale.value = '';
        if (eiDue) eiDue.value = '';
        if (eiDraftNote) eiDraftNote.hidden = true;
      }
      await services.refresh();
    } catch (cause) {
      if (cause instanceof LabRequestError && cause.unknownOutcome) {
        unconfirmedInfo.add(approval.id);
        if (selectedId === approval.id) eiStateText = 'نتيجة الإرسال غير مؤكدة؛ لا تُعد إرسالًا. حدّث البيانات لمراجعة السجل قبل أي طلب جديد.';
      } else if (selectedId === approval.id) {
        eiStateText = 'تعذر إنشاء الطلب.';
      }
      if (selectedId === approval.id) setEiError((cause as Error).message);
      await services.refresh().catch(() => undefined);
    } finally {
      infoSubmitting = false;
      renderInvestigation(selected());
      syncControls();
    }
  }

  eiSubmit?.addEventListener('click', () => {
    const approval = selected();
    if (!approval || infoSubmitting) return;
    const view = authorityView(approval, writable, unconfirmedInfo.has(approval.id));
    if (!view.canRequestInformation || unconfirmedInfo.has(approval.id) || staleQueue) {
      setEiError(view.pendingInfo
        ? 'يوجد طلب معلومات مفتوح لهذا الطلب؛ لا يمكن فتح طلب ثانٍ قبل اكتماله.'
        : view.blockText ?? 'طلب المعلومات غير متاح لهذا الحساب الآن.');
      return;
    }
    const questions = (eiQuestions?.value ?? '').split('\n').map(line => line.trim()).filter(line => line.length >= 2);
    if (!questions.length) {
      setEiError('اكتب سؤالًا واحدًا على الأقل (سطر لكل سؤال).');
      eiQuestions?.focus();
      return;
    }
    if (questions.length > 5) {
      setEiError('يمكن إرسال حتى 5 أسئلة في الطلب الواحد.');
      eiQuestions?.focus();
      return;
    }
    if (questions.some(line => line.length > 300)) {
      setEiError('كل سؤال بحد أقصى 300 حرف وفق العقد الحالي.');
      eiQuestions?.focus();
      return;
    }
    const rationale = eiRationale?.value.trim() ?? '';
    if (rationale.length < 2) {
      setEiError('اكتب مبرّر طلب المعلومات.');
      eiRationale?.focus();
      return;
    }
    const dueRaw = eiDue?.value ?? '';
    const dueInHours = dueRaw ? Number(dueRaw) : null;
    pendingInfoConfirmation = { approvalId: approval.id, questions, rationale, dueInHours };
    setEiError('');
    eiInfoConfirmFacts?.replaceChildren(
      factRow('معرف الطلب', 'REQ-' + shortId(approval.id).toUpperCase()),
      factRow('عنوان الطلب', approval.title),
      factRow('الأسئلة', questions.join(' · ')),
      factRow('المبرّر', rationale),
      factRow('المهلة المسجّلة', dueInHours ? `خلال ${dueInHours} ساعة` : 'غير مسجّلة'),
      factRow('حالة الطلب الآن', statusLabels[approval.derived_status] ?? approval.derived_status),
    );
    if (eiInfoConfirmDialog && !eiInfoConfirmDialog.open) eiInfoConfirmDialog.showModal();
    eiInfoConfirmOk?.focus();
  });

  eiInfoConfirmOk?.addEventListener('click', async () => {
    const pending = pendingInfoConfirmation;
    closeInfoConfirmation();
    if (!pending) return;
    const approval = selected();
    const view = approval ? authorityView(approval, writable, unconfirmedInfo.has(approval.id)) : null;
    if (!approval || approval.id !== pending.approvalId || approval.derived_status !== 'PENDING'
      || !view?.canRequestInformation || unconfirmedInfo.has(approval.id) || staleQueue || infoSubmitting) {
      setEiError('تغيّر الطلب أو حالته أو صلاحيتك أثناء التأكيد؛ أُلغي التأكيد القديم. راجع الطلب الحالي قبل أي إرسال.');
      renderInvestigation(selected());
      eiSubmit?.focus({ preventScroll: true });
      return;
    }
    await executeInfoRequest(pending);
  });

  eiInfoConfirmCancel?.addEventListener('click', () => {
    closeInfoConfirmation();
    eiSubmit?.focus({ preventScroll: true });
  });

  eiInfoConfirmDialog?.addEventListener('cancel', () => {
    pendingInfoConfirmation = null;
    eiSubmit?.focus({ preventScroll: true });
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
  document.addEventListener('workspace-session-ended', () => {
    receiptSeq += 1;
    receiptBusy = false;
    receiptState = { state: 'IDLE', key: null, view: null, message: null };
    if (taReceiptKey) taReceiptKey.value = '';
    renderReceipt();
    closeConfirmation();
    closeInfoConfirmation();
  });

  document.addEventListener('workspace-write-reconciled', event => {
    const path = (event as CustomEvent<{ path: string }>).detail.path;
    if (path === 'approvals') {
      unconfirmedCreation = false;
      createResult.textContent = 'أكد الخادم حفظ طلب المراجعة السابق.';
    }
    const decision = /^approvals\/([^/]+)\/decision$/.exec(path);
    if (decision) unconfirmedDecisions.delete(decision[1]);
    const infoCreate = /^approvals\/([^/]+)\/information-requests$/.exec(path);
    if (infoCreate) {
      unconfirmedInfo.delete(infoCreate[1]);
      if (selectedId === infoCreate[1]) eiStateText = 'أكد الخادم حفظ طلب المعلومات السابق.';
      syncInfoForm(selected());
    }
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
      closeInfoConfirmation();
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
      // Restore uncertainty from the actor/tenant-scoped write journal after reload.
      // The journal contains paths only for these operations, never decision text.
      if (!restoredWriteJournal) {
        restoredWriteJournal = true;
        const pendingWrites = loadSelection('writes') ?? {};
        for (const path of Object.keys(pendingWrites)) {
          const decision = /^approvals\/([^/]+)\/decision$/.exec(path);
          const information = /^approvals\/([^/]+)\/information-requests(?:\/[^/]+\/response)?$/.exec(path);
          if (decision) unconfirmedDecisions.add(decision[1]);
          if (information) unconfirmedInfo.add(information[1]);
        }
      }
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
      if (pendingInfoConfirmation && (!current || current.id !== pendingInfoConfirmation.approvalId
        || current.derived_status !== 'PENDING'
        || !authorityView(current, writable, false).canRequestInformation)) {
        closeInfoConfirmation();
      }
      if (current) {
        validateEiRefs(current, evidenceInventory(current));
      }
      if (previous && current && previous.id !== current.id) selectedAlternative = null;
      if (current) persistSelection();
      if (previousRole !== role || previous?.id !== current?.id) {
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
