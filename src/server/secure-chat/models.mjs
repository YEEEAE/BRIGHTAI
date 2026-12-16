import { localEnabled, localModel } from './ollama.mjs';
// Source-controlled entries require account-specific evidence approved by the owner.
// An environment variable or API key can never enroll a model on its own.
//
// R12.6.1 — Groq primary model. Every number below was read from this account,
// not from public documentation:
//   GET https://api.groq.com/openai/v1/models → qwen/qwen3.8-27b,
//   context_window 131072, max_completion_tokens 16384,
//   supported_features ["tools","json_mode","reasoning"],
//   pricing.prompt 0.0000008/token, pricing.completion 0.000004/token.
// Probe evidence: Audit/R12.6.1/raw/groq-probe.json.
//
// The server bounds are deliberately tighter than the model limits: 16k request
// tokens and 4k output tokens keep one reservation small enough for a trial
// workspace budget while staying inside the provider limit.
//
// Approval window is a temporary pilot window, not a residency or compliance
// claim. The no-training evidence is contractual (Groq Services Agreement §4.2:
// "Groq is not permitted to use Inputs or Outputs for training or fine-tuning").
// Retention is 30 days because Zero Data Retention is available in the Groq
// console but has not been enabled for this account; enabling ZDR is a separate
// operator action recorded in the approval register.
export const groqPrimaryModel = Object.freeze({
  id: 'qwen3.8-27b',
  providerModel: 'qwen/qwen3.8-27b',
  label: 'Qwen3.8 27B · Groq',
  provider: 'groq',
  protocol: 'CHAT_COMPLETIONS_V1',
  endpoint: 'https://api.groq.com/openai/v1/chat/completions',
  apiKeyEnv: 'GROQ_API_KEY',
  region: 'groq-eu-fra-observed (retention: us-gcp)',
  priceReference: 'https://console.groq.com/docs/models',
  timeoutMs: 30000,
  maxRequestTokens: 16384,
  maxOutputTokens: 4096,
  inputOverheadTokens: 512,
  maxInputBytes: 16384,
  inputUsdPerMillion: 0.8,
  outputUsdPerMillion: 4,
  features: Object.freeze({ jsonMode: true, tools: true, reasoning: true, streaming: true }),
  capabilities: Object.freeze({ contextWindow: 131072, maxCompletionTokens: 16384 }),
  tenantIds: Object.freeze(['aigas-trial-workspace']),
  retention: Object.freeze({
    maxContentDays: 30,
    contractReference: 'https://console.groq.com/docs/your-data',
    operationalReference: null,
  }),
  approval: Object.freeze({
    reference: 'Audit/R12.6.1/APPROVAL-REGISTER.md#M-01',
    providerReference: 'https://console.groq.com/docs/legal/services-agreement',
    regionReference: 'https://console.groq.com/docs/your-data#data-location',
    noTrainingReference: 'https://console.groq.com/docs/legal/services-agreement',
    noTraining: true,
    startsAt: '2026-12-16T00:00:00Z',
    expiresAt: '2027-03-31T00:00:00Z',
  }),
});

export const APPROVED_MODELS = Object.freeze([groqPrimaryModel]);

export const GROQ_CHAT_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

// Server-owned allowlist of tool capabilities a chat model may be enrolled for.
// A provider metadata list can never extend it.
export const CHAT_TOOL_CAPABILITIES = Object.freeze(['policy-check']);

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
const positivePrice = value => Number.isFinite(value) && value > 0;
const instant = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) ? Date.parse(value) : NaN;

// Window is inclusive at the start and exclusive at the end. A zero-day
// retention entry needs both contract and operational evidence. No UI claim
// is derived from this registry.
export function modelApprovalState(model, now = Date.now()) {
  if (model === localModel) return localEnabled() ? 'APPROVED' : 'NOT_APPROVED';
  const approval = model?.approval;
  const starts = instant(approval?.startsAt);
  const expires = instant(approval?.expiresAt);
  if (Number.isFinite(expires) && expires <= now) return 'EXPIRED';
  const retention = model?.retention;
  if (!(starts <= now && now < expires) ||
      ![model.id, model.label, model.region, model.providerModel, model.priceReference,
        approval.reference, approval.regionReference, approval.noTrainingReference,
        retention?.contractReference].every(nonempty) ||
      approval.noTraining !== true ||
      !Number.isSafeInteger(retention?.maxContentDays) || retention.maxContentDays < 0 ||
      (retention.maxContentDays === 0 && !nonempty(retention.operationalReference)) ||
      !positivePrice(model.inputUsdPerMillion) || !positivePrice(model.outputUsdPerMillion) ||
      !positiveInteger(model.maxOutputTokens) || !positiveInteger(model.maxRequestTokens) ||
      model.maxRequestTokens <= model.maxOutputTokens ||
      !positiveInteger(model.maxInputBytes) ||
      !Number.isSafeInteger(model.inputOverheadTokens) || model.inputOverheadTokens < 0 ||
      model.inputOverheadTokens >= model.maxRequestTokens - model.maxOutputTokens ||
      !positiveInteger(model.timeoutMs) || model.timeoutMs < 1000 || model.timeoutMs > 120000 ||
      model.provider !== 'groq' || model.endpoint !== GROQ_CHAT_ENDPOINT ||
      model.apiKeyEnv !== 'GROQ_API_KEY' || model.protocol !== 'CHAT_COMPLETIONS_V1' ||
      !Array.isArray(model.tenantIds) || !model.tenantIds.length || !model.tenantIds.every(nonempty)) return 'NOT_APPROVED';
  return 'APPROVED';
}

// Tool enrollment is explicit. A reviewed Groq entry must carry
// `approval.toolCapabilities = { tools: [...], reference }`; the local/synthetic
// adapter keeps its separate `secureChatToolEvidence` marker. Anything else gets
// no tools, so a text-only approval can never be reused for a tool loop.
function declaredTools(model) {
  const approval = model?.approval;
  const caps = approval?.toolCapabilities;
  if (caps !== undefined) {
    if (!Array.isArray(caps?.tools) || !nonempty(caps?.reference)) return [];
    if (!caps.tools.length || new Set(caps.tools).size !== caps.tools.length) return [];
    if (!caps.tools.every(name => CHAT_TOOL_CAPABILITIES.includes(name))) return [];
    return [...caps.tools];
  }
  return nonempty(approval?.secureChatToolEvidence) ? ['policy-check'] : [];
}

export const enrolledTools = model => Object.freeze(declaredTools(model));

// Enrollment report for operators. It never enforces approval by itself; it
// exposes which owner evidence is still missing before a registry entry can be
// enabled. `state` stays derived from modelApprovalState.
export function modelEnrollment(model, now = Date.now()) {
  const approval = model?.approval ?? {};
  const retention = model?.retention ?? {};
  const tools = declaredTools(model);
  const checks = Object.freeze({
    approvalReference: nonempty(approval.reference),
    providerReference: nonempty(approval.providerReference),
    dataResidency: nonempty(model?.region) && nonempty(approval.regionReference),
    retention: nonempty(retention.contractReference) && Number.isSafeInteger(retention.maxContentDays) &&
      retention.maxContentDays >= 0 && (retention.maxContentDays !== 0 || nonempty(retention.operationalReference)),
    toolCapabilities: tools.length > 0,
  });
  const gaps = Object.freeze(Object.entries(checks).filter(([, ok]) => !ok).map(([field]) => field));
  const state = modelApprovalState(model, now);
  return Object.freeze({ state, approved: state === 'APPROVED', complete: gaps.length === 0, gaps, tools });
}

export function tenantModels(tenantId, registry = APPROVED_MODELS) {
  if (!nonempty(tenantId)) return [];
  if (registry === APPROVED_MODELS && process.env.AIGAS_SC_PROVIDER === 'ollama') return localEnabled() ? [localModel] : [];
  return registry.filter(model => Array.isArray(model?.tenantIds) && model.tenantIds.includes(tenantId));
}

export function listApprovedModels(tenantId, registry = APPROVED_MODELS, now = Date.now()) {
  return tenantModels(tenantId, registry).filter(model =>
    (model === localModel || registry.filter(entry => entry?.id === model.id).length === 1) && modelApprovalState(model, now) === 'APPROVED');
}

export function findApprovedModel(modelId, tenantId) {
  return listApprovedModels(tenantId).find(model => model !== localModel && model.id === modelId) ?? null;
}
