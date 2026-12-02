import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';
import { complete, completeWithTools, providerMode } from '../secure-chat/adapter.mjs';
import { enrolledTools } from '../secure-chat/models.mjs';
import { manifestFor, referenceTenant, toolFor } from './contracts.mjs';

const agentKey = 'secure-chat-agent';
const toolName = 'policy-check';
const definitions = Object.freeze([Object.freeze({
  name: toolName,
  description: 'Request a read-only Kernel policy check for the current conversation.',
  schema: z.strictObject({ scope: z.enum(['metadata']) }),
})]);

export const secureChatTools = Object.freeze({
  [toolName]: async ({ agentKey: key, message }) => ({
    outcome: key === agentKey && message.resource === 'kernel:policy' &&
      definitions[0].schema.safeParse(message.arguments).success ? 'ALLOW' : 'DENY',
  }),
});

export function createSecureChatAgent({ runtime, request = completeWithTools, textRequest = complete }) {
  return async function run({ identity, tenantId, requestId, model, messages, signal, recheck, gateOutput, onProviderAttempt = () => {} }) {
    signal.throwIfAborted();
    // The agent can attest only the provider/contract envelope it accepted. The
    // Firewall output gate runs later in the service, which issues the separate
    // outputValidated completion evidence.
    const executionReceipt = fields => Object.freeze({
      agent: agentKey, correlationId: String(requestId), mode: providerMode(model), contract: 'VALIDATED', ...fields,
    });
    // A reviewed tool capability must be enrolled explicitly. Standalone text
    // remains on its existing policy and quota path.
    if (!enrolledTools(model).includes(toolName)) {
      if (typeof runtime?.authorizeStandaloneProvider !== 'function') {
        throw new KernelError(503, 'GOVERNANCE_ENTRY_REQUIRED', 'بوابة الحوكمة غير متاحة.');
      }
      await runtime.authorizeStandaloneProvider(identity, tenantId, { correlationId: requestId });
      signal.throwIfAborted();
      onProviderAttempt();
      const result = await textRequest(model, messages, signal);
      signal.throwIfAborted();
      // Text-only runs accept exactly one envelope shape. A missing or malformed
      // reply never becomes an execution receipt.
      if (!result || typeof result !== 'object' || Array.isArray(result) || typeof result.reply !== 'string' ||
          !result.reply.trim() || (result.type !== undefined && result.type !== 'text')) {
        throw new KernelError(502, 'INVALID_PROVIDER_REPLY', 'تعذر قبول صيغة رد النموذج.');
      }
      return { ...result, executionReceipt: executionReceipt({ runId: null, tool: null, toolReference: null }) };
    }

    const definition = toolFor(toolName);
    if (!definition || !manifestFor(agentKey)?.tools.includes(toolName)) {
      throw new KernelError(503, 'CHAT_TOOL_UNAVAILABLE', 'أداة المحادثة غير متاحة.');
    }
    const run = await runtime.start(identity, tenantId, {
      agentKey, objective: 'Secure Chat policy check', synthetic: true,
      correlationId: requestId, idempotencyKey: 'chat:' + requestId,
    });
    if (run.replayed || run.status !== 'RUNNING') {
      throw new KernelError(409, 'REQUEST_ALREADY_SEEN', 'هذا التشغيل مسجل مسبقًا.');
    }
    const step = (kind, suffix, fields = {}) => runtime.step(identity, tenantId, run.run_id, {
      kind, correlationId: requestId, idempotencyKey: 'chat:' + requestId + ':' + suffix, ...fields,
    });
    let paused = false;
    let reviewId;
    try {
      const plan = await step('PLAN', 'plan');
      reviewId = plan.reviewId;
      paused = plan.status === 'PAUSED';
      if (paused) throw new KernelError(409, 'CHAT_APPROVAL_REQUIRED', 'توقف التشغيل للمراجعة البشرية قبل الاتصال بالمزود.');
      if (plan.status !== 'RUNNING' || !await recheck()) {
        throw new KernelError(403, 'CHAT_POLICY_DENIED', 'لم تسمح السياسة بإرسال الطلب.');
      }
      signal.throwIfAborted();
      // No second provider turn: the existing request reservation covers one
      // submission. Tool arguments and results never become conversation memory.
      onProviderAttempt();
      const result = await request(model, messages, signal, definitions, {
        pre: recheck,
        post: async value => await recheck() && (typeof value === 'string' ||
          (Array.isArray(value) && value.length === 1 && value[0].name === toolName)),
      });
      signal.throwIfAborted();
      if (!result || typeof result !== 'object' || Array.isArray(result) || !['text', 'tool_calls'].includes(result.type)) {
        throw new KernelError(502, 'INVALID_PROVIDER_REPLY', 'تعذر قبول صيغة رد النموذج.');
      }
      if (!await recheck()) throw new KernelError(403, 'CHAT_POLICY_DENIED', 'تغيرت صلاحية التشغيل.');
      if (result.type === 'text') {
        await gateOutput(result.reply);
        signal.throwIfAborted();
        const final = await step('RESULT', 'result');
        paused = final.status === 'PAUSED';
        if (final.status !== 'COMPLETED') throw new KernelError(409, 'CHAT_RUN_INCOMPLETE', 'لم يكتمل التشغيل.');
        return { type: 'text', reply: result.reply, usage: result.usage,
          executionReceipt: executionReceipt({ runId: run.run_id, tool: null, toolReference: null }),
          agentRun: { id: run.run_id, status: final.status } };
      }
      const call = result.calls?.[0];
      if (result.type !== 'tool_calls' || result.calls.length !== 1 || call?.name !== toolName ||
          !definitions[0].schema.safeParse(call.arguments).success) {
        throw new KernelError(422, 'INVALID_TOOL_CONTRACT', 'طلب الأداة غير صالح.');
      }
      const checked = await step('TOOL', 'tool', { message: {
        tool: toolName, action: 'evaluate', capability: definition.capability,
        resource: 'kernel:policy', version: Number(definition.version), arguments: { scope: 'metadata' },
      } });
      paused = checked.status === 'PAUSED';
      signal.throwIfAborted();
      if (checked.status !== 'RUNNING' || checked.tool?.status !== 'EXECUTED' ||
          referenceTenant(checked.tool.result_ref) !== tenantId) {
        throw new KernelError(409, 'CHAT_TOOL_INCOMPLETE', 'لم تُعتمد نتيجة الأداة.');
      }
      await gateOutput('اكتمل فحص سياسة Kernel.');
      signal.throwIfAborted();
      const final = await step('RESULT', 'result');
      paused = final.status === 'PAUSED';
      if (final.status !== 'COMPLETED') throw new KernelError(409, 'CHAT_RUN_INCOMPLETE', 'لم يكتمل التشغيل.');
      return { type: 'text', reply: 'اكتمل فحص سياسة Kernel.', usage: result.usage,
        executionReceipt: executionReceipt({ runId: run.run_id, tool: toolName, toolStatus: checked.tool.status,
          toolReference: checked.tool.result_ref }),
        agentRun: { id: run.run_id, status: final.status, tool: toolName, reference: checked.tool.result_ref } };
    } catch (error) {
      if (paused) {
        const review = new KernelError(409, 'CHAT_APPROVAL_REQUIRED', 'توقف التشغيل بانتظار الموافقة البشرية.');
        review.pausedRunId = run.run_id;
        review.reviewId = reviewId;
        throw review;
      }
      await runtime.cancel(identity, tenantId, run.run_id, {
        reason: 'REQUEST_STOPPED', correlationId: requestId, idempotencyKey: 'chat:' + requestId + ':stop',
      }).catch(() => {});
      throw error;
    }
  };
}
