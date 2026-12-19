// R12.8.2-G-D03 — deterministic decision panel + request/threat inspection.
// Nothing here calls a model or infers a decision: every value is a server
// fact for the selected event or the latest inspection result.
import { badge, clear, emptyNote, node, setState } from '../dom';
import {
  ACTION_META, SEVERITY_META, formatTime, scenarioLabel, shortHash,
  type InvestigationEvent,
} from '../model';
import type { Finding, Inspection, Span } from '../types';

export type DecisionAttempt = {
  state: 'idle' | 'pending' | 'empty' | 'network' | 'error';
  code?: string;
  message?: string;
};

export type LiveInspection = { operationId: string; original: string; inspection: Inspection };

export type DecisionView = {
  event: InvestigationEvent | null;
  live: LiveInspection | null;
  attempt: DecisionAttempt;
  compareMode: 'side' | 'unified';
  activeFinding: number | null;
};

const stateClass: Record<string, string> = {
  ALLOW: 'allowed', WARN: 'review', REDACT: 'redacted', ESCALATE: 'review', BLOCK: 'blocked',
};

const icons: Record<string, string> = {
  allowed: 'M4 12l5 5L20 6',
  blocked: 'M6 6l12 12M18 6L6 18',
  redacted: 'M4 19h16M6 14l9-9 4 4-9 9H6z',
  review: 'M12 8v5m0 4h.01M12 3 2 21h20z',
  neutral: 'M12 7v5l3 2M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20',
};

const MASK_RE = /\[بيانات منقحة\]|\[نص منقّح\]/g;

function highlightedText(text: string, spans: Span[], className: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const merged: Span[] = [];
  for (const [start, end] of spans.slice().sort((a, b) => a[0] - b[0])) {
    if (start < 0 || end > text.length || end <= start) continue;
    const previous = merged.at(-1);
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
  }
  let offset = 0;
  for (const [start, end] of merged) {
    if (start > offset) fragment.append(document.createTextNode(text.slice(offset, start)));
    const mark = node('mark', className, text.slice(start, end));
    fragment.append(mark);
    offset = end;
  }
  if (offset < text.length) fragment.append(document.createTextNode(text.slice(offset)));
  return fragment;
}

function renderBefore(target: HTMLElement, text: string, findings: Finding[]): void {
  clear(target);
  const spans = findings.flatMap(finding => finding.spans);
  if (!spans.length) {
    target.textContent = text;
    return;
  }
  target.append(highlightedText(text, spans, 'span-sensitive'));
  // Tag marks with the finding indices that reference them so an expanded
  // finding can be emphasised without guessing positions.
  let cursor = 0;
  const marks = [...target.querySelectorAll<HTMLElement>('mark')];
  for (const mark of marks) {
    const start = text.indexOf(mark.textContent ?? '', cursor);
    if (start < 0) continue;
    const end = start + (mark.textContent ?? '').length;
    const ids = findings
      .map((finding, index) => (finding.spans.some(([a, b]) => a < end && b > start) ? String(index) : null))
      .filter((value): value is string => value !== null);
    mark.dataset.finding = ids.join(',');
    cursor = end;
  }
}

function renderAfter(target: HTMLElement, text: string): void {
  clear(target);
  const spans: Span[] = [...text.matchAll(MASK_RE)].map(match => [match.index ?? 0, (match.index ?? 0) + match[0].length]);
  target.append(highlightedText(text, spans, 'span-masked'));
}

export function renderDecision(root: HTMLElement, view: DecisionView): void {
  const body = root.querySelector<HTMLElement>('[data-fwi-decision-body]');
  const empty = root.querySelector<HTMLElement>('[data-fwi-decision-empty]');
  const card = root.querySelector<HTMLElement>('#decisionCard');
  const head = root.querySelector<HTMLElement>('.fwi-event-head');
  const title = root.querySelector<HTMLElement>('#decisionTitle');
  const summary = root.querySelector<HTMLElement>('#decisionSummary');
  const badgePath = root.querySelector<SVGPathElement>('#decisionBadge path');
  const inspect = root.querySelector<HTMLElement>('[data-fwi-inspect]');
  const tech = root.querySelector<HTMLElement>('.fwi-tech-block');
  if (!body || !empty || !card || !title || !summary) return;

  const { event, live, attempt } = view;
  const showBody = attempt.state !== 'idle' || event !== null;
  body.hidden = !showBody;
  empty.hidden = showBody;
  head?.toggleAttribute('hidden', event === null);
  inspect?.toggleAttribute('hidden', event === null);
  tech?.toggleAttribute('hidden', event === null);

  // ── Decision card ────────────────────────────────────────────────────────
  let stateName = 'neutral';
  let operationState = 'idle';
  let cardTitle = 'بانتظار الفحص';
  let cardSummary = 'ستظهر نتيجة السياسة بعد اختيار حدث أو فحص محتوى.';
  if (attempt.state === 'pending') {
    operationState = 'pending';
    cardTitle = 'جارٍ الفحص';
    cardSummary = 'جارٍ تطبيق سياسة مساحة التجربة. لم يظهر قرار بعد.';
  } else if (attempt.state === 'empty') {
    operationState = 'empty';
    cardTitle = 'محتوى فارغ';
    cardSummary = attempt.message ?? 'أدخل نصًا في المحرر لبدء الفحص.';
  } else if (attempt.state === 'network') {
    operationState = 'network';
    cardTitle = 'تعذّر الاتصال بالخادم';
    cardSummary = attempt.message ?? 'تعذر الاتصال بالخادم. بقي النص في المحرر.';
  } else if (attempt.state === 'error') {
    operationState = (attempt.code || 'error').toLowerCase();
    cardTitle = 'تعذّر الفحص';
    cardSummary = attempt.message ?? 'تعذر إكمال الفحص.';
  } else if (event) {
    const meta = ACTION_META[event.action];
    stateName = stateClass[event.action] ?? 'neutral';
    operationState = 'complete';
    cardTitle = `${meta.label} · ${event.action}`;
    cardSummary = event.reason;
  }
  card.className = `fwi-decision-card state-${stateName}`;
  card.dataset.operationState = operationState;
  if (badgePath) badgePath.setAttribute('d', icons[stateName] ?? icons.neutral);
  title.textContent = cardTitle;
  summary.textContent = cardSummary;

  // ── Event header + facts ─────────────────────────────────────────────────
  const eventAction = root.querySelector<HTMLElement>('[data-fwi-event-action]');
  const eventTime = root.querySelector<HTMLElement>('[data-fwi-event-time]');
  const eventId = root.querySelector<HTMLElement>('[data-fwi-event-id]');
  const eventTitle = root.querySelector<HTMLElement>('[data-fwi-event-title]');
  const eventWorkflow = root.querySelector<HTMLElement>('[data-fwi-event-workflow]');
  const decisionTime = root.querySelector<HTMLElement>('#decisionTime');
  const actionCode = root.querySelector<HTMLElement>('[data-fwi-action-code]');
  const rule = root.querySelector<HTMLElement>('[data-fwi-rule]');
  const reason = root.querySelector<HTMLElement>('[data-fwi-reason]');
  const findingsCount = root.querySelector<HTMLElement>('[data-fwi-findings-count]');
  const nextStep = root.querySelector<HTMLElement>('[data-fwi-next-step]');
  const evidenceLink = root.querySelector<HTMLAnchorElement>('[data-fwi-evidence-link]');

  if (eventAction) {
    eventAction.textContent = event ? `${ACTION_META[event.action].label} · ${event.action}` : '—';
    if (event) eventAction.dataset.tone = ACTION_META[event.action].tone;
  }
  if (eventTime) eventTime.textContent = event ? formatTime(event.at) : '—';
  if (eventId) eventId.textContent = event ? (event.checkId ?? event.id) : '—';
  if (eventTitle) {
    const label = event ? scenarioLabel(event.scenario) : null;
    eventTitle.textContent = event ? (label ? `فحص جدار الحماية · ${label}` : 'فحص جدار الحماية') : '—';
  }
  if (eventWorkflow) {
    eventWorkflow.hidden = !event?.workflowId;
    eventWorkflow.title = event?.workflowId ? `مسار العمل: ${event.workflowId}` : '';
  }
  if (decisionTime) decisionTime.textContent = event ? formatTime(event.at) : '—';
  if (actionCode) actionCode.textContent = event ? event.action : '—';
  if (rule) rule.textContent = event ? `${event.ruleId}${event.ruleVersion ? ` · v${event.ruleVersion}` : ''}` : '—';
  if (reason) reason.textContent = event ? event.reason : '—';
  if (findingsCount) findingsCount.textContent = event ? String(event.findings.length) : '—';
  if (nextStep) nextStep.textContent = event ? ACTION_META[event.action].nextStep : '—';
  if (evidenceLink) {
    evidenceLink.hidden = !event?.evidenceHash;
    evidenceLink.textContent = event?.evidenceHash ?? '';
    if (event?.evidenceHash) evidenceLink.dataset.fwiEvidence = event.evidenceHash;
    else delete evidenceLink.dataset.fwiEvidence;
  }

  // ── Technical drawer ─────────────────────────────────────────────────────
  const ruleVersion = root.querySelector<HTMLElement>('#polRuleVer');
  const traceId = root.querySelector<HTMLElement>('#polTraceId');
  const inspectionEvidence = root.querySelector<HTMLAnchorElement>('#inspectionEvidence');
  const digest = root.querySelector<HTMLElement>('[data-fwi-digest]');
  const inputLength = root.querySelector<HTMLElement>('[data-fwi-input-length]');
  const workflowId = root.querySelector<HTMLElement>('[data-fwi-workflow-id]');
  if (ruleVersion) ruleVersion.textContent = event?.ruleVersion ? `v${event.ruleVersion}` : '—';
  if (traceId) traceId.textContent = event ? (event.checkId ?? event.id) : '—';
  if (inspectionEvidence) {
    inspectionEvidence.hidden = !event?.evidenceHash;
    inspectionEvidence.textContent = event?.evidenceHash ?? '';
    if (event?.evidenceHash) inspectionEvidence.dataset.fwiEvidence = event.evidenceHash;
    else delete inspectionEvidence.dataset.fwiEvidence;
  }
  if (digest) digest.textContent = event?.requestDigest ? shortHash(event.requestDigest, 16) : '—';
  if (inputLength) inputLength.textContent = event?.inputLength != null ? String(event.inputLength) : '—';
  if (workflowId) workflowId.textContent = event?.workflowId ?? '—';

  // ── Findings + comparison ────────────────────────────────────────────────
  const findingsHost = root.querySelector<HTMLElement>('[data-fwi-findings]');
  const note = root.querySelector<HTMLElement>('[data-fwi-inspect-note]');
  const compare = root.querySelector<HTMLElement>('[data-fwi-compare]');
  const before = root.querySelector<HTMLElement>('#beforeBody');
  const after = root.querySelector<HTMLElement>('#afterBody');
  const copy = root.querySelector<HTMLButtonElement>('#copySanitizedBtn');
  const grid = root.querySelector<HTMLElement>('#comparisonGrid');

  const liveFindings = live && event && live.operationId === event.checkId ? live.inspection.findings : null;
  const findings = liveFindings ?? event?.findings ?? [];

  if (note) {
    if (!event) note.textContent = '';
    else if (live) note.textContent = 'النص الأصلي متاح للمقارنة ما دام في المحرر.';
    else if (event.origin === 'ledger') note.textContent = 'النص الأصلي غير مخزّن في الخادم؛ المتاح البصمة والنتيجة والنتائج المسجلة.';
    else note.textContent = 'لم تُحفظ تفاصيل النتائج لهذا الصف؛ النتيجة الرسمية والبصمة متاحتان.';
  }

  if (findingsHost) {
    clear(findingsHost);
    if (!event) {
      findingsHost.append(emptyNote('تظهر النتائج بعد اختيار حدث أو فحص محتوى.'));
    } else if (!findings.length) {
      findingsHost.append(emptyNote(event.origin === 'ledger'
        ? 'لا يتضمن صف الحدث تفاصيل نتائج مطابقة.'
        : 'لم تسجّل السياسة نتائج مطابقة لهذا الفحص.'));
    } else {
      findings.forEach((finding, index) => {
        const row = node('div', 'fwi-finding-row');
        const trigger = node('button', 'finding-trigger fwi-finding-trigger');
        trigger.type = 'button';
        trigger.dataset.fwiFinding = String(index);
        const expanded = view.activeFinding === index;
        trigger.setAttribute('aria-expanded', String(expanded));
        trigger.setAttribute('aria-controls', `fwi-finding-${index}`);
        const meta = SEVERITY_META[finding.severity];
        trigger.append(
          badge(meta.label, meta.tone),
          node('span', 'fwi-finding-name', finding.name),
          node('span', 'fwi-mono fwi-finding-rule', `${finding.rule_id} · v${finding.rule_version}`),
        );
        const detail = node('div', 'fwi-finding-detail');
        detail.id = `fwi-finding-${index}`;
        detail.hidden = !expanded;
        const dl = node('dl', 'fwi-facts fwi-facts--compact');
        const position = finding.spans.length ? `تطابق في ${finding.spans.length} موضع` : 'يشمل المحتوى كاملًا';
        for (const [label, value] of [
          ['الموقع', position],
          ['القاعدة', `${finding.rule_id} · v${finding.rule_version}`],
          ['المعالجة وفق القرار', event ? ACTION_META[event.action].nextStep : '—'],
        ] as const) {
          const item = node('div');
          item.append(node('dt', '', label), node('dd', '', value));
          dl.append(item);
        }
        detail.append(dl);
        row.append(trigger, detail);
        findingsHost.append(row);
      });
    }
  }

  if (compare && before && after && copy && grid) {
    const showCompare = Boolean(live && event && live.operationId === event.checkId);
    compare.hidden = !showCompare;
    if (showCompare && live) {
      renderBefore(before, live.original, liveFindings ?? []);
      const redacted = live.inspection.redacted_text;
      if (redacted !== null) {
        renderAfter(after, redacted);
      } else if (live.inspection.check.action === 'ALLOW') {
        clear(after);
        after.textContent = live.original;
      } else {
        clear(after);
        after.append(node('span', 'span-removed', 'لا يوجد نص متاح بعد المعالجة.'));
      }
      copy.disabled = !redacted;
      grid.classList.toggle('unified', view.compareMode === 'unified');
      applyComparisonMode(root, view.compareMode);
      applyActiveFinding(root, view.activeFinding);
    }
  }
}

export function applyComparisonMode(root: HTMLElement, mode: 'side' | 'unified'): void {
  const grid = root.querySelector<HTMLElement>('#comparisonGrid');
  const side = root.querySelector<HTMLButtonElement>('#viewSideBtn');
  const unified = root.querySelector<HTMLButtonElement>('#viewUnifiedBtn');
  grid?.classList.toggle('unified', mode === 'unified');
  side?.classList.toggle('active', mode === 'side');
  unified?.classList.toggle('active', mode === 'unified');
  side?.setAttribute('aria-pressed', String(mode === 'side'));
  unified?.setAttribute('aria-pressed', String(mode === 'unified'));
}

export function applyActiveFinding(root: HTMLElement, index: number | null): void {
  for (const trigger of root.querySelectorAll<HTMLButtonElement>('.finding-trigger')) {
    const active = trigger.dataset.fwiFinding === String(index);
    trigger.setAttribute('aria-expanded', String(active));
    const detail = trigger.parentElement?.querySelector<HTMLElement>('.fwi-finding-detail');
    if (detail) detail.hidden = !active;
  }
  for (const mark of root.querySelectorAll<HTMLElement>('#beforeBody mark')) {
    const ids = (mark.dataset.finding ?? '').split(',').filter(Boolean);
    mark.classList.toggle('is-active', index !== null && ids.includes(String(index)));
  }
}

export function setTechDrawer(root: HTMLElement, open: boolean): void {
  const drawer = root.querySelector<HTMLElement>('#techMetaDrawer');
  const toggle = root.querySelector<HTMLButtonElement>('#toggleTechMetaBtn');
  if (!drawer || !toggle) return;
  drawer.hidden = !open;
  drawer.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', String(open));
}

export { setState };
