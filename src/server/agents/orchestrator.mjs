// P03 — bounded multi-agent orchestration. Every agent in a plan is an
// independent entitlement decision and carries its own tenant-bound handoff.
// No prompt, credential or context from one run is passed to the next.

import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { manifestFor, LIMITS, handoffAllowed, buildHandoff, isUuid } from './contracts.mjs';
import { kernelAuthorize } from './runtime.mjs';

const keyPattern = /^[A-Za-z0-9_.:-]{1,128}$/;
const planSchema = z.strictObject({
  plan: z.array(z.strictObject({
    agentKey: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
    objective: z.string().min(3).max(500).refine(value => Boolean(value.trim())),
    messages: z.array(z.record(z.string(), z.json())).max(LIMITS.maxToolsPerStep).optional(),
  })).min(1).max(LIMITS.maxAgentsPerPlan),
  correlationId: z.uuidv4(),
  idempotencyKey: z.string().regex(keyPattern),
  deadlineMs: z.number().int().min(LIMITS.minDeadlineMs).max(LIMITS.maxDeadlineMs).optional(),
  // chain: each agent receives the previous tenant-bound handoff and the plan
  // stops on the first non-completed run. independent: every agent is an
  // isolated run with no cross-agent context; one failure does not cancel the
  // others, which is the supported "optional integration" mode.
  mode: z.enum(['chain','independent']).optional(),
});

export function createOrchestrator({ runtime, authorize = kernelAuthorize, randomId = () => randomUUID(), now = () => new Date() } = {}) {
  return {
    schemas: Object.freeze({ plan: planSchema }),
    async execute(identity, tenantId, body) {
      const parsed = planSchema.safeParse(body);
      if (!parsed.success) throw new KernelError(400, 'INVALID_BODY', 'حقول خطة الوكلاء أو قيمها غير صالحة.');
      const input = parsed.data;
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      const agents = input.plan.map(item => manifestFor(item.agentKey));
      if (agents.some(item => !item)) throw new KernelError(404, 'AGENT_UNKNOWN', 'أحد الوكلاء غير معروف.');
      if (new Set(input.plan.map(item => item.agentKey)).size !== input.plan.length) {
        throw new KernelError(400, 'DUPLICATE_AGENT', 'لا يمكن تكرار الوكيل في خطة واحدة.');
      }
      const independent = input.mode === 'independent';
      const startedAt = now().getTime();
      const executed = [];
      let previous = null;
      for (const [index, item] of input.plan.entries()) {
        const manifest = agents[index];
        // Entitlement is re-checked per agent, in the same transaction shape as
        // a standalone run. One product's grant never implies another's.
        try {
          await runtime.store.transact(tx => authorize(tx, identity, tenantId, manifest.product, 'agent.orchestrate'));
        } catch (error) {
          executed.push({ run_id: null, agent_key: item.agentKey, product: manifest.product,
            status: 'DENIED', reason: error?.code ?? 'ACCESS_DENIED',
            correlation_id: input.correlationId, handoff: null });
          if (!independent) break;
          continue;
        }
        // Correlation identifies the plan, not one hop. Reusing it keeps a
        // replayed plan byte-identical for start idempotency; the hop lineage
        // is carried by the tenant-bound handoff and parent run/step ids.
        const correlationId = input.correlationId;
        let run = null;
        try {
          let handoff = independent ? null : previous?.handoff ?? null;
          if (handoff && !handoffAllowed(handoff, tenantId, { requiredAgentKey: item.agentKey })) {
            handoff = buildHandoff({ runId: previous.run_id, parentRunId: previous.parent_run_id ?? null,
              parentStepId: previous.step_id ?? null, tenantId, agentKey: item.agentKey, correlationId,
              previousCorrelationId: previous.correlation_id ?? null, createdAt: now().toISOString() });
          }
          run = await runtime.start(identity, tenantId, {
            agentKey: item.agentKey, objective: item.objective, synthetic: true, correlationId,
            idempotencyKey: input.idempotencyKey + ':' + index,
            parentRunId: independent ? null : previous?.run_id ?? null,
            parentStepId: independent ? null : previous?.step_id ?? null,
            deadlineMs: input.deadlineMs, handoff,
          });
          let current = run;
          for (const [toolIndex, message] of (item.messages ?? []).entries()) {
            const result = await runtime.step(identity, tenantId, run.run_id, {
              kind: 'TOOL', message, correlationId, idempotencyKey: input.idempotencyKey + ':' + index + ':tool:' + toolIndex,
            });
            current = { ...run, ...result };
            if (result.status !== 'RUNNING') break;
          }
          if (current.status === 'RUNNING') {
            const result = await runtime.step(identity, tenantId, run.run_id, {
              kind: 'RESULT', note: 'orchestration step complete', correlationId,
              idempotencyKey: input.idempotencyKey + ':' + index + ':result',
            });
            current = { ...run, ...result };
          }
          executed.push({ run_id: run.run_id, agent_key: item.agentKey, product: manifest.product,
            status: current.status ?? run.status, reason: current.reason ?? current.tool?.reason,
            handoff: current.handoff ?? run.handoff, correlation_id: correlationId });
          if (!independent && current.status !== 'COMPLETED') break;
          previous = { ...current, parent_run_id: run.parent_run_id ?? null };
        } catch (error) {
          // A failed intermediate step is reported, not thrown: the plan keeps
          // the completed hops and their durable evidence. In chain mode the
          // plan stops; in independent mode the remaining agents still run.
          executed.push({ run_id: run?.run_id ?? null, agent_key: item.agentKey, product: manifest.product,
            status: 'FAILED', reason: typeof error?.code === 'string' ? error.code : 'ORCHESTRATION_STEP_FAILED',
            correlation_id: correlationId, handoff: run?.handoff ?? null });
          if (!independent) break;
          previous = null;
        }
      }
      const completed = executed.length === input.plan.length && executed.every(item => item.status === 'COMPLETED');
      return Object.freeze({ status: completed ? 'COMPLETED' : 'PARTIAL', mode: independent ? 'independent' : 'chain',
        correlation_id: input.correlationId, elapsed_ms: Math.max(0, now().getTime() - startedAt), runs: executed });
    },
  };
}
