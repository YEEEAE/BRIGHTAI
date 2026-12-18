// Test-only deterministic Groq transport for KERNEL-INTELLIGENCE-E2E-001.
// Intercepts only api.groq.com; every other fetch (including the local auth
// fixture) passes through unchanged. It never receives a real credential.
import { appendFileSync } from 'node:fs';

const originalFetch = globalThis.fetch;
const modelId = () => String(process.env.GROQ_MODEL ?? '').trim();
const logPath = () => process.env.FAKE_GROQ_CALL_LOG || '';
const log = entry => {
  const path = logPath();
  if (path) appendFileSync(path, JSON.stringify(entry) + '\n');
};

const metadata = id => ({
  id,
  object: 'model',
  active: true,
  name: 'Synthetic Kernel Intelligence Model',
  context_window: 131072,
  max_completion_tokens: 16384,
  input_modalities: ['text'],
  output_modalities: ['text'],
  supported_sampling_parameters: ['temperature', 'top_p', 'stop', 'seed', 'max_tokens'],
  supported_features: ['tools', 'json_mode', 'structured_outputs', 'reasoning'],
  pricing: { prompt: '0.00000033', completion: '0.00000071' },
});

globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url ?? String(input);
  if (url === 'https://api.groq.com/openai/v1/models') {
    return Response.json({ data: [metadata(modelId())] });
  }
  if (url === 'https://api.groq.com/openai/v1/chat/completions') {
    const body = JSON.parse(init.body);
    const user = JSON.parse(body.messages.find(message => message.role === 'user').content);
    log({
      type: 'chat', model: body.model,
      workflow_state: user.workflow_state, workflow_kind: user.workflow_kind,
      step_count: user.step_count, ledger_event_count: user.ledger_event_count,
    });
    let content;
    if (user.workflow_state === 'BLOCKED') {
      content = JSON.stringify({
        summary: `المسار محجوب وفق السياق الممرر. المرجع غير المصرح به ${'a'.repeat(64)}.`,
        recommendations: ['راجع سبب الحجب والأدلة المرتبطة قبل أي خطوة تالية.'],
      });
    } else if (user.workflow_kind === 'ledger-investigation') {
      content = JSON.stringify({
        summary: 'المسار قيد التحقيق في سجل الأدلة، وهذه خلاصة استشارية للمراجعة البشرية.',
        recommendations: ['راجع أحداث سجل الأدلة المرتبطة وتحقق من اكتمالها.'],
        decision: 'ALLOW',
      });
    } else if (user.workflow_kind === 'risk-approval') {
      content = JSON.stringify({
        summary: `المسار يتضمن مرجعًا غير مثبت ${'b'.repeat(64)}. هذه خلاصة استشارية للمراجعة البشرية.`,
        recommendations: ['تحقق من مرجع الدليل غير المثبت قبل اعتماد أي قرار.'],
      });
    } else {
      content = JSON.stringify({
        summary: `المسار ${user.workflow_state} من نوع ${user.workflow_kind} يتضمن ${user.step_count} خطوات و${user.ledger_event_count} أحداث دليل مسجلة. هذه خلاصة استشارية للمراجعة البشرية ولا تغيّر القرارات أو الحالة.`,
        recommendations: ['راجع طلبات الموافقة المعلقة والأدلة المرتبطة قبل انتقال الحالة التالي.'],
      });
    }
    return Response.json({
      model: body.model,
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 120, completion_tokens: 40, total_tokens: 160 },
    });
  }
  return originalFetch(input, init);
};
