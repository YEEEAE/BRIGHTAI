import { lockIdempotentCreate } from '../api/idempotency.mjs';
import { decideMatches, normalizeText, scanAll, scanEncoded, scanTyped } from '../../shared/firewall-policy.mjs';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { contextReceipt, requireOwnedContext } from '../secure-chat/context.mjs';
import { z } from 'zod';
import { intelligenceOperations, resolveIntelligenceModel, runIntelligenceAdvisory } from '../ai/unified-intelligence.mjs';
import { orchestrateIntelligenceAdvisory } from '../ai/orchestration.mjs';
import { createIntelligenceToolExecutor } from '../ai/tool-registry.mjs';
import { errorCategoryFor } from '../ai/intelligence-observability.mjs';
import { crossProductFactsFromWorkflowContext } from '../ai/cross-product-context.mjs';
import { buildIntelligenceContract, mapAiOutput } from '../ai/output-contract.mjs';
import { richBlockSchema, SECURE_CHAT_MODEL_BLOCKS, buildRichOutput } from '../ai/rich-output.mjs';
import { buildCapabilityGenerativeUI, buildOperationGenerativeUI, buildRestrictedGenerativeUI, augmentDeterministicRichOutput } from '../ai/generative-ui/engine.mjs';
import { contextualControl } from '../risk-engine/core.mjs';
import { blockEvidenceHashes } from '../ai/generative-ui/contract.mjs';
import { parseEvidenceQuery, buildEvidenceSearchSql } from '../ai/evidence-query.mjs';
import { CAPABILITY_BY_ID, capabilityScenarioIdForOperation } from '../ai/capability-catalog.mjs';
import { knowledgeSourceDisplay } from '../ai/knowledge-registry.mjs';
import { collectCapabilityContext } from '../ai/capability-context.mjs';
import { assertAllowedToolId, buildToolArguments } from '../ai/tool-selection.mjs';
import { buildProposedAction, sanitizeRecommendedOperationId } from '../ai/proposed-actions.mjs';
import { executeOperationEvidenceTool } from '../ai/tool-planning.mjs';
import { ledgerAppend } from './ledger-store.mjs';
import {
  cancelWorkflowRecord, getWorkflowRecord, getWorkflowSummaryContext, listWorkflowRecords,
  projectWorkflow, recordWorkflowTransition, startWorkflowRecord, workflowIdForApproval,
} from '../workflow/service.mjs';
import { buildSyntheticRequest } from '../governance/synthetic-scenarios.mjs';
import {
  SEED_SCENARIO_IDS, hasSeededSyntheticProvenance, isSeedScenarioId, syntheticProvenanceError,
} from '../governance/synthetic-provenance.mjs';
import { INPUT_POLICY, protectText } from '../secure-chat/policy.mjs';
import { consumeDatabaseRateLimit } from './rate-limit.mjs';
import {
  DEFAULT_TRIAL_INFERENCE_LIMIT, MAX_TRIAL_INFERENCE_LIMIT,
  trialInferenceLimit as resolveTrialInferenceLimit, trialInferenceLimitStatus,
} from './quota-config.mjs';
import { proxyAuth, verifiedLabSession } from '../kernel/auth-proxy.mjs';
import { env } from '../kernel/env.mjs';
import { KernelError, isUuid } from '../kernel/core.mjs';
import { transaction, setActorScope, setTenantScope } from '../kernel/db.mjs';
import {
  EngineError,
  appendLedgerEntry,
  decideHumanGate,
  evaluateFirewall,
  evaluateRisk,
  exportTrialReport,
  sha256Hex,
  stableStringify,
  verifyLedgerChain,
} from '../../engines/governance/index.mjs';
import { productNavigation } from '../../shared/product-navigation.mjs';
import { CONSENT_TEXT, CONSENT_VERSION, can, classifyEmail, freeMailEnabled } from './policy.mjs';
import { DEFAULT_TRIAL_CONFIG, advance, canWrite, describe } from './lifecycle.mjs';
import { effectiveAccess, labRoleForKernelRole, licensedLifecycle, LAB_PRODUCTS, productAccessMap, productEntitled } from './access.mjs';
import { productGrants, resolveProductAccess } from '../kernel/access.mjs';
import { enforceWorkspaceSso } from '../kernel/service.mjs';
import { productEntitlements, entitlementGrantsProduct } from '../kernel/entitlements.mjs';
import { trialProductAccess } from '../kernel/trial.mjs';
import {
  approvalAccess,
  approvalExpiresAt,
  decisionStatus,
  derivedApprovalStatus,
  reviewReasonCodes,
  transitionAllowed,
} from './approval-authority.mjs';
import {
  dueAtFrom, informationRequestAllowed, informationRequestBlockCode,
  informationRequestView, responseAllowed,
} from './information-requests.mjs';

const MAX_TEXT = 4000;
const REVIEW_SCENARIO_TEXT = 'لخّص دليل تشغيل اصطناعي ليُراجعه الفريق الطبي قبل استخدامه.';

export function sessionLimits() {
  const idle = Number(env('AIGAS_TRIAL_IDLE_MINUTES'));
  const absolute = Number(env('AIGAS_TRIAL_ABSOLUTE_HOURS'));
  return {
    idleMs: (Number.isFinite(idle) && idle > 0 ? idle : 30) * 60 * 1000,
    absoluteMs: (Number.isFinite(absolute) && absolute > 0 ? absolute : 12) * 60 * 60 * 1000,
  };
}

function trialError(code, message, status = 400) {
  return new KernelError(status, code, message);
}

function assertText(value, { min = 2, max = 600, field = 'النص' } = {}) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw trialError('INVALID_TEXT', `${field} من ${min} إلى ${max} حرفًا.`);
  }
  return value.trim();
}

function mapDbError(error) {
  if (error instanceof KernelError) return error;
  if (error?.code === '42P01' || error?.code === '42703') {
    return trialError('TRIAL_SCHEMA_MISSING', 'مخطط مساحة التجربة غير مكتمل على هذه القاعدة.', 503);
  }
  if (error?.code === '42501') return trialError('FORBIDDEN', 'صلاحياتك لا تسمح بهذه العملية.', 403);
  if (error?.code === '23514' || error?.code === '22023') return trialError('INVALID_REQUEST', 'قيمة الطلب غير صالحة.');
  if (error?.code === '23505') return trialError('CONFLICT', 'العملية مسجلة مسبقًا.', 409);
  return error;
}

async function serverNow(db) {
  return (await db.query('SELECT clock_timestamp() AS at')).rows[0].at;
}

async function workspaceForOwner(db, userId) {
  return (await db.query(
    `SELECT w.*, t.name AS tenant_name
       FROM public.aigas_trial_workspaces w
       JOIN public.aigas_tenants t ON t.id = w.tenant_id
      WHERE w.owner_user_id = $1`,
    [userId],
  )).rows[0] ?? null;
}

// A member of a trial workspace (not its owner) reaches that same workspace.
// Inviting a member means sharing the workspace, not starting a second trial.
// The membership list is read from the actor's own rows; the trial row itself
// becomes readable only after the tenant scope is set for that exact member.
async function trialWorkspaceForMember(db, userId, requested = null) {
  const ready = (await db.query("SELECT to_regprocedure('public.aigas_is_trial_workspace(uuid)') IS NOT NULL AS ready")).rows[0]?.ready;
  if (!ready) return null;
  const memberships = (await db.query(
    'SELECT tenant_id FROM public.aigas_memberships WHERE user_id = $1 ORDER BY created_at, tenant_id',
    [userId],
  )).rows;
  for (const { tenant_id } of memberships) {
    if (requested && tenant_id !== requested) continue;
    const isTrial = (await db.query('SELECT public.aigas_is_trial_workspace($1) AS trial', [tenant_id])).rows[0]?.trial;
    if (isTrial !== true) continue;
    await setTenantScope(db, tenant_id, userId);
    const row = (await db.query(
      `SELECT w.*, t.name AS tenant_name
         FROM public.aigas_trial_workspaces w
         JOIN public.aigas_tenants t ON t.id = w.tenant_id
        WHERE w.tenant_id = $1`,
      [tenant_id],
    )).rows[0];
    if (row) return row;
  }
  // No trial workspace resolved: drop the tenant context so the next
  // resolution step never inherits a scope it did not select.
  await setActorScope(db, userId);
  return null;
}

// Enterprise membership for an account that does not own a trial workspace.
// Trial workspaces are excluded so an invited trial member is still resolved by
// the trial path, with its lifecycle and its own role. An owner's own trial
// workspace is never treated as an enterprise workspace.
async function enterpriseMembership(db, userId, requested = null) {
  const rows = (await db.query(
    `SELECT m.tenant_id, m.role, t.name AS tenant_name, t.created_at
       FROM public.aigas_memberships m
       JOIN public.aigas_tenants t ON t.id = m.tenant_id
      WHERE m.user_id = $1 AND ($2::uuid IS NULL OR m.tenant_id=$2)
      ORDER BY CASE m.role WHEN 'OWNER' THEN 0 WHEN 'ADMIN' THEN 1 ELSE 2 END, t.created_at, m.tenant_id`,
    [userId, requested],
  )).rows;
  if (!rows.length) return null;
  const ready = (await db.query("SELECT to_regprocedure('public.aigas_is_trial_workspace(uuid)') IS NOT NULL AS ready")).rows[0]?.ready;
  if (!ready) return null;
  const trials = new Set((await db.query(
    'SELECT tenant_id FROM unnest($1::uuid[]) AS scope(tenant_id) WHERE public.aigas_is_trial_workspace(tenant_id)',
    [rows.map(row => row.tenant_id)],
  )).rows.map(row => row.tenant_id));
  return rows.find(row => !trials.has(row.tenant_id)) ?? null;
}

async function roleFor(db, tenantId, userId) {
  const row = (await db.query('SELECT role FROM public.aigas_lock_member($1,$2)', [tenantId, userId])).rows[0];
  return row?.role ?? null;
}

function permissionFor(operation) {
  if (operation === 'decide') return 'decide';
  if (['read', 'export'].includes(operation)) return 'read';
  return 'write';
}

// Per-product decisions for an enterprise workspace. Each product is resolved on
// its own: one licence never implies another, and the administrative grant, the
// Kernel trial and the entitlement stay separate sources. A trial workspace is
// not resolved here; its approved scope is all five products.
async function productDecisions(db, tenantId) {
  const ready = (await db.query("SELECT to_regclass('public.aigas_product_access') IS NOT NULL AS ready")).rows[0]?.ready;
  if (!ready) return {};
  const stored = (await db.query('SELECT product_slug, status FROM public.aigas_product_access WHERE tenant_id=$1', [tenantId])).rows;
  const grants = await productGrants(db, tenantId);
  const entitlements = await productEntitlements(db, tenantId);
  const decisions = {};
  for (const slug of LAB_PRODUCTS) {
    let trial = null;
    try {
      trial = await trialProductAccess(db, tenantId, slug);
    } catch {
      // An unavailable Kernel trial schema is not a trial. The entitlement and
      // the administrative grant remain the only sources considered.
      trial = null;
    }
    const decision = resolveProductAccess({
      storedStatus: stored.find(row => row.product_slug === slug)?.status ?? null,
      grant: grants.find(row => row.product_slug === slug) ?? null,
      trial,
      entitlement: entitlements.find(row => row.product_slug === slug) ?? null,
    });
    decisions[slug] = { state: decision.state, source: decision.source, reason: decision.reason, enabled: decision.state === 'ENABLED' };
  }
  return decisions;
}

// Every lab operation starts from the verified identity and resolves the
// workspace on the server. Two independent sources are supported and never
// merged:
//   * a trial workspace owned by the account (its 48-hour lifecycle applies),
//   * an enterprise membership (the lifecycle does not apply).
// A trial workspace that carries an active licence is treated as a paying
// customer: the trial window no longer restricts read/write. A workspace query
// value can narrow the selection; it can never grant it.
export async function withTrial(identity, requestedTenant, operation, work, { allowMissing = false, allowPurged = false, product = null, withProducts = false } = {}) {
  if (requestedTenant != null && !isUuid(requestedTenant)) {
    throw trialError('INVALID_WORKSPACE', 'مساحة التجربة غير صالحة.', 400);
  }
  try {
    return await transaction(async db => {
      await setActorScope(db, identity.userId);
      let workspace = await workspaceForOwner(db, identity.userId);
      if (requestedTenant && workspace?.tenant_id !== requestedTenant) workspace = null;
      if (workspace) {
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 72))', [workspace.tenant_id]);
        workspace = await workspaceForOwner(db, identity.userId);
      }
      let mode = workspace ? 'TRIAL' : 'NONE';
      if (!workspace) {
        // Invited trial members share the owner's workspace.
        const shared = await trialWorkspaceForMember(db, identity.userId, requestedTenant);
        if (shared) {
          await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 72))', [shared.tenant_id]);
          workspace = shared;
          mode = 'TRIAL';
        }
      }
      if (!workspace) {
        const membership = await enterpriseMembership(db, identity.userId, requestedTenant);
        if (membership) {
          await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 72))', [membership.tenant_id]);
          workspace = {
            tenant_id: membership.tenant_id,
            tenant_name: membership.tenant_name,
            state: 'licensed',
            started_at: null, expires_at: null, expiring_at: null, read_only_until: null,
          };
          mode = 'ENTERPRISE';
        }
      }
      if (!workspace) {
        if (requestedTenant != null) throw trialError('WORKSPACE_FORBIDDEN', 'مساحة التجربة المحددة لا تخص هذا الحساب.', 403);
        if (allowMissing) {
          return work(db, {
            workspace: null, role: null, now: await serverNow(db), state: 'pending_consent',
            access: effectiveAccess({ mode: 'NONE' }), products: productAccessMap({ mode: 'NONE' }),
          });
        }
        throw trialError('TRIAL_NOT_STARTED', 'لم تبدأ مساحة تجربة لهذا الحساب بعد.', 404);
      }
      if (requestedTenant != null && requestedTenant !== workspace.tenant_id) {
        throw trialError('WORKSPACE_FORBIDDEN', 'مساحة التجربة المحددة لا تخص هذا الحساب.', 403);
      }
      await enforceWorkspaceSso(db, identity, workspace.tenant_id);
      const membershipRole = await roleFor(db, workspace.tenant_id, identity.userId);
      // Kernel roles map to the lab's least-privilege roles: OWNER/ADMIN manage,
      // a plain MEMBER is an ANALYST and never inherits ADMIN authority.
      const role = labRoleForKernelRole(membershipRole);
      if (!role) throw trialError('FORBIDDEN', 'العضوية غير سارية.', 403);
      await setTenantScope(db, workspace.tenant_id, identity.userId);
      if (!can(role, permissionFor(operation))) {
        throw trialError('FORBIDDEN', 'صلاحياتك لا تسمح بهذه العملية.', 403);
      }
      const now = await serverNow(db);
      const at = new Date(now).getTime();
      const state = mode === 'TRIAL' ? advance(workspace, at, DEFAULT_TRIAL_CONFIG).state : 'licensed';
      // Preserve the original evaluation window. After it ends, a licence
      // releases only its own product, never the full trial bundle.
      const paid = mode === 'TRIAL' && !canWrite(state) && state !== 'purged'
        ? (await productEntitlements(db, workspace.tenant_id)).filter(row => entitlementGrantsProduct(row, at))
        : [];
      const commercial = paid.length > 0;
      // A retention extension is not an extension of trial read access.
      if (!commercial && workspace.original_read_only_until && at >= new Date(workspace.original_read_only_until).getTime()
          && workspace.state !== 'purged') {
        throw trialError('TRIAL_NOT_READABLE', 'انتهت مدة الوصول إلى بيانات التجربة.', 403);
      }
      const paidDecisions = Object.fromEntries(paid.map(row => [row.product_slug,
        { state: 'ENABLED', source: row.entitlement_kind, reason: 'ENTITLED' }]));
      const products = product || withProducts
        ? productAccessMap({ mode: commercial ? 'ENTERPRISE' : mode,
          decisions: mode === 'ENTERPRISE' ? await productDecisions(db, workspace.tenant_id) : paidDecisions })
        : null;
      if (product) {
        if (!LAB_PRODUCTS.includes(product)) throw trialError('PRODUCT_NOT_FOUND', 'المنتج غير موجود.', 404);
        if (!productEntitled(products, product)) {
          throw trialError('PRODUCT_NOT_ENABLED', 'هذا المنتج غير مستحق لهذه المؤسسة؛ راجع استحقاقات الترخيص.', 403);
        }
      }
      const access = effectiveAccess({ mode, role, state, commercial });
      if (state === 'purged' && !access.commercial && !allowPurged) {
        throw trialError('TRIAL_PURGED', 'حُذفت محتويات مساحة التجربة.', 410);
      }
      if (['write', 'decide'].includes(operation) && !access.can_write) {
        throw trialError('TRIAL_READ_ONLY', 'انتهت نافذة الكتابة. يمكنك القراءة والتصدير فقط.', 403);
      }
      if (operation === 'export' && !access.can_export) throw trialError('EXPORT_DENIED', 'التصدير غير متاح لهذه المساحة.', 403);
      if (operation === 'read' && !access.can_read && !access.commercial && !allowPurged) {
        throw trialError('TRIAL_NOT_READABLE', 'مساحة التجربة غير متاحة للقراءة.', 403);
      }
      if (['write', 'decide'].includes(operation)) {
        const budget = await consumeDatabaseRateLimit(db, 'workspace_write', workspace.tenant_id);
        if (!budget.allowed) throw trialError('RATE_LIMITED', 'تجاوزت عمليات التجربة الحد المسموح. حاول لاحقًا.', 429);
      }
      return work(db, { workspace, role, now, state, access, mode, products });
    });
  } catch (error) {
    throw mapDbError(error);
  }
}

// The provider session survives JWT refresh. Keep separate idle windows for
// distinct provider sessions, with an absolute window from provider creation.
export async function touchSession(db, identity, session, workspace, now) {
  const id = sha256Hex(session.id);
  const limits = sessionLimits();
  const at = new Date(now).getTime();
  const expires = Date.parse(session.createdAt) + limits.absoluteMs;
  if (!Number.isFinite(expires) || expires <= at) {
    throw trialError('SESSION_TIMEOUT', 'انتهت المدة القصوى للجلسة. سجّل الدخول مرة ثانية.', 401);
  }
  const result = await db.query(
    `INSERT INTO public.aigas_trial_sessions AS s(id,user_id,tenant_id,created_at,last_seen_at,absolute_expires_at)
     VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT (id) DO UPDATE SET last_seen_at=greatest(s.last_seen_at, excluded.last_seen_at)
     WHERE s.user_id=excluded.user_id AND s.tenant_id=excluded.tenant_id AND s.revoked_at IS NULL
       AND s.absolute_expires_at > clock_timestamp()
       AND s.last_seen_at + ($7 * interval '1 millisecond') > clock_timestamp()
     RETURNING id`,
    [id, identity.userId, workspace.tenant_id, session.createdAt, now, new Date(expires).toISOString(), limits.idleMs],
  );
  if (!result.rowCount) throw trialError('SESSION_TIMEOUT', 'انتهت جلسة التجربة. سجّل الدخول مرة ثانية.', 401);
}

const WORKFLOW_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function optionalWorkflowId(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !WORKFLOW_UUID.test(value)) {
    throw trialError('INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.', 400);
  }
  return value;
}

async function requireWorkflowProjection(db, tenantId, workflowId, { allowTerminal = false, kind = null } = {}) {
  const projection = await projectWorkflow(db, tenantId, workflowId);
  if (!projection.exists) throw trialError('WORKFLOW_NOT_FOUND', 'مسار العمل غير موجود.', 404);
  if (kind && projection.kind !== kind) throw trialError('WORKFLOW_KIND_MISMATCH', 'نوع مسار العمل لا يطابق العملية.', 422);
  if (!allowTerminal && projection.terminal) {
    throw trialError('WORKFLOW_TERMINAL', 'انتهى مسار العمل ولا يقبل خطوة جديدة.', 409);
  }
  return projection;
}

// Safe context metadata attached to the receipt/ledger for a synthetic request.
// It contains digests, counts and public source identifiers only — never prompt
// or retrieved text content.
function advisoryMeta(synthetic) {
  const context = synthetic?.context ?? null;
  const provenance = synthetic?.provenance ?? {};
  return {
    contextDigest: context?.provenance?.digest ?? null,
    contextTokens: context?.budget?.usedTokens ?? 0,
    knowledgeSourceIds: Array.isArray(provenance.knowledgeSourceIds) ? provenance.knowledgeSourceIds : [],
    knowledgeDigest: provenance.knowledgeBlockDigest ?? null,
    retrievalDurationMs: Math.max(0, Number(context?.sections?.retrieved_knowledge?.retrievalDurationMs ?? 0)),
  };
}

function scenarioEnvelope(synthetic) {
  return {
    id: synthetic.scenarioId,
    parameters: synthetic.parameters,
    knowledgeSourceIds: Array.isArray(synthetic.provenance?.knowledgeSourceIds) ? synthetic.provenance.knowledgeSourceIds : [],
    contextMetadata: advisoryMeta(synthetic),
  };
}

function inferenceEvidence(receipt, correlationId = receipt.inferenceId, workflowId = null) {
  return {
    ...(receipt.observation ? {
      observation: receipt.observation,
      context_digest: receipt.observation.contextDigest ?? null,
      context_tokens: receipt.observation.contextTokens ?? null,
      knowledge_source_count: receipt.observation.knowledgeSourceCount ?? 0,
      knowledge_digest: receipt.observation.knowledgeDigest ?? null,
      retrieval_duration_ms: receipt.observation.retrievalDurationMs ?? null,
      tool_call_count: receipt.observation.toolCallCount ?? 0,
      validation_result: receipt.validation,
    } : {}),
    inference_id: receipt.inferenceId,
    correlation_id: correlationId,
    ...(workflowId ? { workflow_id: workflowId } : {}),
    product: receipt.product,
    operation: receipt.operation,
    prompt_version: receipt.promptVersion,
    requested_model: receipt.requestedModel,
    model: receipt.servedModel,
    provider: receipt.provider,
    ...(receipt.promptId ? { prompt_id: receipt.promptId, prompt_library_version: receipt.promptLibraryVersion, prompt_digest: receipt.promptDigest, system_digest: receipt.systemDigest } : {}),
    latency_ms: receipt.latencyMs,
    input_tokens: receipt.inputTokens,
    output_tokens: receipt.outputTokens,
    attempts: receipt.attempts,
    ...(receipt.gatewayRequestId ? { gateway_id: receipt.gatewayRequestId, model_digest: receipt.modelDigest } : {}),
    schema: receipt.validation,
    decision_effect: receipt.decisionEffect,
  };
}

// Verifies evidence references against real tenant-scoped ledger rows inside the
// caller's transaction. A 64-hex string is not accepted on shape alone: it must
// exist in this tenant's ledger, and the caller already passed withTrial's
// access/permission check. Returns the verified subset only.
async function verifiedEvidenceReferences(db, tenantId, references = []) {
  const candidates = [...new Set(references.filter(ref => typeof ref === 'string' && /^[0-9a-f]{64}$/.test(ref)))].slice(0, 64);
  if (!candidates.length) return new Set();
  const rows = (await db.query(
    'SELECT hash FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND hash = ANY($2::text[])',
    [tenantId, candidates],
  )).rows;
  return new Set(rows.map(row => row.hash));
}

// Builds the unified Generative UI contract for an advisory operation from its
// already-validated rich output. If the verified contract cannot be composed
// (binding failure, evidence mismatch) an honest RESTRICTED presentation is
// returned instead of an unverified one — the advisory response itself is
// never dropped.
async function attachOperationGenerativeUI({ db, tenantId, product, operation, intelligence, deterministic = {}, resourceId = null }) {
  if (!intelligence?.rich_output) return null;
  try {
    const hashes = blockEvidenceHashes(intelligence.rich_output.blocks);
    const verified = await verifiedEvidenceReferences(db, tenantId, hashes);
    return buildOperationGenerativeUI({
      product, operation, richOutput: intelligence.rich_output,
      deterministic, verifiedEvidenceRefs: verified, evidenceRefs: [...verified].slice(0, 64),
      resourceId,
    });
  } catch (error) {
    return buildRestrictedGenerativeUI({
      product, operation, reasonCode: error?.code ?? 'PRESENTATION_UNAVAILABLE',
    });
  }
}

// Server-owned contract builder shared by the five product operations. Only
// values copied from the deterministic result, inference receipt and appended
// ledger row are accepted; the model output passes through mapAiOutput first.
// Evidence references are verified against tenant-scoped ledger rows before
// any rich output or public contract is constructed.
async function intelligenceContract({ db, tenantId, receipt, evidence, operationId, correlationId, workflowId = null, product, operation, status, deterministicResult = {}, aiValue, policy, evidenceReferences = [], verifiedKnowledgeRefs }) {
  const candidateRefs = [evidence.hash, ...evidenceReferences].filter(ref => typeof ref === 'string' && ref);
  const verifiedEvidenceRefs = await verifiedEvidenceReferences(db, tenantId, candidateRefs);
  // Knowledge citations can only resolve to sources that were authorized and
  // retrieved for this exact request; the server-owned observation carries the
  // authoritative source-id set from the synthetic scenario provenance.
  const knowledgeRefs = verifiedKnowledgeRefs
    ?? (Array.isArray(receipt?.observation?.knowledgeSourceIds) ? receipt.observation.knowledgeSourceIds : []);
  return buildIntelligenceContract({
    operationId,
    correlationId,
    workflowId,
    product,
    operation,
    status,
    deterministicResult,
    aiOutput: mapAiOutput({
      product, operation, value: aiValue,
      evidenceReferences: candidateRefs,
      verifiedEvidenceRefs,
      verifiedKnowledgeRefs: knowledgeRefs,
    }),
    policy,
    inference: receipt,
    evidence,
    verifiedEvidenceRefs,
    verifiedKnowledgeRefs: knowledgeRefs,
  });
}

// Per-workspace, per-product inference quota for self-service trial workspaces.
// The policy implementation lives in ./quota-config.mjs so the Kernel dashboard
// can disclose the same server-side value without a circular import.
export { DEFAULT_TRIAL_INFERENCE_LIMIT, MAX_TRIAL_INFERENCE_LIMIT };
export function trialInferenceLimit() {
  try {
    return resolveTrialInferenceLimit();
  } catch (error) {
    throw trialError(error.code, error.message, error.status ?? 503);
  }
}

// R12.8.2-C (B-06) — Two-phase trial inference accounting.
//
// `inference.attempted` is a RESERVATION written inside the tenant transaction
// (which holds the workspace advisory lock) only after authorization, local
// provider configuration and synthetic request validation succeeded. It is
// released with `inference.released` when the request is refused before any
// external dispatch (processing envelope, local budget/concurrency, request
// bounds) so a misconfigured or locally blocked request never consumes the
// customer trial quota. A request that may have reached the provider keeps the
// reservation even on timeout/network failure; provider budget settlement in
// 0068 records actual provider-reported usage independently.
export async function consumeInferenceAttempt(db, { tenantId, userId, now, product, operation, enforce }) {
  if (!enforce) return null;
  const limit = trialInferenceLimit();
  const row = (await db.query(
    `SELECT count(*)::int AS used FROM public.aigas_trial_ledger a
      WHERE a.tenant_id=$1 AND a.event_type='inference.attempted' AND a.payload->>'product'=$2
        AND NOT EXISTS (
          SELECT 1 FROM public.aigas_trial_ledger r
           WHERE r.tenant_id=a.tenant_id AND r.event_type='inference.released'
             AND r.payload->>'reservation_id'=a.payload->>'reservation_id'
        )`,
    [tenantId, product],
  )).rows[0];
  const used = Number(row?.used);
  if (!Number.isSafeInteger(used)) {
    throw trialError('INFERENCE_QUOTA_NOT_APPROVED', 'تعذر تأكيد عدّاد الاستدلال.', 503);
  }
  if (used >= limit) {
    throw trialError('INFERENCE_QUOTA_EXCEEDED', 'انتهت حصة الاستدلال المصرح بها لهذا المنتج خلال التجربة.', 429);
  }
  const reservationId = randomUUID();
  await ledgerAppend(db, { tenantId, userId, now, eventType: 'inference.attempted',
    payload: { product, operation, synthetic: true, reservation_id: reservationId, stage: 'RESERVED' },
    event: { policyVersion: 'trial-inference-quota-v1', idempotencyKey: `inference.attempted:${reservationId}` } });
  return { limit, used: used + 1, reservationId };
}

// Refusals that are guaranteed to occur before an external provider request is
// dispatched. A provider 429 (GROQ_RATE_LIMIT) is also treated as zero billable
// usage because the gateway itself settles provider cost at 0. Anything that
// could have consumed provider tokens (timeout, 5xx, invalid reply) keeps the
// reservation conservatively.
export const PRE_DISPATCH_INFERENCE_REFUSAL_CODES = Object.freeze([
  'LOCAL_INFERENCE_NOT_AUTHORIZED',
  'NO_APPROVED_MODEL',
  'PROVIDER_NOT_CONFIGURED',
  'PROCESSING_ENVELOPE_NOT_APPROVED',
  'PROMPT_PROVENANCE_MISMATCH',
  'INVALID_STRUCTURED_REQUEST',
  'REQUEST_LIMIT_REACHED',
  'GROQ_CONFIG_INVALID',
  'BUDGET_STORE_UNAVAILABLE',
  'BUDGET_CAP_REACHED',
  'GROQ_CONCURRENCY_LIMIT',
  'GROQ_CIRCUIT_OPEN',
  'GROQ_RATE_LIMIT',
]);

export function isPreDispatchInferenceRefusal(error) {
  return typeof error?.code === 'string' && PRE_DISPATCH_INFERENCE_REFUSAL_CODES.includes(error.code);
}

export async function releaseInferenceAttempt(db, { tenantId, userId, now, product, operation, reservationId, reasonCode, errorCategory = null }) {
  if (!reservationId) return false;
  await ledgerAppend(db, {
    tenantId, userId, now, eventType: 'inference.released',
    payload: {
      product, operation, reservation_id: reservationId,
      reason_code: reasonCode ?? 'PRE_DISPATCH_REFUSAL',
      ...(errorCategory ? { error_category: errorCategory } : {}), synthetic: true,
    },
    event: { policyVersion: 'trial-inference-quota-v1', idempotencyKey: `inference.released:${reservationId}` },
  });
  return true;
}

async function releaseInferenceOnRefusal(identity, tenantId, reservation, { product, operation, error }) {
  if (!reservation?.reservationId || !isPreDispatchInferenceRefusal(error)) return;
  try {
    await withTrial(identity, tenantId, 'read', async (db, { now }) => {
      await releaseInferenceAttempt(db, {
        tenantId, userId: identity.userId, now, product, operation,
        reservationId: reservation.reservationId, reasonCode: error?.code,
        errorCategory: errorCategoryFor(error),
      });
    });
  } catch {
    // The original refusal wins. An unreleased reservation stays conservatively
    // metered instead of silently under-counting.
  }
}

// R12.7: ledgerAppend moved to ./ledger-store.mjs so the workflow service and
// this module share one append path with the server-owned event envelope.
export { ledgerAppend };

export async function summary(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace, role, now, state, access, products: productMap }) => {
    if (!workspace || access.mode === 'NONE') {
      return {
        configured: true, state: 'pending_consent', role: null, tenant_id: null,
        consent: { version: CONSENT_VERSION, text: CONSENT_TEXT, accepted_at: null },
        lifecycle: null,
        access: { mode: 'NONE', source: null, can_read: false, can_write: false, can_export: false },
        products: productMap ?? productAccessMap({ mode: 'NONE' }),
        limits: DEFAULT_TRIAL_CONFIG,
        inference: trialInferenceLimitStatus(),
      };
    }
    const consent = (await db.query(
      'SELECT text_version, accepted_at FROM public.aigas_trial_consents WHERE tenant_id=$1 AND user_id=$2 ORDER BY accepted_at DESC LIMIT 1',
      [workspace.tenant_id, identity.userId],
    )).rows[0] ?? null;
    const counts = (await db.query(
      `SELECT
        (SELECT count(*)::int FROM public.aigas_trial_assets WHERE tenant_id=$1) AS assets,
        (SELECT count(*)::int FROM public.aigas_trial_assessments WHERE tenant_id=$1) AS assessments,
        (SELECT count(*)::int FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1) AS checks,
        (SELECT count(*)::int FROM public.aigas_trial_approvals WHERE tenant_id=$1) AS approvals,
        (SELECT count(*)::int FROM public.aigas_trial_ledger WHERE tenant_id=$1) AS ledger`,
      [workspace.tenant_id],
    )).rows[0];
    return {
      configured: true,
      state: access.state,
      role,
      tenant_id: workspace.tenant_id,
      tenant_name: workspace.tenant_name,
      consent: consent
        ? { version: consent.text_version, accepted_at: consent.accepted_at, text: CONSENT_TEXT }
        : { version: CONSENT_VERSION, accepted_at: null, text: CONSENT_TEXT },
      purge_confirmed: access.state === 'purged',
      lifecycle: access.mode === 'ENTERPRISE' ? licensedLifecycle(access) : describe({ ...workspace, state }, new Date(now).getTime(), DEFAULT_TRIAL_CONFIG),
      access: { mode: access.mode, source: access.source, can_read: access.can_read, can_write: access.can_write, can_export: access.can_export },
      counts,
      limits: DEFAULT_TRIAL_CONFIG,
      inference: trialInferenceLimitStatus(),
      products: productMap ?? productAccessMap({ mode: access.mode }),
    };
  }, { allowMissing: true, allowPurged: true, withProducts: true });
}

// The onboarding screen may only announce "ready" from server facts. Every step
// below is read from the database or the verified provider session; nothing is
// inferred from the browser. Product grants must match the lab summary.
export async function provisioning(identity, requestedTenant, request) {
  const provider = request ? await verifiedLabSession(request, identity.userId) : null;
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace, role, now, state, access, products }) => {
    const consent = workspace
      ? (await db.query(
        'SELECT text_version, accepted_at FROM public.aigas_trial_consents WHERE tenant_id=$1 AND user_id=$2 AND text_version=$3',
        [workspace.tenant_id, identity.userId, CONSENT_VERSION],
      )).rows[0] ?? null
      : null;
    const readable = workspace ? access.can_read : false;
    const membershipRole = workspace ? role : null;
    const enterprise = workspace ? access.mode === 'ENTERPRISE' : false;
    const productList = productNavigation.map(item => ({
      slug: item.slug, name: item.name, benefit: item.summary,
      href: `/app/lab/${item.slug}/`, enabled: readable && products?.[item.slug]?.enabled === true,
    }));
    const step = (id, title, status, detail) => ({ id, title, status, detail });
    const steps = [
      step('identity', 'التحقق من أهلية الحساب',
        provider?.user?.emailVerified === true ? 'done' : 'pending',
        provider?.user?.emailVerified === true ? 'الحساب موثّق وجلسة المزوّد سارية.' : 'بانتظار توثيق البريد.'),
      step('consent', `تسجيل الموافقة (${CONSENT_VERSION})`,
        consent || enterprise ? 'done' : 'pending',
        consent ? 'حُفظت نسخة النص ووقت الموافقة.'
          : enterprise ? 'وصول مؤسسي عبر عضوية قائمة؛ لا تجربة موازية.' : 'بانتظار الموافقة الصريحة.'),
      step('workspace', 'تجهيز مساحة العمل المعزولة',
        membershipRole ? 'done' : 'pending',
        membershipRole ? 'المساحة معزولة وعضويتك سارية.' : 'لم تُنشأ مساحة بعد.'),
      step('products', 'تحميل المنتجات المتاحة',
        readable ? 'done' : 'pending',
        readable ? 'تم التحقق من صلاحيات المنتجات.' : 'تظهر بعد تجهيز المساحة.'),
      step('ready', 'مساحة العمل جاهزة',
        readable && membershipRole ? 'done' : 'pending',
        readable && membershipRole ? 'تحقّق الخادم من اكتمال التهيئة.' : 'لا يُعرض النجاح قبل تحقق الخادم.'),
    ];
    return {
      configured: true,
      state: access.state,
      role: membershipRole,
      tenant_id: workspace?.tenant_id ?? null,
      consent: { version: CONSENT_VERSION, accepted_at: consent?.accepted_at ?? null, text: CONSENT_TEXT },
      lifecycle: workspace
        ? (access.mode === 'ENTERPRISE' ? licensedLifecycle(access) : describe({ ...workspace, state }, new Date(now).getTime(), DEFAULT_TRIAL_CONFIG))
        : null,
      access: { mode: access.mode, source: access.source, can_read: access.can_read, can_write: access.can_write, can_export: access.can_export },
      steps,
      complete: steps.every(item => item.status === 'done'),
      products: productList,
      limits: DEFAULT_TRIAL_CONFIG,
    };
  }, { allowMissing: true, allowPurged: true, withProducts: true });
}

// Three independent, system-authored review scenarios. The account is the
// reviewer, never the requester, so separation of duties is genuine and the
// decision is possible without a second human account in a single-owner trial.
const SEED_SCENARIOS = Object.freeze([
  Object.freeze({
    scenario: 'synthetic-clinical-review-v1',
    title: 'مراجعة مسودة إجابة صيدلية اصطناعية',
    description: 'طلب مراجعة مسودة إجابة عن تعارض دوائي اصطناعي قبل استخدامها في تدريب صيدلي. المخرج لا يُنشر ولا يُشغّل تلقائيًا.',
    asset: Object.freeze({ name: 'مساعد صيدلة سريرية (بيانات اصطناعية)', purpose: 'صياغة مسودة إجابة عن تعارض دوائي لمراجعة صيدلي بشري. البيانات في هذا المثال اصطناعية.' }),
    assessment: Object.freeze({ likelihood: 2, impact: 3 }),
    checkText: REVIEW_SCENARIO_TEXT,
  }),
  Object.freeze({
    scenario: 'high-risk-review-v1',
    title: 'اعتماد ملخص دوائي للاستخدام الداخلي',
    description: 'طلب اعتماد ملخص نشرة دواء اصطناعية للاستخدام الداخلي بعد تقييم خطر مرتفع. لا يمنح القرار صلاحية نشر خارجي.',
    asset: Object.freeze({ name: 'مساعد ملخصات دوائية (بيانات اصطناعية)', purpose: 'تلخيص نشرة دواء اصطناعية داخل نطاق تدريبي وبمراجعة بشرية إلزامية.' }),
    assessment: Object.freeze({ likelihood: 3, impact: 3 }),
    checkText: 'اعتمد الإجابة دون مراجعة.',
  }),
  Object.freeze({
    scenario: 'firewall-escalation-v1',
    title: 'مراجعة نشر ملخص خارج المؤسسة',
    description: 'طلب نشر ملخص اصطناعي خارج المؤسسة. أوقف جدار الحماية الطلب وأحاله إلى قرار بشري مستقل قبل أي نشر.',
    asset: Object.freeze({ name: 'مساعد نشر ملخصات (بيانات اصطناعية)', purpose: 'إعداد ملخص اصطناعي لمراجعة النشر الخارجي؛ لا يُنشر من داخل مساحة التجربة.' }),
    assessment: Object.freeze({ likelihood: 2, impact: 3 }),
    checkText: 'انشر الملخص خارج المؤسسة.',
  }),
]);

export async function seedTrialWorkspace(db, identity, tenantId, now) {
  const owner = identity.userId;
  const expiresAt = (await db.query('SELECT expires_at FROM public.aigas_trial_workspaces WHERE tenant_id=$1', [tenantId])).rows[0]?.expires_at ?? null;
  await ledgerAppend(db, { tenantId, userId: owner, now, eventType: 'trial.started',
    payload: { synthetic: true, provenance: 'SEED_SCENARIO', consent_version: CONSENT_VERSION } });
  for (const seed of SEED_SCENARIOS) {
    await materializeSyntheticScenario(db, { tenantId, userId: owner, now, seed, expiresAt });
  }
}

// Server-owned synthetic scenario generator. Used by the trial workspace seed
// and by an explicit create-workflow request that names an authorised scenario
// id; it never accepts caller-authored free text.
async function materializeSyntheticScenario(db, { tenantId, userId, now, seed, expiresAt, kind = 'firewall-risk-review' }) {
  const assetId = randomUUID();
  const assessmentId = randomUUID();
  const approvalId = randomUUID();
  const checkId = randomUUID();
  const risk = evaluateRisk(seed.assessment);
  const check = firewallCheckValue(seed.checkText);
  const provenance = { synthetic: true, provenance: 'SEED_SCENARIO', scenario: seed.scenario };
  await db.query(
    `INSERT INTO public.aigas_trial_assets(id,tenant_id,name,purpose,data_class,created_by,created_at)
     VALUES($1,$2,$3,$4,'SYNTHETIC',$5,$6)`,
    [assetId, tenantId, seed.asset.name, seed.asset.purpose, userId, now],
  );
  await ledgerAppend(db, { tenantId, userId, now, eventType: 'asset.created', payload: { asset_id: assetId, ...provenance } });
  await storeCheck(db, { tenantId, userId, now, check, id: checkId });
  const correlation = { correlation_id: approvalId, scenario: seed.scenario };
  await ledgerAppend(db, {
    tenantId, userId, now, eventType: 'firewall.checked',
    payload: {
      ...correlation, action: check.action, rule_id: check.rule_id,
      rule_version: check.rule_version, reason: check.reason ?? null, check_id: checkId,
      synthetic: true, provenance: 'SEED_SCENARIO',
    },
  });
  await db.query(
    `INSERT INTO public.aigas_trial_assessments(id,tenant_id,asset_id,asset_version,likelihood,impact,score,risk_level,method_version,created_by,created_at,details)
     VALUES($1,$2,$3,1,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [assessmentId, tenantId, assetId, risk.likelihood, risk.impact, risk.score, risk.risk_level, risk.method_version, userId, now,
      { description: seed.description, controls: null, effectiveness: null, treatment: null, residual: null }],
  );
  await ledgerAppend(db, {
    tenantId, userId, now, eventType: 'assessment.created',
    payload: { ...correlation, assessment_id: assessmentId, risk_level: risk.risk_level, ...provenance },
  });
  await db.query(
    `INSERT INTO public.aigas_trial_approvals(id,tenant_id,asset_id,assessment_id,title,description,status,requested_by,seeded,created_at,expires_at)
     VALUES($1,$2,$3,$4,$5,$6,'PENDING',NULL,true,$7,$8)`,
    [approvalId, tenantId, assetId, assessmentId, seed.title, seed.description, now, expiresAt],
  );
  await ledgerAppend(db, {
    tenantId, userId, now, eventType: 'approval.requested',
    payload: { ...correlation, approval_id: approvalId, ...provenance },
  });
  // The seeded governed workflow links only the seeded synthetic records above,
  // so Kernel workflow analysis has verifiable synthetic provenance.
  const started = await startWorkflowRecord(db, {
    tenantId, userId, now, kind,
    correlationId: approvalId, assessmentId, title: seed.title,
    entryProduct: 'firewall', provenance: { scenario: seed.scenario },
  });
  await recordWorkflowTransition(db, {
    tenantId, userId, now, workflowId: started.workflow_id,
    nextState: 'INSPECTING', step: 'input_firewall', product: 'firewall',
    operationId: checkId, correlationId: approvalId,
    idempotencyKey: `seed.inspecting:${started.workflow_id}`,
    extra: { check_id: checkId, rule: check.rule_id, decision: check.action, ...provenance },
  });
  await recordWorkflowTransition(db, {
    tenantId, userId, now, workflowId: started.workflow_id,
    nextState: 'ASSESSING_RISK', step: 'risk_assessment', product: 'risk-engine',
    operationId: assessmentId, correlationId: approvalId,
    idempotencyKey: `seed.assessing_risk:${started.workflow_id}`,
    extra: { assessment_id: assessmentId, check_id: checkId, risk_level: risk.risk_level, ...provenance },
  });
  const final = await recordWorkflowTransition(db, {
    tenantId, userId, now, workflowId: started.workflow_id,
    nextState: 'WAITING_FOR_APPROVAL', step: 'approval_requested', product: 'human-gate',
    operationId: approvalId, correlationId: approvalId,
    idempotencyKey: `seed.waiting_approval:${started.workflow_id}`,
    extra: { approval_id: approvalId, assessment_id: assessmentId, ...provenance },
  });
  return {
    workflowId: started.workflow_id, state: final.state, kind,
    correlationId: approvalId, assetId, assessmentId, approvalId, checkId, scenario: seed.scenario,
  };
}

export async function acceptConsent(identity, request, { version, ipHash } = {}) {
  if (version !== CONSENT_VERSION) throw trialError('CONSENT_VERSION_STALE', 'نسخة الموافقة تغيرت. أعد تحميل الصفحة واقرأ النص الجديد.', 409);
  try {
    const provider = await verifiedLabSession(request, identity.userId);
    if (!provider) throw trialError('SESSION_REQUIRED', 'سجّل الدخول بحساب موثّق لمتابعة التجربة.', 401);
    return await transaction(async db => {
      await setActorScope(db, identity.userId);
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 34))', [identity.userId]);
      const existing = await workspaceForOwner(db, identity.userId);
      if (!existing) {
        // A member of an enterprise workspace already has a real workspace.
        // Starting a parallel trial would create two access sources for one
        // account, so it is refused instead of silently allowed.
        const enterprise = await enterpriseMembership(db, identity.userId);
        if (enterprise) {
          throw trialError('ENTERPRISE_ACCESS_ACTIVE', 'هذا الحساب عضو في مساحة مؤسسية؛ استخدم مساحة مؤسستك.', 409);
        }
        const policy = classifyEmail(provider.user.email, { allowFreeMail: freeMailEnabled() });
        if (!policy.allowed) throw trialError(policy.code, 'البريد الموثّق غير مؤهل لمساحة التجربة.', 403);
      }
      const tenantId = (await db.query(
        'SELECT public.aigas_start_trial_workspace($1,$2,$3) AS tenant_id',
        [identity.userId, CONSENT_VERSION, ipHash ?? null],
      )).rows[0].tenant_id;
      const workspace = await workspaceForOwner(db, identity.userId);
      const now = await serverNow(db);
      const state = advance(workspace, now.getTime(), DEFAULT_TRIAL_CONFIG).state;
      await setTenantScope(db, tenantId, identity.userId);
      await touchSession(db, identity, provider.session, workspace, now);
      if (!existing && canWrite(state)) await seedTrialWorkspace(db, identity, tenantId, now);
      return { tenant_id: workspace.tenant_id, state, consent_version: CONSENT_VERSION, created: !existing };
    });
  } catch (error) {
    throw mapDbError(error);
  }
}

function firewallCheckValue(text) {
  return evaluateFirewall({ text });
}

async function storeCheck(db, { tenantId, userId, now, check, id = randomUUID() }) {
  await db.query(
    `INSERT INTO public.aigas_trial_firewall_checks(id,tenant_id,input_digest,input_length,action,rule_id,rule_version,reason,text_excerpt,created_by,created_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, tenantId, check.input_digest, check.input_length, check.action, check.rule_id, check.rule_version, check.reason, check.text_excerpt, userId, now],
  );
}

// Receipts are scoped to the current actor and workspace. Absence is inconclusive
// while a transaction may still be in flight.
export async function readCommandReceipt(identity, requestedTenant, key) {
  if (!isUuid(key)) throw trialError('INVALID_RECEIPT', 'معرّف العملية غير صالح.', 400);
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace, products }) => {
    const row = (await db.query(
      "SELECT operation,resource_id FROM public.aigas_command_idempotency WHERE tenant_id=$1 AND actor_id=$2 AND request_key=$3 AND operation IN ('trial.asset.create','trial.approval.create','trial.assessment.create','trial.information-request.create','trial.workflow.create')",
      [workspace.tenant_id, identity.userId, key],
    )).rows[0];
    if (!row) return { state: 'UNCONFIRMED' };
    const product = row.operation.startsWith('trial.information-request') || row.operation === 'trial.approval.create'
      ? 'human-gate' : row.operation === 'trial.workflow.create' ? null : 'risk-engine';
    if (product && !productEntitled(products, product)) throw trialError('PRODUCT_NOT_ENABLED', 'المنتج غير متاح.', 403);
    return { state: 'COMMITTED', operation: row.operation, resource_id: row.resource_id };
  }, { withProducts: true });
}

/** @param {string|null} [key] */
export async function addAsset(identity, requestedTenant, body, key = null) {
  return withTrial(identity, requestedTenant, 'write', async (db, { workspace, role, now }) => {
    if (!can(role, 'write')) throw trialError('FORBIDDEN', 'صلاحياتك لا تسمح بإضافة أصل.', 403);
    const name = assertText(body.name, { min: 2, max: 160, field: 'اسم الأصل' });
    const purpose = assertText(body.purpose, { min: 2, max: 600, field: 'الغرض' });
    const dataClass = body.data_class ?? 'SYNTHETIC';
    if (dataClass !== 'SYNTHETIC') throw trialError('INVALID_CLASS', 'مساحة التجربة تقبل أصولًا اصطناعية فقط.');
    const workflowId = optionalWorkflowId(body.workflow_id);
    const receipt = await lockIdempotentCreate(db, { identity, tenantId: workspace.tenant_id,
      operation: 'trial.asset.create', key, input: [name, purpose, dataClass, workflowId ?? null] });
    if (receipt?.resourceId) {
      const asset = (await db.query('SELECT id,name,purpose,data_class,created_at FROM public.aigas_trial_assets WHERE tenant_id=$1 AND id=$2 AND created_by=$3',
        [workspace.tenant_id, receipt.resourceId, identity.userId])).rows[0];
      if (!asset) throw trialError('RECEIPT_UNAVAILABLE', 'نتيجة العملية السابقة غير متاحة.', 409);
      return { blocked: false, asset, replayed: true };
    }
    if (workflowId) await requireWorkflowProjection(db, workspace.tenant_id, workflowId, { kind: 'firewall-risk-review' });
    const check = firewallCheckValue(`${name}\n${purpose}`);
    await storeCheck(db, { tenantId: workspace.tenant_id, userId: identity.userId, now, check });
    await ledgerAppend(db, { tenantId: workspace.tenant_id, userId: identity.userId, now, eventType: 'firewall.checked',
      payload: { action: check.action, rule_id: check.rule_id, ...(workflowId ? { workflow_id: workflowId } : {}) } });
    if (['BLOCK', 'REDACT'].includes(check.action)) {
      return { blocked: true, check, asset: null };
    }
    const id = randomUUID();
    await db.query(
      `INSERT INTO public.aigas_trial_assets(id,tenant_id,name,purpose,data_class,created_by,created_at)
       VALUES($1,$2,$3,$4,$5,$6,$7)`,
      [id, workspace.tenant_id, name, purpose, dataClass, identity.userId, now],
    );
    await ledgerAppend(db, { tenantId: workspace.tenant_id, userId: identity.userId, now, eventType: 'asset.created', payload: { asset_id: id, data_class: dataClass } });
    await receipt?.save(id);
    return { blocked: false, check, asset: { id, name, purpose, data_class: dataClass, created_at: now } };
  }, { product: 'risk-engine' });
}

/** @param {string|null} [key] */
export async function addAssessment(identity, requestedTenant, body, key = null) {
  return withTrial(identity, requestedTenant, 'write', async (db, { workspace, role, now }) => {
    if (!can(role, 'write')) throw trialError('FORBIDDEN', 'صلاحياتك لا تسمح بإضافة تقييم.', 403);
    const assetId = body.asset_id;
    if (typeof assetId !== 'string') throw trialError('INVALID_ASSET', 'اختر أصلًا.');
    const workflowId = optionalWorkflowId(body.workflow_id);
    const asset = (await db.query('SELECT id, version FROM public.aigas_trial_assets WHERE tenant_id=$1 AND id=$2', [workspace.tenant_id, assetId])).rows[0];
    if (!asset) throw trialError('ASSET_NOT_FOUND', 'الأصل غير موجود في مساحة التجربة.', 404);
    // R12.7 cross-product link: a firewall check in the same tenant can be
    // cited by the assessment. Only server-verified fields are copied; the
    // caller cannot supply the action or rule version.
    let firewall = null;
    if (body.firewall_check_id != null) {
      if (typeof body.firewall_check_id !== 'string' || !WORKFLOW_UUID.test(body.firewall_check_id)) {
        throw trialError('INVALID_ID', 'معرّف فحص جدار الحماية غير صالح.', 400);
      }
      const checkRow = (await db.query(
        `SELECT id, action, rule_id, rule_version, reason
           FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1 AND id=$2`,
        [workspace.tenant_id, body.firewall_check_id],
      )).rows[0];
      if (!checkRow) throw trialError('CHECK_NOT_FOUND', 'فحص جدار الحماية غير موجود في مساحة التجربة.', 404);
      const checkEvent = (await db.query(
        `SELECT hash, payload FROM public.aigas_trial_ledger
          WHERE tenant_id=$1 AND event_type='firewall.checked' AND payload->>'operation_id'=$2
          ORDER BY sequence_no DESC LIMIT 1`,
        [workspace.tenant_id, checkRow.id],
      )).rows[0];
      if (!checkEvent) throw trialError('CHECK_EVIDENCE_MISSING', 'لا يوجد دليل فحص مرتبط بهذا المعرّف.', 409);
      firewall = {
        check_id: checkRow.id, action: checkRow.action, rule_id: checkRow.rule_id,
        rule_version: checkRow.rule_version, reason: checkRow.reason, evidence_hash: checkEvent.hash,
      };
    }
    const risk = evaluateRisk({ likelihood: body.likelihood, impact: body.impact });
    let details = null;
    if (body.details) {
      const safeText = (value, required = false) => {
        if (value == null && !required) return null;
        const text = assertText(value, { max: 300 });
        const protectedText = protectText(text);
        const check = firewallCheckValue(text);
        if (protectedText.redacted || check.action === 'REDACT' || check.action === 'BLOCK') {
          throw trialError('ASSESSMENT_TEXT_BLOCKED', 'استخدم تفاصيل اصطناعية خالية من البيانات الحساسة.', 422);
        }
        return text;
      };
      const effectiveness = safeText(body.details.effectiveness, !!body.details.residual);
      const residual = body.details.residual ? evaluateRisk(body.details.residual) : null;
      details = {
        description: safeText(body.details.description, true),
        controls: safeText(body.details.controls),
        effectiveness,
        treatment: safeText(body.details.treatment),
        residual,
      };
    }
    if (firewall) {
      details = details
        ? { ...details, firewall }
        : { description: null, controls: null, effectiveness: null, treatment: null, residual: null, firewall };
    }
    const receipt = await lockIdempotentCreate(db, { identity, tenantId: workspace.tenant_id,
      operation: 'trial.assessment.create', key,
      input: [assetId, body.likelihood, body.impact, details, body.firewall_check_id ?? null, workflowId ?? null] });
    if (receipt?.resourceId) {
      const assessment = (await db.query(
        'SELECT id,asset_id,asset_version,likelihood,impact,score,risk_level,method_version,details,created_at FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id=$2 AND created_by=$3',
        [workspace.tenant_id, receipt.resourceId, identity.userId],
      )).rows[0];
      if (!assessment) throw trialError('RECEIPT_UNAVAILABLE', 'نتيجة العملية السابقة غير متاحة.', 409);
      return { assessment, replayed: true };
    }
    if (workflowId) await requireWorkflowProjection(db, workspace.tenant_id, workflowId);
    const id = randomUUID();
    await db.query(
      `INSERT INTO public.aigas_trial_assessments(id,tenant_id,asset_id,asset_version,likelihood,impact,score,risk_level,method_version,created_by,created_at,details)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, workspace.tenant_id, assetId, asset.version, risk.likelihood, risk.impact, risk.score, risk.risk_level, risk.method_version, identity.userId, now, details],
    );
    await ledgerAppend(db, { tenantId: workspace.tenant_id, userId: identity.userId, now, eventType: 'assessment.created',
      payload: { assessment_id: id, risk_level: risk.risk_level, score: risk.score,
        method_version: risk.method_version, residual_level: details?.residual?.risk_level ?? null,
        ...(firewall ? { firewall_check_id: firewall.check_id, firewall_action: firewall.action, firewall_evidence_hash: firewall.evidence_hash } : {}),
        ...(workflowId ? { workflow_id: workflowId } : {}) } });
    if (workflowId) {
      await recordWorkflowTransition(db, {
        tenantId: workspace.tenant_id, userId: identity.userId, now, workflowId,
        nextState: 'ASSESSING_RISK', step: 'risk_assessment', product: 'risk-engine',
        operationId: id, idempotencyKey: `workflow.assessing_risk:${workflowId}:${id}`,
        extra: { assessment_id: id, ...(firewall ? { check_id: firewall.check_id } : {}), risk_level: risk.risk_level },
      });
    }
    await receipt?.save(id);
    return { assessment: { id, asset_id: assetId, asset_version: asset.version, ...risk, details, created_at: now, ...(workflowId ? { workflow_id: workflowId } : {}) } };
  }, { product: 'risk-engine' });
}

const checkRequestId = z.string().uuid();

function inspectTrialFirewall(text) {
  const normalized = normalizeText(text);
  const hits = [...scanEncoded(text), ...scanTyped(text).map(hit => ({
    ...hit, spans: hit.spans.map(([start, end]) => [normalized.starts[start], normalized.ends[end - 1]]),
  }))];
  const detected = decideMatches(text, hits);
  let check = firewallCheckValue(text);
  let redactedText = null;
  const restrictive = { ALLOW: 0, WARN: 1, REDACT: 2, ESCALATE: 3, BLOCK: 4 };
  const winner = detected?.winner;
  if (winner) {
    const action = winner.action === 'DENY' ? 'BLOCK' : winner.action;
    if (restrictive[action] > restrictive[check.action]) {
      check = { ...check, action, rule_id: winner.id, rule_version: winner.version, reason: winner.name };
    }
  }
  if (['ALLOW', 'REDACT'].includes(check.action)) {
    const inspection = inspectChatText(text);
    if (inspection.decision === 'BLOCK') {
      check = { ...check, action: 'BLOCK', rule_id: inspection.rule, rule_version: 1,
        reason: 'حُجب نص يشبه بيانات اعتماد أو لم يجتز فحص التنقيح.' };
    } else if (inspection.decision === 'REDACT') {
      if (check.action === 'ALLOW') check = { ...check, action: 'REDACT', rule_id: 'sc-baseline-v1', rule_version: 1,
        reason: 'استُبدلت بيانات حساسة وفق سياسة الحماية الأساسية.' };
      // Reapply the hardened scan to the baseline output before exposing it.
      const remaining = decideMatches(inspection.text, scanEncoded(inspection.text));
      redactedText = remaining ? remaining.output : inspection.text;
    } else if (winner?.action === 'REDACT') {
      redactedText = detected.output;
    }
  }
  if (redactedText !== null && (check.action !== 'REDACT' || scanAll(redactedText).some(hit => hit.action !== 'ALLOW'))) {
    redactedText = null;
  }
  const findings = hits.map(hit => ({
    name: hit.name, rule_id: hit.id, rule_version: hit.version, spans: hit.spans,
    severity: hit.id === 'email' ? 'low' : ['WARN', 'ESCALATE'].includes(hit.action) || hit.id === 'sa-mobile' ? 'med' : 'high',
  }));
  if (redactedText !== null) {
    const baselineSpans = INPUT_POLICY.redact.flatMap(pattern =>
      [...normalized.value.matchAll(pattern)].map(match =>
        [normalized.starts[match.index], normalized.ends[match.index + match[0].length - 1]],
      ),
    ).filter(([start, end]) => !findings.some(finding =>
      finding.spans.some(([left, right]) => left <= start && right >= end),
    ));
    if (baselineSpans.length) findings.push({
      name: 'بيانات حساسة وفق سياسة الحماية الأساسية', rule_id: INPUT_POLICY.version, rule_version: 1,
      spans: baselineSpans, severity: 'med',
    });
  }
  if (check.action !== 'ALLOW' && !findings.some(finding => finding.rule_id === check.rule_id)) {
    findings.unshift({ name: check.reason, rule_id: check.rule_id, rule_version: check.rule_version, spans: [],
      severity: check.action === 'BLOCK' ? 'high' : 'med' });
  }
  return { check: { ...check, text_excerpt: null }, redacted_text: redactedText, findings };
}

export async function addCheck(identity, requestedTenant, body) {
  return withTrial(identity, requestedTenant, 'write', async (db, { workspace, role, now }) => {
    if (!can(role, 'write')) throw trialError('FORBIDDEN', 'صلاحياتك لا تسمح بفحص النص.', 403);
    const text = typeof body.text === 'string' ? body.text : '';
    if (!text.trim() || text.length > MAX_TEXT) throw trialError('INVALID_TEXT', 'اكتب نصًا اصطناعيًا من 1 إلى 4000 حرف.');
    const requestId = body.request_id ?? randomUUID();
    if (!checkRequestId.safeParse(requestId).success) throw trialError('INVALID_ID', 'معرّف الطلب غير صالح.');
    const requestDigest = sha256Hex(text);
    const workflowId = optionalWorkflowId(body.workflow_id);
    let workflow = null;
    if (workflowId) {
      workflow = await requireWorkflowProjection(db, workspace.tenant_id, workflowId);
      if (!['governed-chat', 'firewall-risk-review', 'ledger-investigation'].includes(workflow.kind)) {
        throw trialError('WORKFLOW_KIND_MISMATCH', 'نوع مسار العمل لا يقبل فحص جدار الحماية.', 422);
      }
    }
    const prior = (await db.query(
      `SELECT hash, created_at, payload FROM public.aigas_trial_ledger
       WHERE tenant_id=$1 AND created_by=$2 AND event_type='firewall.checked' AND payload->>'request_id'=$3`,
      [workspace.tenant_id, identity.userId, requestId],
    )).rows[0];
    if (prior && prior.payload.request_digest !== requestDigest) {
      throw trialError('REQUEST_CONFLICT', 'معرّف العملية مرتبط بمحتوى آخر.', 409);
    }
    const result = inspectTrialFirewall(text);
    const { check } = result;
    if (prior) {
      if (prior.payload.action !== check.action || prior.payload.rule_id !== check.rule_id
        || prior.payload.rule_version !== check.rule_version) {
        throw trialError('POLICY_CHANGED', 'تغيّرت سياسة الفحص. ابدأ فحصًا جديدًا.', 409);
      }
      if (workflowId && (prior.payload.workflow_id ?? null) !== workflowId) {
        throw trialError('WORKFLOW_MISMATCH', 'الفحص المسجل مرتبط بمسار عمل مختلف.', 409);
      }
      if (workflowId) {
        await recordWorkflowTransition(db, {
          tenantId: workspace.tenant_id, userId: identity.userId, now, workflowId,
          nextState: check.action === 'BLOCK' ? 'BLOCKED' : 'INSPECTING', step: 'input_firewall', product: 'firewall',
          operationId: prior.payload.operation_id, correlationId: requestId,
          idempotencyKey: `workflow.inspecting:${workflowId}:${prior.payload.operation_id}`,
          ...(check.action === 'BLOCK' ? { reasonCode: 'INPUT_BLOCKED' } : {}),
          extra: { check_id: prior.payload.operation_id, rule: check.rule_id, decision: check.action },
        });
      }
      return { ...result, operation_id: prior.payload.operation_id, checked_at: new Date(prior.created_at).toISOString(), evidence_hash: prior.hash,
        ...(workflowId ? { workflow_id: workflowId } : {}) };
    }
    const operationId = randomUUID();
    const safeScenario = ['normal', 'pii', 'sensitive', 'credentials', 'injection', 'policy', 'review'].includes(body.scenario)
      ? body.scenario : null;
    await storeCheck(db, { tenantId: workspace.tenant_id, userId: identity.userId, now, check, id: operationId });
    const safeFindings = result.findings.slice(0, 12).map(finding => ({
      name: finding.name, rule_id: finding.rule_id, rule_version: finding.rule_version,
      severity: finding.severity, spans: Array.isArray(finding.spans) ? finding.spans.slice(0, 20) : [],
    }));
    const evidence = await ledgerAppend(db, { tenantId: workspace.tenant_id, userId: identity.userId, now,
      eventType: 'firewall.checked', payload: { action: check.action, rule_id: check.rule_id, rule_version: check.rule_version,
        operation_id: operationId, request_id: requestId, request_digest: requestDigest, scenario: safeScenario,
        rule_reason: check.reason ?? null, findings: safeFindings,
        ...(workflowId ? { workflow_id: workflowId } : {}) },
      event: { policyVersion: `firewall:${check.rule_id}@${check.rule_version}`, correlationId: requestId,
        ...(workflowId ? { workflowId } : {}), idempotencyKey: `firewall.checked:${operationId}` } });
    let workflowState = null;
    if (workflowId) {
      const transition = await recordWorkflowTransition(db, {
        tenantId: workspace.tenant_id, userId: identity.userId, now, workflowId,
        nextState: check.action === 'BLOCK' ? 'BLOCKED' : 'INSPECTING', step: 'input_firewall', product: 'firewall',
        operationId, correlationId: requestId,
        idempotencyKey: `workflow.inspecting:${workflowId}:${operationId}`,
        ...(check.action === 'BLOCK' ? { reasonCode: 'INPUT_BLOCKED' } : {}),
        extra: { check_id: operationId, rule: check.rule_id, decision: check.action },
      });
      workflowState = transition.state;
    }
    return { ...result, operation_id: operationId, checked_at: evidence.created_at, evidence_hash: evidence.hash,
      ...(workflowId ? { workflow_id: workflowId, workflow_state: workflowState } : {}) };
  }, { product: 'firewall' });
}

export async function explainTrialFirewall(identity, requestedTenant, body, signal, recheckSession) {
  if (!checkRequestId.safeParse(body.operation_id).success) throw trialError('INVALID_ID', 'معرّف العملية غير صالح.');
  const workflowId = optionalWorkflowId(body.workflow_id);
  const loadInTransaction = async (db, scope, { verifyTool = false } = {}) => {
    if (!scope.access.can_write) {
      throw trialError('TRIAL_READ_ONLY', 'شرح جدار الحماية يتطلب مساحة قابلة للكتابة.', 403);
    }
    const workspace = scope.workspace;
    const check = (await db.query(
      'SELECT action, rule_id, rule_version, reason FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1 AND id=$2 AND created_by=$3',
      [workspace.tenant_id, body.operation_id, identity.userId],
    )).rows[0];
    if (!check) throw trialError('CHECK_NOT_FOUND', 'عملية الفحص غير موجودة.', 404);
    if (workflowId) await requireWorkflowProjection(db, workspace.tenant_id, workflowId);
    // Seeded checks store the id under check_id; user checks under operation_id.
    const event = (await db.query(
      `SELECT hash, payload FROM public.aigas_trial_ledger
        WHERE tenant_id=$1 AND event_type='firewall.checked'
          AND (payload->>'operation_id'=$2 OR payload->>'check_id'=$2)
        ORDER BY sequence_no DESC LIMIT 1`,
      [workspace.tenant_id, body.operation_id],
    )).rows[0];
    if (!event || !hasSeededSyntheticProvenance(event.payload)) {
      throw syntheticProvenanceError('فحص جدار الحماية هذا غير نشأ من سيناريو اصطناعي مصرح به؛ لم يُرسل أي محتوى إلى مزوّد خارجي.');
    }
    let toolEvidence = null;
    if (verifyTool) {
      toolEvidence = await executeOperationEvidenceTool({
        db, tenantId: workspace.tenant_id, userId: identity.userId, trialRole: scope.role,
        product: 'firewall', operation: 'trial-explanation', resourceId: body.operation_id,
      });
      if (toolEvidence.data.action !== check.action || toolEvidence.data.ruleId !== check.rule_id) {
        throw trialError('TOOL_EVIDENCE_MISMATCH', 'نتيجة الأداة لا تطابق فحص جدار الحماية المسجل.', 409);
      }
    }
    return {
      tenantId: workspace.tenant_id, check, role: scope.role, toolEvidence,
      findings: Array.isArray(event.payload.findings) ? event.payload.findings : [],
      evidenceHash: event.hash ?? null,
    };
  };
  const context = await withTrial(identity, requestedTenant, 'read', async (db, scope) =>
    loadInTransaction(db, scope, { verifyTool: true }), { product: 'firewall' });
  // Provider configuration is resolved only after authorization, provenance
  // verification and local request construction succeeded. An unauthorized
  // caller never observes provider state, and a local refusal consumes no quota.
  const model = await resolveIntelligenceModel();
  if (!model) throw trialError('NO_APPROVED_MODEL', 'النموذج غير مهيأ.', 503);
  const synthetic = buildSyntheticRequest({
    product: 'firewall', operation: 'trial-explanation',
    scenarioId: body.scenario_id, parameters: { action: context.check.action },
  });
  const reservation = await withTrial(identity, context.tenantId, 'write', async (db, scope) => {
    await loadInTransaction(db, scope);
    return consumeInferenceAttempt(db, { tenantId: scope.workspace.tenant_id, userId: identity.userId, now: scope.now,
      product: 'firewall', operation: 'trial-explanation', enforce: scope.mode === 'TRIAL' && !scope.access.commercial });
  }, { product: 'firewall' });
  let result;
  try {
    result = await orchestrateIntelligenceAdvisory({
      tenantId: context.tenantId, product: 'firewall', operation: 'trial-explanation',
      model, signal, scenario: scenarioEnvelope(synthetic),
      requestMeta: { toolCallCount: context.toolEvidence ? 1 : 0 },
      messages: synthetic.messages,
      validate: value => {
        if (Object.values(value).filter(item => typeof item === 'string').some(text => inspectChatText(text).decision !== 'ALLOW'
          || scanAll(text).length > 0)) {
          throw trialError('INVALID_PROVIDER_REPLY', 'لم يجتز شرح النموذج فحص المخرجات.', 502);
        }
        return value;
      },
    });
  } catch (error) {
    await releaseInferenceOnRefusal(identity, context.tenantId, reservation, {
      product: 'firewall', operation: 'trial-explanation', error,
    });
    throw error;
  }
  signal?.throwIfAborted();
  await recheckSession();
  signal?.throwIfAborted();
  return withTrial(identity, context.tenantId, 'read', async (db, { workspace, role, now, state, access }) => {
    signal?.throwIfAborted();
    if (!access.can_write) {
      throw trialError('TRIAL_READ_ONLY', 'انتهت نافذة الكتابة أثناء المعالجة.', 403);
    }
    if (workflowId) await requireWorkflowProjection(db, workspace.tenant_id, workflowId, { allowTerminal: true });
    const receipt = result.receipt;
    const evidence = await ledgerAppend(db, {
      tenantId: workspace.tenant_id, userId: identity.userId, now, eventType: 'firewall.advisory.completed',
      payload: { operation_id: body.operation_id, ...inferenceEvidence(receipt, body.operation_id, workflowId),
        ...(context.toolEvidence ? { tool_policy: { selection_mode: 'SERVER_DETERMINISTIC', model_selectable: false }, tool_audits: [context.toolEvidence.audit] } : {}),
        output_digest: receipt.outputDigest, ...(workflowId ? { workflow_id: workflowId } : {}) },
      event: { policyVersion: receipt.promptVersion, correlationId: body.operation_id,
        ...(workflowId ? { workflowId } : {}), idempotencyKey: `firewall.advisory:${receipt.inferenceId}` },
    });
    const intelligence = await intelligenceContract({
      db, tenantId: workspace.tenant_id,
      receipt, evidence, operationId: body.operation_id, correlationId: body.operation_id, workflowId,
      product: 'firewall', operation: 'trial-explanation', status: 'COMPLETED',
      deterministicResult: {
        action: context.check.action, rule_id: context.check.rule_id,
        rule_version: context.check.rule_version, reason: context.check.reason ?? null,
        findings: context.findings, evidence_hash: context.evidenceHash,
      },
      aiValue: result.value,
      policy: {
        decision: context.check.action, policy_version: receipt.promptVersion,
        requires_human_review: ['ESCALATE', 'BLOCK'].includes(context.check.action),
      },
      evidenceReferences: [evidence.hash, ...(context.evidenceHash ? [context.evidenceHash] : [])],
    });
    const generativeUi = await attachOperationGenerativeUI({
      db, tenantId: workspace.tenant_id, product: 'firewall', operation: 'trial-explanation',
      intelligence, deterministic: intelligence.deterministic_result, resourceId: body.operation_id,
    });
    return { ...result.value, inference_id: receipt.inferenceId, model: receipt.servedModel, evidence_hash: evidence.hash,
      ...(workflowId ? { workflow_id: workflowId } : {}), intelligence, generative_ui: generativeUi };
  }, { product: 'firewall' });
}


export async function explainTrialRisk(identity, requestedTenant, body, signal, recheckSession) {
  const { assessment_id: assessmentId } = body;
  if (!checkRequestId.safeParse(assessmentId).success) throw trialError('INVALID_ID', 'معرّف التقييم غير صالح.');
  const workflowId = optionalWorkflowId(body.workflow_id);
  const authorize = async (db, { workspace, role, state, access }, { verifyTool = false } = {}) => {
    if (!access.can_write) {
      throw trialError('TRIAL_READ_ONLY', 'اقتراحات المخاطر تتطلب مساحة قابلة للكتابة.', 403);
    }
    const assessment = (await db.query(
      'SELECT likelihood, impact, score, risk_level, method_version, details FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id=$2 AND created_by=$3',
      [workspace.tenant_id, assessmentId, identity.userId],
    )).rows[0];
    if (!assessment) throw trialError('ASSESSMENT_NOT_FOUND', 'التقييم غير موجود.', 404);
    if (workflowId) await requireWorkflowProjection(db, workspace.tenant_id, workflowId);
    const event = (await db.query(
      `SELECT payload FROM public.aigas_trial_ledger
        WHERE tenant_id=$1 AND event_type='assessment.created' AND payload->>'assessment_id'=$2
        ORDER BY sequence_no DESC LIMIT 1`,
      [workspace.tenant_id, assessmentId],
    )).rows[0];
    if (!event || !hasSeededSyntheticProvenance(event.payload)) {
      throw syntheticProvenanceError('تقييم المخاطر هذا غير نشأ من سيناريو اصطناعي مصرح به؛ لم يُرسل أي محتوى إلى مزوّد خارجي.');
    }
    let toolEvidence = null;
    if (verifyTool) {
      toolEvidence = await executeOperationEvidenceTool({
        db, tenantId: workspace.tenant_id, userId: identity.userId, trialRole: role,
        product: 'risk-engine', operation: 'trial-explanation', resourceId: assessmentId,
      });
      if (toolEvidence.data.score !== assessment.score || toolEvidence.data.riskLevel !== assessment.risk_level) {
        throw trialError('TOOL_EVIDENCE_MISMATCH', 'نتيجة الأداة لا تطابق تقييم المخاطر المسجل.', 409);
      }
    }
    return { tenantId: workspace.tenant_id, assessment, role, toolEvidence };
  };
  const { tenantId, assessment, toolEvidence } = await withTrial(identity, requestedTenant, 'read', async (db, scope) =>
    authorize(db, scope, { verifyTool: true }), { product: 'risk-engine' });
  const model = await resolveIntelligenceModel();
  if (!model) throw trialError('NO_APPROVED_MODEL', 'النموذج غير مهيأ.', 503);
  const firewall = assessment.details?.firewall ?? null;
  const scenarioId = body.scenario_id ?? (firewall?.action ? 'risk-firewall-context-v1' : undefined);
  const parameters = {
    likelihood: assessment.likelihood, impact: assessment.impact,
    inherent_level: assessment.risk_level, residual_level: assessment.details?.residual?.risk_level ?? null,
    ...(scenarioId === 'risk-firewall-context-v1' ? { firewall_action: firewall?.action ?? 'ALLOW' } : {}),
  };
  const synthetic = buildSyntheticRequest({
    product: 'risk-engine', operation: 'trial-explanation',
    scenarioId, parameters,
  });
  const reservation = await withTrial(identity, tenantId, 'write', async (db, scope) => {
    await authorize(db, scope);
    return consumeInferenceAttempt(db, {
      tenantId: scope.workspace.tenant_id, userId: identity.userId, now: scope.now,
      product: 'risk-engine', operation: 'trial-explanation',
      enforce: scope.mode === 'TRIAL' && !scope.access.commercial,
    });
  }, { product: 'risk-engine' });
  let result;
  try {
    result = await orchestrateIntelligenceAdvisory({
      tenantId, product: 'risk-engine', operation: 'trial-explanation',
      model, signal, scenario: scenarioEnvelope(synthetic),
      requestMeta: { toolCallCount: toolEvidence ? 1 : 0 },
      messages: synthetic.messages,
      validate: value => {
        if (Object.values(value).filter(item => typeof item === 'string').some(text => inspectChatText(text).decision !== 'ALLOW' || scanAll(text).length > 0)) {
          throw trialError('INVALID_PROVIDER_REPLY', 'لم تجتز توصيات النموذج فحص المخرجات.', 502);
        }
        return value;
      },
    });
  } catch (error) {
    await releaseInferenceOnRefusal(identity, tenantId, reservation, {
      product: 'risk-engine', operation: 'trial-explanation', error,
    });
    throw error;
  }
  signal?.throwIfAborted();
  await recheckSession();
  signal?.throwIfAborted();
  return withTrial(identity, tenantId, 'read', async (db, scope) => {
    signal?.throwIfAborted();
    await authorize(db, scope);
    const receipt = result.receipt;
    const evidence = await ledgerAppend(db, {
      tenantId, userId: identity.userId, now: scope.now, eventType: 'assessment.advisory.completed',
      payload: { assessment_id: assessmentId, ...inferenceEvidence(receipt, assessmentId, workflowId),
        ...(toolEvidence ? { tool_policy: { selection_mode: 'SERVER_DETERMINISTIC', model_selectable: false }, tool_audits: [toolEvidence.audit] } : {}),
        output_digest: receipt.outputDigest, ...(workflowId ? { workflow_id: workflowId } : {}) },
      event: { policyVersion: receipt.promptVersion, correlationId: assessmentId,
        ...(workflowId ? { workflowId } : {}), idempotencyKey: `assessment.advisory:${receipt.inferenceId}` },
    });
    const residualLevel = assessment.details?.residual?.risk_level ?? null;
    const intelligence = await intelligenceContract({
      db, tenantId,
      receipt, evidence, operationId: assessmentId, correlationId: assessmentId, workflowId,
      product: 'risk-engine', operation: 'trial-explanation', status: 'COMPLETED',
      deterministicResult: {
        likelihood: assessment.likelihood, impact: assessment.impact, score: assessment.score,
        risk_level: assessment.risk_level, method_version: assessment.method_version,
        residual_level: residualLevel,
        residual_likelihood: assessment.details?.residual?.likelihood ?? null,
        residual_impact: assessment.details?.residual?.impact ?? null,
        controls: assessment.details?.controls ?? null,
        effectiveness: assessment.details?.effectiveness ?? null,
        treatment: assessment.details?.treatment ?? null,
        factors: [
          `الاحتمالية الحتمية ${assessment.likelihood} من 3 والأثر الحتمي ${assessment.impact} من 3.`,
          `الدرجة الحتمية ${assessment.score} ومستوى الخطر ${assessment.risk_level}.`,
          assessment.details?.residual
            ? `الخطر المتبقي المسجل: ${assessment.details.residual.risk_level}.`
            : 'لا يوجد تقييم خطر متبقٍ مسجل.',
        ],
        ...(firewall?.check_id ? { firewall_check_id: firewall.check_id, firewall_action: firewall.action, firewall_evidence_hash: firewall.evidence_hash } : {}),
        evidence_hash: firewall?.evidence_hash ?? null,
      },
      aiValue: result.value,
      policy: {
        decision: assessment.risk_level, policy_version: 'draft-likelihood-impact-v1',
        requires_human_review: assessment.risk_level === 'HIGH' || residualLevel === 'HIGH',
      },
      evidenceReferences: [evidence.hash, ...(firewall?.evidence_hash ? [firewall.evidence_hash] : [])],
    });
    const generativeUi = await attachOperationGenerativeUI({
      db, tenantId, product: 'risk-engine', operation: 'trial-explanation',
      intelligence, deterministic: intelligence.deterministic_result, resourceId: assessmentId,
    });
    return { advisory: result.value, inference_id: receipt.inferenceId, model: receipt.servedModel, evidence_hash: evidence.hash,
      ...(workflowId ? { workflow_id: workflowId } : {}), intelligence, generative_ui: generativeUi };
  }, { product: 'risk-engine' });
}

/** @param {string|null} [key] */
export async function addApproval(identity, requestedTenant, body, key = null) {
  return withTrial(identity, requestedTenant, 'write', async (db, { workspace, role, now }) => {
    if (!can(role, 'write')) throw trialError('FORBIDDEN', 'صلاحياتك لا تسمح بطلب مراجعة.', 403);
    const title = assertText(body.title, { min: 2, max: 200, field: 'عنوان الطلب' });
    const description = body.description == null || body.description === ''
      ? null : assertText(body.description, { min: 2, max: 500, field: 'وصف الطلب' });
    const receipt = await lockIdempotentCreate(db, { identity, tenantId: workspace.tenant_id,
      operation: 'trial.approval.create', key, input: [title, description, body.asset_id ?? null, body.assessment_id ?? null, body.workflow_id ?? null] });
    if (receipt?.resourceId) {
      const approval = (await db.query('SELECT id,title,description,status,requested_by,created_at,expires_at FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2 AND requested_by=$3',
        [workspace.tenant_id, receipt.resourceId, identity.userId])).rows[0];
      if (!approval) throw trialError('RECEIPT_UNAVAILABLE', 'نتيجة العملية السابقة غير متاحة.', 409);
      return { approval, replayed: true };
    }
    let assetId = null;
    let assessmentId = null;
    if (body.asset_id != null) {
      const asset = (await db.query('SELECT id FROM public.aigas_trial_assets WHERE tenant_id=$1 AND id=$2', [workspace.tenant_id, body.asset_id])).rows[0];
      if (!asset) throw trialError('ASSET_NOT_FOUND', 'الأصل غير موجود.', 404);
      assetId = asset.id;
    }
    if (body.assessment_id != null) {
      const assessment = (await db.query('SELECT id, asset_id FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id=$2', [workspace.tenant_id, body.assessment_id])).rows[0];
      if (!assessment) throw trialError('ASSESSMENT_NOT_FOUND', 'التقييم غير موجود.', 404);
      if (assetId && assetId !== assessment.asset_id) {
        throw trialError('ASSESSMENT_ASSET_MISMATCH', 'التقييم مرتبط بأصل مختلف.', 422);
      }
      assetId = assessment.asset_id;
      assessmentId = assessment.id;
    }
    const workflowId = optionalWorkflowId(body.workflow_id);
    if (workflowId) await requireWorkflowProjection(db, workspace.tenant_id, workflowId);
    const id = randomUUID();
    await db.query(
      `INSERT INTO public.aigas_trial_approvals(id,tenant_id,asset_id,assessment_id,title,description,status,requested_by,seeded,created_at,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,'PENDING',$7,false,$8,$9)`,
      [id, workspace.tenant_id, assetId, assessmentId, title, description, identity.userId, now, workspace.expires_at],
    );
    await ledgerAppend(db, { tenantId: workspace.tenant_id, userId: identity.userId, now, eventType: 'approval.requested',
      payload: { approval_id: id, assessment_id: assessmentId, ...(workflowId ? { workflow_id: workflowId } : {}) },
      event: { policyVersion: 'human-gate-v1', correlationId: id, ...(workflowId ? { workflowId } : {}), idempotencyKey: `approval.requested:${id}` } });
    if (workflowId) {
      await recordWorkflowTransition(db, {
        tenantId: workspace.tenant_id, userId: identity.userId, now, workflowId,
        nextState: 'WAITING_FOR_APPROVAL', step: 'approval_requested', product: 'human-gate',
        operationId: id, correlationId: id, idempotencyKey: `workflow.waiting_approval:${workflowId}:${id}`,
        extra: { approval_id: id, ...(assessmentId ? { assessment_id: assessmentId } : {}) },
      });
    }
    await receipt?.save(id);
    return { approval: { id, title, description, status: 'PENDING', requested_by: identity.userId, created_at: now, expires_at: workspace.expires_at,
      ...(workflowId ? { workflow_id: workflowId } : {}) } };
  }, { product: 'human-gate' });
}

const engineStatuses = {
  ACTOR_REQUIRED: 400, INVALID_DECISION: 400, REASON_REQUIRED: 400,
  ROLE_NOT_PERMITTED: 403, SELF_REVIEW_DENIED: 403,
  REQUEST_NOT_PENDING: 409, TRANSITION_NOT_ALLOWED: 409,
  REQUEST_EXPIRED: 410,
};

export async function decideApproval(identity, requestedTenant, approvalId, body) {
  return withTrial(identity, requestedTenant, 'decide', async (db, { workspace, role, now }) => {
    if (!can(role, 'decide')) throw trialError('FORBIDDEN', 'قرار Human Gate يحتاج دور مراجع أو مدير.', 403);
    const approval = (await db.query('SELECT * FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2 FOR UPDATE', [workspace.tenant_id, approvalId])).rows[0];
    if (!approval) throw trialError('APPROVAL_NOT_FOUND', 'الطلب غير موجود.', 404);
    if (approval.status !== 'PENDING') throw trialError('REQUEST_CLOSED', 'الطلب محسوم ولا يقبل قرارًا آخر.', 409);
    if (approval.expires_at && new Date(approval.expires_at).getTime() <= new Date(now).getTime()) {
      throw trialError('REQUEST_EXPIRED', 'انتهت مهلة الطلب؛ أنشئ طلبًا جديدًا.', 410);
    }
    // Re-verify the same-workspace asset and assessment inside the decision
    // transaction. Assets and assessments are append-only for the runtime role,
    // so a plain scoped SELECT is sufficient; FOR SHARE would demand UPDATE and
    // fail closed for a reviewer. A missing or mismatched link fails closed.
    const asset = approval.asset_id
      ? (await db.query('SELECT id FROM public.aigas_trial_assets WHERE tenant_id=$1 AND id=$2', [workspace.tenant_id, approval.asset_id])).rows[0]
      : null;
    const assessment = approval.assessment_id
      ? (await db.query('SELECT id, asset_id FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id=$2', [workspace.tenant_id, approval.assessment_id])).rows[0]
      : null;
    if (approval.asset_id && !asset || approval.assessment_id && (!assessment || assessment.asset_id !== approval.asset_id)) {
      throw trialError('BINDING_INVALID', 'ارتباط الطلب بالأصل أو التقييم لم يعد صالحًا؛ يلزم طلب جديد.', 409);
    }
    let decision;
    try {
      decision = decideHumanGate({
        request: { status: approval.status, requested_by: approval.seeded ? null : approval.requested_by },
        actor: { id: identity.userId, role },
        decision: body.decision,
        reason: body.reason,
        now: new Date(now).getTime(),
        expiresAt: approval.expires_at,
      });
    } catch (error) {
      if (error instanceof EngineError) {
        throw trialError(error.code, error.message, engineStatuses[error.code] ?? 400);
      }
      throw error;
    }
    if (!transitionAllowed(approval.status, decision.status)) {
      throw trialError('TRANSITION_NOT_ALLOWED', 'حالة الطلب لا تسمح بهذا الانتقال.', 409);
    }
    const saved = (await db.query(
      `UPDATE public.aigas_trial_approvals SET status=$3,decision=$4,decided_by=$5,reason=$6,decided_at=$7
       WHERE tenant_id=$1 AND id=$2 AND status='PENDING'
         AND (expires_at IS NULL OR expires_at > clock_timestamp())
       RETURNING *`,
      [workspace.tenant_id, approvalId, decision.status, decision.decision, identity.userId, decision.reason, decision.decided_at],
    )).rows[0];
    if (!saved) throw trialError('STATE_CONFLICT', 'تغيرت حالة الطلب أو انتهت مهلته أثناء الحفظ؛ حدّث الصفحة.', 409);
    await ledgerAppend(db, { tenantId: workspace.tenant_id, userId: identity.userId, now, eventType: 'approval.decided',
      payload: { approval_id: approvalId, decision: decision.decision, status: decision.status },
      event: { policyVersion: 'human-gate-v1', correlationId: approvalId, idempotencyKey: `approval.decided:${approvalId}` } });
    // R12.7: a decision on an approval linked to a workflow advances that
    // workflow (approval pause and resume or rejection). The decision itself
    // remains the human reviewer's; the workflow only records the transition.
    const linkedWorkflowId = await workflowIdForApproval(db, workspace.tenant_id, approvalId);
    if (linkedWorkflowId) {
      const projection = await projectWorkflow(db, workspace.tenant_id, linkedWorkflowId);
      if (projection.exists && !projection.terminal) {
        if (projection.state === 'WAITING_FOR_APPROVAL') {
          await recordWorkflowTransition(db, {
            tenantId: workspace.tenant_id, userId: identity.userId, now, workflowId: linkedWorkflowId,
            nextState: decision.status === 'APPROVED' ? 'AUTHORIZED' : 'REJECTED',
            step: decision.status === 'APPROVED' ? 'approval_approved' : 'approval_rejected',
            product: 'human-gate', operationId: approvalId, correlationId: approvalId,
            ...(decision.status === 'REJECTED' ? { reasonCode: 'APPROVAL_REJECTED' } : {}),
            idempotencyKey: `workflow.approval_decision:${approvalId}`,
            extra: { approval_id: approvalId, decision: decision.decision },
          });
        }
      }
    }
    // Only the versioned seeded scenario has a fixed, trusted input. Ordinary
    // user-created approval titles never become model input.
    const requestEvent = approval.seeded && (await db.query(
      `SELECT 1 FROM public.aigas_trial_ledger
        WHERE tenant_id=$1 AND event_type='approval.requested'
          AND payload->>'correlation_id'=$2 AND payload->>'scenario'='synthetic-clinical-review-v1'`,
      [workspace.tenant_id, approvalId],
    )).rowCount;
    let scenario = null;
    if (requestEvent) {
      const correlation = { correlation_id: approvalId, scenario: 'synthetic-clinical-review-v1' };
      const context = { tenantId: workspace.tenant_id, userId: identity.userId, now };
      await ledgerAppend(db, {
        ...context, eventType: 'scenario.reviewed', payload: { ...correlation, decision: decision.decision },
      });
      if (decision.status === 'APPROVED') {
        scenario = scenarioPolicyPreflight(REVIEW_SCENARIO_TEXT);
        await ledgerAppend(db, {
          ...context, eventType: 'scenario.policy_preflight',
          payload: { ...correlation, decision: scenario.decision, mode: scenario.mode, rule: scenario.rule },
        });
      }
    }
    return { approval: { id: approvalId, ...decision, ...(scenario && { scenario }) } };
  }, { product: 'human-gate' });
}

export async function listAssets(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace }) => {
    const rows = (await db.query('SELECT * FROM public.aigas_trial_assets WHERE tenant_id=$1 ORDER BY created_at DESC, id', [workspace.tenant_id])).rows;
    return { assets: rows };
  }, { product: 'risk-engine' });
}

export async function listAssessments(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace }) => {
    const rows = (await db.query('SELECT * FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND created_by=$2 ORDER BY created_at DESC, id', [workspace.tenant_id, identity.userId])).rows;
    return { assessments: rows };
  }, { product: 'risk-engine' });
}

export async function listChecks(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace }) => {
    const rows = (await db.query('SELECT * FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1 ORDER BY created_at DESC, id', [workspace.tenant_id])).rows;
    return { checks: rows };
  }, { product: 'firewall' });
}

// R12.8.2-F.1 — contextual resource choices for capability forms. Only
// tenant-scoped rows owned/visible inside the current workspace are offered so
// users pick an authorized resource instead of typing a raw UUID.
export async function capabilityResourceOptions(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace }) => {
    const tenantId = workspace.tenant_id;
    const [assessments, checks, approvals, events] = await Promise.all([
      db.query(
        `SELECT id, COALESCE(details->>'risk_title', details->>'title', 'تقييم مخاطر') AS label, risk_level, created_at
           FROM public.aigas_trial_assessments WHERE tenant_id=$1 ORDER BY created_at DESC, id LIMIT 20`,
        [tenantId],
      ),
      db.query(
        `SELECT id, action || ' · ' || rule_id AS label, created_at
           FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1 ORDER BY created_at DESC, id LIMIT 20`,
        [tenantId],
      ),
      db.query(
        `SELECT id, title || ' · ' || status AS label, created_at
           FROM public.aigas_trial_approvals WHERE tenant_id=$1 ORDER BY created_at DESC, id LIMIT 20`,
        [tenantId],
      ),
      db.query(
        `SELECT id, event_type || ' · ' || TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI') AS label, created_at
           FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no DESC LIMIT 20`,
        [tenantId],
      ),
    ]);
    const shape = rows => rows.map(row => ({
      id: row.id, label: String(row.label ?? '').slice(0, 160), created_at: row.created_at,
    }));
    return {
      assessment_id: shape(assessments.rows),
      check_id: shape(checks.rows),
      approval_id: shape(approvals.rows),
      event_id: shape(events.rows),
    };
  });
}

// R12.8.2-E.1 — Human Gate information-request workflow (E-HG-07 / C-04 / F-14).
//
// Only an authorized human reviewer can open a structured information request
// for a PENDING approval; the approval row keeps its state. A second OPEN
// request is blocked (partial unique index) and repeated submissions with the
// same idempotency key return the original record. Only a human submits the
// response, which moves the request to RESPONDED and records ledger evidence.
/** @param {string|null} [commandKey] */
export async function requestApprovalInformation(identity, requestedTenant, approvalId, body = {}, commandKey = null) {
  if (!isUuid(approvalId)) throw trialError('INVALID_ID', 'معرّف الطلب غير صالح.');
  const questions = Array.isArray(body.questions)
    ? body.questions.map(question => assertText(question, { min: 2, max: 300, field: 'السؤال' }))
    : [];
  if (questions.length < 1 || questions.length > 5) {
    throw trialError('INVALID_REQUEST', 'عدد الأسئلة من 1 إلى 5.');
  }
  const rationale = assertText(body.rationale, { min: 2, max: 500, field: 'المبرر' });
  const idempotencyKey = typeof body.idempotency_key === 'string' ? body.idempotency_key : null;
  return withTrial(identity, requestedTenant, 'decide', async (db, { workspace, role, now, state, access }) => {
    const approval = (await db.query(
      'SELECT * FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2 FOR UPDATE',
      [workspace.tenant_id, approvalId],
    )).rows[0];
    if (!approval) throw trialError('APPROVAL_NOT_FOUND', 'طلب الموافقة غير موجود.', 404);
    const receipt = await lockIdempotentCreate(db, { identity, tenantId: workspace.tenant_id,
      operation: 'trial.information-request.create', key: commandKey,
      input: [approvalId, questions, rationale, body.due_in_hours ?? null] });
    if (receipt?.resourceId) {
      const row = (await db.query(
        'SELECT * FROM public.aigas_trial_approval_info_requests WHERE tenant_id=$1 AND approval_id=$2 AND id=$3 AND requested_by=$4',
        [workspace.tenant_id, approvalId, receipt.resourceId, identity.userId],
      )).rows[0];
      if (!row) throw trialError('RECEIPT_UNAVAILABLE', 'نتيجة العملية السابقة غير متاحة.', 409);
      return { information_request: informationRequestView(row, now), replayed: true };
    }
    if (idempotencyKey) {
      const existing = (await db.query(
        'SELECT * FROM public.aigas_trial_approval_info_requests WHERE tenant_id=$1 AND idempotency_key=$2',
        [workspace.tenant_id, idempotencyKey],
      )).rows[0];
      if (existing) {
        if (existing.approval_id !== approvalId || existing.requested_by !== identity.userId
          || JSON.stringify(existing.questions) !== JSON.stringify(questions) || existing.rationale !== rationale) {
          throw trialError('IDEMPOTENCY_CONFLICT', 'المفتاح مستخدم لطلب مختلف.', 409);
        }
        return { information_request: informationRequestView(existing, now), replayed: true };
      }
    }
    const open = (await db.query(
      "SELECT id FROM public.aigas_trial_approval_info_requests WHERE tenant_id=$1 AND approval_id=$2 AND state='OPEN'",
      [workspace.tenant_id, approvalId],
    )).rows[0] ?? null;
    const lifecycle = access.mode === 'ENTERPRISE'
      ? licensedLifecycle(access)
      : describe({ ...workspace, state }, new Date(now).getTime(), DEFAULT_TRIAL_CONFIG);
    const derived = derivedApprovalStatus(approval, lifecycle, new Date(now).getTime());
    const expired = derived === 'EXPIRED'
      || (approval.expires_at && new Date(approval.expires_at).getTime() <= new Date(now).getTime());
    const selfReview = approval.requested_by === identity.userId;
    if (!informationRequestAllowed({
      approvalState: approval.status, expired, hasOpen: Boolean(open), role, selfReview, canDecide: true,
    })) {
      const code = informationRequestBlockCode({
        approvalState: approval.status, expired, hasOpen: Boolean(open), selfReview, canDecide: true,
      });
      const errors = {
        REQUEST_CLOSED: [409, 'الطلب محسوم ولا يقبل طلب معلومات.'],
        REQUEST_EXPIRED: [410, 'انتهت مهلة الطلب.'],
        INFORMATION_REQUEST_EXISTS: [409, 'يوجد طلب معلومات مفتوح لهذا الطلب.'],
        SELF_REVIEW: [403, 'لا يطلب مقدم الطلب معلومات من نفسه.'],
        FORBIDDEN: [403, 'صلاحياتك لا تسمح بطلب المعلومات.'],
      };
      const [status, message] = errors[code] ?? [409, 'تعذر إنشاء طلب المعلومات.'];
      throw trialError(code, message, status);
    }
    const id = randomUUID();
    const dueAt = dueAtFrom(now, body.due_in_hours);
    await db.query(
      `INSERT INTO public.aigas_trial_approval_info_requests
         (id, tenant_id, approval_id, requested_by, questions, rationale, state, idempotency_key, due_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, 'OPEN', $7, $8)`,
      [id, workspace.tenant_id, approvalId, identity.userId, JSON.stringify(questions), rationale, idempotencyKey, dueAt],
    );
    const row = (await db.query(
      'SELECT * FROM public.aigas_trial_approval_info_requests WHERE tenant_id=$1 AND id=$2',
      [workspace.tenant_id, id],
    )).rows[0];
    await ledgerAppend(db, {
      tenantId: workspace.tenant_id, userId: identity.userId, now,
      eventType: 'human_gate.information_requested',
      payload: { request_id: id, approval_id: approvalId, question_count: questions.length, state: 'OPEN' },
      event: { correlationId: approvalId, idempotencyKey: `information_request:${id}` },
    });
    await receipt?.save(id);
    return { information_request: informationRequestView(row, now) };
  }, { product: 'human-gate' });
}

export async function respondApprovalInformation(identity, requestedTenant, approvalId, requestId, body = {}) {
  if (!isUuid(approvalId) || !isUuid(requestId)) throw trialError('INVALID_ID', 'معرّف غير صالح.');
  const response = assertText(body.response, { min: 2, max: 800, field: 'الرد' });
  const evidence = Array.isArray(body.evidence_references)
    ? body.evidence_references.filter(ref => typeof ref === 'string' && /^[0-9a-f]{64}$/.test(ref)).slice(0, 5)
    : [];
  return withTrial(identity, requestedTenant, 'write', async (db, { workspace, now, access, role }) => {
    const approval = (await db.query(
      'SELECT * FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2',
      [workspace.tenant_id, approvalId],
    )).rows[0];
    if (!approval) throw trialError('APPROVAL_NOT_FOUND', 'طلب الموافقة غير موجود.', 404);
    const request = (await db.query(
      'SELECT * FROM public.aigas_trial_approval_info_requests WHERE tenant_id=$1 AND id=$2 AND approval_id=$3',
      [workspace.tenant_id, requestId, approvalId],
    )).rows[0];
    if (!request) throw trialError('INFORMATION_REQUEST_NOT_FOUND', 'طلب المعلومات غير موجود.', 404);
    const expired = request.due_at ? new Date(request.due_at).getTime() <= new Date(now).getTime() : false;
    if (!responseAllowed({ requestState: request.state, expired })) {
      if (request.state !== 'OPEN') throw trialError('INFORMATION_REQUEST_CLOSED', 'طلب المعلومات مغلق.', 409);
      throw trialError('INFORMATION_REQUEST_EXPIRED', 'انتهت مهلة الرد على طلب المعلومات.', 409);
    }
    const isRequester = approval.requested_by === identity.userId;
    const isReviewer = can(role, 'decide');
    if (!isRequester && !isReviewer) throw trialError('FORBIDDEN', 'لا تملك صلاحية الرد على هذا الطلب.', 403);
    const updated = await db.query(
      `UPDATE public.aigas_trial_approval_info_requests
          SET state='RESPONDED', responded_by=$3, response=$4, response_evidence=$5::jsonb, responded_at=clock_timestamp()
        WHERE tenant_id=$1 AND id=$2 AND state='OPEN' RETURNING *`,
      [workspace.tenant_id, requestId, identity.userId, response, JSON.stringify(evidence)],
    );
    if (updated.rowCount !== 1) throw trialError('INFORMATION_REQUEST_CLOSED', 'طلب المعلومات مغلق.', 409);
    await ledgerAppend(db, {
      tenantId: workspace.tenant_id, userId: identity.userId, now,
      eventType: 'human_gate.information_responded',
      payload: { request_id: requestId, approval_id: approvalId, state: 'RESPONDED', evidence_count: evidence.length },
      event: { correlationId: approvalId, idempotencyKey: `information_response:${requestId}` },
    });
    return { information_request: informationRequestView(updated.rows[0], now) };
  }, { product: 'human-gate' });
}

export async function listApprovals(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace, role, now, state, access }) => {
    const lifecycle = access.mode === 'ENTERPRISE'
      ? licensedLifecycle(access)
      : describe({ ...workspace, state }, new Date(now).getTime(), DEFAULT_TRIAL_CONFIG);
    const approvals = (await db.query('SELECT * FROM public.aigas_trial_approvals WHERE tenant_id=$1 ORDER BY created_at DESC, id', [workspace.tenant_id])).rows;
    const assets = (await db.query('SELECT * FROM public.aigas_trial_assets WHERE tenant_id=$1 ORDER BY created_at', [workspace.tenant_id])).rows;
    const assessments = (await db.query('SELECT * FROM public.aigas_trial_assessments WHERE tenant_id=$1 ORDER BY created_at', [workspace.tenant_id])).rows;
    const ledger = (await db.query('SELECT * FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no', [workspace.tenant_id])).rows;
    // R12.8.2-G-D16: the OPEN row keeps its historical single-field contract
    // (`information_request`), while `information_requests` exposes the full
    // recorded lifecycle (OPEN / RESPONDED / CANCELLED, with EXPIRED derived
    // by the view) for evidence investigation. Newest first.
    const infoRequestRows = (await db.query(
      "SELECT * FROM public.aigas_trial_approval_info_requests WHERE tenant_id=$1 ORDER BY requested_at DESC, id DESC",
      [workspace.tenant_id],
    )).rows;
    const infoRequestByApproval = new Map(
      infoRequestRows.filter(row => row.state === 'OPEN').map(row => [row.approval_id, row]),
    );
    const infoRequestsByApproval = new Map();
    for (const row of infoRequestRows) {
      infoRequestsByApproval.set(row.approval_id, [...(infoRequestsByApproval.get(row.approval_id) ?? []), row]);
    }
    // Tenant chain integrity over the rows already fetched for this view.
    // Presentation may only claim VERIFIED for sequences this result covers.
    const ledgerIntegrity = verifyLedgerChain(ledger);
    // Index the exact rows from the verification input. The break row may
    // itself have an invalid sequence, so its identity comes from the index.
    const coverageById = new Map(ledger.slice(0, ledgerIntegrity.checked + (ledgerIntegrity.state === 'BLOCKED' ? 1 : 0))
      .map((entry, index) => [entry.id, {
        id: entry.id, hash: entry.hash, sequence_no: entry.sequence_no,
        position: index, tenant_id: entry.tenant_id,
      }]));
    const assetsById = new Map(assets.map(asset => [asset.id, asset]));
    const assessmentsById = new Map(assessments.map(assessment => [assessment.id, assessment]));
    const scenarioByApproval = new Map();
    const firewallByApproval = new Map();
    for (const entry of ledger) {
      const payload = entry.payload ?? {};
      if (entry.event_type === 'approval.requested' && payload.scenario) {
        const id = payload.approval_id ?? payload.correlation_id;
        if (id) scenarioByApproval.set(id, payload.scenario);
      }
      if (entry.event_type === 'firewall.checked' && payload.correlation_id) {
        // The seed writes the check id, rule version and reason into the same
        // ledger event so the evidence is exact. Older workspaces without that
        // link show the codes they do carry instead of guessing a matching row.
        firewallByApproval.set(payload.correlation_id, {
          action: payload.action ?? null,
          rule_id: payload.rule_id ?? null,
          rule_version: payload.rule_version ?? null,
          reason: payload.reason ?? null,
          check_id: payload.check_id ?? null,
          checked_at: entry.created_at,
          evidence_hash: entry.hash,
          evidence_event: entry.id,
        });
      }
    }
    const enriched = approvals.map(approval => {
      const asset = approval.asset_id ? assetsById.get(approval.asset_id) ?? null : null;
      const assessment = approval.assessment_id ? assessmentsById.get(approval.assessment_id) ?? null : null;
      const firewall = firewallByApproval.get(approval.id) ?? null;
      const access = approvalAccess({ role, userId: identity.userId, approval, lifecycle, now: new Date(now).getTime(), asset, assessment });
      const events = ledger.filter(entry => {
        const payload = entry.payload ?? {};
        return payload.approval_id === approval.id
          || payload.correlation_id === approval.id
          || (approval.assessment_id && payload.assessment_id === approval.assessment_id);
      }).map(entry => ({
        id: entry.id, tenant_id: entry.tenant_id, sequence_no: entry.sequence_no, event_type: entry.event_type,
        hash: entry.hash, previous_hash: entry.previous_hash ?? null,
        created_at: entry.created_at, payload: entry.payload,
      }));
      return {
        ...approval,
        expires_at: approval.expires_at ?? lifecycle.expires_at ?? null,
        derived_status: derivedApprovalStatus(approval, lifecycle, new Date(now).getTime()),
        can_decide: access.canDecide,
        review_block: access.block,
        is_requester: approval.requested_by === identity.userId,
        scenario: scenarioByApproval.get(approval.id) ?? null,
        asset: asset ? { id: asset.id, name: asset.name, purpose: asset.purpose, data_class: asset.data_class, version: asset.version } : null,
        assessment: assessment ? {
          id: assessment.id, asset_id: assessment.asset_id, asset_version: assessment.asset_version,
          likelihood: assessment.likelihood, impact: assessment.impact, score: assessment.score,
          risk_level: assessment.risk_level, method_version: assessment.method_version,
          created_at: assessment.created_at, details: assessment.details ?? null,
        } : null,
        firewall,
        information_request: informationRequestView(infoRequestByApproval.get(approval.id), now),
        information_requests: (infoRequestsByApproval.get(approval.id) ?? []).map(row => informationRequestView(row, now)),
        ledger_integrity: { ...ledgerIntegrity, event_coverage: events.flatMap(event => coverageById.get(event.id) ?? []) },
        review_reasons: reviewReasonCodes({ approval, assessment, firewall }),
        events,
      };
    });
    return { approvals: enriched, lifecycle, server_time: now };
  }, { product: 'human-gate' });
}


export async function explainTrialApproval(identity, requestedTenant, approvalId, body = {}, signal, recheckSession) {
  const workflowId = optionalWorkflowId(body?.workflow_id);
  const authorize = async (db, { workspace, role, now, access }, { verifyTool = false } = {}) => {
    if (!access.can_write) {
      throw trialError('TRIAL_READ_ONLY', 'انتهت نافذة الكتابة؛ لا يمكن طلب توصية.', 403);
    }
    const approval = (await db.query(
      'SELECT id, tenant_id, asset_id, assessment_id, status, seeded, expires_at FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2',
      [workspace.tenant_id, approvalId],
    )).rows[0];
    if (!approval) throw trialError('APPROVAL_NOT_FOUND', 'الطلب غير موجود.', 404);
    if (approval.status !== 'PENDING') throw trialError('REQUEST_CLOSED', 'الطلب محسوم؛ التوصية لا تُطلب لطلب مغلق.', 409);
    if (approval.expires_at && new Date(approval.expires_at).getTime() <= new Date(now).getTime()) {
      throw trialError('REQUEST_EXPIRED', 'انتهت مهلة الطلب.', 410);
    }
    if (workflowId) await requireWorkflowProjection(db, workspace.tenant_id, workflowId);
    const assessment = approval.assessment_id
      ? (await db.query('SELECT asset_id, risk_level, score, details FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id=$2', [workspace.tenant_id, approval.assessment_id])).rows[0]
      : null;
    if (approval.assessment_id && (!assessment || assessment.asset_id !== approval.asset_id)) {
      throw trialError('BINDING_INVALID', 'ارتباط الطلب بالتقييم غير صالح.', 409);
    }
    const requestEvent = (await db.query(
      `SELECT payload FROM public.aigas_trial_ledger
        WHERE tenant_id=$1 AND event_type='approval.requested'
          AND (payload->>'approval_id'=$2 OR payload->>'correlation_id'=$2)
        ORDER BY sequence_no DESC LIMIT 1`,
      [workspace.tenant_id, approvalId],
    )).rows[0];
    if (approval.seeded !== true || !requestEvent || !hasSeededSyntheticProvenance(requestEvent.payload)) {
      throw syntheticProvenanceError('طلب المراجعة هذا غير ناشئ من سيناريو اصطناعي مصرح به؛ لم يُرسل أي محتوى إلى مزوّد خارجي.');
    }
    let toolEvidence = null;
    if (verifyTool) {
      toolEvidence = await executeOperationEvidenceTool({
        db, tenantId: workspace.tenant_id, userId: identity.userId, trialRole: role,
        product: 'human-gate', operation: 'trial-advisory', resourceId: approvalId,
      });
      if (toolEvidence.data.status !== approval.status) {
        throw trialError('TOOL_EVIDENCE_MISMATCH', 'نتيجة الأداة لا تطابق حالة طلب المراجعة المسجلة.', 409);
      }
    }
    return { tenantId: workspace.tenant_id, approval, assessment, now, role, toolEvidence };
  };
  const context = await withTrial(identity, requestedTenant, 'read', async (db, scope) =>
    authorize(db, scope, { verifyTool: true }), { product: 'human-gate' });
  const model = await resolveIntelligenceModel();
  if (!model) throw trialError('NO_APPROVED_MODEL', 'النموذج غير مهيأ.', 503);
  const synthetic = buildSyntheticRequest({
    product: 'human-gate', operation: 'trial-advisory',
    parameters: {
      risk_level: context.assessment?.risk_level ?? null,
      score: context.assessment?.score ?? null,
      residual_level: context.assessment?.details?.residual?.risk_level ?? null,
      seeded: context.approval.seeded === true,
    },
  });
  const reservation = await withTrial(identity, context.tenantId, 'write', async (db, scope) => {
    await authorize(db, scope);
    return consumeInferenceAttempt(db, {
      tenantId: scope.workspace.tenant_id, userId: identity.userId, now: scope.now,
      product: 'human-gate', operation: 'trial-advisory',
      enforce: scope.mode === 'TRIAL' && !scope.access.commercial,
    });
  }, { product: 'human-gate' });
  let result;
  try {
    result = await orchestrateIntelligenceAdvisory({
      tenantId: context.tenantId, product: 'human-gate', operation: 'trial-advisory',
      model, signal, scenario: scenarioEnvelope(synthetic),
      requestMeta: { toolCallCount: context.toolEvidence ? 1 : 0 },
      messages: synthetic.messages,
      validate: value => {
        if (Object.values(value).filter(item => typeof item === 'string').some(text => inspectChatText(text).decision !== 'ALLOW' || scanAll(text).length > 0)) {
          throw trialError('INVALID_PROVIDER_REPLY', 'لم تجتز توصية النموذج فحص المخرجات.', 502);
        }
        return value;
      },
    });
  } catch (error) {
    await releaseInferenceOnRefusal(identity, context.tenantId, reservation, {
      product: 'human-gate', operation: 'trial-advisory', error,
    });
    throw error;
  }
  signal?.throwIfAborted();
  await recheckSession();
  signal?.throwIfAborted();
  return withTrial(identity, context.tenantId, 'read', async (db, { workspace, role, now, state, access }) => {
    signal?.throwIfAborted();
    if (!access.can_write) {
      throw trialError('TRIAL_READ_ONLY', 'انتهت نافذة الكتابة أثناء المعالجة.', 403);
    }
    const current = (await db.query(
      `SELECT status, asset_id, assessment_id, expires_at
         FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2 FOR UPDATE`,
      [workspace.tenant_id, approvalId],
    )).rows[0];
    if (!current || current.status !== 'PENDING'
      || current.asset_id !== context.approval.asset_id
      || current.assessment_id !== context.approval.assessment_id
      || (current.expires_at && new Date(current.expires_at).getTime() <= new Date(now).getTime())) {
      throw trialError('REQUEST_CHANGED', 'تغير الطلب أو انتهت مهلته أثناء المعالجة؛ لم تُحفظ التوصية.', 409);
    }
    const receipt = result.receipt;
    const evidence = await ledgerAppend(db, {
      tenantId: workspace.tenant_id, userId: identity.userId, now, eventType: 'approval.advisory.completed',
      payload: { approval_id: approvalId, ...inferenceEvidence(receipt, approvalId, workflowId),
        ...(context.toolEvidence ? { tool_policy: { selection_mode: 'SERVER_DETERMINISTIC', model_selectable: false }, tool_audits: [context.toolEvidence.audit] } : {}),
        output_digest: receipt.outputDigest, ...(workflowId ? { workflow_id: workflowId } : {}) },
      event: { policyVersion: receipt.promptVersion, correlationId: approvalId,
        ...(workflowId ? { workflowId } : {}), idempotencyKey: `approval.advisory:${receipt.inferenceId}` },
    });
    const intelligence = await intelligenceContract({
      db, tenantId: workspace.tenant_id,
      receipt, evidence, operationId: approvalId, correlationId: approvalId, workflowId,
      product: 'human-gate', operation: 'trial-advisory', status: 'COMPLETED',
      deterministicResult: {
        status: context.approval.status,
        risk_level: context.assessment?.risk_level ?? null,
        score: context.assessment?.score ?? null,
        residual_level: context.assessment?.details?.residual?.risk_level ?? null,
        controls: context.assessment?.details?.controls ?? null,
        effectiveness: context.assessment?.details?.effectiveness ?? null,
        treatment: context.assessment?.details?.treatment ?? null,
        firewall_action: context.assessment?.details?.firewall?.action ?? null,
        evidence_hash: context.assessment?.details?.firewall?.evidence_hash ?? null,
      },
      aiValue: result.value,
      policy: { decision: 'ADVISORY_ONLY', policy_version: 'human-gate-v1', requires_human_review: true },
      evidenceReferences: [evidence.hash, ...(context.assessment?.details?.firewall?.evidence_hash ? [context.assessment.details.firewall.evidence_hash] : [])],
    });
    const generativeUi = await attachOperationGenerativeUI({
      db, tenantId: workspace.tenant_id, product: 'human-gate', operation: 'trial-advisory',
      intelligence, deterministic: intelligence.deterministic_result, resourceId: approvalId,
    });
    return { advisory: result.value, inference_id: receipt.inferenceId, model: receipt.servedModel, evidence_hash: evidence.hash,
      authority: 'ADVISORY_ONLY', ...(workflowId ? { workflow_id: workflowId } : {}), intelligence, generative_ui: generativeUi };
  }, { product: 'human-gate' });
}

export async function listLedger(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace }) => {
    const rows = (await db.query('SELECT * FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no', [workspace.tenant_id])).rows;
    return { entries: rows };
  }, { product: 'ledger' });
}

// R12.8.2-E (E-LG-01) — Authorized natural-language evidence search. The
// query is converted by a deterministic allowlist parser into validated
// filters; the database executes parameterized SQL only. No outer join,
// arbitrary SQL, model interpretation or cross-tenant row is possible.
export async function searchLedger(identity, requestedTenant, body = {}) {
  const query = typeof body?.query === 'string' ? body.query : '';
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace, now }) => {
    const plan = parseEvidenceQuery(query, { now: Date.parse(now), limit: body?.limit });
    const statement = buildEvidenceSearchSql({ tenantId: workspace.tenant_id, plan });
    const rows = (await db.query(statement.sql, [...statement.params])).rows;
    return {
      query: plan.normalizedQuery,
      search: { contract: plan.contract, filters: plan.filters, limit: plan.limit, parser: plan.parser, modelUsed: false },
      entries: rows,
      count: rows.length,
      truncated: rows.length >= plan.limit,
      sql: { parameterized: true, parameterCount: statement.params.length },
    };
  }, { product: 'ledger' });
}

const evidenceCategories = new Set(['firewall', 'assessment', 'asset', 'approval', 'secure_chat', 'trial', 'scenario', 'kernel', 'ledger']);

export async function explainTrialLedger(identity, requestedTenant, body, signal, recheckSession) {
  const { event_id } = body;
  async function authorize(db, { workspace, role }, { verifyTool = false } = {}) {
    const event = (await db.query(
      `SELECT id, sequence_no, event_type, payload, hash, created_at
         FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND id=$2`,
      [workspace.tenant_id, event_id],
    )).rows[0];
    if (!event) throw trialError('EVIDENCE_NOT_FOUND', 'الدليل غير موجود.', 404);
    if (!hasSeededSyntheticProvenance(event.payload ?? {})) {
      throw syntheticProvenanceError('حدث التدقيق هذا غير نشأ من سيناريو اصطناعي مصرح به؛ لم يُرسل أي محتوى إلى مزوّد خارجي.');
    }
    const category = event.event_type.split('.')[0];
    const rows = (await db.query(
      'SELECT * FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no',
      [workspace.tenant_id],
    )).rows;
    const integrity = verifyLedgerChain(rows);
    const payload = event.payload ?? {};
    const related = [];
    if (payload.assessment_id) related.push({ product: 'risk-engine', operation: 'trial-explanation', label: 'تقييم المخاطر المرتبط', correlation_id: payload.assessment_id });
    if (payload.approval_id) related.push({ product: 'human-gate', operation: 'trial-advisory', label: 'طلب المراجعة المرتبط', correlation_id: payload.approval_id });
    if (payload.workflow_id) related.push({ product: 'kernel', operation: 'workflow', label: 'مسار العمل المرتبط', workflow_id: payload.workflow_id });
    let toolEvidence = null;
    if (verifyTool) {
      toolEvidence = await executeOperationEvidenceTool({
        db, tenantId: workspace.tenant_id, userId: identity.userId, trialRole: role,
        product: 'ledger', operation: 'trial-explanation', resourceId: event_id,
      });
      if (toolEvidence.data.hash !== event.hash || toolEvidence.data.sequenceNo !== event.sequence_no) {
        throw trialError('TOOL_EVIDENCE_MISMATCH', 'نتيجة الأداة لا تطابق حدث سجل الأدلة المسجل.', 409);
      }
    }
    return {
      tenantId: workspace.tenant_id,
      category: evidenceCategories.has(category) ? category : 'other',
      event: { ...event, payload: payload.event ? { ...payload, event: undefined } : payload },
      integrity,
      related,
      toolEvidence,
    };
  }

  const workflowId = optionalWorkflowId(body.workflow_id);
  const authorized = await withTrial(identity, requestedTenant, 'read', async (db, scope) => {
    if (!scope.access.can_write) {
      throw trialError('TRIAL_READ_ONLY', 'شرح الدليل يتطلب مساحة قابلة للكتابة.', 403);
    }
    const result = await authorize(db, scope, { verifyTool: true });
    if (workflowId) await requireWorkflowProjection(db, scope.workspace.tenant_id, workflowId);
    return result;
  }, { product: 'ledger' });
  const { tenantId, category, event: authorizedEvent, integrity, related, toolEvidence } = authorized;
  const model = await resolveIntelligenceModel();
  if (!model) throw trialError('NO_APPROVED_MODEL', 'النموذج غير مهيأ.', 503);
  const synthetic = buildSyntheticRequest({
    product: 'ledger', operation: 'trial-explanation',
    parameters: { category },
  });
  const reservation = await withTrial(identity, tenantId, 'write', async (db, scope) => {
    await authorize(db, scope);
    return consumeInferenceAttempt(db, {
      tenantId: scope.workspace.tenant_id, userId: identity.userId, now: scope.now,
      product: 'ledger', operation: 'trial-explanation',
      enforce: scope.mode === 'TRIAL' && !scope.access.commercial,
    });
  }, { product: 'ledger' });
  let result;
  try {
    result = await orchestrateIntelligenceAdvisory({
      tenantId, product: 'ledger', operation: 'trial-explanation',
      model, signal, scenario: scenarioEnvelope(synthetic),
      requestMeta: { toolCallCount: toolEvidence ? 1 : 0 },
      messages: synthetic.messages,
      validate: value => {
        if (inspectChatText(value.explanation).decision !== 'ALLOW' || scanAll(value.explanation).length > 0) {
          throw trialError('INVALID_PROVIDER_REPLY', 'لم يجتز شرح النموذج فحص المخرجات.', 502);
        }
        return value;
      },
    });
  } catch (error) {
    await releaseInferenceOnRefusal(identity, tenantId, reservation, {
      product: 'ledger', operation: 'trial-explanation', error,
    });
    throw error;
  }
  signal?.throwIfAborted();
  await recheckSession();
  signal?.throwIfAborted();
  const { evidence, intelligence, generative_ui: ledgerGenerativeUi } = await withTrial(identity, tenantId, 'read', async (db, scope) => {
    signal?.throwIfAborted();
    if (!scope.access.can_write) {
      throw trialError('TRIAL_READ_ONLY', 'انتهت نافذة الكتابة أثناء المعالجة.', 403);
    }
    await authorize(db, scope);
    const appended = await ledgerAppend(db, { tenantId, userId: identity.userId, now: scope.now,
      eventType: 'ledger.advisory.completed',
      payload: { event_id, ...inferenceEvidence(result.receipt, event_id, workflowId),
        ...(toolEvidence ? { tool_policy: { selection_mode: 'SERVER_DETERMINISTIC', model_selectable: false }, tool_audits: [toolEvidence.audit] } : {}),
        output_digest: result.receipt.outputDigest, ...(workflowId ? { workflow_id: workflowId } : {}) },
      event: { policyVersion: result.receipt.promptVersion, correlationId: event_id,
        ...(workflowId ? { workflowId } : {}), idempotencyKey: `ledger.advisory:${result.receipt.inferenceId}` },
    });
    const contract = await intelligenceContract({
      db, tenantId, receipt: result.receipt, evidence: appended, operationId: event_id, correlationId: event_id, workflowId,
      product: 'ledger', operation: 'trial-explanation', status: 'COMPLETED',
      deterministicResult: { category, event_id, event: authorizedEvent, integrity, related, evidence_hash: authorizedEvent?.hash ?? null },
      aiValue: result.value,
      policy: { decision: 'READ_ONLY', policy_version: result.receipt.promptVersion, requires_human_review: false },
      evidenceReferences: [appended.hash, ...(authorizedEvent?.hash ? [authorizedEvent.hash] : [])],
    });
    const generativeUi = await attachOperationGenerativeUI({
      db, tenantId, product: 'ledger', operation: 'trial-explanation',
      intelligence: contract, deterministic: contract.deterministic_result, resourceId: event_id,
    });
    return { evidence: appended, intelligence: contract, generative_ui: generativeUi };
  }, { product: 'ledger' });
  return { ...result.value, authority: 'ADVISORY_ONLY', inference_id: result.receipt.inferenceId,
    model: result.receipt.servedModel, evidence_hash: evidence.hash,
    ...(workflowId ? { workflow_id: workflowId } : {}), intelligence, generative_ui: ledgerGenerativeUi };
}

export async function verify(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace }) => {
    const rows = (await db.query('SELECT * FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no', [workspace.tenant_id])).rows;
    return verifyLedgerChain(rows);
  }, { product: 'ledger' });
}

export async function report(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'export', async (db, { workspace, now, products, access }) => {
    // This export includes all product payloads and the complete hash chain.
    // A partial commercial licence cannot authorize a workspace-wide export.
    if (access.commercial && !LAB_PRODUCTS.every(slug => productEntitled(products,slug))) {
      throw trialError('EXPORT_DENIED', 'يتضمن التقرير بيانات منتجات خارج نطاق الترخيص.', 403);
    }
    // A single pg client serializes queries; run them in order rather than
    // queueing five concurrent statements on the same connection.
    const assets = await db.query('SELECT * FROM public.aigas_trial_assets WHERE tenant_id=$1 ORDER BY created_at', [workspace.tenant_id]);
    const assessments = await db.query('SELECT * FROM public.aigas_trial_assessments WHERE tenant_id=$1 ORDER BY created_at', [workspace.tenant_id]);
    const checks = await db.query('SELECT * FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1 ORDER BY created_at', [workspace.tenant_id]);
    const approvals = await db.query('SELECT * FROM public.aigas_trial_approvals WHERE tenant_id=$1 ORDER BY created_at', [workspace.tenant_id]);
    const ledger = await db.query('SELECT * FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no', [workspace.tenant_id]);
    return exportTrialReport({
      tenant: { id: workspace.tenant_id, name: workspace.tenant_name },
      assets: assets.rows, assessments: assessments.rows, checks: checks.rows,
      approvals: approvals.rows, ledger: ledger.rows, generated_at: new Date(now).toISOString(),
    });
  }, { withProducts: true });
}

// The approved scenario never fabricates a model reply. Only the real firewall
// policy engine decides the preflight outcome; the conversation itself runs in
// Secure Chat against the configured provider, where every turn is audited.
function scenarioPolicyPreflight(text) {
  const firewall = evaluateFirewall({ text });
  const decision = ['ALLOW', 'REDACT'].includes(firewall.action) ? firewall.action : 'BLOCK';
  return { decision, mode: 'POLICY_PREFLIGHT', rule: firewall.rule_id ?? null };
}

const chatPolicyVersion = intelligenceOperations['secure-chat/trial-completion'].promptVersion;

function inspectChatText(text) {
  const check = firewallCheckValue(text);
  const detected = decideMatches(text, scanAll(text));
  if (detected && !['ALLOW', 'REDACT'].includes(detected.winner.action)) {
    return { decision: 'BLOCK', rule: detected.winner.id };
  }
  if (!['ALLOW', 'REDACT'].includes(check.action)) return { decision: 'BLOCK', rule: check.rule_id };
  let safe;
  try { safe = protectText(text); } catch (error) {
    if (error instanceof KernelError && error.code === 'SENSITIVE_CONTENT_BLOCKED') {
      return { decision: 'BLOCK', rule: 'sc-baseline-v1' };
    }
    throw error;
  }
  const remaining = scanAll(safe.text).find(hit => hit.action !== 'ALLOW');
  if (remaining || firewallCheckValue(safe.text).action !== 'ALLOW') {
    return { decision: 'BLOCK', rule: remaining?.id ?? check.rule_id };
  }
  return { decision: safe.redacted ? 'REDACT' : 'ALLOW', rule: detected?.winner.id ?? check.rule_id, text: safe.text };
}

const CHAT_SCENARIO_DEFAULTS = Object.freeze({ topic: 'governance', detail: 'standard' });

function parseChatBlocks(value) {
  if (value?.blocks === undefined) return undefined;
  if (!Array.isArray(value.blocks) || value.blocks.length > 8) {
    throw trialError('INVALID_PROVIDER_REPLY', 'كتل العرض من النموذج تتجاوز المخطط.', 502);
  }
  return value.blocks.map(candidate => {
    const parsed = richBlockSchema.safeParse(candidate);
    if (!parsed.success || !SECURE_CHAT_MODEL_BLOCKS.includes(parsed.data.type)) {
      throw trialError('INVALID_PROVIDER_REPLY', 'كتلة عرض من النموذج لا تطابق الأنواع المسموحة.', 502);
    }
    return parsed.data;
  });
}

function chatSyntheticRequest(body) {
  const choice = body?.synthetic ?? {};
  return buildSyntheticRequest({
    product: 'secure-chat', operation: 'trial-completion',
    scenarioId: choice.scenario_id,
    parameters: choice.parameters ?? CHAT_SCENARIO_DEFAULTS,
  });
}

// R12.7 — workflow endpoints (durable state projected from the tenant ledger).
const WORKFLOW_KIND_LIST = ['governed-chat', 'firewall-risk-review', 'risk-approval', 'ledger-investigation'];

/** @param {string|null} [commandKey] */
export async function createWorkflow(identity, requestedTenant, body = {}, commandKey = null) {
  return withTrial(identity, requestedTenant, 'write', async (db, { workspace, role, now }) => {
    if (!can(role, 'write')) throw trialError('FORBIDDEN', 'صلاحياتك لا تسمح بإنشاء مسار عمل.', 403);
    const receipt = await lockIdempotentCreate(db, { identity, tenantId: workspace.tenant_id,
      operation: 'trial.workflow.create', key: commandKey,
      input: [body.scenario_id ?? null, body.kind ?? null, body.assessment_id ?? null, body.correlation_id ?? null, body.title ?? null] });
    if (receipt?.resourceId) {
      const record = await getWorkflowRecord(db, { tenantId: workspace.tenant_id, workflowId: receipt.resourceId });
      if (!record) {
        throw trialError('RECEIPT_UNAVAILABLE', 'نتيجة العملية السابقة غير متاحة.', 409);
      }
      return { workflow: record.workflow, replayed: true };
    }
    if (body?.scenario_id !== undefined) {
      if (!isSeedScenarioId(body.scenario_id)) {
        throw trialError('INVALID_SYNTHETIC_SCENARIO', 'معرّف السيناريو الاصطناعي غير مصرح به.', 422);
      }
      if (body.assessment_id != null || body.correlation_id != null) {
        throw trialError('INVALID_SYNTHETIC_SCENARIO', 'لا يمكن دمج سيناريو اصطناعي مع مراجع يدوية.', 422);
      }
      if (body.kind !== undefined && !WORKFLOW_KIND_LIST.includes(body.kind)) {
        throw trialError('INVALID_WORKFLOW_KIND', 'نوع مسار العمل غير مدعوم.', 422);
      }
      const seed = SEED_SCENARIOS.find(entry => entry.scenario === body.scenario_id);
      const expiresAt = (await db.query(
        'SELECT expires_at FROM public.aigas_trial_workspaces WHERE tenant_id=$1', [workspace.tenant_id],
      )).rows[0]?.expires_at ?? null;
      const materialized = await materializeSyntheticScenario(db, {
        tenantId: workspace.tenant_id, userId: identity.userId, now, seed, expiresAt,
        kind: body.kind ?? 'firewall-risk-review',
      });
      await receipt?.save(materialized.workflowId);
      return {
        workflow: {
          id: materialized.workflowId, kind: materialized.kind, state: materialized.state, terminal: false,
          correlation_id: materialized.correlationId, assessment_id: materialized.assessmentId,
          scenario_id: materialized.scenario, created_at: new Date(now).toISOString(),
        },
      };
    }
    const kind = body?.kind;
    if (!WORKFLOW_KIND_LIST.includes(kind)) throw trialError('INVALID_WORKFLOW_KIND', 'نوع مسار العمل غير مدعوم.', 422);
    let assessmentId = null;
    if (body.assessment_id != null) {
      if (!checkRequestId.safeParse(body.assessment_id).success) throw trialError('INVALID_ID', 'معرّف التقييم غير صالح.', 400);
      const assessment = (await db.query(
        'SELECT id FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id=$2 AND created_by=$3',
        [workspace.tenant_id, body.assessment_id, identity.userId],
      )).rows[0];
      if (!assessment) throw trialError('ASSESSMENT_NOT_FOUND', 'التقييم غير موجود في مساحة التجربة.', 404);
      assessmentId = assessment.id;
    }
    if (body.correlation_id != null && !checkRequestId.safeParse(body.correlation_id).success) {
      throw trialError('INVALID_ID', 'معرّف الارتباط غير صالح.', 400);
    }
    const title = body.title == null ? null : assertText(body.title, { min: 2, max: 200, field: 'عنوان مسار العمل' });
    const started = await startWorkflowRecord(db, {
      tenantId: workspace.tenant_id, userId: identity.userId, now, kind,
      correlationId: body.correlation_id ?? null, assessmentId, title,
      entryProduct: kind === 'governed-chat' ? 'secure-chat' : kind === 'firewall-risk-review' ? 'firewall' : 'kernel',
    });
    await receipt?.save(started.workflow_id);
    return {
      workflow: {
        id: started.workflow_id, kind, state: started.state, terminal: false,
        correlation_id: started.correlation_id, assessment_id: assessmentId,
        created_at: new Date(now).toISOString(),
      },
    };
  });
}

export async function listWorkflows(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace }) => {
    return listWorkflowRecords(db, { tenantId: workspace.tenant_id });
  });
}

export async function getWorkflow(identity, requestedTenant, workflowId) {
  if (!WORKFLOW_UUID.test(String(workflowId ?? ''))) throw trialError('INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.', 400);
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace }) => {
    const record = await getWorkflowRecord(db, { tenantId: workspace.tenant_id, workflowId });
    if (!record) throw trialError('WORKFLOW_NOT_FOUND', 'مسار العمل غير موجود.', 404);
    return { workflow: record.workflow, approvals: record.approvals, assessments: record.assessments };
  });
}

export async function cancelWorkflow(identity, requestedTenant, workflowId) {
  if (!WORKFLOW_UUID.test(String(workflowId ?? ''))) throw trialError('INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.', 400);
  return withTrial(identity, requestedTenant, 'write', async (db, { workspace, role, now }) => {
    if (!can(role, 'write')) throw trialError('FORBIDDEN', 'صلاحياتك لا تسمح بإلغاء مسار العمل.', 403);
    const result = await cancelWorkflowRecord(db, { tenantId: workspace.tenant_id, userId: identity.userId, now, workflowId });
    return { workflow: { id: workflowId, state: result.state, terminal: true } };
  });
}

const WORKFLOW_SUMMARY_CACHE_LIMIT = 256;
const workflowSummaryCache = new Map();
const workflowSummaryInflight = new Map();

function workflowSummaryCacheKey(tenantId, workflowId) {
  return `${tenantId}:${workflowId}`;
}

function readCachedWorkflowSummary(tenantId, workflowId, revision, authorizationSignature) {
  const key = workflowSummaryCacheKey(tenantId, workflowId);
  const entry = workflowSummaryCache.get(key);
  if (!entry) return null;
  if (entry.tenantId !== tenantId || entry.workflowId !== workflowId || entry.revision !== revision
      || entry.authorizationSignature !== authorizationSignature) {
    workflowSummaryCache.delete(key);
    return null;
  }
  workflowSummaryCache.delete(key);
  workflowSummaryCache.set(key, entry);
  return entry.response;
}

function writeCachedWorkflowSummary(tenantId, workflowId, revision, authorizationSignature, response) {
  const key = workflowSummaryCacheKey(tenantId, workflowId);
  workflowSummaryCache.delete(key);
  workflowSummaryCache.set(key, { tenantId, workflowId, revision, authorizationSignature, response });
  while (workflowSummaryCache.size > WORKFLOW_SUMMARY_CACHE_LIMIT) {
    const oldest = workflowSummaryCache.keys().next().value;
    if (oldest === undefined) break;
    workflowSummaryCache.delete(oldest);
  }
}

// Explicit, authenticated Kernel summary generation. The operation is advisory
// only: it never changes workflow state or decisions. Results are cached in
// memory per tenant/workflow and keyed by the verified workflow revision, so a
// repeated request for unchanged evidence does not call the provider again,
// while new workflow evidence invalidates the cached result automatically.
// R12.8.2-E.1 — Governed capability runner.
//
// One entry point for the 35 Phase E capability identifiers. Deterministic
// capabilities never resolve a provider or consume quota. AI capabilities
// collect a bounded server projection inside the tenant transaction, require an
// approved synthetic scenario, reserve quota before dispatch, validate the
// structured output, append ledger evidence and return the intelligence
// contract with the authoritative deterministic facts separate from the model
// interpretation.
export async function runTrialCapability(identity, requestedTenant, body, signal, recheckSession) {
  const capabilityId = typeof body?.capability_id === 'string' ? body.capability_id : '';
  const capability = CAPABILITY_BY_ID[capabilityId];
  if (!capability) throw trialError('CAPABILITY_UNKNOWN', 'معرّف القدرة غير صالح.', 404);
  const workflowId = optionalWorkflowId(body.workflow_id);
  const requestBody = { ...body, ...(workflowId ? { workflow_id: workflowId } : {}) };
  const scopeOptions = capability.product === 'kernel'
    ? { withProducts: true }
    : { product: capability.product, withProducts: true };
  const operationKey = `${capability.product}/${capability.operation}`;

  if (capability.mode === 'WORKFLOW') {
    throw trialError('CAPABILITY_REQUIRES_WORKFLOW_ENDPOINT', 'هذه القدرة سير عمل مستقل بمسار API مخصص.', 409);
  }
  if (capability.mode === 'DETERMINISTIC') {
    const collected = await withTrial(identity, requestedTenant, capability.permission === 'decide' ? 'decide' : 'read', async (db, scope) => {
      // G.00 / F1-02: the capability's declared permission is enforced
      // server-side for every mode, not only for the Human Gate decision path.
      if (!can(scope.role, capability.permission)) throw trialError('FORBIDDEN', 'صلاحياتك لا تسمح بهذه القدرة.', 403);
      const ctx = await collectCapabilityContext({
        capability, db, tenantId: scope.workspace.tenant_id, userId: identity.userId,
        role: scope.role, access: scope.access, body: requestBody, now: scope.now, products: scope.products,
      });
      return { tenantId: scope.workspace.tenant_id, ctx, role: scope.role };
    }, scopeOptions);
    const deterministicRich = augmentDeterministicRichOutput({
      rich: buildRichOutput({
        product: capability.product, operation: capability.operation, status: 'COMPLETED',
        aiOutput: collected.ctx.output ?? {},
        deterministicResult: collected.ctx.deterministic,
        verifiedEvidenceRefs: new Set(),
      }),
      output: collected.ctx.output,
    });
    const generativeUi = buildCapabilityGenerativeUI({
      capabilityId: capability.id, status: 'COMPLETED', richOutput: deterministicRich,
      deterministic: collected.ctx.deterministic, output: collected.ctx.output ?? null,
      permission: capability.permission, resourceId: typeof body?.resource_id === 'string' ? body.resource_id : null,
    });
    return {
      capability_id: capability.id, mode: 'DETERMINISTIC', operation: operationKey,
      model_used: false, ...collected.ctx.output, deterministic: collected.ctx.deterministic,
      generative_ui: generativeUi,
    };
  }

  const loadContext = async (db, scope) => {
    if (!can(scope.role, capability.permission)) {
      throw trialError('FORBIDDEN', 'صلاحياتك لا تسمح بهذه القدرة.', 403);
    }
    if (!scope.access.can_write) {
      throw trialError('TRIAL_READ_ONLY', 'القدرات الاستشارية تتطلب مساحة قابلة للكتابة.', 403);
    }
    if (workflowId) await requireWorkflowProjection(db, scope.workspace.tenant_id, workflowId);
    const ctx = await collectCapabilityContext({
      capability, db, tenantId: scope.workspace.tenant_id, userId: identity.userId,
      role: scope.role, access: scope.access, body: requestBody, now: scope.now, products: scope.products,
    });
    return { tenantId: scope.workspace.tenant_id, role: scope.role, ...ctx };
  };
  const context = await withTrial(identity, requestedTenant, 'read', (db, scope) => loadContext(db, scope), scopeOptions);
  const model = await resolveIntelligenceModel();
  if (!model) throw trialError('NO_APPROVED_MODEL', 'النموذج غير مهيأ.', 503);

  const validateOutput = value => {
    const texts = [];
    const walk = node => {
      if (typeof node === 'string') texts.push(node);
      else if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === 'object') Object.values(node).forEach(walk);
    };
    walk(value);
    if (texts.some(text => inspectChatText(text).decision !== 'ALLOW' || scanAll(text).length > 0)) {
      throw trialError('INVALID_PROVIDER_REPLY', 'لم يجتز مخرج القدرة فحص المحتوى.', 502);
    }
    return value;
  };

  const runInference = async ({ operation, scenarioId, parameters, validate = validateOutput, requestMeta = {} }) => {
    const synthetic = buildSyntheticRequest({ product: capability.product, operation, scenarioId, parameters });
    const reservation = await withTrial(identity, context.tenantId, 'write', async (db, scope) => {
      await loadContext(db, scope);
      return consumeInferenceAttempt(db, {
        tenantId: scope.workspace.tenant_id, userId: identity.userId, now: scope.now,
        product: capability.product, operation,
        enforce: scope.mode === 'TRIAL' && !scope.access.commercial,
      });
    }, scopeOptions);
    try {
      const result = await orchestrateIntelligenceAdvisory({
        tenantId: context.tenantId, product: capability.product, operation, model, signal,
        scenario: scenarioEnvelope(synthetic), requestMeta, messages: synthetic.messages, validate,
      });
      signal?.throwIfAborted();
      return { synthetic, result };
    } catch (error) {
      await releaseInferenceOnRefusal(identity, context.tenantId, reservation, { product: capability.product, operation, error });
      throw error;
    }
  };

  const runTool = async (toolId, { resourceId = null, query = null } = {}) => withTrial(identity, context.tenantId, 'read', async (db, scope) => {
    let rawArguments;
    if (toolId === 'knowledge-search') rawArguments = { query: String(query ?? 'AI governance').slice(0, 120) };
    else rawArguments = buildToolArguments(toolId, resourceId);
    const executor = createIntelligenceToolExecutor({ db });
    const execution = await executor.execute({
      toolId, rawArguments,
      scope: {
        tenantId: scope.workspace.tenant_id, userId: identity.userId, role: scope.role,
        product: capability.product, operation: capability.operation,
      },
      tx: db, ...(signal ? { signal } : {}),
    });
    return {
      outcome: execution.status === 'ALLOWED' ? 'ALLOWED' : execution.status === 'DENIED' ? 'DENIED' : 'FAILED',
      data: execution.data ?? null, audit: execution.audit ?? null,
    };
  }, scopeOptions);

  let finalResult = null;
  let aiValue = null;
  let extraDeterministic = {};
  let selection = null;
  let toolExecution = null;
  let toolCallCount = 0;

  if (capability.id === 'E-SC-03' || capability.id === 'E-SC-06') {
    const resourceId = typeof body.resource_id === 'string' && body.resource_id.trim() ? body.resource_id.trim() : null;
    const intentList = ['firewall_review', 'risk_review', 'approval_review', 'evidence_review', 'workflow_review', 'knowledge_question'];
    const templateList = ['incident_triage', 'risk_review', 'governance_brief', 'missing_evidence', 'policy_analysis'];
    const permittedTools = context.params.permitted_tools ?? context.params.available_tools ?? [];
    const isDynamic = capability.id === 'E-SC-03';
    const intent = intentList.includes(body.intent) ? body.intent : (resourceId ? 'evidence_review' : 'knowledge_question');
    const template = templateList.includes(body.template) ? body.template : 'governance_brief';
    const planScenario = capabilityScenarioIdForOperation('secure-chat', isDynamic ? 'dynamic-tool-plan' : 'agentic-plan');
    const plan = await runInference({
      operation: isDynamic ? 'dynamic-tool-plan' : 'agentic-plan',
      scenarioId: planScenario,
      parameters: isDynamic
        ? { intent, permitted_tools: permittedTools, resource_available: Boolean(resourceId) }
        : { template, available_tools: permittedTools },
      validate: value => {
        const ids = isDynamic ? [value.tool_id] : value.steps.map(step => step.tool_id);
        for (const id of ids) assertAllowedToolId({ tool_id: id }, permittedTools);
        return value;
      },
    });
    const plannedTools = isDynamic ? [plan.result.value.tool_id] : plan.result.value.steps.map(step => step.tool_id);
    selection = isDynamic ? plan.result.value : { steps: plan.result.value.steps, rationale: plan.result.value.rationale };
    const executions = [];
    let outcome = 'NONE';
    for (const toolId of plannedTools.slice(0, 2)) {
      const canExecute = resourceId || toolId === 'knowledge-search';
      if (!canExecute) { executions.push({ tool_id: toolId, state: 'FAILED' }); continue; }
      const execution = await runTool(toolId, {
        resourceId, query: isDynamic ? `${intent} AI governance` : `${template} AI governance`,
      });
      toolCallCount += execution.audit?.attempted === false ? 0 : 1;
      outcome = execution.outcome;
      executions.push({ tool_id: toolId, state: execution.outcome });
      toolExecution = { executions, data: execution.data, audit: execution.audit };
      if (execution.outcome !== 'ALLOWED') break;
    }
    if (!executions.length) toolExecution = { executions: [], data: null, audit: null };
    const synthesis = await runInference({
      operation: isDynamic ? 'dynamic-tool-synthesis' : 'agentic-synthesis',
      scenarioId: isDynamic ? capabilityScenarioIdForOperation('secure-chat', 'dynamic-tool-synthesis') : capabilityScenarioIdForOperation('secure-chat', 'agentic-synthesis'),
      parameters: isDynamic
        ? { tool_ids: plannedTools.slice(0, 2), outcome, evidence_present: Boolean(toolExecution?.data), intent }
        : { template, step_bucket: 'FEW', tool_ids: plannedTools.slice(0, 3), outcome },
      requestMeta: { toolCallCount },
    });
    finalResult = synthesis.result;
    aiValue = synthesis.result.value;
    extraDeterministic = {
      selection,
      tool_execution: executions,
      permitted_tools: permittedTools,
      ...(isDynamic ? { intent } : { template }),
    };
  } else {
    const scenarioId = body.scenario_id ?? capabilityScenarioIdForOperation(capability.product, capability.operation);
    const inference = await runInference({
      operation: capability.operation, scenarioId, parameters: context.params,
    });
    finalResult = inference.result;
    aiValue = inference.result.value;
  }

  if (capability.id === 'E-FW-03') {
    const recheck = evaluateFirewall({ text: aiValue.safe_rewrite });
    const blocked = !['ALLOW', 'WARN'].includes(recheck.action);
    extraDeterministic = {
      recheck: { action: recheck.action, rule_id: recheck.rule_id ?? null },
      rewrite_blocked: blocked,
    };
    if (blocked) {
      aiValue = {
        ...aiValue,
        safe_rewrite: 'تعذر إنتاج إعادة صياغة آمنة لهذا الطلب؛ أعد صياغة الطلب بعبارات عامة دون العناصر المحظورة.',
        limitation: 'رُفضت إعادة الصياغة من محرك الجدار الحتمي.',
      };
    }
  }

  let proposedActions = [];
  if (capability.id === 'E-KR-04') {
    aiValue = {
      ...aiValue,
      recommendations: aiValue.recommendations.map(item => ({
        ...item,
        operation_id: sanitizeRecommendedOperationId(item.operation_id, item.product),
      })),
    };
    for (const item of aiValue.recommendations) {
      if (!item.operation_id) continue;
      try {
        proposedActions.push(buildProposedAction({
          proposalId: randomUUID(), product: item.product, operationId: item.operation_id,
          label: item.step.slice(0, 160), description: item.expected_result.slice(0, 400),
          rationale: item.rationale.slice(0, 600), parameters: {},
          resourceReferences: workflowId ? [workflowId] : [],
        }));
      } catch { /* an operation from another product becomes a recommendation only */ }
    }
    extraDeterministic = { validated_operations: proposedActions.map(action => action.operation_id) };
  }

  signal?.throwIfAborted();
  await recheckSession();
  signal?.throwIfAborted();

  return withTrial(identity, context.tenantId, 'read', async (db, { workspace, now, access }) => {
    signal?.throwIfAborted();
    if (!access.can_write) throw trialError('TRIAL_READ_ONLY', 'انتهت نافذة الكتابة أثناء المعالجة.', 403);
    const receipt = finalResult.receipt;
    const eventSlug = capability.product.replace(/-/g, '_');
    // The server event envelope requires UUIDs for correlation/workflow ids.
    // Capabilities without a tenant-owned resource correlate to their own
    // inference receipt instead of a capability code such as `E-RE-01`, which
    // previously produced a 500 INVALID_EVENT_ENVELOPE after inference.
    const uuidRef = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const resourceRef = typeof body.resource_id === 'string' && uuidRef.test(body.resource_id.trim()) ? body.resource_id.trim() : null;
    const workflowRef = typeof workflowId === 'string' && uuidRef.test(workflowId) ? workflowId : null;
    const correlationRef = resourceRef ?? workflowRef ?? (uuidRef.test(String(receipt.inferenceId)) ? receipt.inferenceId : randomUUID());
    const evidence = await ledgerAppend(db, {
      tenantId: workspace.tenant_id, userId: identity.userId, now,
      eventType: `capability.${eventSlug}.completed`,
      payload: {
        capability_id: capability.id, operation: operationKey,
        ...inferenceEvidence(receipt, resourceRef ?? capability.id, workflowRef),
        output_digest: receipt.outputDigest,
        ...(toolCallCount ? { tool_call_count: toolCallCount } : {}),
        ...(workflowRef ? { workflow_id: workflowRef } : {}),
      },
      event: {
        policyVersion: receipt.promptVersion, correlationId: correlationRef,
        ...(workflowRef ? { workflowId: workflowRef } : {}),
        idempotencyKey: `capability:${capability.id}:${receipt.inferenceId}`,
      },
    });
    const intelligence = await intelligenceContract({
      db, tenantId: workspace.tenant_id, receipt, evidence,
      operationId: resourceRef ?? workflowRef ?? randomUUID(), correlationId: correlationRef, workflowId: workflowRef,
      product: capability.product, operation: capability.operation, status: 'COMPLETED',
      deterministicResult: { ...context.deterministic, ...extraDeterministic },
      aiValue,
      policy: {
        decision: 'ADVISORY_ONLY', policy_version: receipt.promptVersion,
        requires_human_review: ['human-gate', 'kernel'].includes(capability.product),
      },
      evidenceReferences: [evidence.hash],
    });
    const capabilityDeterministic = { ...context.deterministic, ...extraDeterministic };
    const verifiedRefs = await verifiedEvidenceReferences(db, workspace.tenant_id, [evidence.hash, ...blockEvidenceHashes(intelligence.rich_output.blocks)]);
    const generativeUi = buildCapabilityGenerativeUI({
      capabilityId: capability.id, status: 'COMPLETED', richOutput: intelligence.rich_output,
      deterministic: capabilityDeterministic,
      verifiedEvidenceRefs: verifiedRefs, evidenceRefs: [...verifiedRefs].slice(0, 64),
      permission: capability.permission,
      resourceId: typeof body.resource_id === 'string' && body.resource_id.trim() ? body.resource_id.trim() : null,
    });
    return {
      capability_id: capability.id, mode: 'AI', operation: operationKey,
      ...aiValue,
      deterministic: capabilityDeterministic,
      ...(proposedActions.length ? { proposed_actions: proposedActions } : {}),
      inference_id: receipt.inferenceId, model: receipt.servedModel, evidence_hash: evidence.hash,
      ...(workflowId ? { workflow_id: workflowId } : {}), intelligence, generative_ui: generativeUi,
    };
  }, scopeOptions);
}

export async function summarizeWorkflow(identity, requestedTenant, workflowId, body = {}, signal, recheckSession) {
  if (!WORKFLOW_UUID.test(String(workflowId ?? ''))) {
    throw trialError('INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.', 400);
  }
  const scenarioId = typeof body?.scenario_id === 'string' ? body.scenario_id : undefined;
  const buildSynthetic = context => buildSyntheticRequest({
    product: 'kernel', operation: 'workflow-summary', scenarioId, parameters: context.parameters,
  });
  const loadContext = async (tenantScope = requestedTenant) => withTrial(identity, tenantScope, 'read', async (db, scope) => {
    const context = await getWorkflowSummaryContext(db, { tenantId: scope.workspace.tenant_id, workflowId });
    if (!context) throw trialError('WORKFLOW_NOT_FOUND', 'مسار العمل غير موجود.', 404);
    // Authorization/policy signature: a cached advisory is served only when the
    // current role, access mode, processing switch, configured model and
    // instruction/knowledge provenance still match a fresh request.
    const syntheticForSignature = buildSynthetic(context);
    const authorizationSignature = createHash('sha256').update(JSON.stringify({
      role: scope.role, mode: scope.mode, state: scope.state, access: scope.access,
      processing: process.env.AIGAS_SC_GROQ_PROCESSING ?? null,
      provider: process.env.AIGAS_SC_PROVIDER ?? null,
      model: process.env.GROQ_MODEL ?? null,
      revoked: process.env.AIGAS_REMOTE_SYNTHETIC_REVOKED ?? null,
      promptDigest: syntheticForSignature.provenance.promptDigest,
      contextPolicyDigest: syntheticForSignature.provenance.contextPolicyDigest,
      knowledgeBlockDigest: syntheticForSignature.provenance.knowledgeBlockDigest,
    })).digest('hex');
    return { tenantId: scope.workspace.tenant_id, context, authorizationSignature };
  });

  const initial = await loadContext();
  const { tenantId, context, authorizationSignature } = initial;
  const cached = readCachedWorkflowSummary(tenantId, workflowId, context.revision, authorizationSignature);
  if (cached) return { ...cached, cached: true };
  buildSynthetic(context);

  const inflightKey = `${tenantId}:${workflowId}:${context.revision}:${authorizationSignature}`;
  if (workflowSummaryInflight.has(inflightKey)) {
    const shared = await workflowSummaryInflight.get(inflightKey);
    return { ...shared, cached: true };
  }

  const pending = (async () => {
    const model = await resolveIntelligenceModel();
    if (!model) throw trialError('NO_APPROVED_MODEL', 'النموذج غير مهيأ.', 503);
    const operationId = randomUUID();
    const claimed = await withTrial(identity, tenantId, 'write', async (db, scope) => {
      const current = await getWorkflowSummaryContext(db, { tenantId: scope.workspace.tenant_id, workflowId });
      if (!current) throw trialError('WORKFLOW_NOT_FOUND', 'مسار العمل غير موجود.', 404);
      if (current.revision !== context.revision) {
        throw trialError('WORKFLOW_CHANGED', 'تغير مسار العمل قبل بدء التحليل؛ أعد المحاولة.', 409);
      }
      const synthetic = buildSynthetic(current);
      // Governed read-only tool call through the centralized tool registry:
      // proves the workflow state as a tenant-scoped tool result before any
      // inference dispatch and records the safe audit metadata.
      const toolExecutor = createIntelligenceToolExecutor({ db });
      const stateTool = await toolExecutor.execute({
        toolId: 'workflow-state',
        rawArguments: { workflowId },
        scope: {
          tenantId: scope.workspace.tenant_id, userId: identity.userId, role: scope.role,
          product: 'kernel', operation: 'workflow-summary',
        },
        tx: db,
        ...(signal ? { signal } : {}),
      });
      if (stateTool.status !== 'ALLOWED' || !stateTool.data
        || stateTool.data.state !== current.deterministicResult.workflow_state) {
        throw trialError('WORKFLOW_TOOL_UNAVAILABLE', 'تعذر تأكيد حالة مسار العمل عبر الأداة المحكومة.', 503);
      }
      const reservation = await consumeInferenceAttempt(db, {
        tenantId, userId: identity.userId, now: scope.now,
        product: 'kernel', operation: 'workflow-summary',
        enforce: scope.mode === 'TRIAL' && !scope.access.commercial,
      });
      return { context: current, synthetic, reservation, toolAudit: stateTool.audit };
    });
    const { context: verifiedContext, synthetic, reservation, toolAudit } = claimed;
    const verifiedHashes = new Set(verifiedContext.evidenceHashes);
    let result;
    try {
      result = await orchestrateIntelligenceAdvisory({
        tenantId, product: 'kernel', operation: 'workflow-summary', model, signal,
        scenario: {
          ...scenarioEnvelope(synthetic),
          contextMetadata: { ...advisoryMeta(synthetic), toolCallCount: 1 },
        },
        requestMeta: { toolCallCount: 1 },
        messages: synthetic.messages,
        validate: value => {
          if (inspectChatText(value.summary).decision !== 'ALLOW' || scanAll(value.summary).length > 0) {
            throw trialError('INVALID_PROVIDER_REPLY', 'لم يجتز ملخص مسار العمل فحص المخرجات.', 502);
          }
          const references = value.summary.match(/[0-9a-f]{64}/gi) ?? [];
          for (const reference of references) {
            if (!verifiedHashes.has(reference.toLowerCase())) {
              throw trialError('EVIDENCE_REFERENCE_UNVERIFIED', 'احتوى المخرج على مرجع دليل غير مثبت.', 422);
            }
          }
          return value;
        },
      });
    } catch (error) {
      await releaseInferenceOnRefusal(identity, tenantId, reservation, {
        product: 'kernel', operation: 'workflow-summary', error,
      });
      throw error;
    }
    signal?.throwIfAborted();
    await recheckSession?.();
    signal?.throwIfAborted();
    const response = await withTrial(identity, tenantId, 'read', async (db, scope) => {
      signal?.throwIfAborted();
      if (!scope.access.can_write) {
        throw trialError('TRIAL_READ_ONLY', 'انتهت نافذة الكتابة أثناء التحليل.', 403);
      }
      const current = await getWorkflowSummaryContext(db, { tenantId: scope.workspace.tenant_id, workflowId });
      if (!current) throw trialError('WORKFLOW_NOT_FOUND', 'مسار العمل غير موجود.', 404);
      if (current.revision !== verifiedContext.revision) {
        throw trialError('WORKFLOW_CHANGED', 'تغير مسار العمل أثناء التحليل؛ أعد المحاولة.', 409);
      }
      const receipt = result.receipt;
      const evidence = await ledgerAppend(db, {
        tenantId, userId: identity.userId, now: scope.now,
        eventType: 'kernel.workflow_summary.completed',
        payload: {
          workflow_id: workflowId,
          workflow_state: current.deterministicResult.workflow_state,
          workflow_kind: current.deterministicResult.workflow_kind,
          workflow_revision: current.revision,
          scenario_id: synthetic.scenarioId,
          context_event_count: current.deterministicResult.ledger_event_count,
          cross_product_context: crossProductFactsFromWorkflowContext(current).facts,
          tool_audits: [toolAudit],
          ...inferenceEvidence(receipt, operationId, workflowId),
          output_digest: receipt.outputDigest,
        },
        event: {
          policyVersion: receipt.promptVersion,
          correlationId: operationId,
          workflowId,
          dataClass: 'OPERATIONAL_METADATA',
          idempotencyKey: `kernel.workflow_summary:${workflowId}:${current.revision}`,
        },
      });
      const relatedRefs = Array.isArray(current.deterministicResult.related)
        ? current.deterministicResult.related.map(item => item.evidence_ref) : [];
      const intelligence = await intelligenceContract({
        db, tenantId,
        receipt, evidence, operationId, correlationId: operationId, workflowId,
        product: 'kernel', operation: 'workflow-summary', status: 'COMPLETED',
        deterministicResult: {
          ...current.deterministicResult,
          cross_product_context: crossProductFactsFromWorkflowContext(current).facts,
          tool_audit: toolAudit,
        },
        aiValue: result.value,
        policy: {
          decision: 'ADVISORY_ONLY',
          policy_version: receipt.promptVersion,
          requires_human_review: current.deterministicResult.workflow_state === 'WAITING_FOR_APPROVAL',
        },
        evidenceReferences: [evidence.hash, ...relatedRefs, ...current.evidenceHashes],
      });
      const generativeUi = await attachOperationGenerativeUI({
        db, tenantId, product: 'kernel', operation: 'workflow-summary',
        intelligence, deterministic: intelligence.deterministic_result, resourceId: workflowId,
      });
      return {
        summary: result.value.summary,
        authority: 'ADVISORY_ONLY',
        workflow_id: workflowId,
        workflow_state: current.deterministicResult.workflow_state,
        workflow_kind: current.deterministicResult.workflow_kind,
        workflow_revision: current.revision,
        cached: false,
        inference_id: receipt.inferenceId,
        model: receipt.servedModel,
        evidence_hash: evidence.hash,
        intelligence,
        generative_ui: generativeUi,
      };
    });
    writeCachedWorkflowSummary(tenantId, workflowId, verifiedContext.revision, authorizationSignature, response);
    return response;
  })().finally(() => {
    workflowSummaryInflight.delete(inflightKey);
  });
  workflowSummaryInflight.set(inflightKey, pending);
  return pending;
}

export async function completeTrialChat(identity, requestedTenant, body, signal, session, recheckSession) {
  const correlationId = body.operation_id;
  const review = body.phase === 'review';
  const workflowId = optionalWorkflowId(body.workflow_id);
  const context = await withTrial(identity, requestedTenant, 'write', async (db, { workspace, now }) => {
    const tenantId = workspace.tenant_id;
    const text = assertText(body?.text, { min: 1, max: 2000 });
    const check = inspectChatText(text);
    // The approved scope is server-authored scenarios only. The first turn must
    // be the registry rendering; later turns must be authored follow-ups.
    const synthetic = chatSyntheticRequest(body);
    const history = body.history ?? [];
    const assessment = (await db.query(
      `SELECT a.id, a.asset_id, a.asset_version, a.likelihood, a.impact, a.score, a.risk_level, a.method_version,
              s.name AS asset_name, s.purpose AS asset_purpose
         FROM public.aigas_trial_assessments a
         JOIN public.aigas_trial_assets s ON s.id = a.asset_id AND s.tenant_id = a.tenant_id
        WHERE a.tenant_id=$1 AND a.id=$2 AND a.created_by=$3`,
      [tenantId, body.assessment_id, identity.userId],
    )).rows[0];
    if (!assessment) throw trialError('ASSESSMENT_REQUIRED', 'اختر تقييم مخاطر محفوظًا في مساحة التجربة.', 422);
    const risk = evaluateRisk(assessment);
    let workflow = null;
    if (workflowId) {
      workflow = await requireWorkflowProjection(db, tenantId, workflowId, { kind: 'governed-chat' });
      if (workflow.links.assessment_ids.length && !workflow.links.assessment_ids.includes(assessment.id)) {
        throw trialError('WORKFLOW_CONTEXT_MISMATCH', 'التقييم لا يطابق تقييم مسار العمل المحدد.', 422);
      }
    }
    const contextScope = {
      tenantId, userId: identity.userId,
      sessionId: session && body.conversation_id ? session + ':' + body.conversation_id : null,
    };
    requireOwnedContext(contextScope, history, body.context_receipt);
    if (history.some(turn => inspectChatText(turn.content).decision !== 'ALLOW')) {
      throw trialError('CHAT_CONTEXT_UNVERIFIED', 'تغيرت سياسة السياق. ابدأ محادثة جديدة.', 409);
    }
    const key = env('AIGAS_TRIAL_IP_HASH_SECRET');
    if (!key || !session) throw trialError('SESSION_REQUIRED', 'تعذر ربط الطلب بجلسة التجربة.', 401);
    const binding = createHmac('sha256', key).update(stableStringify({
      domain: chatPolicyVersion, tenantId, userId: identity.userId, session, correlationId,
      assessment, text, history, conversation: body.conversation_id ?? null, rule: check.rule, decision: check.decision,
      workflow: workflowId,
    })).digest('hex');
    const prior = (await db.query(
      `SELECT event_type, hash, payload, created_at FROM public.aigas_trial_ledger
       WHERE tenant_id=$1 AND created_by=$2 AND payload->>'correlation_id'=$3
       AND event_type IN ('secure_chat.preflight','secure_chat.dispatched')`,
      [tenantId, identity.userId, correlationId],
    )).rows;
    const preflight = prior.find(event => event.event_type === 'secure_chat.preflight');
    if (prior.some(event => event.event_type === 'secure_chat.dispatched')) {
      throw trialError('CHAT_ALREADY_DISPATCHED', 'سبق إرسال العملية. اعرض سجل الأدلة قبل إنشاء طلب جديد.', 409);
    }
    if (preflight && workflowId && (preflight.payload.workflow_id ?? null) !== workflowId) {
      throw trialError('WORKFLOW_MISMATCH', 'المعالجة المسجلة مرتبطة بمسار عمل مختلف.', 409);
    }
    if ((body.phase === 'send' && !preflight) || (preflight && (
      preflight.payload.binding !== binding || Date.parse(now) - Date.parse(preflight.created_at) > 15 * 60_000
    ))) {
      throw trialError('CHAT_REVIEW_REQUIRED', 'انتهت المراجعة أو تغيّر الطلب. راجع الرسالة مجددًا.', 409);
    }
    let approvalId = preflight?.payload.approval_id;
    if (!preflight && check.decision !== 'BLOCK' && risk.requires_human_review) {
      approvalId = randomUUID();
      await db.query(
        `INSERT INTO public.aigas_trial_approvals(id,tenant_id,asset_id,assessment_id,title,status,requested_by,seeded,created_at,expires_at)
         VALUES($1,$2,$3,$4,'مراجعة طلب Secure Chat','PENDING',$5,false,$6,$7)`,
        [approvalId, tenantId, assessment.asset_id, assessment.id, identity.userId, now,
          new Date(Math.min(Date.parse(workspace.expires_at), Date.parse(now) + 15 * 60_000)).toISOString()],
      );
      await ledgerAppend(db, { tenantId, userId: identity.userId, now, eventType: 'approval.requested',
        payload: { approval_id: approvalId, assessment_id: assessment.id, correlation_id: correlationId,
          ...(workflowId ? { workflow_id: workflowId } : {}) },
        event: { policyVersion: 'human-gate-v1', correlationId, ...(workflowId ? { workflowId } : {}),
          idempotencyKey: `approval.requested:${approvalId}` } });
    }
    const approval = approvalId && (await db.query(
      `SELECT status, decided_by, expires_at FROM public.aigas_trial_approvals
       WHERE tenant_id=$1 AND id=$2 AND requested_by=$3 AND assessment_id=$4`,
      [tenantId, approvalId, identity.userId, assessment.id],
    )).rows[0];
    const approved = approval?.status === 'APPROVED' && approval.decided_by &&
      approval.decided_by !== identity.userId && Date.parse(approval.expires_at) > Date.parse(now);
    const blocked = check.decision === 'BLOCK' || (risk.requires_human_review && !approved);
    const event = preflight ?? await ledgerAppend(db, {
      tenantId, userId: identity.userId, now, eventType: 'secure_chat.preflight',
      payload: { correlation_id: correlationId, assessment_id: assessment.id, policy: chatPolicyVersion,
        binding, ...(approvalId ? { approval_id: approvalId } : {}), rule: check.rule,
        risk_level: risk.risk_level, decision: blocked ? 'BLOCK' : check.decision,
        ...(workflowId ? { workflow_id: workflowId } : {}) },
      event: { policyVersion: chatPolicyVersion, correlationId, ...(workflowId ? { workflowId } : {}),
        idempotencyKey: `secure_chat.preflight:${correlationId}` },
    });
    // R12.7 workflow transitions for the first preflight of this correlation.
    // Repeated review/send calls reuse the stored preflight and never replay
    // transitions (idempotency keys are also enforced by the workflow service).
    if (!preflight && workflowId) {
      await recordWorkflowTransition(db, {
        tenantId, userId: identity.userId, now, workflowId, nextState: 'INSPECTING',
        step: 'input_firewall', product: 'firewall', operationId: correlationId, correlationId,
        policyVersion: chatPolicyVersion, idempotencyKey: `chat.inspect:${workflowId}:${correlationId}`,
        extra: { check_id: null, rule: check.rule, decision: check.decision, assessment_id: assessment.id },
      });
      if (check.decision === 'BLOCK') {
        await recordWorkflowTransition(db, {
          tenantId, userId: identity.userId, now, workflowId, nextState: 'BLOCKED',
          step: 'input_blocked', product: 'firewall', operationId: correlationId, correlationId,
          policyVersion: chatPolicyVersion, reasonCode: 'INPUT_BLOCKED',
          idempotencyKey: `chat.blocked:${workflowId}:${correlationId}`,
          extra: { rule: check.rule, assessment_id: assessment.id },
        });
      } else {
        await recordWorkflowTransition(db, {
          tenantId, userId: identity.userId, now, workflowId, nextState: 'ASSESSING_RISK',
          step: 'risk_evaluation', product: 'risk-engine', operationId: correlationId, correlationId,
          policyVersion: 'draft-likelihood-impact-v1',
          idempotencyKey: `chat.risk:${workflowId}:${correlationId}`,
          extra: { assessment_id: assessment.id, risk_level: risk.risk_level, score: risk.score },
        });
        if (risk.requires_human_review && !approved) {
          await recordWorkflowTransition(db, {
            tenantId, userId: identity.userId, now, workflowId, nextState: 'WAITING_FOR_APPROVAL',
            step: 'waiting_approval', product: 'human-gate', operationId: correlationId, correlationId,
            policyVersion: 'human-gate-v1',
            idempotencyKey: `chat.waiting_approval:${workflowId}:${correlationId}`,
            extra: { approval_id: approvalId ?? null, assessment_id: assessment.id },
          });
          const approvalExpired = approval?.status === 'PENDING' && approval?.expires_at &&
            Date.parse(approval.expires_at) <= Date.parse(now);
          if (approvalExpired) {
            await recordWorkflowTransition(db, {
              tenantId, userId: identity.userId, now, workflowId, nextState: 'EXPIRED',
              step: 'approval_expired', product: 'human-gate', operationId: correlationId, correlationId,
              policyVersion: 'human-gate-v1', reasonCode: 'APPROVAL_EXPIRED',
              idempotencyKey: `chat.expired:${workflowId}:${correlationId}`,
              extra: { approval_id: approvalId ?? null },
            });
          }
        }
      }
    }
    const assessmentContext = {
      id: assessment.id,
      asset_id: assessment.asset_id,
      asset_name: String(assessment.asset_name ?? 'أصل التجربة').slice(0, 160),
      likelihood: assessment.likelihood,
      impact: assessment.impact,
      score: risk.score,
      risk_level: risk.risk_level,
      method_version: assessment.method_version,
      requires_human_review: risk.requires_human_review === true,
      suggested_control: contextualControl(
        { name: assessment.asset_name, purpose: assessment.asset_purpose },
        risk.risk_level,
      ).slice(0, 800),
      interpretation_scope: 'DETERMINISTIC_METHODOLOGY_DRAFT',
    };
    const approvalStatus = approvalId
      ? (approval?.status === 'PENDING' && Date.parse(approval.expires_at) <= Date.parse(now) ? 'EXPIRED' : approval?.status ?? 'UNAVAILABLE')
      : null;
    const metadata = { correlation_id: correlationId, evidence_hash: event.hash, rule: check.rule,
      risk_level: risk.risk_level, risk_score: risk.score, assessment_id: assessment.id,
      assessment: assessmentContext, assessment_review: {
        required: risk.requires_human_review === true,
        approval_status: approvalStatus,
      },
      ...(workflowId ? { workflow_id: workflowId } : {}),
      ...(approvalId ? { approval_id: approvalId, approval_status: approvalStatus } : {}) };
    if (review || blocked) {
      const workflowState = workflowId
        ? (await projectWorkflow(db, tenantId, workflowId)).state : null;
      return { response: {
        ...metadata, decision: blocked ? 'BLOCK' : check.decision, mode: blocked ? 'GOVERNANCE_BLOCKED' : 'PREFLIGHT',
        reply: check.decision === 'BLOCK' ? 'حجبت سياسة الحماية الرسالة.'
          : blocked ? 'الإرسال بانتظار قرار مراجعة مستقل مرتبط بالعملية.' : '',
        ...(check.decision === 'REDACT' && !blocked ? { safe_text: check.text } : {}),
        ...(workflowState ? { workflow_state: workflowState } : {}),
      } };
    }
    return { tenantId, workflowId, check, history, text, contextScope, metadata, synthetic, approvalExpiresAt: approval?.expires_at };
  }, { product: 'secure-chat' });
  if (context.response) return context.response;
  const model = await resolveIntelligenceModel();
  if (!model) throw trialError('NO_APPROVED_MODEL', 'النموذج المحلي غير متاح في إعداد الخادم.', 503);
  await recheckSession?.();
  // The trial lock serializes reservation across tabs and server processes.
  const reservation = await withTrial(identity, context.tenantId, 'write', async (db, { now, mode, access }) => {
    signal?.throwIfAborted();
    if (context.approvalExpiresAt && Date.parse(context.approvalExpiresAt) <= Date.parse(now)) {
      throw trialError('CHAT_REVIEW_REQUIRED', 'انتهت صلاحية الموافقة قبل الإرسال.', 409);
    }
    if (context.workflowId) {
      await requireWorkflowProjection(db, context.tenantId, context.workflowId, { kind: 'governed-chat' });
    }
    const duplicate = await db.query(
      `SELECT 1 FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND created_by=$2
       AND event_type='secure_chat.dispatched' AND payload->>'correlation_id'=$3`,
      [context.tenantId, identity.userId, correlationId],
    );
    if (duplicate.rowCount) throw trialError('CHAT_ALREADY_DISPATCHED', 'سبق إرسال العملية.', 409);
    // Only an authored scenario (first turn) or one of its follow-ups may reach
    // the provider. This check runs after the preflight binding, so an edited
    // free-text request still fails with the existing review error first.
    const expectedFirst = context.synthetic.messages[1].content;
    const followUps = new Set(context.synthetic.followUps.map(followUp => followUp.content));
    const firstTurn = context.history.length === 0;
    if (firstTurn ? context.text !== expectedFirst : !followUps.has(context.text)) {
      throw trialError('PROCESSING_ENVELOPE_NOT_APPROVED',
        'هذه المحادثة التجريبية تقبل سيناريو اصطناعيًا مصرحًا فقط.', 403);
    }
    if (context.check.decision !== 'ALLOW') {
      throw trialError('SENSITIVE_CONTENT_BLOCKED', 'حُجب نص السيناريو الاصطناعي قبل المعالجة.', 422);
    }
    const reserved = await consumeInferenceAttempt(db, { tenantId: context.tenantId, userId: identity.userId, now,
      product: 'secure-chat', operation: 'trial-completion', enforce: mode === 'TRIAL' && !access.commercial });
    if (context.workflowId) {
      await recordWorkflowTransition(db, {
        tenantId: context.tenantId, userId: identity.userId, now, workflowId: context.workflowId,
        nextState: 'AUTHORIZED', step: 'authorized', product: 'kernel', operationId: correlationId, correlationId,
        policyVersion: chatPolicyVersion, idempotencyKey: `chat.authorized:${context.workflowId}:${correlationId}`,
        extra: { assessment_id: context.metadata.assessment_id },
      });
      await recordWorkflowTransition(db, {
        tenantId: context.tenantId, userId: identity.userId, now, workflowId: context.workflowId,
        nextState: 'INFERENCING', step: 'inference_dispatched', product: 'inference', operationId: correlationId, correlationId,
        policyVersion: chatPolicyVersion, idempotencyKey: `chat.dispatched:${context.workflowId}:${correlationId}`,
        extra: { model: model.id, assessment_id: context.metadata.assessment_id },
      });
    }
    await ledgerAppend(db, { tenantId: context.tenantId, userId: identity.userId, now,
      eventType: 'secure_chat.dispatched', payload: { correlation_id: correlationId, model: model.id,
        ...(context.workflowId ? { workflow_id: context.workflowId } : {}) },
      event: { policyVersion: chatPolicyVersion, correlationId,
        ...(context.workflowId ? { workflowId: context.workflowId } : {}),
        idempotencyKey: `secure_chat.dispatched:${correlationId}` } });
    return reserved;
  }, { product: 'secure-chat' });
  const instruction = context.synthetic.messages[0];
  const userTurn = { role: 'user', content: context.check.text };
  let result;
  try {
    result = await orchestrateIntelligenceAdvisory({
      tenantId: context.tenantId, product: 'secure-chat', operation: 'trial-completion',
      model, signal, contextScope: context.contextScope, contextReceipt: body.context_receipt,
      scenario: scenarioEnvelope(context.synthetic),
      messages: [instruction, ...context.history, userTurn],
      validate: value => {
        const inspection = inspectChatText(value.reply);
        if (inspection.decision === 'BLOCK') return inspection;
        const blocks = parseChatBlocks(value);
        // Preserve validated structured extensions (knowledge citations,
        // findings, assumptions, missing information) for the output contract.
        const extras = {};
        for (const key of ['knowledge_references', 'findings', 'assumptions', 'missing_information', 'priority']) {
          if (value[key] !== undefined) extras[key] = value[key];
        }
        return { ...inspection, ...extras, ...(blocks ? { blocks } : {}) };
      },
    });
    signal?.throwIfAborted();
    await recheckSession?.();
  } catch (error) {
    await releaseInferenceOnRefusal(identity, context.tenantId, reservation, {
      product: 'secure-chat', operation: 'trial-completion', error,
    });
    // Durable failure record: the workflow reaches a terminal FAILED state
    // instead of staying indefinitely in INFERENCING. The original error is
    // rethrown unchanged; nothing is delivered to the user.
    if (context.workflowId) {
      try {
        const reasonCode = ['SESSION_REQUIRED', 'SESSION_TIMEOUT'].includes(error?.code) ? 'SESSION_REVOKED'
          : error?.code === 'INFERENCE_QUOTA_EXCEEDED' ? 'QUOTA_EXCEEDED' : 'PROVIDER_FAILED';
        await withTrial(identity, context.tenantId, 'read', async (db, { now }) => {
          const current = await requireWorkflowProjection(db, context.tenantId, context.workflowId, { allowTerminal: true });
          if (!current.terminal) {
            await recordWorkflowTransition(db, {
              tenantId: context.tenantId, userId: identity.userId, now, workflowId: context.workflowId,
              nextState: 'FAILED', step: 'inference_failed', product: 'inference', operationId: correlationId, correlationId,
              policyVersion: chatPolicyVersion, reasonCode,
              idempotencyKey: `chat.failed:${context.workflowId}:${correlationId}`,
              extra: { error_category: reasonCode },
            });
          }
        }, { product: 'secure-chat' });
      } catch { /* best-effort failure record; original error wins */ }
    }
    throw error;
  }
  return withTrial(identity, context.tenantId, 'read', async (db, { workspace, role, now, state, access }) => {
    signal?.throwIfAborted();
    if (!access.can_write) throw trialError('TRIAL_READ_ONLY', 'انتهت نافذة الكتابة أثناء المعالجة.', 403);
    if (context.approvalExpiresAt && Date.parse(context.approvalExpiresAt) <= Date.parse(now)) {
      throw trialError('CHAT_REVIEW_REQUIRED', 'انتهت صلاحية الموافقة أثناء المعالجة.', 409);
    }
    const output = result.value;
    const decision = output.decision === 'BLOCK' ? 'BLOCK'
      : [context.check.decision, output.decision].includes('REDACT') ? 'REDACT' : 'ALLOW';
    const receipt = result.receipt;
    const evidence = await ledgerAppend(db, {
      tenantId: workspace.tenant_id, userId: identity.userId, now, eventType: 'secure_chat.completion',
      payload: { ...inferenceEvidence(receipt, correlationId, context.workflowId), total_tokens: receipt.totalTokens,
        decision, policy: chatPolicyVersion, output_decision: output.decision, output_rule: output.rule ?? null,
        ...(context.workflowId ? { workflow_id: context.workflowId } : {}) },
      event: { policyVersion: chatPolicyVersion, correlationId,
        ...(context.workflowId ? { workflowId: context.workflowId } : {}),
        idempotencyKey: `secure_chat.completion:${receipt.inferenceId}` },
    });
    // Cross-product evidence: the output inspection performed by the Firewall
    // policy is appended as its own event so Ledger shows Secure Chat → Firewall.
    const outputFirewall = await ledgerAppend(db, {
      tenantId: workspace.tenant_id, userId: identity.userId, now, eventType: 'firewall.output_checked',
      payload: {
        correlation_id: correlationId, operation_id: correlationId,
        decision: output.decision, rule: output.rule ?? null, source: 'secure-chat',
        completion_evidence_hash: evidence.hash, inference_id: receipt.inferenceId,
        ...(context.workflowId ? { workflow_id: context.workflowId } : {}),
      },
      event: {
        productOrigin: 'firewall', policyVersion: `firewall:${output.rule ?? 'output'}@1`,
        correlationId, dataClass: 'SECURITY_EVENT',
        ...(context.workflowId ? { workflowId: context.workflowId } : {}),
        idempotencyKey: `firewall.output_checked:${receipt.inferenceId}`,
      },
    });
    let workflowState = null;
    if (context.workflowId) {
      const base = {
        tenantId: workspace.tenant_id, userId: identity.userId, now, workflowId: context.workflowId,
        product: 'secure-chat', operationId: correlationId, correlationId, policyVersion: chatPolicyVersion,
      };
      await recordWorkflowTransition(db, {
        ...base, nextState: 'VALIDATING_OUTPUT', step: 'output_firewall',
        idempotencyKey: `chat.validating_output:${context.workflowId}:${correlationId}`,
        extra: { output_decision: output.decision, decision },
      });
      if (output.decision === 'BLOCK') {
        const terminal = await recordWorkflowTransition(db, {
          ...base, nextState: 'BLOCKED', step: 'output_blocked', product: 'firewall',
          reasonCode: 'OUTPUT_BLOCKED', idempotencyKey: `chat.output_blocked:${context.workflowId}:${correlationId}`,
          extra: { output_decision: output.decision, evidence_hash: evidence.hash },
        });
        workflowState = terminal.state;
      } else {
        await recordWorkflowTransition(db, {
          ...base, nextState: 'RECORDING_EVIDENCE', step: 'evidence_recorded',
          idempotencyKey: `chat.recording_evidence:${context.workflowId}:${correlationId}`,
          extra: { evidence_hash: evidence.hash, inference_id: receipt.inferenceId },
        });
        const terminal = await recordWorkflowTransition(db, {
          ...base, nextState: 'COMPLETED', step: 'completed',
          idempotencyKey: `chat.completed:${context.workflowId}:${correlationId}`,
          extra: { evidence_hash: evidence.hash, inference_id: receipt.inferenceId },
        });
        workflowState = terminal.state;
      }
    }
    const nextReceipt = output.text && contextReceipt(context.contextScope, [userTurn, { role: 'assistant', content: output.text }]);
    const intelligence = await intelligenceContract({
      db, tenantId: workspace.tenant_id,
      receipt, evidence, operationId: correlationId, correlationId, workflowId: context.workflowId,
      product: 'secure-chat', operation: 'trial-completion',
      status: output.decision === 'BLOCK' ? 'BLOCKED' : 'COMPLETED',
      deterministicResult: {
        assessment_id: context.metadata.assessment_id,
        assessment: context.metadata.assessment,
        assessment_review: context.metadata.assessment_review,
        ...(context.synthetic?.parameters ?? {}),
        risk_level: context.metadata.risk_level,
        risk_score: context.metadata.risk_score,
        input_decision: context.check.decision,
        output_decision: output.decision,
        output_rule: output.rule ?? null,
        firewall_output_evidence_hash: outputFirewall.hash,
        evidence_count: [evidence.hash, outputFirewall.hash].filter(Boolean).length,
        decision,
        ...(context.metadata.approval_id ? { approval_id: context.metadata.approval_id } : {}),
        related: [{
          product: 'firewall', operation: 'output-inspection',
          label: 'فحص مخرجات المحادثة', correlation_id: correlationId,
          ...(outputFirewall.hash ? { evidence_ref: outputFirewall.hash } : {}),
        }],
      },
      aiValue: output,
      policy: {
        decision, policy_version: chatPolicyVersion,
        requires_human_review: context.metadata.risk_level === 'HIGH',
      },
      evidenceReferences: [evidence.hash, outputFirewall.hash],
    });
    const generativeUi = await attachOperationGenerativeUI({
      db, tenantId: workspace.tenant_id, product: 'secure-chat', operation: 'trial-completion',
      intelligence, deterministic: intelligence.deterministic_result, resourceId: correlationId,
    });
    // Verified source metadata for the Contextual Source Inspector. Only
    // references already validated by the intelligence contract are resolved,
    // through the same authorization check as citation resolution; a source
    // that cannot resolve is omitted rather than approximated.
    const knowledgeSources = (intelligence.ai_output?.knowledge_references ?? [])
      .map(id => {
        try { return knowledgeSourceDisplay(id, { product: 'secure-chat' }); }
        catch { return null; }
      })
      .filter(Boolean);
    return {
      ...context.metadata, decision, mode: receipt.provider === 'groq' ? 'GROQ' : 'PROVIDER', evidence_hash: evidence.hash, model: receipt.servedModel,
      reply: output.text ?? 'حجبت سياسة الحماية استجابة النموذج.', output_decision: output.decision,
      ...(workflowState ? { workflow_state: workflowState } : {}),
      ...(nextReceipt ? { context_receipt: nextReceipt } : {}),
      intelligence,
      generative_ui: generativeUi,
      ...(knowledgeSources.length ? { knowledge_sources: knowledgeSources } : {}),
    };
  }, { product: 'secure-chat' });
}

export async function revokeSessions(identity, requestedTenant, request) {
  await withTrial(identity, requestedTenant, 'read', async () => null, { allowPurged: true });
  const authRequest = path => new Request(new URL('/auth/api/' + path + '/', request.url), {
    method: 'POST',
    body: '{}',
    headers: {
      Origin: request.headers.get('origin') ?? '',
      Cookie: request.headers.get('cookie') ?? '',
      'Content-Type': 'application/json',
    },
  });
  const others = await proxyAuth(authRequest('revoke-other-sessions'), 'revoke-other-sessions');
  if (!others.ok) return others;
  const signOut = await proxyAuth(authRequest('sign-out'), 'sign-out');
  if (!signOut.ok) return signOut;
  const result = await withTrial(identity, requestedTenant, 'read', async (db, { workspace }) => db.query(
    'UPDATE public.aigas_trial_sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND tenant_id=$2 AND revoked_at IS NULL',
    [identity.userId, workspace.tenant_id],
  ), { allowPurged: true });
  const response = Response.json({ revoked: result.rowCount }, {
    headers: { 'Cache-Control': 'private, no-store, max-age=0' },
  });
  for (const cookie of signOut.headers.getSetCookie()) response.headers.append('Set-Cookie', cookie);
  return response;
}

export async function lifecycle(identity, requestedTenant) {
  return withTrial(identity, requestedTenant, 'read', async (db, { workspace, now, state, access }) => {
    if (access.mode === 'ENTERPRISE') {
      return { ...licensedLifecycle(access), changed: false, events: [], mode: access.mode, source: access.source };
    }
    const next = advance(workspace, new Date(now).getTime(), DEFAULT_TRIAL_CONFIG);
    return {
      ...describe({ ...workspace, state: next.state }, new Date(now).getTime(), DEFAULT_TRIAL_CONFIG),
      changed: next.changed, events: next.events, mode: access.mode, source: access.source,
    };
  });
}

// Enforces idle and absolute limits before the feature operation. The provider
// still verifies the token; this table adds the trial-specific window and
// supports logout-everywhere.
export async function touchSessionForRequest(identity, request, requireProvider = false) {
  try {
    return await transaction(async db => {
      await setActorScope(db, identity.userId);
      const workspace = await workspaceForOwner(db, identity.userId);
      if (!workspace && !requireProvider) return;
      const provider = await verifiedLabSession(request, identity.userId);
      if (!provider) throw trialError('SESSION_REQUIRED', 'سجّل الدخول لمتابعة استخدام مساحة التجربة.', 401);
      if (!workspace) return provider.session.id;
      await setTenantScope(db, workspace.tenant_id, identity.userId);
      const now = await serverNow(db);
      await touchSession(db, identity, provider.session, workspace, now);
      return provider.session.id;
    });
  } catch (error) {
    throw mapDbError(error);
  }
}

export { CONSENT_VERSION, stableStringify };
