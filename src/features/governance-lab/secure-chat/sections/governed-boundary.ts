// Secure Chat can explain recommendations, but its capability map grants no
// operational actions. This panel does not infer a permission from the role,
// create a request, or treat the response's evidence as evidence of execution.
import { fact, node } from '../dom';
import type { ChatResult } from '../types';

export function renderGovernanceBoundary(result: ChatResult, messageId: string): HTMLElement | null {
  const recommendations = result.intelligence?.ai_output?.recommendations;
  const hasRecommendations = Array.isArray(recommendations) && recommendations.some(item => typeof item === 'string' && item.trim());
  const hasActions = Array.isArray(result.generative_ui?.actions) && result.generative_ui.actions.length > 0;
  if (!hasRecommendations && !hasActions && !result.approval_id) return null;

  const section = node('section', 'sc-governance-boundary');
  section.setAttribute('aria-label', 'حدود الإجراء والمراجعة');
  const header = node('div', 'sc-governance-boundary__head');
  header.append(node('h4', '', 'الإجراء تحت سلطة بشرية'), node('span', 'sc-governance-boundary__status', 'استشارة'));
  section.append(header);
  section.append(node('p', '', 'التوصيات للإرشاد فقط. لا ينشئ اختيارها طلبًا ولا يمنح صلاحية التنفيذ.'));

  if (hasRecommendations) {
    const list = node('ol', 'sc-governance-boundary__recommendations');
    recommendations!.forEach((recommendation, index) => {
      if (typeof recommendation !== 'string' || !recommendation.trim()) return;
      const item = node('li', 'sc-governance-boundary__recommendation');
      const content = node('p', '', recommendation);
      content.dir = 'auto';
      const inspect = node('button', 'sc-governance-boundary__inspect', 'استكشاف حدود التوصية');
      inspect.type = 'button';
      inspect.dataset.action = 'inspect-recommendation';
      inspect.dataset.actionMessage = messageId;
      inspect.dataset.recommendationIndex = String(index);
      item.append(content, inspect);
      list.append(item);
    });
    section.append(list);
  }

  const details = node('details', 'sc-governance-boundary__details');
  details.append(node('summary', '', 'حدود الصلاحية وأثر السجل'));
  const facts = node('dl', 'sc-governance-boundary__facts');
  facts.append(
    fact('التنفيذ من المحادثة', 'لا تتوفر قناة تنفيذ لهذا السياق.'),
    fact('صلاحية المستخدم', 'يحددها الخادم عند استخدام مساحة المنتج المختص.'),
    fact('معاينة أثر السجل', 'لا تتوفر معاينة خادمية أو فئات أحداث متوقعة لهذا الطلب.'),
  );
  if (result.approval_id) facts.append(fact('مرجع طلب المراجعة في هذه الاستجابة', result.approval_id, { mono: true, dir: 'ltr' }));
  if (result.approval_status) facts.append(fact('حالة المراجعة الواردة من الخادم', result.approval_status, { mono: true, dir: 'ltr' }));
  if (result.intelligence?.evidence?.ledger_reference) {
    facts.append(fact('مرجع دليل الاستجابة', result.intelligence.evidence.ledger_reference, { mono: true, dir: 'ltr' }));
  }
  details.append(facts, node('p', '', 'دليل الاستجابة لا يثبت تنفيذ توصية. تأكيد إرسال طلب مستقبلي لا يساوي اعتمادًا بشريًا.'));
  if (result.approval_id) {
    const link = node('a', 'sc-governance-boundary__link', 'فتح مساحة المراجعة البشرية');
    link.href = '#human-gate';
    details.append(link);
  }
  section.append(details);
  return section;
}
