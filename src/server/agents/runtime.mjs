import { createChatReview } from '../secure-chat/review.mjs';
// P03 — bounded run/step/tool lifecycle. Identity and tenant always arrive from
// the verified Kernel session through the caller; this module never reads them
// from a body, never stores content, and never manufactures success.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';
import { setTenantScope } from '../kernel/db.mjs';
import { requireProductAccess } from '../kernel/access.mjs';
import { evaluateKernelPolicy } from '../kernel/policies.mjs';
import { audit } from '../kernel/service.mjs';
import { recordKernelAuditEvidence } from '../ledger/writer.mjs';
import { createAgentStore } from './repository.mjs';
import { createToolExecutor } from './tool-executor.mjs';
import { createOutboxDispatcher } from './outbox.mjs';
import { createMemoryService, MEMORY_ROLES, MEMORY_SCOPES, MEMORY_SOURCES, MEMORY_LIMITS } from './memory.mjs';
import {
  LIMITS, RUN_STATUSES, STEP_KINDS, buildHandoff, handoffAllowed, manifestFor,
  agentVersion, policyVersion, shortReference, reference, outboxEvent, isUuid, canTransition,
  RUN_TRANSITIONS, OUTBOX_LIMITS, toolRetrySafe,
} from './contracts.mjs';

const keyPattern = /^[A-Za-z0-9_.:-]{1,128}$/;
const reasonPattern = /^[A-Z][A-Z0-9_]{1,79}$/;
const startSchema = z.strictObject({
  agentKey: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
  objective: z.string().min(3).max(500).refine(value => Boolean(value.trim())),
  synthetic: z.literal(true),
  correlationId: z.uuidv4(),
  idempotencyKey: z.string().regex(keyPattern),
  parentRunId: z.uuid().nullish(),
  parentStepId: z.uuid().nullish(),
  deadlineMs: z.number().int().min(LIMITS.minDeadlineMs).max(LIMITS.maxDeadlineMs).optional(),
  handoff: z.record(z.string(), z.json()).nullish(),
});
const stepSchema = z.strictObject({
  kind: z.enum(STEP_KINDS),
  message: z.record(z.string(), z.json()).nullish(),
  note: z.string().min(3).max(200).nullish(),
  correlationId: z.uuidv4(),
  idempotencyKey: z.string().regex(keyPattern),
});
const approveSchema = z.strictObject({
  approvalRef: z.uuid(), correlationId: z.uuidv4(), idempotencyKey: z.string().regex(keyPattern),
});
const cancelSchema = z.strictObject({
  reason: z.string().regex(reasonPattern), correlationId: z.uuidv4(), idempotencyKey: z.string().regex(keyPattern),
});
const providerBeginSchema = z.strictObject({
  attemptId: z.uuidv4(), correlationId: z.uuidv4(), provider: z.literal('groq'),
  model: z.string().regex(/^[A-Za-z0-9_.:/-]{1,100}$/), ttlMs: z.number().int().min(1000).max(3600000).optional(),
});
const providerSettleSchema = z.strictObject({
  attemptId: z.uuidv4(), correlationId: z.uuidv4(), phase: z.enum(['completed','failed','uncertain']),
  usage: z.object({
    prompt_tokens: z.number().int().min(0).max(999999999),
    completion_tokens: z.number().int().min(0).max(999999999),
    total_tokens: z.number().int().min(0).max(999999999),
  }).strict().optional(),
});
const usageValid = usage => !usage || (usage.total_tokens === usage.prompt_tokens + usage.completion_tokens);
const memoryKeyPattern = /^[A-Za-z0-9_.:-]{1,128}$/;
const memoryTarget = {
  agentKey: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
  scope: z.enum(MEMORY_SCOPES),
  memoryKey: z.string().regex(memoryKeyPattern),
  runId: z.uuid().nullish(),
  sessionId: z.uuid().nullish(),
};
const memoryWriteSchema = z.strictObject({
  ...memoryTarget,
  value: z.string().min(1).max(MEMORY_LIMITS.maxValueChars),
  source: z.enum(MEMORY_SOURCES),
  consent: z.boolean(),
  ttlMs: z.number().int().min(MEMORY_LIMITS.minTtlMs).max(MEMORY_LIMITS.maxTtlMs).optional(),
  aclRoles: z.array(z.enum(MEMORY_ROLES)).min(1).max(3).optional(),
  embedding: z.boolean().optional(),
  correlationId: z.uuidv4(),
});
const memoryReadSchema = z.strictObject({ ...memoryTarget });
const memorySearchSchema = z.strictObject({
  agentKey: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
  scope: z.enum(MEMORY_SCOPES).nullish(),
  runId: z.uuid().nullish(),
  sessionId: z.uuid().nullish(),
  query: z.string().max(200).optional(),
  limit: z.number().int().min(1).max(MEMORY_LIMITS.maxSearchResults).optional(),
});
const memoryDeleteSchema = z.strictObject({
  ...memoryTarget, reason: z.string().min(1).max(200).optional(), correlationId: z.uuidv4(),
});
const memoryExpireSchema = z.strictObject({
  agentKey: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/), correlationId: z.uuidv4(),
});
const memoryExportSchema = z.strictObject({
  agentKey: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/), scope: z.enum(MEMORY_SCOPES).nullish(),
  runId: z.uuid().nullish(), sessionId: z.uuid().nullish(), correlationId: z.uuidv4(),
});

const parse = (schema, body) => {
  const result = schema.safeParse(body);
  if (!result.success) throw new KernelError(400, 'INVALID_BODY', 'حقول الطلب أو قيمها غير صالحة.');
  return result.data;
};
const summarize = (kind, detail) => [kind, detail].filter(Boolean).join(': ').slice(0, LIMITS.maxSummaryChars);
const publicRun = (run, { replayed = false } = {}) => Object.freeze({
  run_id: run.id, tenant_id: run.tenant_id, status: run.status, agent_key: run.agent_key,
  agent_version: run.agent_version ?? agentVersion(run.agent_key),
  policy_version: run.policy_version, correlation_id: run.correlation_id ?? null,
  handoff: run.handoff ?? null, expires_at: run.expires_at ?? null, created_at: run.created_at ?? null,
  replayed,
});

// Timestamps arrive as Date (postgres driver) or ISO strings (memory store).
// Both are normalised so a client never has to guess the serialisation.
const isoOrNull = value => {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};
const measured = (start, settled) => {
  const from = isoOrNull(start), to = isoOrNull(settled);
  if (!from || !to) return null;
  return Math.max(0, Date.parse(to) - Date.parse(from));
};

export const kernelAuthorize = (tx, identity, tenantId, product, operation) => requireProductAccess(tx.db, identity, tenantId, product, operation);
export const kernelPolicy = (tx, identity, tenantId, context) => evaluateKernelPolicy(tx.db, identity, tenantId, context);
export async function kernelEvidence(tx, identity, tenantId, { action, correlationId, policyVersion, idempotencyKey, runId, causationId, agentVersion: version, providerUsage }) {
  const auditId = await audit(tx.db, identity, tenantId, action, { correlationId, policyVersion, idempotencyKey });
  const ledger = await recordKernelAuditEvidence(tx.db, identity, tenantId, { auditId, correlationId, policyVersion, action: 'kernel.' + action, runId, causationId, agentVersion: version, providerUsage });
  return { auditId, recorded: ledger.recorded === true, dependencyStatus: ledger.dependencyStatus ?? null };
}
export async function kernelApproval(tx, identity, tenantId, { approvalRef, fingerprint: expected }) {
  // A digest prefix and an APPROVE row do not prove a current, one-use grant.
  // Resume remains closed until the checkpoint has a transactional HG binding.
  return { approved: false, reason: 'APPROVAL_BINDING_NOT_CONFIGURED' };
}

export function createAgentRuntime({
  store = createAgentStore(),
  tools = Object.create(null),
  authorize = kernelAuthorize,
  evaluatePolicy = kernelPolicy,
  appendEvidence = kernelEvidence,
  verifyApproval = kernelApproval,
  dispatch = null,
  now = () => new Date(),
  randomId = () => randomUUID(),
  memoryEmbedding = null,
  quotaCheck = null,
  outboxWorkerId = null,
  outboxLeaseMs = OUTBOX_LIMITS.leaseMs,
} = {}) {
  const executor = createToolExecutor({ tools, evaluatePolicy, now });
  const memoryService = createMemoryService({ authorize, now, embedding: memoryEmbedding });
  const controllers = new Map();
  const abort = runId => controllers.get(runId)?.abort();
  const outbox = createOutboxDispatcher({ store, dispatch, leaseMs: outboxLeaseMs,
    ...(outboxWorkerId ? { workerId: outboxWorkerId } : {}) });

  // Quota is a separate authority from entitlement and policy. When a checker is
  // configured it must return an explicit allow, and a missing/failed answer
  // blocks the operation instead of being treated as unlimited.
  const requireQuota = async (tx, identity, tenantId, { agentKey, operation }) => {
    if (typeof quotaCheck !== 'function') return Object.freeze({ checked: false });
    let decision;
    try {
      decision = await quotaCheck(tx, identity, tenantId, { agentKey, product: manifestFor(agentKey)?.product, operation });
    } catch {
      throw new KernelError(503, 'AGENT_QUOTA_UNAVAILABLE', 'تعذر التحقق من الحصة؛ لم تُنفذ العملية.');
    }
    if (!decision || decision.allowed !== true) {
      throw new KernelError(429, 'AGENT_QUOTA_EXCEEDED', 'الحصة المتاحة لا تسمح بهذه العملية؛ لم تُنفذ.');
    }
    return Object.freeze({ checked: true, decision });
  };

  const replayToolResult = (row, run) => Object.freeze({
    tool: row.tool_name, status: row.status,
    outcome: row.status === 'EXECUTED' ? 'ALLOW' : row.status === 'DENIED' ? 'DENY' : 'UNAVAILABLE',
    summary: 'أُعيد استخدام نتيجة الاستدعاء المسجّل دون إعادة تنفيذ.', result_ref: row.result_ref ?? null,
    policy_version: run.policy_version, reason: 'TOOL_REPLAYED',
  });
  const uncertainToolResult = (toolName, run) => Object.freeze({
    tool: toolName, status: 'FAILED', outcome: 'UNAVAILABLE',
    summary: 'حالة الاستدعاء غير مؤكدة بعد إعادة التشغيل؛ لم تُعد الأداة.', result_ref: null,
    policy_version: run.policy_version, reason: 'TOOL_EXECUTION_UNCERTAIN',
  });
  const deadlineToolResult = (toolName, run) => Object.freeze({
    tool: toolName, status: 'FAILED', outcome: 'UNAVAILABLE',
    summary: 'انتهت مهلة التشغيل؛ لم تُنفذ الأداة.', result_ref: null,
    policy_version: run.policy_version, reason: 'AGENT_DEADLINE_REACHED',
  });
  const cancelledToolResult = (toolName, run) => Object.freeze({
    tool: toolName, status: 'CANCELLED', outcome: 'UNAVAILABLE',
    summary: 'أُلغي التشغيل قبل اعتماد نتيجة الأداة.', result_ref: null,
    policy_version: run.policy_version, reason: 'RUN_CANCELLED',
  });

  const activeRun = async (tx, tenantId, runId, required) => {
    const run = tx.getRunAny ? await tx.getRunAny(tenantId, runId) : await tx.getRun(tenantId, runId);
    if (!run || !required.includes(run.status)) throw new KernelError(409, 'RUN_CANCELLED', 'أُلغي التشغيل أو تغيّرت حالته؛ لم تُنفذ الأداة.');
    if (new Date(run.expires_at).getTime() <= now().getTime()) throw new KernelError(409, 'RUN_CANCELLED', 'انتهت مهلة التشغيل؛ لم تُنفذ الأداة.');
    return run;
  };

  const aggregateFor = eventType => eventType.startsWith('agent.tool.') ? 'TOOL_INVOCATION'
    : eventType === 'agent.policy.denied' || eventType.startsWith('agent.step.') ? 'AGENT_STEP' : 'AGENT_RUN';
  const writeEvidence = async (tx, identity, tenantId, { runId, action, correlationId, idempotencyKey, eventType, causationId = null, providerUsage = null }) => {
    const policy = policyVersion(tx.agentKey);
    const evidence = await appendEvidence(tx, identity, tenantId, { action, correlationId, policyVersion: policy, idempotencyKey, runId, causationId, agentVersion: agentVersion(tx.agentKey), providerUsage });
    if (evidence?.recorded !== true) throw new KernelError(503, 'MANDATORY_EVIDENCE_UNAVAILABLE', 'تعذر تسجيل دليل Ledger؛ لم تكتمل العملية.');
    const event = outboxEvent({ tenantId, aggregateType: aggregateFor(eventType), aggregateId: runId, eventType,
      correlationId, causationId, payloadRef: reference(tenantId, 'run', runId), idempotencyKey: 'outbox:' + idempotencyKey });
    if (!event) throw new KernelError(400, 'INVALID_OUTBOX_EVENT', 'مرجع حدث غير صالح.');
    await tx.appendOutbox(event);
    return evidence;
  };

  // Memory evidence is metadata-only. It never contains the value, digest or
  // owner. Ledger correlation is carried by run/causation references; memory is
  // not dispatched through the run outbox (its aggregate is not a run).
  const memoryEvidence = async (tx, identity, tenantId, input, { action, idempotencyKey, correlationId, runId = null }) => {
    const evidence = await appendEvidence(tx, identity, tenantId, {
      action, correlationId, policyVersion: policyVersion(input.agentKey), idempotencyKey,
      runId, agentVersion: agentVersion(input.agentKey),
    });
    if (evidence?.recorded !== true) throw new KernelError(503, 'MANDATORY_EVIDENCE_UNAVAILABLE', 'تعذر تسجيل دليل Ledger؛ لم تكتمل العملية.');
    return evidence;
  };

  const load = async (tx, identity, tenantId, runId, operation) => {
    if (!isUuid(runId)) throw new KernelError(400, 'INVALID_RUN_ID', 'معرّف التشغيل غير صالح.');
    if (tx.db) await setTenantScope(tx.db, tenantId, identity.userId);
    const run = tx.getRunAny ? await tx.getRunAny(tenantId, runId) : await tx.getRun(tenantId, runId);
    if (!run) throw new KernelError(404, 'RUN_NOT_FOUND', 'التشغيل غير موجود.');
    if (run.tenant_id !== tenantId) throw new KernelError(403, 'TENANT_MISMATCH', 'التشغيل ليس من مؤسستك.');
    await authorize(tx, identity, tenantId, manifestFor(run.agent_key)?.product, operation);
    if (run.agent_key === 'secure-chat-agent' && run.actor_id !== identity.userId) {
      throw new KernelError(404, 'RUN_NOT_FOUND', 'التشغيل غير موجود.');
    }
    if (!RUN_STATUSES.includes(run.status)) throw new KernelError(409, 'AGENT_STATE_INVALID', 'حالة التشغيل غير صالحة.');
    if (new Date(run.expires_at).getTime() <= now().getTime() && !['COMPLETED','FAILED','CANCELLED','EXPIRED'].includes(run.status)) {
      const expired = tx.expireRun ? await tx.expireRun(tenantId, runId) : null;
      run.status = expired?.status ?? 'EXPIRED';
    }
    return run;
  };

  return {
    store, executor,
    schemas: Object.freeze({ start: startSchema, step: stepSchema, approve: approveSchema, cancel: cancelSchema, ...executor.schemas }),
    async start(identity, tenantId, body) {
      const input = parse(startSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      const manifest = manifestFor(input.agentKey);
      if (!manifest) throw new KernelError(404, 'AGENT_UNKNOWN', 'الوكيل غير معروف.');
      const deadlineMs = input.deadlineMs ?? LIMITS.maxDeadlineMs;
      const expiresAt = new Date(now().getTime() + Math.min(deadlineMs, LIMITS.maxDeadlineMs)).toISOString();
      const fingerprintValue = shortReference([input.agentKey, input.objective, input.correlationId, tenantId]);
      const runId = randomId();
      return store.transact(async tx => {
        await authorize(tx, identity, tenantId, manifest.product, 'agent.run.start');
        tx.agentKey = input.agentKey;
        if (input.parentStepId && !input.parentRunId) {
          throw new KernelError(400, 'PARENT_STEP_WITHOUT_RUN', 'خطوة الأصل تتطلب تشغيل أصل صالحًا.');
        }
        // A supplied handoff is lineage input, not decoration. It must belong to
        // the exact parent declared on this request. This blocks forwarding a
        // forged, stale or replayed handoff from another run, agent or tenant.
        if (input.handoff) {
          if (!input.parentRunId || input.handoff.run_id !== input.parentRunId
            || input.handoff.correlation_id !== input.correlationId
            || (input.parentStepId !== null && input.parentStepId !== undefined
              && input.handoff.parent_step_id !== input.parentStepId)
            || !handoffAllowed(input.handoff, tenantId, { requiredAgentKey: input.agentKey })) {
            throw new KernelError(403, 'HANDOFF_REJECTED', 'التسليم غير مطابق للمؤسسة أو الأصل أو الخطة أو النسخة أو مفتاح الإلغاء.');
          }
        }
        // A parent id alone is not lineage. The parent must exist in the same
        // tenant, so a caller cannot attach a run to another workspace's record.
        if (input.parentRunId) {
          const parent = tx.getRunAny ? await tx.getRunAny(tenantId, input.parentRunId) : await tx.getRun(tenantId, input.parentRunId);
          if (!parent || parent.tenant_id !== tenantId) {
            throw new KernelError(403, 'PARENT_RUN_REJECTED', 'التشغيل الأصل غير موجود في مؤسستك.');
          }
        }
        const handoff = buildHandoff({ runId, parentRunId: input.parentRunId ?? null, parentStepId: input.parentStepId ?? null,
          tenantId, agentKey: input.agentKey, correlationId: input.correlationId,
          previousCorrelationId: input.handoff?.correlation_id ?? null, createdAt: now().toISOString() });
        const run = await tx.createRun({ id: runId, tenantId, actorId: identity.userId,
          parentRunId: input.parentRunId ?? null, agentKey: input.agentKey, policyVersion: policyVersion(input.agentKey),
          status: 'QUEUED', idempotencyKey: input.idempotencyKey, requestFingerprint: fingerprintValue,
          expiresAt, correlation_id: input.correlationId, handoff, agent_version: agentVersion(input.agentKey) });
        if (run.request_fingerprint !== fingerprintValue || run.agent_key !== input.agentKey || run.policy_version !== policyVersion(input.agentKey)
          || (run.agent_key === 'secure-chat-agent' && run.actor_id !== identity.userId)) {
          throw new KernelError(409, 'AGENT_IDEMPOTENCY_CONFLICT', 'مفتاح منع التكرار مرتبط بتشغيل مختلف.');
        }
        if (run.status !== 'QUEUED') return publicRun({ ...run, handoff: run.handoff ?? handoff }, { replayed: true });
        // Quota is charged only when a new run is actually created; a replay of
        // the same idempotency key returns the stored run without a new charge.
        await requireQuota(tx, identity, tenantId, { agentKey: input.agentKey, operation: 'agent.run.start' });
        await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.run.started', correlationId: input.correlationId,
          idempotencyKey: 'run:' + input.idempotencyKey, eventType: 'agent.run.started', causationId: input.parentRunId ?? null });
        const active = await tx.updateRun(tenantId, runId, { status: 'RUNNING' }, 'QUEUED');
        return publicRun({ ...active, correlation_id: input.correlationId, handoff });
      });
    },
    async step(identity, tenantId, runId, body) {
      const input = parse(stepSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      const outcome = await store.transact(async tx => {
        const run = await load(tx, identity, tenantId, runId, 'agent.step');
        // A step key that already produced a row is a replay: no policy side
        // effect, no tool call and no second evidence row is created.
        const recordedStep = tx.findStep ? await tx.findStep(tenantId, runId, input.idempotencyKey) : null;
        if (recordedStep) {
          if (recordedStep.kind !== input.kind) throw new KernelError(409, 'AGENT_IDEMPOTENCY_CONFLICT', 'مفتاح الخطوة مرتبط بنوع خطوة مختلف.');
          const recordedTool = input.kind === 'TOOL' && tx.findTool ? await tx.findTool(tenantId, runId, input.idempotencyKey) : null;
          return { status: run.status, step_id: recordedStep.id, step_no: recordedStep.step_no,
            tool: recordedTool ? replayToolResult(recordedTool, run) : null,
            invocation_id: recordedTool?.id ?? null, replayed: true, handoff: run.handoff ?? null };
        }
        if (run.status !== 'RUNNING') throw new KernelError(409, 'AGENT_NOT_RUNNING', 'التشغيل ليس قيد التنفيذ.');
        const manifest = manifestFor(run.agent_key);
        tx.agentKey = run.agent_key;
        const stepNo = (await tx.countSteps(tenantId, runId)) + 1;
        if (stepNo > Math.min(manifest.maxSteps, LIMITS.maxSteps)) {
          await tx.updateRun(tenantId, runId, { status: 'FAILED' }, 'RUNNING');
          return { status: 'FAILED', reason: 'AGENT_STEP_LIMIT', error: { status: 409, code: 'AGENT_STEP_LIMIT', message: 'بلغ التشغيل الحد الأقصى للخطوات؛ لم يُكمل.' } };
        }
        const decision = await evaluatePolicy(tx, identity, tenantId, { productSlug: manifest.product,
          operation: 'agent.step.' + input.kind, resource_type: 'agent-step' });
        if (!decision || decision.decision !== 'ALLOW' || decision.obligations?.some(item => item !== 'WARN')) {
          const needsApproval = decision?.obligations?.includes('REQUEST_APPROVAL') === true;
          const step = await tx.appendStep({ tenantId, runId, stepNo, kind: 'POLICY', status: 'FAILED',
            summary: summarize('policy', needsApproval ? 'approval required' : 'denied'), policyVersion: run.policy_version,
            idempotencyKey: input.idempotencyKey, expiresAt: run.expires_at });
          await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.policy.denied', correlationId: input.correlationId,
            idempotencyKey: 'policy:' + input.idempotencyKey, eventType: 'agent.policy.denied', causationId: step.id });
          if (needsApproval) {
            const checkpoint = await tx.checkpoint({ tenantId, runId, version: stepNo,
              stateRef: reference(tenantId, 'checkpoint', randomId()), approvalFingerprint: shortReference([runId, stepNo, input.correlationId]), expiresAt: run.expires_at });
            await tx.updateRun(tenantId, runId, { status: 'PAUSED' }, 'RUNNING');
            const reviewId = tx.db && run.agent_key === 'secure-chat-agent' && input.kind === 'PLAN'
              ? await createChatReview(tx.db, identity, tenantId, run, checkpoint, input.correlationId) : null;
            return { status: 'PAUSED', reviewId, step_id: step.id, step_no: stepNo, reason: 'APPROVAL_REQUIRED',
              approval_fingerprint: checkpoint.approval_fingerprint, handoff: run.handoff ?? null };
          }
          await tx.updateRun(tenantId, runId, { status: 'FAILED' }, 'RUNNING');
          return { status: 'FAILED', reason: 'AGENT_POLICY_DENIED', step_id: step.id, step_no: stepNo,
            error: { status: 403, code: 'AGENT_POLICY_DENIED', message: 'منعت سياسة Kernel الخطوة؛ لم تُنفذ.' } };
        }
        // Quota is re-checked immediately before every side-effect-capable step so
        // a grant that changed since pause cannot be bypassed by continuing.
        await requireQuota(tx, identity, tenantId, { agentKey: run.agent_key, operation: 'agent.step.' + input.kind });
        const controller = new AbortController();
        controllers.set(runId, controller);
        let toolResult = null, toolRow = null, toolId = null;
        try {
          if (input.kind === 'TOOL') {
            const message = input.message;
            if (!message || typeof message !== 'object' || Array.isArray(message)) throw new KernelError(400, 'INVALID_TOOL_MESSAGE', 'رسالة الأداة مطلوبة.');
            toolId = randomId();
            toolRow = await tx.appendTool({ id: toolId, tenantId, runId, stepId: null,
              toolName: message.tool ?? 'unknown', toolVersion: String(message.version ?? 0), argumentsRef: null,
              resultRef: null, status: 'PENDING', idempotencyKey: input.idempotencyKey,
              requestFingerprint: shortReference([runId, message, input.correlationId]), expiresAt: run.expires_at });
            // A row with another id is an earlier invocation of the same key. A
            // settled row is replayed as data; a PENDING row is only re-run when
            // the tool is declared retry-safe, otherwise it stays uncertain.
            const replayedTool = toolRow.id !== toolId;
            await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.tool.started', correlationId: input.correlationId,
              idempotencyKey: 'tool:' + input.idempotencyKey, eventType: 'agent.tool.started', causationId: toolId });
            if (replayedTool && toolRow.status !== 'PENDING') {
              toolResult = replayToolResult(toolRow, run);
            } else if (replayedTool && !toolRetrySafe(message.tool)) {
              toolResult = uncertainToolResult(message.tool, run);
              await tx.updateTool(tenantId, toolRow.id, { status: 'FAILED', resultRef: null }, 'PENDING');
            } else {
              const remaining = new Date(run.expires_at).getTime() - now().getTime();
              if (remaining <= 250) {
                toolResult = deadlineToolResult(message.tool, run);
                await tx.updateTool(tenantId, toolId, { status: 'FAILED', resultRef: null }, 'PENDING');
              } else {
                const isActive = async () => {
                  await activeRun(tx, tenantId, runId, ['RUNNING']);
                  await authorize(tx, identity, tenantId, manifest.product, 'agent.step.' + input.kind);
                };
                toolResult = await executor.execute({ tx, identity, tenantId, agentKey: run.agent_key, toolId,
                  message, signal: controller.signal, isActive, deadlineMs: Math.max(250, Math.min(5000, remaining)) });
                const current = tx.getRunAny ? await tx.getRunAny(tenantId, runId) : await tx.getRun(tenantId, runId);
                if (!current || current.status !== 'RUNNING') {
                  toolResult = cancelledToolResult(message.tool, run);
                  await tx.updateTool(tenantId, toolId, { status: 'CANCELLED', resultRef: null }, 'PENDING');
                } else {
                  await tx.updateTool(tenantId, toolId, { status: toolResult.status, resultRef: toolResult.result_ref }, 'PENDING');
                }
              }
            }
            if (toolResult.outcome === 'NEEDS_APPROVAL') {
              const checkpoint = await tx.checkpoint({ tenantId, runId, version: stepNo,
                stateRef: reference(tenantId, 'checkpoint', randomId()), approvalFingerprint: shortReference([runId, toolId, input.correlationId]), expiresAt: run.expires_at });
              const step = await tx.appendStep({ tenantId, runId, stepNo, kind: 'HUMAN_GATE', status: 'DONE',
                summary: summarize('tool', 'approval required'), policyVersion: run.policy_version,
                idempotencyKey: 'hg:' + input.idempotencyKey, expiresAt: run.expires_at });
              await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.step.paused', correlationId: input.correlationId,
                idempotencyKey: 'step:' + input.idempotencyKey, eventType: 'agent.step.paused', causationId: step.id });
              await tx.updateRun(tenantId, runId, { status: 'PAUSED' }, 'RUNNING');
              return { status: 'PAUSED', step_id: step.id, step_no: stepNo, reason: 'APPROVAL_REQUIRED',
                approval_fingerprint: checkpoint.approval_fingerprint, tool: toolResult, handoff: run.handoff ?? null };
            }
          } else if (input.kind === 'HUMAN_GATE') {
            const checkpoint = await tx.checkpoint({ tenantId, runId, version: stepNo,
              stateRef: reference(tenantId, 'checkpoint', randomId()), approvalFingerprint: shortReference([runId, stepNo, input.correlationId]), expiresAt: run.expires_at });
            const step = await tx.appendStep({ tenantId, runId, stepNo, kind: 'HUMAN_GATE', status: 'DONE',
              summary: summarize('human-gate', 'paused'), policyVersion: run.policy_version,
              idempotencyKey: input.idempotencyKey, expiresAt: run.expires_at });
            await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.step.paused', correlationId: input.correlationId,
              idempotencyKey: 'step:' + input.idempotencyKey, eventType: 'agent.step.paused', causationId: step.id });
            await tx.updateRun(tenantId, runId, { status: 'PAUSED' }, 'RUNNING');
            return { status: 'PAUSED', step_id: step.id, step_no: stepNo, reason: 'APPROVAL_REQUIRED',
              approval_fingerprint: checkpoint.approval_fingerprint, handoff: run.handoff ?? null };
          }
          const failed = toolResult && ['FAILED','CANCELLED','DENIED'].includes(toolResult.status);
          const step = await tx.appendStep({ tenantId, runId, stepNo, kind: input.kind,
            status: failed ? 'FAILED' : 'DONE', summary: summarize(input.kind.toLowerCase(), toolResult ? toolResult.reason
              : run.agent_key === 'secure-chat-agent' ? 'recorded' : input.note ?? 'recorded'),
            inputRef: reference(tenantId, 'run', runId), outputRef: toolResult?.result_ref ?? null,
            policyVersion: run.policy_version, idempotencyKey: input.idempotencyKey, expiresAt: run.expires_at });
          await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.step.' + (failed ? 'failed' : 'completed'),
            correlationId: input.correlationId, idempotencyKey: 'step:' + input.idempotencyKey,
            eventType: failed ? 'agent.step.failed' : 'agent.step.completed', causationId: step.id });
          if (toolResult?.status === 'CANCELLED') await tx.updateRun(tenantId, runId, { status: 'CANCELLED' }, 'RUNNING');
          else if (['FAILED','DENIED'].includes(toolResult?.status)) await tx.updateRun(tenantId, runId, { status: 'FAILED' }, 'RUNNING');
          if (input.kind === 'RESULT' && !failed) await tx.updateRun(tenantId, runId, { status: 'COMPLETED' }, 'RUNNING');
          const handoff = buildHandoff({ runId, parentRunId: run.parent_run_id ?? null, parentStepId: step.id,
            tenantId, agentKey: run.agent_key, correlationId: input.correlationId,
            previousCorrelationId: run.correlation_id ?? null, createdAt: now().toISOString() });
          const finalStatus = ['CANCELLED','FAILED','DENIED'].includes(toolResult?.status) ? toolResult.status
            : input.kind === 'RESULT' ? 'COMPLETED' : 'RUNNING';
          return { status: finalStatus, step_id: step.id, step_no: stepNo,
            tool: toolResult, invocation_id: toolRow?.id ?? null, handoff };
        } finally {
          controllers.delete(runId);
        }
      });
      if (outcome?.error) throw new KernelError(outcome.error.status, outcome.error.code, outcome.error.message);
      return outcome;
    },
    async providerEvidence(identity, tenantId, runId, body) {
      const schema=z.strictObject({ correlationId:z.uuidv4(), attemptId:z.uuidv4(), phase:z.enum(['started','completed','failed']), provider:z.literal('groq'), model:z.string().regex(/^[A-Za-z0-9_.:/-]{1,100}$/), usage:z.object({prompt_tokens:z.number().int().min(0).max(999999999),completion_tokens:z.number().int().min(0).max(999999999),total_tokens:z.number().int().min(0).max(999999999)}).strict().optional() });
      const input=parse(schema,body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401,'UNAUTHORIZED','يلزم سياق مؤسسة موثّق.');
      if ((input.phase==='completed') !== !!input.usage || (input.usage && input.usage.total_tokens!==input.usage.prompt_tokens+input.usage.completion_tokens)) throw new KernelError(400,'INVALID_PROVIDER_USAGE','بيانات استخدام المزوّد غير صالحة.');
      return store.transact(async tx => {
        const run=await load(tx,identity,tenantId,runId,'agent.step');
        if (run.status!=='RUNNING') throw new KernelError(409,'AGENT_NOT_RUNNING','التشغيل ليس قيد التنفيذ.');
        tx.agentKey=run.agent_key;
        const decision=await evaluatePolicy(tx,identity,tenantId,{productSlug:manifestFor(run.agent_key).product,operation:'agent.provider.'+input.phase,resource_type:'agent-provider'});
        if (!decision || decision.decision!=='ALLOW' || decision.obligations?.length) throw new KernelError(403,'AGENT_POLICY_DENIED','سياسة Kernel لا تسمح بعملية المزوّد.');
        const usage={provider_name:input.provider,provider_model:input.model,...(input.usage?{usage_input:input.usage.prompt_tokens,usage_output:input.usage.completion_tokens,usage_total:input.usage.total_tokens}:{})};
        await writeEvidence(tx,identity,tenantId,{runId,action:'kernel.agent.provider.'+input.phase,correlationId:input.correlationId,idempotencyKey:'provider:'+input.attemptId+':'+input.phase,eventType:'agent.provider.'+input.phase,causationId:input.attemptId,providerUsage:usage});
        if (input.phase === 'completed' && tx.addRunUsage && input.usage) {
          await tx.addRunUsage(tenantId, runId, { input: input.usage.prompt_tokens, output: input.usage.completion_tokens, total: input.usage.total_tokens });
        }
        return {recorded:true};
      });
    },
    // Durable provider attempt. The caller must call this before any paid call
    // and must honour `should_call`. A replayed STARTED attempt means an earlier
    // process may have reached the provider: it is uncertain, not re-callable.
    async beginProviderAttempt(identity, tenantId, runId, body) {
      const input = parse(providerBeginSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        const run = await load(tx, identity, tenantId, runId, 'agent.step');
        if (run.status !== 'RUNNING') throw new KernelError(409, 'AGENT_NOT_RUNNING', 'التشغيل ليس قيد التنفيذ.');
        tx.agentKey = run.agent_key;
        const decision = await evaluatePolicy(tx, identity, tenantId, { productSlug: manifestFor(run.agent_key).product,
          operation: 'agent.provider.started', resource_type: 'agent-provider' });
        if (!decision || decision.decision !== 'ALLOW' || decision.obligations?.length) throw new KernelError(403, 'AGENT_POLICY_DENIED', 'سياسة Kernel لا تسمح بمحاولة المزوّد.');
        const ttl = input.ttlMs ?? OUTBOX_LIMITS.leaseMs * 2;
        const attempt = await tx.createProviderAttempt({ id: input.attemptId, tenantId, runId, agentKey: run.agent_key,
          provider: input.provider, model: input.model, idempotencyKey: 'provider:' + input.attemptId,
          expiresAt: new Date(now().getTime() + ttl).toISOString() });
        await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.provider.started', correlationId: input.correlationId,
          idempotencyKey: 'provider:' + input.attemptId + ':started', eventType: 'agent.provider.started', causationId: input.attemptId });
        const replayed = attempt.replayed === true;
        return { attempt_id: attempt.id, status: attempt.status, replayed,
          // A replayed STARTED attempt never authorizes a second paid call.
          should_call: !replayed, uncertain: replayed && attempt.status === 'STARTED' };
      });
    },
    async settleProviderAttempt(identity, tenantId, runId, body) {
      const input = parse(providerSettleSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      if (input.phase === 'completed' && (!input.usage || !usageValid(input.usage))) throw new KernelError(400, 'INVALID_PROVIDER_USAGE', 'بيانات استخدام المزوّد غير صالحة.');
      return store.transact(async tx => {
        const run = tx.getRunAny ? await tx.getRunAny(tenantId, runId) : await tx.getRun(tenantId, runId);
        if (!run) throw new KernelError(404, 'RUN_NOT_FOUND', 'التشغيل غير موجود.');
        await authorize(tx, identity, tenantId, manifestFor(run.agent_key)?.product, 'agent.step');
        tx.agentKey = run.agent_key;
        const attempt = await tx.getProviderAttempt(tenantId, runId, input.attemptId);
        if (!attempt) throw new KernelError(404, 'PROVIDER_ATTEMPT_NOT_FOUND', 'محاولة المزوّد غير موجودة.');
        if (attempt.status === 'COMPLETED') return { attempt_id: attempt.id, status: 'COMPLETED', replayed: true };
        const status = input.phase === 'completed' ? 'COMPLETED' : input.phase === 'failed' ? 'FAILED' : 'UNCERTAIN';
        const updated = await tx.updateProviderAttempt(tenantId, attempt.id, {
          status, input: input.usage?.prompt_tokens, output: input.usage?.completion_tokens, total: input.usage?.total_tokens,
        }, 'STARTED');
        if (!updated) throw new KernelError(409, 'PROVIDER_ATTEMPT_STATE', 'حالة محاولة المزوّد تغيّرت؛ لم تُسجل النتيجة.');
        const usage = input.usage ? { provider_name: input.provider ?? attempt.provider, provider_model: attempt.model,
          usage_input: input.usage.prompt_tokens, usage_output: input.usage.completion_tokens, usage_total: input.usage.total_tokens } : null;
        await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.provider.' + input.phase, correlationId: input.correlationId,
          idempotencyKey: 'provider:' + input.attemptId + ':' + input.phase, eventType: 'agent.provider.' + input.phase,
          causationId: input.attemptId, providerUsage: usage });
        if (input.phase === 'completed' && tx.addRunUsage) {
          await tx.addRunUsage(tenantId, runId, { input: input.usage.prompt_tokens, output: input.usage.completion_tokens, total: input.usage.total_tokens });
        }
        return { attempt_id: updated.id, status: updated.status, usage: input.usage ?? null, replayed: false };
      });
    },
    // Reconcile after a restart. It never invokes the provider; it only reads the
    // durable attempt and, when the outcome was never recorded, marks it uncertain.
    async reconcileProvider(identity, tenantId, runId, body) {
      const input = parse(z.strictObject({ attemptId: z.uuidv4(), correlationId: z.uuidv4() }), body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        const run = tx.getRunAny ? await tx.getRunAny(tenantId, runId) : await tx.getRun(tenantId, runId);
        if (!run) throw new KernelError(404, 'RUN_NOT_FOUND', 'التشغيل غير موجود.');
        await authorize(tx, identity, tenantId, manifestFor(run.agent_key)?.product, 'agent.run.read');
        tx.agentKey = run.agent_key;
        const attempt = await tx.getProviderAttempt(tenantId, runId, input.attemptId);
        if (!attempt) throw new KernelError(404, 'PROVIDER_ATTEMPT_NOT_FOUND', 'محاولة المزوّد غير موجودة.');
        if (attempt.status === 'COMPLETED') return { attempt_id: attempt.id, status: 'COMPLETED', reconciled: true, should_call: false };
        if (attempt.status === 'STARTED') {
          const updated = await tx.updateProviderAttempt(tenantId, attempt.id, { status: 'UNCERTAIN' }, 'STARTED');
          await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.provider.uncertain', correlationId: input.correlationId,
            idempotencyKey: 'provider:' + input.attemptId + ':uncertain', eventType: 'agent.provider.uncertain', causationId: input.attemptId });
          return { attempt_id: updated?.id ?? attempt.id, status: 'UNCERTAIN', reconciled: true, should_call: false };
        }
        return { attempt_id: attempt.id, status: attempt.status, reconciled: true, should_call: false };
      });
    },
    // Internal worker entry points. They are not routed over HTTP; a scheduled
    // worker or the next process after a restart calls them.
    async dispatchOutbox(tenantId, options = {}) {
      if (!isUuid(tenantId)) throw new KernelError(400, 'INVALID_WORKSPACE', 'حدد مؤسسة صالحة.');
      return outbox.dispatch(tenantId, options);
    },
    async recover(tenantId) {
      if (!isUuid(tenantId)) throw new KernelError(400, 'INVALID_WORKSPACE', 'حدد مؤسسة صالحة.');
      return outbox.recover(tenantId);
    },
    async resume(identity, tenantId, runId, body) {
      const input = parse(approveSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        const run = await load(tx, identity, tenantId, runId, 'agent.resume');
        if (run.status !== 'PAUSED') throw new KernelError(409, 'AGENT_NOT_PAUSED', 'التشغيل ليس متوقفًا لمراجعة بشرية.');
        tx.agentKey = run.agent_key;
        const stepNo = await tx.countSteps(tenantId, runId);
        const checkpoint = await tx.getCheckpoint(tenantId, runId, stepNo);
        if (!checkpoint) throw new KernelError(409, 'CHECKPOINT_MISSING', 'نقطة الاستئناف غير موجودة.');
        if (!/^[a-f0-9]{32}$/.test(checkpoint.approval_fingerprint ?? '')) {
          throw new KernelError(409, 'CHECKPOINT_FINGERPRINT_INVALID', 'بصمة الاعتماد في نقطة الاستئناف غير صالحة.');
        }
        // Membership/entitlement was re-read by load(); policy, quota and the
        // approval fingerprint are re-checked again after the pause so a change
        // during the pause cannot resume an obsolete grant.
        const approval = await verifyApproval(tx, identity, tenantId, { approvalRef: input.approvalRef, fingerprint: checkpoint.approval_fingerprint, version: checkpoint.version, run });
        if (approval.approved !== true) throw new KernelError(403, 'APPROVAL_NOT_VERIFIED', approval.reason ?? 'لم يتم التحقق من الاعتماد البشري.');
        const decision = await evaluatePolicy(tx, identity, tenantId, { productSlug: manifestFor(run.agent_key).product,
          operation: 'agent.resume', resource_type: 'agent-step' });
        if (!decision || decision.decision !== 'ALLOW' || decision.obligations?.length) throw new KernelError(403, 'AGENT_POLICY_DENIED', 'سياسة Kernel لا تسمح بالاستئناف.');
        await requireQuota(tx, identity, tenantId, { agentKey: run.agent_key, operation: 'agent.resume' });
        await tx.updateRun(tenantId, runId, { status: 'RUNNING' }, 'PAUSED');
        await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.run.resumed', correlationId: input.correlationId,
          idempotencyKey: 'resume:' + input.idempotencyKey, eventType: 'agent.run.resumed', causationId: input.approvalRef });
        const handoff = buildHandoff({ runId, parentRunId: run.parent_run_id ?? null, tenantId,
          agentKey: run.agent_key, correlationId: input.correlationId, approvalRef: input.approvalRef,
          previousCorrelationId: run.correlation_id ?? null, createdAt: now().toISOString() });
        return { status: 'RUNNING', step_no: stepNo, handoff };
      });
    },
    async cancel(identity, tenantId, runId, body) {
      const input = parse(cancelSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        const run = await load(tx, identity, tenantId, runId, 'agent.cancel');
        if (!canTransition(RUN_TRANSITIONS, run.status, 'CANCELLED')) throw new KernelError(409, 'AGENT_TERMINAL', 'لا يمكن إلغاء تشغيل منتهٍ.');
        abort(runId);
        tx.agentKey = run.agent_key;
        await tx.updateRun(tenantId, runId, { status: 'CANCELLED' }, run.status);
        await writeEvidence(tx, identity, tenantId, { runId, action: 'kernel.agent.run.cancelled', correlationId: input.correlationId,
          idempotencyKey: 'cancel:' + input.idempotencyKey, eventType: 'agent.run.cancelled' });
        return { status: 'CANCELLED', run_id: runId, reason: input.reason };
      });
    },
    async get(identity, tenantId, runId) {
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        const run = await load(tx, identity, tenantId, runId, 'agent.run.read');
        tx.agentKey = run.agent_key;
        const steps = await tx.countSteps(tenantId, runId);
        const tools = tx.countTools ? await tx.countTools(tenantId, runId) : 0;
        const outbox = (await tx.listOutbox(tenantId)).filter(event => event.aggregate_id === runId);
        // Operational telemetry for the live console: step state (decision and
        // approval phases) and settled provider attempts (provider/model/usage
        // and measured duration). Only already-audited columns are exposed; no
        // prompt, output, hidden reasoning or raw provider payload is included.
        const stepRows = tx.listSteps ? await tx.listSteps(tenantId, runId) : [];
        const attempts = tx.listProviderAttempts ? await tx.listProviderAttempts(tenantId, runId) : [];
        const created = Date.parse(run.created_at ?? '');
        return { ...publicRun(run), steps, tools,
          elapsed_ms: Number.isFinite(created) ? Math.max(0, now().getTime() - created) : null,
          usage: { input: run.usage_input ?? 0, output: run.usage_output ?? 0, total: run.usage_total ?? 0, provider_calls: run.provider_calls ?? 0 },
          steps_detail: stepRows.map(step => ({ step_no: step.step_no, kind: step.kind, status: step.status,
            summary: step.summary, policy_version: step.policy_version, created_at: isoOrNull(step.created_at) })),
          provider_attempts: attempts.map(attempt => ({
            provider: attempt.provider, model: attempt.model, status: attempt.status,
            usage: { input: attempt.usage_input ?? 0, output: attempt.usage_output ?? 0, total: attempt.usage_total ?? 0 },
            started_at: isoOrNull(attempt.started_at), settled_at: isoOrNull(attempt.settled_at),
            latency_ms: measured(attempt.started_at, attempt.settled_at),
          })),
          outbox: outbox.map(event => ({ event_id: event.event_id, event_type: event.event_type,
            status: event.status, attempts: event.attempts })) };
      });
    },
    async retry(identity, tenantId, runId, body) {
      const input = parse(z.strictObject({ correlationId: z.uuidv4(), idempotencyKey: z.string().regex(keyPattern) }), body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      // Evidence is committed first; dispatch then runs in its own leased
      // transactions. A crash between the two leaves a PENDING outbox event that
      // recovery/resume can dispatch, never a run marked as delivered.
      await store.transact(async tx => {
        const run = await load(tx, identity, tenantId, runId, 'agent.outbox.retry');
        if (['COMPLETED','CANCELLED','EXPIRED'].includes(run.status)) throw new KernelError(409, 'AGENT_TERMINAL', 'لا يمكن إعادة إرسال أحداث تشغيل منتهٍ.');
        tx.agentKey = run.agent_key;
        const evidence = await appendEvidence(tx, identity, tenantId, { action: 'kernel.agent.outbox.retried', correlationId: input.correlationId,
          policyVersion: policyVersion(run.agent_key), idempotencyKey: 'retry:' + input.idempotencyKey, runId, agentVersion: agentVersion(run.agent_key) });
        if (evidence?.recorded !== true) throw new KernelError(503, 'MANDATORY_EVIDENCE_UNAVAILABLE', 'تعذر تسجيل دليل Ledger؛ لم تكتمل العملية.');
        return run;
      });
      const result = await outbox.dispatch(tenantId, { limit: OUTBOX_LIMITS.batch, dueNow: true, runId });
      return { dispatched: result.dispatched, failed: result.failed, dead: result.dead,
        remaining: result.remaining, backpressure: result.backpressure };
    },
    // P20 — persistent memory API. Short-term context is deliberately absent
    // here: it lives only in the caller process and is never persisted.
    async remember(identity, tenantId, body) {
      const input = parse(memoryWriteSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        tx.agentKey = input.agentKey;
        const written = await memoryService.write(tx, identity, tenantId, input);
        await memoryEvidence(tx, identity, tenantId, input, { action: 'kernel.agent.memory.written',
          idempotencyKey: 'memory:write:' + input.correlationId, correlationId: input.correlationId, runId: input.runId ?? null });
        return written;
      });
    },
    async recall(identity, tenantId, body) {
      const input = parse(memoryReadSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(tx => memoryService.read(tx, identity, tenantId, input));
    },
    async searchMemory(identity, tenantId, body) {
      const input = parse(memorySearchSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(tx => memoryService.search(tx, identity, tenantId, input));
    },
    async exportMemory(identity, tenantId, body) {
      const input = parse(memoryExportSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        const exported = await memoryService.exportAll(tx, identity, tenantId, input);
        await memoryEvidence(tx, identity, tenantId, input, { action: 'kernel.agent.memory.exported',
          idempotencyKey: 'memory:export:' + input.correlationId, correlationId: input.correlationId });
        return exported;
      });
    },
    async forget(identity, tenantId, body) {
      const input = parse(memoryDeleteSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        tx.agentKey = input.agentKey;
        const removed = await memoryService.remove(tx, identity, tenantId, input);
        await memoryEvidence(tx, identity, tenantId, input, { action: 'kernel.agent.memory.deleted',
          idempotencyKey: 'memory:delete:' + input.correlationId, correlationId: input.correlationId, runId: input.runId ?? null });
        return { ...removed, verified: (await memoryService.verifyDeletion(tx, identity, tenantId, { deletionId: removed.deletion_id })).verified };
      });
    },
    async revokeMemory(identity, tenantId, body) {
      const input = parse(memoryDeleteSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        tx.agentKey = input.agentKey;
        const revoked = await memoryService.revoke(tx, identity, tenantId, input);
        await memoryEvidence(tx, identity, tenantId, input, { action: 'kernel.agent.memory.revoked',
          idempotencyKey: 'memory:revoke:' + input.correlationId, correlationId: input.correlationId, runId: input.runId ?? null });
        return revoked;
      });
    },
    async expireMemory(identity, tenantId, body) {
      const input = parse(memoryExpireSchema, body);
      if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
      return store.transact(async tx => {
        tx.agentKey = input.agentKey;
        const expired = await memoryService.expire(tx, identity, tenantId, input);
        await memoryEvidence(tx, identity, tenantId, input, { action: 'kernel.agent.memory.expired',
          idempotencyKey: 'memory:expire:' + input.correlationId, correlationId: input.correlationId });
        return expired;
      });
    },
  };
}
