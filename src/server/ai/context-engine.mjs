// R12.8.2-D — Centralised Context Engineering.
//
// Builds typed, authorised, minimised, provenance-aware context for every
// intelligence request. Context categories are kept explicitly separate and
// never concatenated into an undifferentiated prompt:
//
//   1. SYSTEM_INSTRUCTION      trusted, server-authored instruction library
//   2. VERIFIED_SYSTEM_FACTS   trusted, server-derived deterministic facts
//   3. RETRIEVED_KNOWLEDGE     untrusted reference data with source identity
//   4. USER_CONTENT            untrusted user-provided content
//   5. EXTERNAL_UNTRUSTED      untrusted external / tool / document content
//   6. MODEL_INTERPRETATION    untrusted model-generated interpretation
//
// Assembly enforces tenant/product scope, data minimisation, deduplication,
// evidence preservation, token budgeting, history truncation and provenance
// digests. It performs no inference and no network call.

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';
import { composeInstructionSystem, estimateTokens } from './prompt-registry.mjs';
import { retrieveKnowledgeForOperation, formatKnowledgeBlock } from './governed-retrieval.mjs';

export const CONTEXT_CONTRACT_VERSION = 'aigas-intelligence-context-v1';

const PRODUCTS = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'];
const MAX_FACT_BYTES = 8192;
const MAX_SECTION_TEXT = 6000;
const FORBIDDEN_FACT_KEYS = /^(password|passwd|secret|token|apikey|api_key|authorization|cookie|privatekey|private_key|credential|credentials)$/i;

const digest = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');

export const contextScopeSchema = z.strictObject({
  tenantId: z.string().trim().min(1).max(120),
  userId: z.string().trim().min(1).max(120).optional(),
  product: z.enum(PRODUCTS),
  operation: z.string().trim().min(1).max(120),
  workflowId: z.string().trim().min(1).max(120).optional(),
  role: z.enum(['OWNER', 'ADMIN', 'ANALYST', 'REVIEWER', 'TRIAL_WORKSPACE', 'SYSTEM']).optional(),
  dataClassification: z.enum(['SYNTHETIC', 'OPERATIONAL_METADATA', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']),
  synthetic: z.boolean().optional(),
});

export const intelligenceContextSchema = z.strictObject({
  contract: z.literal(CONTEXT_CONTRACT_VERSION),
  scope: contextScopeSchema,
  sections: z.strictObject({
    system_instruction: z.strictObject({
      kind: z.literal('SYSTEM_INSTRUCTION'), trusted: z.literal(true),
      promptId: z.string().max(160), promptVersion: z.string().max(40),
      promptDigest: z.string().regex(/^[0-9a-f]{64}$/),
      contextPolicyDigest: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
      instructionIds: z.array(z.string().max(80)).max(40),
      tokenEstimate: z.number().int().nonnegative(),
      digest: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    verified_facts: z.strictObject({
      kind: z.literal('VERIFIED_SYSTEM_FACTS'), trusted: z.literal(true),
      source: z.string().trim().min(1).max(120),
      data: z.record(z.string(), z.unknown()),
      references: z.array(z.string().regex(/^[0-9a-f]{64}$/)).max(40),
      digest: z.string().regex(/^[0-9a-f]{64}$/),
      tokenEstimate: z.number().int().nonnegative(),
    }),
    retrieved_knowledge: z.strictObject({
      kind: z.literal('RETRIEVED_KNOWLEDGE'), trusted: z.literal(false),
      knowledgeVersion: z.string().max(80),
      digest: z.string().regex(/^[0-9a-f]{64}$/),
      blockDigest: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
      sourceIds: z.array(z.string().max(90)).max(20),
      itemCount: z.number().int().nonnegative(),
      retrievalDurationMs: z.number().int().nonnegative(),
      tokensUsed: z.number().int().nonnegative(),
      truncated: z.boolean(),
    }),
    governed_memory: z.strictObject({
      kind: z.literal('GOVERNED_MEMORY'), trusted: z.literal(false),
      present: z.boolean(),
      memoryClass: z.string().max(60).nullable(),
      count: z.number().int().nonnegative(),
      authoritative: z.literal(false),
      sourceDigest: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
      entries: z.array(z.strictObject({
        memoryId: z.string().max(120).nullable(),
        memoryClass: z.string().max(60),
        version: z.number().int().nullable(),
        source: z.string().max(40),
        trust: z.string().max(40),
        authoritative: z.literal(false),
        digest: z.string().regex(/^[0-9a-f]{64}$/),
        tokens: z.number().int().nonnegative(),
      })).max(8),
      tokenEstimate: z.number().int().nonnegative(),
      truncated: z.boolean(),
    }),
    user_content: z.strictObject({
      kind: z.literal('USER_CONTENT'), trusted: z.literal(false),
      present: z.boolean(),
      digest: z.string().regex(/^[0-9a-f]{64}$/),
      tokenEstimate: z.number().int().nonnegative(),
      truncated: z.boolean(),
    }),
    external_content: z.strictObject({
      kind: z.literal('EXTERNAL_UNTRUSTED_CONTENT'), trusted: z.literal(false),
      present: z.boolean(),
      items: z.array(z.strictObject({
        id: z.string().max(120), digest: z.string().regex(/^[0-9a-f]{64}$/), tokens: z.number().int().nonnegative(),
      })).max(12),
      digest: z.string().regex(/^[0-9a-f]{64}$/),
      truncated: z.boolean(),
    }),
    model_interpretation: z.strictObject({
      kind: z.literal('MODEL_INTERPRETATION'), trusted: z.literal(false),
      present: z.boolean(),
      digest: z.string().regex(/^[0-9a-f]{64}$/),
      tokenEstimate: z.number().int().nonnegative(),
    }),
  }),
  budget: z.strictObject({
    maxInputTokens: z.number().int().positive(),
    usedTokens: z.number().int().nonnegative(),
    reservedOutputTokens: z.number().int().nonnegative(),
    allocations: z.record(z.string(), z.number().int().nonnegative()),
  }),
  provenance: z.strictObject({
    assembledBy: z.literal('AIGAS_CONTEXT_ENGINE'),
    contractVersion: z.literal(CONTEXT_CONTRACT_VERSION),
    digest: z.string().regex(/^[0-9a-f]{64}$/),
    synthetic: z.boolean(),
    minimized: z.literal(true),
    evidencePreserved: z.boolean(),
    droppedLayers: z.array(z.string()).max(10),
  }),
});

// Recursive minimisation: drop secret-like keys, undefined values, cap depth,
// key count and string length. Verified server facts still pass through it so a
// future caller cannot accidentally inject a full database row.
export function minimizeFacts(value, { maxDepth = 4, maxKeys = 48, maxString = 500, depth = 0 } = {}) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.length > maxString ? `${value.slice(0, maxString)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (depth >= maxDepth) return null;
  if (Array.isArray(value)) {
    return value.slice(0, 40).map(item => minimizeFacts(item, { maxDepth, maxKeys, maxString, depth: depth + 1 }));
  }
  if (typeof value !== 'object') return null;
  const keys = Object.keys(value).filter(key => !FORBIDDEN_FACT_KEYS.test(key));
  if (keys.length > maxKeys) {
    const error = new KernelError(422, 'CONTEXT_FACTS_TOO_LARGE', 'عدد حقول السياق يتجاوز الحد المسموح.');
    throw error;
  }
  const out = {};
  for (const key of keys) {
    const item = minimizeFacts(value[key], { maxDepth, maxKeys, maxString, depth: depth + 1 });
    if (item !== null && item !== undefined) out[key] = item;
  }
  return out;
}

function boundedText(value, maxChars = 4000) {
  if (typeof value !== 'string' || !value.trim()) return { text: '', truncated: false };
  const normalized = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim();
  if (normalized.length <= maxChars) return { text: normalized, truncated: false };
  return { text: normalized.slice(0, maxChars), truncated: true };
}

// Truncates conversation history to the most recent complete turns within
// both turn and character budgets. A dangling assistant turn is never kept.
export function truncateConversationHistory(history, { maxTurns = 8, maxChars = 8000, perMessageChars = 1200 } = {}) {
  if (!Array.isArray(history)) return Object.freeze({ messages: Object.freeze([]), truncated: false });
  const valid = history.filter(message => message && ['user', 'assistant'].includes(message.role)
    && typeof message.content === 'string');
  const pairs = [];
  for (let index = 0; index + 1 < valid.length; index += 2) {
    const first = valid[index];
    const second = valid[index + 1];
    if (first.role !== 'user' || second.role !== 'assistant') continue;
    pairs.push([first, second]);
  }
  const kept = [];
  let chars = 0;
  let truncated = valid.length !== pairs.length * 2;
  for (let index = pairs.length - 1; index >= 0; index -= 1) {
    const [user, assistant] = pairs[index];
    const userText = boundedText(user.content, perMessageChars);
    const assistantText = boundedText(assistant.content, perMessageChars);
    if (userText.truncated || assistantText.truncated) truncated = true;
    const pairChars = userText.text.length + assistantText.text.length;
    if (kept.length >= maxTurns || (kept.length > 0 && chars + pairChars > maxChars)) {
      truncated = true;
      break;
    }
    kept.unshift([{ role: 'user', content: userText.text }, { role: 'assistant', content: assistantText.text }]);
    chars += pairChars;
  }
  return Object.freeze({ messages: Object.freeze(kept.flat()), truncated });
}

// Deterministic budget allocation. Lower-priority layers are dropped first;
// system instructions and verified facts are never dropped, but knowledge and
// untrusted layers can be truncated or omitted.
export function allocateContextBudget({ maxInputTokens = 12000, reservedOutputTokens = 1024, layers = {} } = {}) {
  const available = Math.max(0, maxInputTokens - reservedOutputTokens);
  const priority = ['system_instruction', 'verified_facts', 'retrieved_knowledge', 'governed_memory', 'user_content', 'external_content', 'model_interpretation'];
  const requested = Object.fromEntries(priority.map(name => [name, Math.max(0, Number(layers[name] ?? 0))]));
  let remaining = available;
  const allocations = {};
  const droppedLayers = [];
  for (const name of priority) {
    if (remaining <= 0 && requested[name] > 0) {
      allocations[name] = 0;
      droppedLayers.push(name);
      continue;
    }
    const allocated = Math.min(requested[name], remaining);
    allocations[name] = allocated;
    remaining -= allocated;
    if (allocated < requested[name]) droppedLayers.push(name);
  }
  return Object.freeze({
    maxInputTokens, reservedOutputTokens, available,
    allocations: Object.freeze(allocations),
    overBudget: remaining < 0,
    droppedLayers: Object.freeze(droppedLayers),
  });
}

export function verifiedFactsSummary(facts, { maxItems = 8, maxChars = 600 } = {}) {
  if (!facts || typeof facts !== 'object') return '';
  const parts = [];
  for (const [key, value] of Object.entries(facts)) {
    if (parts.length >= maxItems) break;
    if (value === null || value === undefined) continue;
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    parts.push(`${key}: ${text.slice(0, 80)}`);
  }
  return parts.join('؛ ').slice(0, maxChars);
}

function assertScope(scope, expected) {
  const parsed = contextScopeSchema.safeParse(scope);
  if (!parsed.success) throw new KernelError(403, 'CONTEXT_SCOPE_UNAUTHORIZED', 'نطاق سياق الاستدلال غير صالح.');
  const value = parsed.data;
  if (expected) {
    if (expected.tenantId && value.tenantId !== expected.tenantId) {
      throw new KernelError(403, 'CONTEXT_SCOPE_UNAUTHORIZED', 'سياق الاستدلال لا يطابق المستأجر المصرح.');
    }
    if (expected.product && value.product !== expected.product) {
      throw new KernelError(403, 'CONTEXT_SCOPE_UNAUTHORIZED', 'سياق الاستدلال لا يطابق المنتج المصرح.');
    }
    if (expected.operation && value.operation !== expected.operation) {
      throw new KernelError(403, 'CONTEXT_SCOPE_UNAUTHORIZED', 'سياق الاستدلال لا يطابق العملية المصرح بها.');
    }
  }
  return value;
}

export function assertContextScope(context, expected) {
  const parsed = intelligenceContextSchema.safeParse(context);
  if (!parsed.success) throw new KernelError(403, 'CONTEXT_SCOPE_UNAUTHORIZED', 'سياق الاستدلال لا يطابق العقد المعتمد.');
  assertScope(parsed.data.scope, expected);
  return parsed.data;
}

export function assembleIntelligenceContext({
  scope, instruction, verifiedFacts = {}, factsSource = 'SERVER_DETERMINISTIC',
  retrieval = null, knowledgeBlock = null,
  userContent = '', externalContent = [], modelInterpretation = null, memoryContext = null,
  budget = {}, history = null,
} = {}) {
  const parsedScope = assertScope(scope);
  if (!instruction?.system || !instruction.promptId) {
    throw new KernelError(422, 'CONTEXT_INSTRUCTION_MISSING', 'تعليمات النظام الخادمية مطلوبة لبناء السياق.');
  }
  const facts = minimizeFacts(verifiedFacts ?? {});
  if (Buffer.byteLength(JSON.stringify(facts), 'utf8') > MAX_FACT_BYTES) {
    throw new KernelError(413, 'CONTEXT_FACTS_TOO_LARGE', 'حجم حقائق السياق يتجاوز الحد المسموح.');
  }
  const factRefs = [];
  const collectRefs = value => {
    if (typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)) factRefs.push(value);
    else if (Array.isArray(value)) value.forEach(collectRefs);
    else if (value && typeof value === 'object') Object.values(value).forEach(collectRefs);
  };
  collectRefs(facts);
  const references = [...new Set(factRefs)].slice(0, 40);

  const trimmedHistory = history ? truncateConversationHistory(history) : null;
  const user = boundedText(typeof userContent === 'string' ? userContent : JSON.stringify(userContent ?? ''));
  const externalItems = Array.isArray(externalContent) ? externalContent.slice(0, 12).map((item, index) => {
    const text = boundedText(typeof item === 'string' ? item : String(item?.text ?? item?.content ?? ''));
    return { id: String(item?.id ?? `item-${index + 1}`).slice(0, 120), text: text.text, truncated: text.truncated };
  }) : [];
  const modelText = boundedText(typeof modelInterpretation === 'string' ? modelInterpretation : '');
  const knowledgeText = knowledgeBlock?.text ?? '';
  const memoryEntries = Array.isArray(memoryContext?.entries) ? memoryContext.entries.slice(0, 8) : [];
  const memoryText = memoryEntries.map(entry => entry.text).join('\n');

  const layerTokens = {
    system_instruction: instruction.tokenEstimate ?? estimateTokens(instruction.system),
    verified_facts: estimateTokens(JSON.stringify(facts)),
    retrieved_knowledge: estimateTokens(knowledgeText),
    governed_memory: estimateTokens(memoryText),
    user_content: estimateTokens(user.text),
    external_content: externalItems.reduce((sum, item) => sum + estimateTokens(item.text), 0),
    model_interpretation: estimateTokens(modelText.text),
  };
  const allocation = allocateContextBudget({
    maxInputTokens: budget.maxInputTokens ?? 14000,
    reservedOutputTokens: budget.reservedOutputTokens ?? 2048,
    layers: layerTokens,
  });

  // Safe deterministic summarization for facts only when facts are materially
  // present; the structured facts remain the authoritative copy in the receipt.
  const factSummary = verifiedFactsSummary(facts);
  const instructionSection = {
    kind: 'SYSTEM_INSTRUCTION', trusted: true,
    promptId: instruction.promptId, promptVersion: instruction.version,
    promptDigest: instruction.digest,
    contextPolicyDigest: instruction.contextPolicyDigest ?? null,
    instructionIds: [...instruction.instructionIds],
    tokenEstimate: layerTokens.system_instruction,
    digest: digest(instruction.system),
  };
  const factsSection = {
    kind: 'VERIFIED_SYSTEM_FACTS', trusted: true,
    source: factsSource,
    data: facts,
    references,
    digest: digest({ facts, summary: factSummary }),
    tokenEstimate: layerTokens.verified_facts,
  };
  const knowledgeSection = {
    kind: 'RETRIEVED_KNOWLEDGE', trusted: false,
    knowledgeVersion: retrieval?.knowledgeVersion ?? 'none',
    digest: digest(retrieval?.results ?? []),
    blockDigest: knowledgeBlock?.digest ?? null,
    sourceIds: [...(knowledgeBlock?.sourceIds ?? retrieval?.citedSourceIds ?? [])].slice(0, 20),
    itemCount: retrieval?.results?.length ?? 0,
    retrievalDurationMs: Math.max(0, Math.round(Number(retrieval?.durationMs ?? 0))),
    tokensUsed: Math.max(0, Math.round(Number(retrieval?.tokensUsed ?? 0))),
    truncated: allocation.droppedLayers.includes('retrieved_knowledge'),
  };
  const memorySection = {
    kind: 'GOVERNED_MEMORY', trusted: false,
    present: memoryEntries.length > 0,
    memoryClass: memoryContext?.memoryClass ?? null,
    count: memoryEntries.length,
    authoritative: false,
    sourceDigest: memoryContext?.digest ?? null,
    entries: memoryEntries.map(entry => ({
      memoryId: typeof entry.memoryId === 'string' ? entry.memoryId.slice(0, 120) : null,
      memoryClass: String(entry.memoryClass ?? 'UNKNOWN').slice(0, 60),
      version: Number.isSafeInteger(entry.version) ? entry.version : null,
      source: String(entry.source ?? 'UNKNOWN').slice(0, 40),
      trust: String(entry.trust ?? 'UNTRUSTED').slice(0, 40),
      authoritative: false,
      digest: entry.digest ?? digest(entry.text ?? ''),
      tokens: estimateTokens(entry.text ?? ''),
    })),
    tokenEstimate: layerTokens.governed_memory,
    truncated: memoryContext?.truncated === true || allocation.droppedLayers.includes('governed_memory'),
  };
  const userSection = {
    kind: 'USER_CONTENT', trusted: false,
    present: Boolean(user.text.length || trimmedHistory?.messages?.length),
    digest: digest({ user: user.text, history: trimmedHistory?.messages ?? [] }),
    tokenEstimate: layerTokens.user_content,
    truncated: user.truncated || trimmedHistory?.truncated === true || allocation.droppedLayers.includes('user_content'),
  };
  const externalSection = {
    kind: 'EXTERNAL_UNTRUSTED_CONTENT', trusted: false,
    present: externalItems.length > 0,
    items: externalItems.map(item => ({ id: item.id, digest: digest(item.text), tokens: estimateTokens(item.text) })),
    digest: digest(externalItems.map(item => item.text)),
    truncated: externalItems.some(item => item.truncated) || allocation.droppedLayers.includes('external_content'),
  };
  const interpretationSection = {
    kind: 'MODEL_INTERPRETATION', trusted: false,
    present: Boolean(modelText.text),
    digest: digest(modelText.text),
    tokenEstimate: estimateTokens(modelText.text),
  };
  const usedTokens = Object.values(allocation.allocations).reduce((sum, value) => sum + value, 0);
  const base = {
    contract: CONTEXT_CONTRACT_VERSION,
    scope: parsedScope,
    sections: {
      system_instruction: instructionSection,
      verified_facts: factsSection,
      retrieved_knowledge: knowledgeSection,
      governed_memory: memorySection,
      user_content: userSection,
      external_content: externalSection,
      model_interpretation: interpretationSection,
    },
    budget: {
      maxInputTokens: allocation.maxInputTokens,
      usedTokens,
      reservedOutputTokens: allocation.reservedOutputTokens,
      allocations: allocation.allocations,
    },
  };
  const provenance = {
    assembledBy: 'AIGAS_CONTEXT_ENGINE',
    contractVersion: CONTEXT_CONTRACT_VERSION,
    digest: digest(base),
    synthetic: parsedScope.synthetic === true || parsedScope.dataClassification === 'SYNTHETIC',
    minimized: true,
    evidencePreserved: true,
    droppedLayers: [...allocation.droppedLayers],
  };
  const context = { ...base, provenance };
  const parsed = intelligenceContextSchema.safeParse(context);
  if (!parsed.success) {
    throw new KernelError(422, 'CONTEXT_INVALID', 'سياق الاستدلال لا يطابق العقد المعتمد.');
  }
  return Object.freeze(parsed.data);
}

// Convenience builder used by every runtime operation: composes the operation
// instructions with a context policy, performs deterministic knowledge
// retrieval for the operation and assembles the typed context.
export function buildOperationContext({
  product, operation, parameters = {}, scope, verifiedFacts = {}, factsSource = 'SERVER_DETERMINISTIC',
  retrieve = true, knowledgeLimit = 2, knowledgeMaxTokens = 360, userContent = '', history = null,
  memoryContext = null, budget = {}, now = Date.now,
} = {}) {
  const contextPolicy = contextPolicyForOperation({ product, operation, parameters, scope });
  const instruction = composeInstructionSystem({ product, operation, context: contextPolicy });
  let retrieval = null;
  let knowledgeBlock = null;
  if (retrieve) {
    retrieval = retrieveKnowledgeForOperation({
      product, operation, parameters, scope, limit: knowledgeLimit, maxTokens: knowledgeMaxTokens, now,
    });
    if (retrieval.results.some(item => item.verified !== true)) {
      throw new KernelError(422, 'KNOWLEDGE_TRUST_REQUIRED', 'سياق الاستدلال لا يقبل مصادر معرفة غير متحققة.');
    }
    knowledgeBlock = formatKnowledgeBlock(retrieval);
  }
  const context = assembleIntelligenceContext({
    scope: {
      tenantId: scope?.tenantId ?? 'synthetic-unscoped',
      userId: scope?.userId, product, operation, workflowId: scope?.workflowId, role: scope?.role,
      dataClassification: scope?.dataClassification ?? 'SYNTHETIC',
      synthetic: scope?.synthetic ?? true,
    },
    instruction,
    verifiedFacts,
    factsSource,
    retrieval,
    knowledgeBlock,
    memoryContext,
    userContent,
    history,
    budget,
  });
  return Object.freeze({ context, instruction, retrieval, knowledgeBlock, contextPolicy });
}

// Context policy derived from server-owned facts only. It never reads user
// preferences as governance overrides.
export function contextPolicyForOperation({ product, operation, parameters = {}, scope = {} } = {}) {
  const policy = {
    role: scope.role ?? 'TRIAL_WORKSPACE',
    dataClassification: scope.dataClassification ?? 'SYNTHETIC',
    outputRequirements: `${product}/${operation} JSON schema`,
  };
  if (product === 'kernel' && typeof parameters.workflow_state === 'string') {
    policy.workflowState = parameters.workflow_state;
  }
  const evidenceAvailable = parameters && Object.keys(parameters).some(key => /action|risk_level|assessment|approval|category|topic|workflow_state/.test(key));
  policy.evidenceAvailability = evidenceAvailable ? 'AVAILABLE' : 'NONE';
  if (product === 'kernel') {
    policy.permittedTools = ['workflow-state', 'ledger-evidence', 'firewall-findings', 'risk-assessment', 'approval-state'];
  } else if (product === 'human-gate') {
    policy.permittedTools = ['approval-state', 'risk-assessment', 'ledger-evidence'];
  } else if (product === 'firewall') {
    policy.permittedTools = ['firewall-findings', 'ledger-evidence'];
  } else if (product === 'ledger') {
    policy.permittedTools = ['ledger-evidence', 'workflow-state'];
  } else if (product === 'secure-chat') {
    policy.permittedTools = ['knowledge-search'];
  }
  return Object.freeze(policy);
}

export function renderTypedContextSections(context) {
  assertContextScope(context);
  const parts = [
    `<!-- context:${context.contract} digest:${context.provenance.digest} -->`,
    `## Context scope\nالمستأجر: ${context.scope.tenantId}; المنتج: ${context.scope.product}; العملية: ${context.scope.operation}; التصنيف: ${context.scope.dataClassification}`,
    `## Verified system facts\n${JSON.stringify(context.sections.verified_facts.data)}`,
  ];
  if (context.sections.retrieved_knowledge.sourceIds.length) {
    parts.push(`## Retrieved knowledge references\n${context.sections.retrieved_knowledge.sourceIds.join(', ')}`);
  }
  return parts.join('\n\n');
}

export { digest as contextDigest };
