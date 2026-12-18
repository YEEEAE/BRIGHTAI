// Arabic-first labels for Ledger event types. The raw event_type remains
// visible so technical reviewers and evidence exports keep exact identifiers.
export const LEDGER_EVENT_LABELS: Record<string, string> = {
  'trial.started': 'بدء مساحة التجربة',
  'asset.created': 'إنشاء أصل اصطناعي',
  'firewall.checked': 'فحص جدار الحماية',
  'firewall.advisory.completed': 'اكتمال شرح جدار الحماية',
  'firewall.output_checked': 'فحص مخرجات المحادثة',
  'assessment.created': 'إنشاء تقييم مخاطر',
  'assessment.advisory.completed': 'اكتمال توصية المخاطر',
  'approval.requested': 'طلب مراجعة بشرية',
  'approval.decided': 'قرار مراجعة بشرية',
  'approval.advisory.completed': 'اكتمال توصية المراجعة',
  'ledger.advisory.completed': 'اكتمال شرح الدليل',
  'secure_chat.preflight': 'فحص أولي لمحادثة',
  'secure_chat.dispatched': 'إرسال محادثة للنموذج',
  'secure_chat.completion': 'اكتمال رد المحادثة',
  'kernel.workflow.started': 'بدء مسار عمل',
  'kernel.workflow.step': 'انتقال حالة مسار العمل',
  'kernel.workflow.completed': 'اكتمال مسار العمل',
  'kernel.workflow.failed': 'فشل مسار العمل',
  'kernel.workflow_summary.completed': 'اكتمال ملخص مسار العمل',
  'inference.attempted': 'حجز محاولة استدلال',
  'inference.released': 'تحرير محاولة استدلال',
  'scenario.reviewed': 'مراجعة سيناريو اصطناعي',
  'scenario.policy_preflight': 'فحص سياسة سيناريو اصطناعي',
};

export function ledgerEventLabel(eventType: string): string {
  if (LEDGER_EVENT_LABELS[eventType]) return LEDGER_EVENT_LABELS[eventType];
  if (eventType.startsWith('kernel.workflow.')) return 'حدث مسار عمل';
  if (eventType.startsWith('secure_chat.')) return 'حدث محادثة آمنة';
  return 'حدث موثق في سجل الأدلة';
}

export function ledgerEventDisplay(eventType: string): string {
  const label = ledgerEventLabel(eventType);
  return label === eventType ? eventType : `${label} (${eventType})`;
}
