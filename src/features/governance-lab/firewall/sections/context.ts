// R12.8.2-G-D03 — cross-product governance context.
// Only relations present in tenant-scoped server data are shown: a workflow id
// recorded on the event, risk assessments bound to the check, approvals for
// those assessments, and the ledger chronology for the workflow.
import { badge, clear, node, setState } from '../dom';
import {
  assessmentLink, humanGateApprovalLink, kernelWorkflowLink, ledgerEventLink,
} from '../../shared/contextual-navigation';
import {
  approvalStatusText, describeLedgerEvent, formatTime, kindText, riskText, shortHash, sourceProduct, stateText,
  type InvestigationEvent, type LinkedApproval, type LinkedAssessment,
} from '../model';
import type { LedgerEntry, WorkflowDetail } from '../types';

export type ContextView = {
  event: InvestigationEvent | null;
  workflow: WorkflowDetail | null;
  workflowLoading: boolean;
  workflowError: string | null;
  workflowRetryable?: boolean;
  risk: LinkedAssessment[];
  approvals: LinkedApproval[];
  ledger: LedgerEntry[];
  loading: boolean;
  error: string | null;
};

function riskTone(level: string | null): 'danger' | 'warning' | 'success' | 'info' {
  if (level === 'HIGH' || level === 'CRITICAL') return 'danger';
  if (level === 'MEDIUM') return 'warning';
  if (level === 'LOW') return 'success';
  return 'info';
}

export function renderContext(root: HTMLElement, view: ContextView): void {
  const state = root.querySelector<HTMLElement>('[data-fwi-context-state]');
  const workflowHost = root.querySelector<HTMLElement>('[data-fwi-context-workflow]');
  const riskHost = root.querySelector<HTMLElement>('[data-fwi-context-risk]');
  const gateHost = root.querySelector<HTMLElement>('[data-fwi-context-gate]');
  const ledgerHost = root.querySelector<HTMLElement>('[data-fwi-context-ledger]');
  if (!workflowHost || !riskHost || !gateHost || !ledgerHost) return;
  clear(workflowHost);
  clear(riskHost);
  clear(gateHost);
  clear(ledgerHost);

  if (view.loading) {
    setState(state, 'loading', 'جارٍ قراءة السياق المرتبط بالحدث…');
    return;
  }
  if (view.error) {
    setState(state, 'error', view.error);
    return;
  }
  if (!view.event) {
    setState(state, 'empty', 'اختر حدثًا لعرض سياقه العابر للمنتجات.');
    return;
  }
  setState(state, 'ready', 'الارتباطات أدناه مأخوذة من بيانات الخادم للحدث المحدد فقط.');

  // ── Kernel workflow ──────────────────────────────────────────────────────
  const workflowId = view.event.workflowId;
  if (!workflowId) {
    workflowHost.append(node('p', 'fwi-empty-note', 'لا يوجد مسار عمل مرتبط بهذا الحدث.'));
  } else if (view.workflowLoading && !view.workflow) {
    workflowHost.append(node('p', 'fwi-state', 'جارٍ قراءة مسار العمل المرتبط…'));
  } else if (!view.workflow) {
    workflowHost.append(node('p', 'fwi-state', view.workflowError ?? 'تعذّر قراءة مسار العمل.'));
  } else {
    if (view.workflowError) workflowHost.append(node('p', 'fwi-state', 'تعذّر التحديث. يظهر آخر مسار متاح.'));
    const workflow = view.workflow.workflow;
    const dl = node('dl', 'fwi-facts fwi-facts--compact');
    const rows: Array<[string, string, boolean?]> = [
      ['النوع', kindText(workflow.kind)],
      ['الحالة', stateText(workflow.state)],
      ['بدأ في', formatTime(workflow.created_at)],
      ['معرّف المسار', workflow.id, true],
    ];
    for (const [label, value, mono] of rows) {
      const row = node('div');
      row.append(node('dt', '', label));
      const dd = node('dd', mono ? 'fwi-mono' : '', value);
      if (mono) dd.dir = 'ltr';
      row.append(dd);
      dl.append(row);
    }
    workflowHost.append(dl);
    if (workflow.terminal) workflowHost.append(badge('مسار منتهٍ', 'restricted'));
    const link = node('a', 'fwi-context-link', 'فتح مسار العمل في Kernel');
    link.href = kernelWorkflowLink(workflow.id) ?? '/app/lab/kernel/';
    workflowHost.append(link);
  }

  if (workflowId && view.workflowRetryable && !view.workflowLoading) {
    const retry = node('button', 'aigas-btn', 'إعادة المحاولة');
    retry.type = 'button';
    retry.dataset.variant = 'secondary';
    retry.dataset.size = 'sm';
    retry.dataset.fwiWorkflowRetry = workflowId;
    workflowHost.append(retry);
  }

  // ── Risk Engine ──────────────────────────────────────────────────────────
  if (view.risk.length) {
    const list = node('ul', 'fwi-context-list');
    for (const item of view.risk) {
      const li = node('li', 'fwi-context-item');
      const head = node('div', 'fwi-context-item__head');
      head.append(
        badge(riskText(item.riskLevel), riskTone(item.riskLevel)),
        node('span', 'fwi-mono', item.score != null ? `${item.score}/9` : '—'),
        node('span', 'fwi-hint', `تقييم ${shortHash(item.assessmentId, 8)}`),
      );
      li.append(head);
      if (item.residualLevel) {
        li.append(node('p', 'fwi-hint', `المستوى المتبقي: ${riskText(item.residualLevel)}`));
      }
      li.append(node('time', 'fwi-mono fwi-hint', formatTime(item.entry.created_at)));
      const assessmentHref = assessmentLink(item.assessmentId);
      if (assessmentHref) {
        const link = node('a', 'fwi-context-link', 'عرض التقييم في محرك المخاطر');
        link.href = assessmentHref;
        li.append(link);
      }
      list.append(li);
    }
    riskHost.append(list);
  } else {
    const workflowAssessments = view.workflow?.assessments ?? [];
    if (workflowAssessments.length) {
      riskHost.append(node('p', 'fwi-hint', 'لا تقييم مرتبط مباشرة بالفحص؛ هذه تقييمات مسار العمل المرتبط:'));
      const list = node('ul', 'fwi-context-list');
      for (const assessment of workflowAssessments.slice(0, 5)) {
        const li = node('li', 'fwi-context-item');
        const head = node('div', 'fwi-context-item__head');
        head.append(
          badge(riskText(assessment.risk_level), riskTone(assessment.risk_level ?? null)),
          node('span', 'fwi-mono', assessment.score != null ? `${assessment.score}/9` : '—'),
          node('span', 'fwi-hint', `تقييم ${shortHash(assessment.id, 8)}`),
        );
        li.append(head);
        const assessmentHref = assessmentLink(assessment.id);
        if (assessmentHref) {
          const link = node('a', 'fwi-context-link', 'عرض التقييم في محرك المخاطر');
          link.href = assessmentHref;
          li.append(link);
        }
        list.append(li);
      }
      riskHost.append(list);
    } else {
      riskHost.append(node('p', 'fwi-empty-note', 'لا توجد تقييمات مخاطر مرتبطة بهذا الحدث.'));
    }
  }

  // ── Human Gate ───────────────────────────────────────────────────────────
  const approvalRows: Array<{ id: string; status: string; title?: string; at?: string | null }> = [];
  for (const approval of view.approvals) {
    approvalRows.push({
      id: approval.approvalId,
      status: String((approval.entry.payload as Record<string, unknown> | undefined)?.status ?? 'PENDING'),
      at: approval.entry.created_at,
    });
  }
  for (const approval of view.workflow?.approvals ?? []) {
    if (approvalRows.some(row => row.id === approval.id)) continue;
    approvalRows.push({
      id: approval.id,
      status: String(approval.derived_status ?? approval.status ?? 'PENDING'),
      title: approval.title,
      at: approval.created_at,
    });
  }
  if (!approvalRows.length) {
    gateHost.append(node('p', 'fwi-empty-note', 'لا توجد مراجعة بشرية مرتبطة بهذا الحدث.'));
  } else {
    const list = node('ul', 'fwi-context-list');
    for (const approval of approvalRows.slice(0, 6)) {
      const li = node('li', 'fwi-context-item');
      const head = node('div', 'fwi-context-item__head');
      head.append(
        badge(approvalStatusText(approval.status), approval.status === 'PENDING' ? 'warning' : approval.status === 'APPROVED' ? 'success' : 'restricted'),
        node('span', 'fwi-hint', `طلب ${shortHash(approval.id, 8)}`),
      );
      li.append(head);
      if (approval.title) li.append(node('p', '', approval.title));
      if (approval.at) li.append(node('time', 'fwi-mono fwi-hint', formatTime(approval.at)));
      const approvalHref = humanGateApprovalLink(approval.id);
      if (approvalHref) {
        const link = node('a', 'fwi-context-link', 'فتح طلب المراجعة في Human Gate');
        link.href = approvalHref;
        li.append(link);
      }
      list.append(li);
    }
    gateHost.append(list);
    const link = node('a', 'fwi-context-link', 'فتح البوابة البشرية');
    link.href = '/app/lab/human-gate/';
    gateHost.append(link);
  }

  // ── Ledger chronology ────────────────────────────────────────────────────
  if (!view.ledger.length) {
    ledgerHost.append(node('li', 'fwi-empty-note', 'لا توجد أحداث سجل مرتبطة لعرض تسلسلها.'));
  } else {
    for (const entry of view.ledger.slice(-8)) {
      const source = sourceProduct(entry.event_type);
      const item = node('li', 'aigas-timeline__item');
      item.dataset.tone = source === 'Human Gate' ? 'warning' : source === 'Risk Engine' ? 'muted' : 'success';
      item.append(
        node('time', 'aigas-timeline__time', formatTime(entry.created_at)),
        node('span', 'aigas-timeline__title', describeLedgerEvent(entry.event_type)),
        node('span', 'aigas-timeline__note', `${source} · ${shortHash(entry.hash, 10)}`),
      );
      const eventHref = ledgerEventLink(entry.id);
      if (eventHref) {
        const link = node('a', 'fwi-context-link', 'فتح الحدث في سجل الأدلة');
        link.href = eventHref;
        item.append(link);
      }
      ledgerHost.append(item);
    }
  }
}
