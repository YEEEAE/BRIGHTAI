// Test-only deterministic Groq transport for AIGAS-ADVANCED-INTELLIGENCE-E2E-001.
// Intercepts only api.groq.com; every other fetch passes through unchanged. It
// never receives a real credential. Responses cite the retrieved source id
// declared in the server-rendered knowledge block, unless the control file
// requests the fabricated-citation negative mode.
import { appendFileSync, readFileSync } from 'node:fs';

const originalFetch = globalThis.fetch;
const modelId = () => String(process.env.GROQ_MODEL ?? '').trim();
const logPath = () => process.env.FAKE_GROQ_ADVANCED_LOG || '';
const controlPath = () => process.env.FAKE_GROQ_ADVANCED_CONTROL || '';
const log = entry => {
  const path = logPath();
  if (path) appendFileSync(path, JSON.stringify(entry) + '\n');
};
const mode = () => {
  try { return JSON.parse(readFileSync(controlPath(), 'utf8')).mode ?? 'normal'; } catch { return 'normal'; }
};

const metadata = id => ({
  id, object: 'model', active: true, name: 'Synthetic Advanced Intelligence Model',
  context_window: 131072, max_completion_tokens: 16384,
  input_modalities: ['text'], output_modalities: ['text'],
  supported_sampling_parameters: ['temperature', 'top_p', 'stop', 'seed', 'max_tokens'],
  supported_features: ['tools', 'json_mode', 'structured_outputs', 'reasoning'],
  pricing: { prompt: '0.00000033', completion: '0.00000071' },
});

const cited = system => {
  const match = /^\[([A-Z0-9][A-Z0-9.-]{2,80})\]/m.exec(String(system ?? ''));
  return match ? match[1] : null;
};

globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url ?? String(input);
  if (url === 'https://api.groq.com/openai/v1/models') {
    return Response.json({ data: [metadata(modelId())] });
  }
  if (url === 'https://api.groq.com/openai/v1/chat/completions') {
    const body = JSON.parse(init.body);
    const systemMessages = body.messages.filter(message => message.role === 'system').map(message => message.content ?? '');
    const system = systemMessages.find(content => content.includes('<!-- prompt:')) ?? systemMessages.join('\n');
    const userMessage = body.messages.findLast(message => message.role === 'user');
    let user = null;
    try { user = JSON.parse(userMessage?.content ?? ''); } catch { user = null; }
    const operation = user && typeof user === 'object'
      ? (('workflow_state' in user) ? 'kernel/workflow-summary'
        : ('action' in user) ? 'firewall/trial-explanation'
          : ('likelihood' in user) ? 'risk-engine/trial-explanation'
            : ('seeded' in user) ? 'human-gate/trial-advisory'
              : ('category' in user) ? 'ledger/trial-explanation'
                : 'unknown')
      : (/PROMPT-SECURE-CHAT/.test(system) ? 'secure-chat/trial-completion' : 'unknown');
    const currentMode = mode();
    log({ type: 'chat', model: body.model, operation, mode: currentMode, knowledgeInPrompt: /## Retrieved knowledge/.test(system), contextPolicy: /## Context policy/.test(system) });
    const sourceId = cited(system.split('## Retrieved knowledge')[1] ?? '');
    const knowledge = currentMode === 'fabricate'
      ? ['INT-FABRICATED-999']
      : (sourceId ? [sourceId] : []);
    const extra = knowledge.length ? { knowledge_references: knowledge } : {};
    let content;
    if (operation === 'firewall/trial-explanation') {
      content = JSON.stringify({
        explanation: `يفسر هذا الشرح قرار جدار الحماية الحتمي ${user.action ?? 'ALLOW'} ويبين أثره الأمني ضمن السياق الاصطناعي الممرر.`,
        recommendation: 'راجع السياسة المطبقة ووثّق الدليل قبل أي إجراء لاحق.',
        ...extra,
      });
    } else if (operation === 'risk-engine/trial-explanation') {
      content = JSON.stringify({
        explanation: `يفسر هذا التحليل مستوى الخطر الحتمي ${user.inherent_level ?? 'MEDIUM'} دون تغيير الدرجة المحسوبة.`,
        controls: 'ضوابط مانعة وكاشفة مناسبة لمستوى الخطر مع مراجعة بشرية دورية.',
        treatment: 'خيار معالجة عام لتقليل الأثر يتطلب موافقة بشرية قبل التنفيذ.',
        ...extra,
      });
    } else if (operation === 'human-gate/trial-advisory') {
      content = JSON.stringify({
        recommendation: 'توصية استشارية متوازنة: راجع الأدلة والمخاطر المتبقية قبل القرار البشري.',
        considerations: 'اعتبارات تتضمن مستوى الخطر الحتمي وضوابط المعالجة وحالة الطلب الممرة.',
        ...extra,
      });
    } else if (operation === 'ledger/trial-explanation') {
      content = JSON.stringify({
        explanation: `يفسر هذا الشرح فئة حدث التدقيق ${user.category ?? 'other'} وحدود ما يثبته الدليل دون ادعاء سلامة السلسلة.`,
        ...extra,
      });
    } else if (operation === 'kernel/workflow-summary') {
      content = JSON.stringify({
        summary: `المسار ${user.workflow_state} من نوع ${user.workflow_kind ?? 'غير محدد'} يتضمن ${user.step_count ?? 0} خطوات و${user.ledger_event_count ?? 0} أحداث دليل. هذه خلاصة استشارية للمراجعة البشرية ولا تغيّر الحالة أو القرارات.`,
        recommendations: ['راجع طلبات الموافقة المعلقة والأدلة المرتبطة قبل انتقال الحالة التالي.'],
        ...extra,
      });
    } else if (operation === 'secure-chat/trial-completion') {
      content = JSON.stringify({
        reply: 'حوكمة الذكاء الاصطناعي تضمن الشفافية والمساءلة والإشراف البشري وحماية البيانات ضمن مثال اصطناعي. هذه إجابة استشارية محكومة.',
        ...extra,
      });
    } else {
      content = JSON.stringify({ summary: 'خلاصة استشارية اصطناعية.' });
    }
    return Response.json({
      model: body.model,
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 900, completion_tokens: 120, total_tokens: 1020 },
    });
  }
  return originalFetch(input, init);
};
