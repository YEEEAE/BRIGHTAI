// R12.8.2-D — Controlled Intelligence Orchestration.
//
// Connects the shared foundations (instruction registry, context engine,
// governed retrieval, memory, tool registry, output validation) to the existing
// unified gateway without creating a second gateway, prompt registry, policy
// engine, quota system or audit ledger. Every inference step uses the single
// configured GPT-OSS model. Budgets are enforced deterministically; the
// orchestrator never requests, stores or exposes private chain-of-thought.

import { KernelError } from '../kernel/core.mjs';
import { estimateTokens } from './prompt-registry.mjs';
import { runIntelligenceAdvisory } from './unified-intelligence.mjs';
import { createIntelligenceToolExecutor } from './tool-registry.mjs';
import { buildIntelligenceObservation, errorCategoryFor } from './intelligence-observability.mjs';

export const ORCHESTRATION_VERSION = 'aigas-intelligence-orchestration-v1';

export const ORCHESTRATION_PATTERNS = Object.freeze([
  'DIRECT_SPECIALIZED_INFERENCE',
  'RETRIEVAL_GROUNDED_INFERENCE',
  'TOOL_ASSISTED_INFERENCE',
  'EVIDENCE_SYNTHESIS',
  'MULTI_PRODUCT_CONTEXTUAL_ANALYSIS',
  'STRUCTURED_RESPONSE_GENERATION',
  'CONTROLLED_CLARIFICATION',
  'DETERMINISTIC_VALIDATION_REPAIR',
]);

export const ORCHESTRATION_LIMITS = Object.freeze({
  maxInferenceCalls: 1,
  maxRetriesInsideGateway: 1,
  maxToolCalls: 2,
  maxTimeMs: 45000,
  maxInputTokens: 14000,
  maxOutputTokens: 2048,
});

export function patternForOperation(product, operation, { tools = false, retrieval = true } = {}) {
  if (tools) return 'TOOL_ASSISTED_INFERENCE';
  if (product === 'kernel' && operation === 'workflow-summary') return 'MULTI_PRODUCT_CONTEXTUAL_ANALYSIS';
  if (product === 'firewall' || product === 'ledger') return retrieval ? 'RETRIEVAL_GROUNDED_INFERENCE' : 'DIRECT_SPECIALIZED_INFERENCE';
  if (product === 'human-gate' || product === 'risk-engine') return retrieval ? 'EVIDENCE_SYNTHESIS' : 'DIRECT_SPECIALIZED_INFERENCE';
  return retrieval ? 'RETRIEVAL_GROUNDED_INFERENCE' : 'DIRECT_SPECIALIZED_INFERENCE';
}

function combinedSignal(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(Math.max(1000, timeoutMs));
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

// Runs one governed advisory step through the unified gateway. Pre-inference
// tool calls (if any) are server-selected read-only tools; model output never
// triggers an unregistered or consequential tool. All budgets are enforced
// before/around the single inference call.
export async function orchestrateIntelligenceAdvisory({
  tenantId, product, operation, model, messages, validate, contextScope, contextReceipt, scenario,
  processingGuard, instructionContext, allowedKnowledgeReferences, requestMeta = {},
  tools = [], toolScope = null, toolDeps = null, signal, now = Date.now,
  limits = {}, trigger = null,
} = {}) {
  const startedAt = now();
  const budget = {
    maxInferenceCalls: limits.maxInferenceCalls ?? ORCHESTRATION_LIMITS.maxInferenceCalls,
    maxToolCalls: limits.maxToolCalls ?? ORCHESTRATION_LIMITS.maxToolCalls,
    maxTimeMs: limits.maxTimeMs ?? ORCHESTRATION_LIMITS.maxTimeMs,
    maxInputTokens: limits.maxInputTokens ?? ORCHESTRATION_LIMITS.maxInputTokens,
    maxOutputTokens: limits.maxOutputTokens ?? ORCHESTRATION_LIMITS.maxOutputTokens,
  };
  if (!tenantId || !product || !operation) {
    throw new KernelError(403, 'ORCHESTRATION_SCOPE_INVALID', 'نطاق التنسيق غير مصرح به.');
  }
  if (Array.isArray(tools) && tools.length > budget.maxToolCalls) {
    throw new KernelError(422, 'ORCHESTRATION_TOOL_BUDGET_EXCEEDED', 'عدد الأدوات يتجاوز ميزانية الطلب.');
  }
  const inputTokens = estimateTokens((messages ?? []).map(message => message?.content ?? '').join('\n'));
  if (inputTokens > budget.maxInputTokens) {
    throw new KernelError(422, 'ORCHESTRATION_TOKEN_BUDGET_EXCEEDED', 'تقدير رموز المدخلات يتجاوز ميزانية التنسيق.');
  }
  const combined = combinedSignal(signal, budget.maxTimeMs);
  combined.throwIfAborted();

  const toolAudits = [];
  if (Array.isArray(tools) && tools.length) {
    if (!toolScope || toolScope.tenantId !== tenantId) {
      throw new KernelError(403, 'TOOL_NOT_AUTHORIZED', 'نطاق أدوات التنسيق لا يطابق المستأجر.');
    }
    const executor = createIntelligenceToolExecutor(toolDeps ?? {});
    for (const request of tools) {
      const result = await executor.execute({
        toolId: request?.toolId,
        rawArguments: request?.arguments ?? {},
        scope: { ...toolScope, product, operation },
        signal: combined,
        tx: toolDeps?.tx ?? null,
        budget: { maxToolCallsPerRequest: 1 },
      });
      if (result.status !== 'ALLOWED') {
        throw new KernelError(result.status === 'DENIED' ? 403 : 502,
          result.status === 'DENIED' ? 'TOOL_NOT_AUTHORIZED' : 'TOOL_EXECUTION_FAILED',
          'تعذر قبول استدعاء الأداة المحكومة؛ لم يُستكمل التنسيق.');
      }
      toolAudits.push(Object.freeze({ toolId: result.toolId, audit: result.audit, data: result.data }));
    }
  }

  let result;
  const scenarioMeta = scenario?.contextMetadata && typeof scenario.contextMetadata === 'object' ? scenario.contextMetadata : {};
  const effectiveMeta = {
    ...scenarioMeta,
    ...requestMeta,
    toolCallCount: (Number.isSafeInteger(requestMeta?.toolCallCount) ? requestMeta.toolCallCount
      : Number.isSafeInteger(scenarioMeta.toolCallCount) ? scenarioMeta.toolCallCount : 0) + toolAudits.length,
    observationClass: trigger ?? 'ORCHESTRATED_ADVISORY',
  };
  const knowledgeReferences = allowedKnowledgeReferences
    ?? (Array.isArray(scenario?.knowledgeSourceIds) ? scenario.knowledgeSourceIds : undefined);
  try {
    result = await runIntelligenceAdvisory({
      tenantId, product, operation, model, messages, signal: combined, validate,
      contextScope, contextReceipt, scenario, processingGuard, instructionContext,
      allowedKnowledgeReferences: knowledgeReferences, now,
      requestMeta: effectiveMeta,
    });
  } catch (error) {
    if (error instanceof KernelError) {
      error.observation = buildIntelligenceObservation({
        product, operation, modelId: model?.id, errorCategory: errorCategoryFor(error),
        toolCallCount: toolAudits.length,
        inferenceDurationMs: Math.max(0, now() - startedAt),
      });
    }
    throw error;
  }
  combined.throwIfAborted();
  const durationMs = Math.max(0, now() - startedAt);
  const observation = buildIntelligenceObservation({
    ...(result.receipt?.observation ?? {}),
    product, operation,
    inferenceId: result.receipt?.inferenceId,
    modelId: result.receipt?.requestedModel,
    servedModel: result.receipt?.servedModel,
    promptId: result.receipt?.promptId,
    promptVersion: result.receipt?.promptVersion,
    promptDigest: result.receipt?.promptDigest,
    inferenceDurationMs: result.receipt?.latencyMs,
    inputTokens: result.receipt?.inputTokens,
    outputTokens: result.receipt?.outputTokens,
    validationResult: result.receipt?.validation,
    attempts: result.receipt?.attempts,
    toolCallCount: effectiveMeta.toolCallCount,
    observationClass: trigger ?? 'ORCHESTRATED_ADVISORY',
  });
  const orchestration = Object.freeze({
    contract: ORCHESTRATION_VERSION,
    pattern: patternForOperation(product, operation, { tools: toolAudits.length > 0 }),
    inferenceCalls: 1,
    gatewayAttempts: result.receipt?.attempts ?? 1,
    toolCalls: toolAudits.length,
    toolAudits: Object.freeze(toolAudits),
    durationMs,
    budgets: Object.freeze({ ...budget }),
    chainOfThoughtExposed: false,
    decisionEffect: 'NONE',
    observation,
  });
  return Object.freeze({
    value: result.value,
    receipt: Object.freeze({ ...result.receipt, observation }),
    orchestration,
  });
}
