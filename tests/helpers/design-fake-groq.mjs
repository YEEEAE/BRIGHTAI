// R12.8.2-G test-only deterministic Groq transport.
//
// Intercepts only api.groq.com (never receives a real credential). For
// capability operations it generates a schema-valid synthetic JSON value from
// the capability's server-owned Zod output schema — this only proves the UI and
// contracts can render a COMPLETED advisory response locally; it is NOT
// evidence of live-model quality. Legacy advisory operations keep the same
// deterministic Arabic fixtures used by the F.1 harness.
import { appendFileSync } from 'node:fs';
import { z } from 'zod';
import { CAPABILITY_OPERATIONS } from '../../src/server/ai/capability-catalog.mjs';

const originalFetch = globalThis.fetch;
const logPath = () => process.env.FAKE_GROQ_ADVANCED_LOG || '';
const log = entry => {
  const path = logPath();
  if (path) appendFileSync(path, JSON.stringify(entry) + '\n');
};
const metadata = id => ({
  id, object: 'model', active: true, name: 'Synthetic Design Excellence Model',
  context_window: 131072, max_completion_tokens: 16384,
  input_modalities: ['text'], output_modalities: ['text'],
  supported_sampling_parameters: ['temperature', 'top_p', 'stop', 'seed', 'max_tokens'],
  supported_features: ['tools', 'json_mode', 'structured_outputs', 'reasoning'],
  pricing: { prompt: '0.00000033', completion: '0.00000071' },
});

const PROMPT_TO_OPERATION = new Map(CAPABILITY_OPERATIONS.map(op => [
  `PROMPT-${op.product.toUpperCase()}-${op.operation.toUpperCase()}-V1`,
  op,
]));

function sampleFromSchema(schema) {
  if (!schema || typeof schema !== 'object') return 'قيمة اصطناعية';
  if (Array.isArray(schema.anyOf)) {
    const branch = schema.anyOf.find(item => item && item.type !== 'null') ?? schema.anyOf[0];
    return sampleFromSchema(branch);
  }
  const type = Array.isArray(schema.type) ? schema.type.find(item => item !== 'null') : schema.type;
  if (Array.isArray(schema.enum)) return schema.enum[0];
  if (schema.const !== undefined) return schema.const;
  switch (type) {
    case 'object': {
      const out = {};
      for (const [prop, sub] of Object.entries(schema.properties ?? {})) {
        if ((schema.required ?? []).includes(prop)) out[prop] = sampleFromSchema(sub);
      }
      return out;
    }
    case 'array': {
      const min = Number.isInteger(schema.minItems) ? schema.minItems : 0;
      const max = Number.isInteger(schema.maxItems) ? schema.maxItems : Math.max(min, 1);
      const count = Math.min(Math.max(min, min === 0 ? 0 : 1), max);
      if (count === 0) return [];
      const item = sampleFromSchema(schema.items);
      return Array.from({ length: count }, () => item);
    }
    case 'string': {
      if (typeof schema.pattern === 'string') {
        if (/a-z0-9/.test(schema.pattern)) return 'policy-draft-1';
        if (/A-Z0-9/.test(schema.pattern)) return 'SYNTHETIC-REF-1';
      }
      const min = Number.isInteger(schema.minLength) ? schema.minLength : 2;
      const max = Number.isInteger(schema.maxLength) ? schema.maxLength : 400;
      let value = 'قيمة اصطناعية معتمدة للمعاينة';
      while (value.length < min) value += ' س';
      return value.slice(0, Math.max(max, 1));
    }
    case 'integer':
    case 'number': {
      let value = 1;
      if (typeof schema.minimum === 'number') value = Math.max(value, schema.minimum);
      if (typeof schema.maximum === 'number') value = Math.min(value, schema.maximum);
      return type === 'integer' ? Math.trunc(value) : value;
    }
    case 'boolean':
      return false;
    default:
      return null;
  }
}

function capabilityContent(op) {
  try {
    const jsonSchema = z.toJSONSchema(op.output);
    return JSON.stringify(sampleFromSchema(jsonSchema));
  } catch (error) {
    return JSON.stringify({ summary: 'خلاصة اصطناعية للمعاينة.' });
  }
}

function legacyContent(operation, user, system) {
  const match = /^\[([A-Z0-9][A-Z0-9.-]{2,80})\]/m.exec(String(system ?? ''));
  const sourceId = match ? match[1] : null;
  const knowledge = sourceId ? { knowledge_references: [sourceId] } : {};
  if (operation === 'firewall/trial-explanation') {
    return JSON.stringify({
      explanation: `يفسر هذا الشرح قرار جدار الحماية الحتمي ${user.action ?? 'ALLOW'} ويبين أثره الأمني ضمن السياق الاصطناعي الممرر.`,
      recommendation: 'راجع السياسة المطبقة ووثّق الدليل قبل أي إجراء لاحق.', ...knowledge,
    });
  }
  if (operation === 'risk-engine/trial-explanation') {
    return JSON.stringify({
      explanation: `يفسر هذا التحليل مستوى الخطر الحتمي ${user.inherent_level ?? 'MEDIUM'} دون تغيير الدرجة المحسوبة.`,
      controls: 'ضوابط مانعة وكاشفة مناسبة لمستوى الخطر مع مراجعة بشرية دورية.',
      treatment: 'خيار معالجة عام لتقليل الأثر يتطلب موافقة بشرية قبل التنفيذ.', ...knowledge,
    });
  }
  if (operation === 'human-gate/trial-advisory') {
    return JSON.stringify({
      recommendation: 'توصية استشارية متوازنة: راجع الأدلة والمخاطر المتبقية قبل القرار البشري.',
      considerations: 'اعتبارات تتضمن مستوى الخطر الحتمي وضوابط المعالجة وحالة الطلب الممرة.', ...knowledge,
    });
  }
  if (operation === 'ledger/trial-explanation') {
    return JSON.stringify({
      explanation: `يفسر هذا الشرح فئة حدث التدقيق ${user.category ?? 'other'} وحدود ما يثبته الدليل دون ادعاء سلامة السلسلة.`, ...knowledge,
    });
  }
  if (operation === 'kernel/workflow-summary') {
    return JSON.stringify({
      summary: `المسار ${user.workflow_state} من نوع ${user.workflow_kind ?? 'غير محدد'} يتضمن ${user.step_count ?? 0} خطوات و${user.ledger_event_count ?? 0} أحداث دليل. هذه خلاصة استشارية للمراجعة البشرية ولا تغيّر الحالة أو القرارات.`,
      recommendations: ['راجع طلبات الموافقة المعلقة والأدلة المرتبطة قبل انتقال الحالة التالي.'], ...knowledge,
    });
  }
  if (operation === 'secure-chat/trial-completion') {
    return JSON.stringify({
      reply: 'حوكمة الذكاء الاصطناعي تضمن الشفافية والمساءلة والإشراف البشري وحماية البيانات ضمن مثال اصطناعي. هذه إجابة استشارية محكومة.', ...knowledge,
    });
  }
  return JSON.stringify({ summary: 'خلاصة استشارية اصطناعية.' });
}

globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url ?? String(input);
  if (url === 'https://api.groq.com/openai/v1/models') {
    return Response.json({ data: [metadata(String(process.env.GROQ_MODEL ?? '').trim())] });
  }
  if (url === 'https://api.groq.com/openai/v1/chat/completions') {
    const body = JSON.parse(init.body);
    const systemMessages = body.messages.filter(message => message.role === 'system').map(message => message.content ?? '');
    const system = systemMessages.join('\n');
    const userMessage = body.messages.findLast(message => message.role === 'user');
    let user = null;
    try { user = JSON.parse(userMessage?.content ?? ''); } catch { user = null; }
    const promptMatch = /<!-- prompt:([A-Z0-9-]+)@/.exec(system);
    const promptId = promptMatch?.[1] ?? '';
    const capabilityOp = PROMPT_TO_OPERATION.get(promptId);
    let operation;
    let content;
    if (capabilityOp) {
      operation = `capability:${capabilityOp.product}/${capabilityOp.operation}`;
      content = capabilityContent(capabilityOp);
    } else {
      operation = user && typeof user === 'object'
        ? (('workflow_state' in user) ? 'kernel/workflow-summary'
          : ('action' in user) ? 'firewall/trial-explanation'
            : ('likelihood' in user) ? 'risk-engine/trial-explanation'
              : ('seeded' in user) ? 'human-gate/trial-advisory'
                : ('category' in user) ? 'ledger/trial-explanation'
                  : (/PROMPT-SECURE-CHAT/.test(system) ? 'secure-chat/trial-completion' : 'unknown'))
        : (/PROMPT-SECURE-CHAT/.test(system) ? 'secure-chat/trial-completion' : 'unknown');
      content = legacyContent(operation, user ?? {}, system);
    }
    log({ type: 'chat', model: body.model, operation, promptId, mode: 'schema-sample' });
    return Response.json({
      model: body.model,
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 900, completion_tokens: 120, total_tokens: 1020 },
    });
  }
  return originalFetch(input, init);
};
