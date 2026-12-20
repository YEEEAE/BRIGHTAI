// R12.8.2-G-D03 — Region C contextual intelligence inspector.
// Renders verified facts, available capabilities, missing information and
// related resources for the selected event. No AI runs without user action.
import { clear, fact, node, setState } from '../dom';
import {
  assessmentLink, humanGateApprovalLink, kernelWorkflowLink,
} from '../../shared/contextual-navigation';
import { formatTime, scenarioLabel, shortHash, type InvestigationEvent } from '../model';

export type InspectorView = {
  event: InvestigationEvent | null;
  writable: boolean;
  busy: string | null;
  capabilitiesLoaded: boolean;
  relatedCount: number;
  riskLevel?: string | null;
  riskScore?: number | null;
  approvalStatus?: string | null;
  workflowState?: string | null;
  assessmentId?: string | null;
  approvalId?: string | null;
};

export function renderInspector(root: HTMLElement, view: InspectorView): void {
  const aside = root.querySelector<HTMLElement>('[data-fwi-inspector]');
  if (!aside) return;
  const eventCode = root.querySelector<HTMLElement>('[data-fwi-inspector-event]');
  const factsHost = root.querySelector<HTMLElement>('[data-fwi-inspector-facts]');
  const gapsHost = root.querySelector<HTMLElement>('[data-fwi-inspector-gaps]');
  const resourcesHost = root.querySelector<HTMLElement>('[data-fwi-inspector-resources]');
  const state = root.querySelector<HTMLElement>('[data-fwi-inspector-state]');
  const { event } = view;

  if (eventCode) eventCode.textContent = event ? (event.checkId ?? event.id) : '—';

  if (factsHost) {
    clear(factsHost);
    if (!event) {
      factsHost.append(node('p', 'fwi-empty-note', 'لم يُحدَّد حدث. اختر حدثًا من الطابور أو افحص محتوى اصطناعيًا.'));
    } else {
      const label = scenarioLabel(event.scenario);
      factsHost.append(
        fact('القرار الأمني', `${event.action} · ${label ?? 'فحص محتوى'}`, { mono: true }),
        fact('القاعدة', `${event.ruleId}${event.ruleVersion ? ` · v${event.ruleVersion}` : ''}`, { mono: true }),
        fact('الوقت', formatTime(event.at)),
        fact('عدد النتائج', String(event.findings.length)),
        fact('الدليل', event.evidenceHash ? shortHash(event.evidenceHash, 12) : 'غير مسجّل في نافذة القراءة', { mono: Boolean(event.evidenceHash), dir: event.evidenceHash ? 'ltr' : undefined }),
        fact('مسار العمل', event.workflowId ? shortHash(event.workflowId, 10) : 'غير مرتبط', { mono: Boolean(event.workflowId), dir: event.workflowId ? 'ltr' : undefined }),
        fact('أحداث السجل المرتبطة', String(view.relatedCount)),
      );
      if (view.riskLevel) {
        factsHost.append(fact('المخاطر المرتبطة', `${view.riskLevel}${view.riskScore != null ? ` · ${view.riskScore}/9` : ''}`));
      }
      if (view.approvalStatus) factsHost.append(fact('المراجعة البشرية', view.approvalStatus));
    }
  }

  const busy = view.busy !== null;
  const canRunCheckCapability = Boolean(event?.checkId) && view.writable && !busy;
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-fwi-inspector-action]')) {
    const action = button.dataset.fwiInspectorAction ?? '';
    let enabled = false;
    if (action === 'advisory') enabled = canRunCheckCapability;
    else if (action === 'E-FW-01' || action === 'E-FW-03' || action === 'E-FW-04') enabled = canRunCheckCapability;
    else if (action === 'policy-focus') enabled = view.writable && !busy;
    else if (action === 'simulation-focus') enabled = !busy;
    button.disabled = !enabled;
  }

  if (state) {
    if (busy) setState(state, 'loading', 'جارٍ تنفيذ الإجراء عبر البوابة المحكومة…');
    else if (event) setState(state, 'idle', 'الإجراءات تُرسل إلى نفس نقاط النهاية المصرّح بها، ولا يعمل أي إجراء تلقائيًا.');
    else setState(state, 'empty', '');
  }

  if (gapsHost) {
    clear(gapsHost);
    const gaps: string[] = [];
    if (!event) {
      gaps.push('لا يوجد حدث محدد لعرض حقائقه.');
    } else {
      if (!event.checkId) gaps.push('معرّف الفحص غير متاح؛ القدرات المرتبطة بالفحص غير قابلة للتشغيل.');
      if (!event.evidenceHash) gaps.push('بصمة الدليل غير مسجّلة ضمن نافذة القراءة الحالية.');
      if (!event.workflowId) gaps.push('لا يوجد مسار عمل مرتبط بهذا الحدث.');
      if (event.origin === 'ledger') gaps.push('النص الأصلي غير مخزّن في الخادم؛ لا يمكن إعادة الفحص أو المقارنة من الواجهة.');
      if (!event.findings.length) gaps.push('لا توجد نتائج تفصيلية مسجّلة لهذا الحدث.');
      gaps.push('لا يتوفر في عقود هذه المساحة حقل يربط الفحص بمحادثة Secure Chat.');
    }
    if (!view.capabilitiesLoaded) gaps.push('لم تُقرأ قائمة القدرات من الخادم بعد.');
    if (view.writable === false) gaps.push('المساحة للقراءة فقط في حالتها الحالية؛ القدرات الاستشارية تتطلب صلاحية كتابة.');
    if (!gaps.length) gaps.push('لا توجد فجوات معروفة ضمن البيانات المحمّلة.');
    for (const gap of gaps) gapsHost.append(node('li', '', gap));
  }

  if (resourcesHost) {
    clear(resourcesHost);
    if (!event) {
      resourcesHost.append(node('p', 'fwi-empty-note', 'لا توجد موارد مرتبطة لعرضها.'));
    } else {
      const links: HTMLAnchorElement[] = [];
      const addLink = (label: string, href: string, data?: Record<string, string>) => {
        const link = node('a', 'fwi-resource-link', label);
        link.href = href;
        if (data) for (const [key, value] of Object.entries(data)) link.dataset[key] = value;
        links.push(link);
      };
      if (event.evidenceHash) addLink('الدليل في سجل الأدلة', '#ledger', { fwiEvidence: event.evidenceHash });
      if (event.workflowId) {
        addLink(`مسار العمل ${shortHash(event.workflowId, 8)}`, kernelWorkflowLink(event.workflowId) ?? '/app/lab/kernel/');
      }
      if (view.riskLevel || view.assessmentId) {
        const href = view.assessmentId ? assessmentLink(view.assessmentId) : null;
        addLink(href ? 'عرض التقييم المرتبط' : 'فتح مساحة محرك المخاطر', href ?? '/app/lab/risk-engine/');
      }
      if (view.approvalStatus || view.approvalId) {
        const href = view.approvalId ? humanGateApprovalLink(view.approvalId) : null;
        addLink(href ? `فتح طلب المراجعة · ${view.approvalStatus ?? ''}`.trim() : 'فتح البوابة البشرية', href ?? '/app/lab/human-gate/');
      }
      if (!links.length) resourcesHost.append(node('p', 'fwi-empty-note', 'لا توجد موارد مرتبطة إضافية لهذا الحدث.'));
      else for (const link of links) resourcesHost.append(link);
    }
  }
}
