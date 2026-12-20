import type { AnalyticalSelection } from '../../../../scripts/ai-response-renderer';
import type { AnalyticalInspectorView } from './analytics';
import type { ChatResult } from '../types';

export function decisionInspectorView(
  selection: AnalyticalSelection, result: ChatResult | null,
): AnalyticalInspectorView {
  const artifact = selection.kind === 'artifact';
  return {
    kindLabel: artifact ? 'مخرج المحادثة' : 'البديل المحدد',
    title: selection.label ?? 'تفاصيل العرض',
    identifier: null,
    statusLabel: 'للاستكشاف',
    statusTone: 'info',
    factsTitle: artifact ? 'سياق المخرج' : 'معايير البديل',
    facts: selection.details ?? [],
    controls: [],
    evidence: artifact
      ? [...new Set(result?.generative_ui?.evidence_refs ?? [])].map(ref => ({ ref, label: 'مرجع للرد ككل' }))
      : [...new Set(selection.evidenceRefs ?? [])].map(ref => ({ ref, label: 'دليل مرتبط بالبديل' })),
    interpretation: null,
    missing: artifact || selection.evidenceRefs?.length ? [] : ['لا يتوفر دليل مرتبط بهذا البديل.'],
    note: artifact ? 'معاينة من الرد المرتبط في المحادثة.' : 'التحديد للعرض فقط ولا يعتمد البديل.',
  };
}
