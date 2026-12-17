import { localEnabled, localModel } from './ollama.mjs';
import {
  GROQ_CHAT_ENDPOINT, approvedModelsFor, configuredGroqModelId, ensureGroqModel,
  loadGroqRuntimeModel, resolveGroqModel,
} from '../ai/provider-config.mjs';
// Source-controlled static model records are gone in R12.8.2-A. GROQ_MODEL
// selects the active model from the runtime environment; its provider metadata
// is validated against Groq's own /models endpoint before use. A missing,
// invalid, unavailable or incompatible value fails closed (resolveIntelligenceModel
// returns a controlled error and request paths see an empty registry).
//
// R12.8.2-A — approval window is a temporary pilot window, not a residency or
// compliance claim.

export {
  GROQ_CHAT_ENDPOINT, approvedModelsFor, configuredGroqModelId, ensureGroqModel,
  loadGroqRuntimeModel, resolveGroqModel,
};

// Kept as an empty compatibility export for tests/modules that override the
// registry. Active request paths resolve through GROQ_MODEL (`approvedModelsFor`).
export const APPROVED_MODELS = Object.freeze([]);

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
  // R12.7: Ollama is dormant. It can only satisfy its own isolated transport
  // tests when explicitly configured; no active resolution path returns it.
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

export function tenantModels(tenantId, registry = null) {
  if (!nonempty(tenantId)) return [];
  const source = registry == null ? approvedModelsFor() : registry.filter(model => model !== localModel);
  return source.filter(model => Array.isArray(model?.tenantIds) && model.tenantIds.includes(tenantId));
}

export function listApprovedModels(tenantId, registry = null, now = Date.now()) {
  const source = registry == null ? approvedModelsFor() : registry;
  return tenantModels(tenantId, source).filter(model =>
    model !== localModel && source.filter(entry => entry?.id === model.id).length === 1 && modelApprovalState(model, now) === 'APPROVED');
}

// Dormant Ollama transport still needs an explicit registry in its own tests:
// callers passing [localModel] get the local approval state.
export function listDormantLocalModels(tenantId, registry, now = Date.now()) {
  return tenantModels(tenantId, registry).filter(model => model === localModel && localEnabled() && modelApprovalState(model, now) === 'APPROVED');
}

export function findApprovedModel(modelId, tenantId) {
  return listApprovedModels(tenantId).find(model => model !== localModel && model.id === modelId) ?? null;
}
