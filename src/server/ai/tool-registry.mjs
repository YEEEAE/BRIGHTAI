// R12.8.2-D — Governed Tool Registry for the intelligence layer.
//
// Every tool the intelligence layer may request is defined here with metadata,
// strict input/output schemas, required permissions, tenant scope, data
// classification, read-only/consequential classification, approval rule,
// timeout, execution limit and audit requirement. Model-generated arguments are
// untrusted input: they are schema-validated and can never select a tenant,
// elevate a role or request an unrestricted capability (SQL, shell, filesystem,
// arbitrary HTTP, production admin, credentials, secret management).

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';
import { sanitizeToolResult } from '../agents/memory.mjs';
import { retrieveKnowledge } from './governed-retrieval.mjs';

export const TOOL_REGISTRY_VERSION = 'aigas-tool-registry-v1';

const uuid = z.uuid();
const PRODUCTS = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'];
export const PROHIBITED_TOOL_CAPABILITIES = Object.freeze([
  'SQL_EXECUTION', 'SHELL_EXECUTION', 'FILESYSTEM_ACCESS', 'ARBITRARY_HTTP',
  'PRODUCTION_ADMINISTRATION', 'CREDENTIAL_ACCESS', 'SECRET_MANAGEMENT', 'DATABASE_WRITE',
]);

// Allowed roles are per tool; tenant ownership is always derived from the
// server-authenticated scope, never from the tool arguments.
const BASE_ROLES = Object.freeze(['OWNER', 'ADMIN', 'ANALYST', 'REVIEWER']);

const definitions = [
  {
    id: 'firewall-findings',
    description: 'استرجاع ملخص نتائج فحص جدار الحماية المصرح به (للقراءة فقط).',
    owningProduct: 'firewall',
    inputSchema: z.strictObject({ checkId: uuid }),
    outputSchema: z.strictObject({
      checkId: uuid, action: z.enum(['ALLOW', 'WARN', 'REDACT', 'ESCALATE', 'BLOCK']),
      ruleId: z.string().max(120).nullable(), ruleVersion: z.number().int().nullable(),
      evidenceHash: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
    }),
    requiredPermissions: Object.freeze(['firewall:read']),
    tenantScope: 'REQUEST_TENANT',
    dataClassification: 'OPERATIONAL_METADATA',
    readOnly: true,
    consequential: false,
    approvalRequired: false,
    timeoutMs: 1000,
    maxCallsPerRequest: 1,
    auditRequired: true,
    resultsAreUntrusted: true,
  },
  {
    id: 'risk-assessment',
    description: 'استرجاع ملخص تقييم مخاطر حتمي مصرح به (للقراءة فقط).',
    owningProduct: 'risk-engine',
    inputSchema: z.strictObject({ assessmentId: uuid }),
    outputSchema: z.strictObject({
      assessmentId: uuid, likelihood: z.number().int().min(1).max(3), impact: z.number().int().min(1).max(3),
      score: z.number().int().min(1).max(9), riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']),
      methodVersion: z.string().max(120).nullable(),
    }),
    requiredPermissions: Object.freeze(['risk-engine:read']),
    tenantScope: 'REQUEST_TENANT',
    dataClassification: 'OPERATIONAL_METADATA',
    readOnly: true,
    consequential: false,
    approvalRequired: false,
    timeoutMs: 1000,
    maxCallsPerRequest: 1,
    auditRequired: true,
    resultsAreUntrusted: true,
  },
  {
    id: 'approval-state',
    description: 'استرجاع حالة طلب مراجعة بشرية (للقراءة فقط).',
    owningProduct: 'human-gate',
    inputSchema: z.strictObject({ approvalId: uuid }),
    outputSchema: z.strictObject({
      approvalId: uuid, status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'EXECUTED']),
      decided: z.boolean(), evidenceHash: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
    }),
    requiredPermissions: Object.freeze(['human-gate:read']),
    tenantScope: 'REQUEST_TENANT',
    dataClassification: 'OPERATIONAL_METADATA',
    readOnly: true,
    consequential: false,
    approvalRequired: false,
    timeoutMs: 1000,
    maxCallsPerRequest: 1,
    auditRequired: true,
    resultsAreUntrusted: true,
  },
  {
    id: 'ledger-evidence',
    description: 'استرجاع مرجع حدث تدقيق مثبت في سجل المستأجر (للقراءة فقط).',
    owningProduct: 'ledger',
    inputSchema: z.strictObject({ eventId: uuid }),
    outputSchema: z.strictObject({
      eventId: uuid, eventType: z.string().max(120), hash: z.string().regex(/^[0-9a-f]{64}$/),
      sequenceNo: z.number().int().positive(),
    }),
    requiredPermissions: Object.freeze(['ledger:read']),
    tenantScope: 'REQUEST_TENANT',
    dataClassification: 'OPERATIONAL_METADATA',
    readOnly: true,
    consequential: false,
    approvalRequired: false,
    timeoutMs: 1000,
    maxCallsPerRequest: 2,
    auditRequired: true,
    resultsAreUntrusted: true,
  },
  {
    id: 'workflow-state',
    description: 'استرجاع الحالة الحتمية لمسار عمل مصرح به (للقراءة فقط).',
    owningProduct: 'kernel',
    inputSchema: z.strictObject({ workflowId: uuid }),
    outputSchema: z.strictObject({
      workflowId: uuid, exists: z.literal(true), state: z.string().max(60),
      stepCount: z.number().int().nonnegative(), ledgerEventCount: z.number().int().nonnegative(),
    }),
    requiredPermissions: Object.freeze(['kernel:read']),
    tenantScope: 'REQUEST_TENANT',
    dataClassification: 'OPERATIONAL_METADATA',
    readOnly: true,
    consequential: false,
    approvalRequired: false,
    timeoutMs: 1000,
    maxCallsPerRequest: 1,
    auditRequired: true,
    resultsAreUntrusted: true,
  },
  {
    id: 'knowledge-search',
    description: 'استرجاع معرفة تنظيمية مصرح بها من السجل المحكوم دون نموذج إضافي.',
    owningProduct: 'kernel',
    inputSchema: z.strictObject({
      query: z.string().trim().min(2).max(200),
      product: z.enum(PRODUCTS).optional(),
      limit: z.number().int().min(1).max(3).optional(),
    }),
    outputSchema: z.strictObject({
      sourceIds: z.array(z.string().max(90)).max(3),
      knowledgeVersion: z.string().max(80),
      itemCount: z.number().int().nonnegative(),
    }),
    requiredPermissions: Object.freeze(['knowledge:read']),
    tenantScope: 'REQUEST_TENANT',
    dataClassification: 'PUBLIC_KNOWLEDGE',
    readOnly: true,
    consequential: false,
    approvalRequired: false,
    timeoutMs: 1500,
    maxCallsPerRequest: 2,
    auditRequired: true,
    resultsAreUntrusted: true,
  },
  {
    id: 'workspace-metadata',
    description: 'استرجاع بيانات وصفية محدودة عن مساحة العمل المصرح بها.',
    owningProduct: 'kernel',
    inputSchema: z.strictObject({}),
    outputSchema: z.strictObject({
      workspaceState: z.string().max(40), role: z.string().max(20),
      productCount: z.number().int().nonnegative(),
    }),
    requiredPermissions: Object.freeze(['workspace:read']),
    tenantScope: 'REQUEST_TENANT',
    dataClassification: 'OPERATIONAL_METADATA',
    readOnly: true,
    consequential: false,
    approvalRequired: false,
    timeoutMs: 1000,
    maxCallsPerRequest: 1,
    auditRequired: true,
    resultsAreUntrusted: true,
  },
];

const registry = new Map(definitions.map(definition => [definition.id, Object.freeze(definition)]));

export function toolDefinition(id) {
  return registry.get(String(id ?? '')) ?? null;
}

export function toolManifest() {
  return Object.freeze({
    contract: TOOL_REGISTRY_VERSION,
    toolCount: registry.size,
    tools: Object.freeze([...registry.values()].map(tool => Object.freeze({
      id: tool.id, description: tool.description, owningProduct: tool.owningProduct,
      requiredPermissions: tool.requiredPermissions, tenantScope: tool.tenantScope,
      dataClassification: tool.dataClassification, readOnly: tool.readOnly,
      consequential: tool.consequential, approvalRequired: tool.approvalRequired,
      timeoutMs: tool.timeoutMs, maxCallsPerRequest: tool.maxCallsPerRequest,
      auditRequired: tool.auditRequired,
    }))),
    prohibitedCapabilities: PROHIBITED_TOOL_CAPABILITIES,
    writeToolsEnabled: false,
  });
}

export function validateToolRegistry() {
  const problems = [];
  for (const tool of registry.values()) {
    for (const field of ['id', 'description', 'owningProduct', 'inputSchema', 'outputSchema', 'requiredPermissions', 'tenantScope', 'dataClassification', 'timeoutMs', 'maxCallsPerRequest', 'auditRequired']) {
      if (!(field in tool)) problems.push({ tool: tool.id, problem: `missing_${field}` });
    }
    if (tool.consequential || !tool.readOnly) problems.push({ tool: tool.id, problem: 'consequential_tool_not_allowed' });
    if (PROHIBITED_TOOL_CAPABILITIES.some(capability => tool.id.includes(capability.toLowerCase()))) {
      problems.push({ tool: tool.id, problem: 'prohibited_capability' });
    }
  }
  return Object.freeze({ ok: problems.length === 0, problems: Object.freeze(problems) });
}

const denied = (message = 'استدعاء الأداة غير مصرح به لهذا الطلب.') =>
  new KernelError(403, 'TOOL_NOT_AUTHORIZED', message);

// Server-side authorization. The model never supplies tenant, role or
// permission; those come from the authenticated server scope. A requested
// workflow/check/assessment must belong to the same tenant.
export function authorizeToolCall({ tool, scope = {} } = {}) {
  if (!tool) throw denied('الأداة غير مسجلة.');
  if (!scope.tenantId) throw denied('لا يوجد سياق مستأجر موثّق لتنفيذ الأداة.');
  if (!scope.product || !PRODUCTS.includes(scope.product)) throw denied('المنتج في نطاق الأداة غير صالح.');
  if (!BASE_ROLES.includes(scope.role)) throw denied('دور المستخدم لا يسمح باستدعاء الأدوات.');
  if (tool.owningProduct !== scope.product && scope.product !== 'kernel') {
    // A product operation can only call its own product tools or shared
    // read-only knowledge tools owned by Kernel. Cross-product facts reach the
    // model through verified workflow context, not direct tool access.
    if (tool.id !== 'knowledge-search') throw denied('الأداة تخص منتجًا آخر.');
  }
  const permissions = Array.isArray(scope.permissions) ? scope.permissions : [...tool.requiredPermissions];
  if (!tool.requiredPermissions.every(permission => permissions.includes(permission))) {
    throw denied('الصلاحية المطلوبة للأداة غير متوفرة.');
  }
  return true;
}

// Default adapters are read-only and always tenant-scoped. A missing database
// fails closed with UNAVAILABLE; it never fabricates a result.
function defaultAdapters({ db } = {}) {
  const connectionFor = ({ tx }) => {
    const connection = tx?.db ?? tx ?? db;
    if (!connection || typeof connection.query !== 'function') {
      throw new KernelError(503, 'TOOL_UNAVAILABLE', 'اعتماد الأداة غير مهيأ؛ لم تُعد نتيجة.');
    }
    return connection;
  };
  return {
    'firewall-findings': async ({ tenantId, tx }, { checkId }) => {
      const connection = connectionFor({ tx });
      const row = (await connection.query(
        'SELECT id, action, rule_id, rule_version, created_at FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1 AND id=$2',
        [tenantId, checkId],
      )).rows[0];
      if (!row) throw new KernelError(404, 'TOOL_RESOURCE_NOT_FOUND', 'المورد غير موجود في نطاق المستأجر.');
      const evidence = (await connection.query(
        `SELECT hash FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND event_type='firewall.checked'
           AND (payload->>'check_id'=$2 OR payload->>'operation_id'=$2) ORDER BY sequence_no DESC LIMIT 1`,
        [tenantId, checkId],
      )).rows[0];
      return {
        checkId: row.id, action: row.action, ruleId: row.rule_id ?? null,
        ruleVersion: Number.isSafeInteger(row.rule_version) ? row.rule_version : null,
        evidenceHash: evidence?.hash ?? null,
      };
    },
    'risk-assessment': async ({ tenantId, tx }, { assessmentId }) => {
      const connection = connectionFor({ tx });
      const row = (await connection.query(
        'SELECT id, likelihood, impact, score, risk_level, method_version FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id=$2',
        [tenantId, assessmentId],
      )).rows[0];
      if (!row) throw new KernelError(404, 'TOOL_RESOURCE_NOT_FOUND', 'المورد غير موجود في نطاق المستأجر.');
      return {
        assessmentId: row.id, likelihood: row.likelihood, impact: row.impact,
        score: row.score, riskLevel: row.risk_level, methodVersion: row.method_version ?? null,
      };
    },
    'approval-state': async ({ tenantId, tx }, { approvalId }) => {
      const connection = connectionFor({ tx });
      const row = (await connection.query(
        'SELECT id, status, decision, decided_at FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2',
        [tenantId, approvalId],
      )).rows[0];
      if (!row) throw new KernelError(404, 'TOOL_RESOURCE_NOT_FOUND', 'المورد غير موجود في نطاق المستأجر.');
      const evidence = (await connection.query(
        `SELECT payload FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND event_type='approval.requested'
           AND (payload->>'approval_id'=$2 OR payload->>'correlation_id'=$2) ORDER BY sequence_no DESC LIMIT 1`,
        [tenantId, approvalId],
      )).rows[0];
      return {
        approvalId: row.id, status: row.status,
        decided: row.decided_at != null || ['APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'EXECUTED'].includes(row.status),
        evidenceHash: typeof evidence?.payload?.evidence_hash === 'string' ? evidence.payload.evidence_hash : null,
      };
    },
    'ledger-evidence': async ({ tenantId, tx }, { eventId }) => {
      const connection = connectionFor({ tx });
      const row = (await connection.query(
        'SELECT id, event_type, hash, sequence_no FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND id=$2',
        [tenantId, eventId],
      )).rows[0];
      if (!row) throw new KernelError(404, 'TOOL_RESOURCE_NOT_FOUND', 'المورد غير موجود في نطاق المستأجر.');
      return { eventId: row.id, eventType: row.event_type, hash: row.hash, sequenceNo: row.sequence_no };
    },
    'workflow-state': async ({ tenantId, tx }, { workflowId }) => {
      const connection = connectionFor({ tx });
      const rows = (await connection.query(
        `SELECT sequence_no, event_type, payload FROM public.aigas_trial_ledger
          WHERE tenant_id=$1 AND payload->>'workflow_id'=$2 ORDER BY sequence_no`,
        [tenantId, workflowId],
      )).rows;
      if (!rows.length) throw new KernelError(404, 'TOOL_RESOURCE_NOT_FOUND', 'مسار العمل غير موجود في نطاق المستأجر.');
      let state = 'CREATED';
      for (const row of rows) {
        if (row.event_type.startsWith('kernel.workflow.') && typeof row.payload?.state === 'string') state = row.payload.state;
        else if (row.event_type === 'kernel.workflow.step' && typeof row.payload?.state === 'string') state = row.payload.state;
      }
      return { workflowId, exists: true, state, stepCount: rows.length, ledgerEventCount: rows.length };
    },
    'knowledge-search': async ({ scope }, { query, product, limit }) => {
      const retrieval = retrieveKnowledge({
        query,
        scope: { tenantId: scope.tenantId, userId: scope.userId, role: scope.role, product: product ?? scope.product, includeInternal: true },
        limit: Math.min(limit ?? 2, 3), maxTokens: 360,
      });
      return {
        sourceIds: [...retrieval.citedSourceIds].slice(0, 3),
        knowledgeVersion: retrieval.knowledgeVersion,
        itemCount: retrieval.results.length,
      };
    },
    'workspace-metadata': async ({ tenantId, role, tx }, {}) => {
      const connection = connectionFor({ tx });
      const row = (await connection.query(
        `SELECT w.state, (SELECT count(*)::int FROM public.aigas_product_access p WHERE p.tenant_id=w.tenant_id) AS product_count
           FROM public.aigas_trial_workspaces w WHERE w.tenant_id=$1`,
        [tenantId],
      )).rows[0];
      if (!row) throw new KernelError(404, 'TOOL_RESOURCE_NOT_FOUND', 'المساحة غير موجودة.');
      return { workspaceState: row.state, role, productCount: row.product_count };
    },
  };
}

const withTimeout = (work, ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(new KernelError(409, 'TOOL_CANCELLED', 'أُلغي الطلب؛ لم تُنفذ الأداة.'));
    return;
  }
  const timer = setTimeout(() => reject(new KernelError(504, 'TOOL_TIMEOUT', 'انتهت مهلة الأداة.')), ms);
  const onAbort = () => reject(new KernelError(409, 'TOOL_CANCELLED', 'أُلغي الطلب؛ لم تُنفذ الأداة.'));
  signal?.addEventListener('abort', onAbort, { once: true });
  Promise.resolve().then(work).then(
    value => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve(value); },
    error => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); reject(error); },
  );
});

const digest = value => {
  // Local deterministic digest without exposing raw arguments/results.
  const text = JSON.stringify(value);
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
  return `fnv1a:${(hash >>> 0).toString(16).padStart(8, '0')}`;
};

// Executes a model-requested tool call. `rawArguments` may be a JSON string
// from a model (untrusted). Every call is schema-validated, authorised against
// the server scope, bounded by timeout, sanitised, counted and audited. There
// are no write tools in this phase.
export function createIntelligenceToolExecutor({ adapters = {}, db = null, now = Date.now } = {}) {
  const handlers = { ...defaultAdapters({ db }), ...adapters };
  const callCounts = new Map();
  return Object.freeze({
    async execute({ toolId, rawArguments = {}, scope = {}, signal, tx = null, budget = {} } = {}) {
      const startedAt = now();
      const tool = toolDefinition(toolId);
      const auditBase = {
        contract: TOOL_REGISTRY_VERSION, toolId: String(toolId ?? '').slice(0, 80),
        tenantId: scope.tenantId ?? null, operation: scope.operation ?? null,
        actorRole: scope.role ?? null, readOnly: tool?.readOnly === true,
      };
      let parsedArgs;
      try {
        const candidate = typeof rawArguments === 'string' ? JSON.parse(rawArguments) : rawArguments;
        if (!tool) throw denied('الأداة غير مسجلة أو محظورة.');
        authorizeToolCall({ tool, scope });
        // Reject explicit tenant/permission/role injection from model arguments.
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          for (const key of Object.keys(candidate)) {
            if (/tenant|role|permission|authorization|sql|shell|path|url|credential|secret/i.test(key)) {
              throw denied('وسائط الأداة تحتوي حقلًا محظورًا.');
            }
          }
        }
        parsedArgs = tool.inputSchema.parse(candidate);
      } catch (error) {
        if (error instanceof KernelError) {
          return Object.freeze({
            status: 'DENIED', outcome: 'DENY', toolId: auditBase.toolId,
            summary: error.message, data: null,
            audit: Object.freeze({ ...auditBase, status: 'DENIED', reason: error.code, argsDigest: digest(rawArguments), durationMs: Math.max(0, now() - startedAt) }),
            durationMs: Math.max(0, now() - startedAt),
          });
        }
        return Object.freeze({
          status: 'DENIED', outcome: 'DENY', toolId: auditBase.toolId,
          summary: 'وسائط الأداة لا تطابق مخططها المعتمد.', data: null,
          audit: Object.freeze({ ...auditBase, status: 'DENIED', reason: 'TOOL_ARGUMENTS_INVALID', argsDigest: digest(rawArguments), durationMs: Math.max(0, now() - startedAt) }),
          durationMs: Math.max(0, now() - startedAt),
        });
      }
      const callKey = `${scope.tenantId}:${toolId}`;
      const count = (callCounts.get(callKey) ?? 0) + 1;
      const limit = Math.min(tool.maxCallsPerRequest, Number.isSafeInteger(budget.maxToolCallsPerRequest) ? budget.maxToolCallsPerRequest : tool.maxCallsPerRequest);
      callCounts.set(callKey, count);
      if (count > limit) {
        return Object.freeze({
          status: 'DENIED', outcome: 'DENY', toolId,
          summary: 'تجاوز عدد استدعاءات الأداة الحد المسموح.',
          data: null,
          audit: Object.freeze({ ...auditBase, status: 'DENIED', reason: 'TOOL_CALL_LIMIT', argsDigest: digest(parsedArgs), durationMs: Math.max(0, now() - startedAt) }),
          durationMs: Math.max(0, now() - startedAt),
        });
      }
      const handler = handlers[toolId];
      if (typeof handler !== 'function') {
        return Object.freeze({
          status: 'FAILED', outcome: 'UNAVAILABLE', toolId,
          summary: 'معالج الأداة غير مهيأ.',
          data: null,
          audit: Object.freeze({ ...auditBase, status: 'FAILED', reason: 'TOOL_UNAVAILABLE', argsDigest: digest(parsedArgs), durationMs: Math.max(0, now() - startedAt) }),
          durationMs: Math.max(0, now() - startedAt),
        });
      }
      try {
        const raw = await withTimeout(() => handler({ tenantId: scope.tenantId, userId: scope.userId, role: scope.role, operation: scope.operation, scope, tx: tx ?? { db } }, parsedArgs), tool.timeoutMs, signal);
        const parsedOutput = tool.outputSchema.parse(raw);
        const sanitized = sanitizeToolResult(tool.description, parsedOutput);
        const data = sanitized.poisoned ? null : parsedOutput;
        if (sanitized.poisoned) throw new KernelError(502, 'TOOL_RESULT_POISONED', 'نتيجة الأداة احتوت نمط تعليمات ولم تُستخدم.');
        return Object.freeze({
          status: 'ALLOWED', outcome: 'ALLOW', toolId,
          summary: sanitized.summary.slice(0, 200),
          data: Object.freeze(data),
          audit: Object.freeze({
            ...auditBase, status: 'ALLOWED', reason: 'TOOL_EXECUTED',
            argsDigest: digest(parsedArgs), resultDigest: digest(data),
            durationMs: Math.max(0, now() - startedAt),
          }),
          durationMs: Math.max(0, now() - startedAt),
        });
      } catch (error) {
        const cancelled = error?.code === 'TOOL_CANCELLED';
        const timedOut = error?.code === 'TOOL_TIMEOUT';
        return Object.freeze({
          status: cancelled ? 'CANCELLED' : 'FAILED',
          outcome: 'UNAVAILABLE',
          toolId,
          summary: cancelled ? 'أُلغي استدعاء الأداة.' : timedOut ? 'انتهت مهلة الأداة.' : 'تعذر تنفيذ الأداة؛ لم تُعد نتيجة.',
          data: null,
          audit: Object.freeze({
            ...auditBase, status: cancelled ? 'CANCELLED' : 'FAILED',
            reason: error?.code ?? 'TOOL_EXECUTION_FAILED',
            argsDigest: digest(parsedArgs), durationMs: Math.max(0, now() - startedAt),
          }),
          durationMs: Math.max(0, now() - startedAt),
        });
      }
    },
    resetLimits() { callCounts.clear(); },
  });
}

export { randomUUID };
