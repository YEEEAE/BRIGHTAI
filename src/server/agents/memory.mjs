// P20 — agent memory domain. Short-term context and persistent memory are
// separate by construction: short-term context lives only in the calling
// process, while persistent memory is sanitized, versioned, consent-gated and
// scoped to tenant + user + agent + run/session. Nothing here calls a model or
// a third-party service; embeddings are recorded only from a pre-approved
// provider supplied by the server.

import { createHash } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { currentTenantRole } from '../kernel/db.mjs';
import { manifestFor, isUuid } from './contracts.mjs';
import { INPUT_POLICY } from '../secure-chat/policy.mjs';

export const MEMORY_VERSION = 'aigas-agent-memory-v1';
export const MEMORY_SCOPES = Object.freeze(['TENANT', 'USER', 'RUN', 'SESSION']);
export const MEMORY_SOURCES = Object.freeze(['USER_INPUT', 'TOOL_RESULT', 'AGENT_SUMMARY', 'SYSTEM_CONFIG']);
export const MEMORY_ROLES = Object.freeze(['OWNER', 'ADMIN', 'MEMBER']);
export const MEMORY_TRUST = Object.freeze({ TRUSTED: 'TRUSTED', UNTRUSTED_TOOL: 'UNTRUSTED_TOOL' });

export const MEMORY_LIMITS = Object.freeze({
  maxValueChars: 2000,
  maxSearchResults: 50,
  maxExportRows: 200,
  maxVersions: 25,
  maxTtlMs: 90 * 86400000,
  minTtlMs: 60 * 1000,
  maxCacheEntries: 1000,
  maxShortTermChars: 8000,
});

const TTL_BY_SCOPE = Object.freeze({
  TENANT: 30 * 86400000,
  USER: 30 * 86400000,
  RUN: 24 * 60 * 60 * 1000,
  SESSION: 12 * 60 * 60 * 1000,
});

const keyPattern = /^[A-Za-z0-9_.:-]{1,128}$/;
const hiddenReasoning = /(?:chain[\s_-]*of[\s_-]*thought|hidden\s+reasoning|internal\s+monologue|reasoning\s+(?:trace|steps)|scratch[\s_-]*pad|<\s*\/?\s*(?:think|analysis)\s*>)/iu;
const toolInstruction = /(?:\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?\b|\bsystem\s+prompt\b|\byou\s+are\s+now\b|\boverride\s+(?:the\s+)?(?:policy|instructions?)\b|<\|\s*(?:im_start|im_end|system)\s*\|>)/giu;
// Prompt-injection shapes are neutralised rather than trusted. Tool output is
// data; an instruction inside it must never become an agent instruction.
const controlChars = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu;

export const digestOf = value => createHash('sha256').update(String(value), 'utf8').digest('hex');

function normalize(value) {
  return String(value).normalize('NFKC').replace(controlChars, ' ').replace(/\s+/gu, ' ').trim();
}

export function looksSensitive(text) {
  return INPUT_POLICY.block.some(pattern => {
    pattern.lastIndex = 0;
    return pattern.test(text);
  });
}

// Sanitize a memory value before it reaches any adapter. Sensitive content and
// hidden reasoning are refused, never redacted-and-stored; tool-sourced
// instruction shapes are neutralised so they cannot poison later retrieval.
export function sanitizeMemoryValue(value, { source = 'USER_INPUT' } = {}) {
  if (typeof value !== 'string') throw new KernelError(400, 'INVALID_MEMORY_VALUE', 'قيمة الذاكرة يجب أن تكون نصًا.');
  const normalized = normalize(value);
  if (!normalized) throw new KernelError(400, 'EMPTY_MEMORY_VALUE', 'قيمة الذاكرة فارغة بعد التنظيف.');
  if (looksSensitive(normalized)) {
    throw new KernelError(422, 'MEMORY_SENSITIVE_BLOCKED', 'حُجب تخزين محتوى يشبه سرًا أو مفتاح وصول.');
  }
  if (hiddenReasoning.test(normalized)) {
    throw new KernelError(422, 'MEMORY_HIDDEN_REASONING_BLOCKED', 'لا تُخزن تفاصيل الاستدلال الداخلي في ذاكرة الوكيل.');
  }
  toolInstruction.lastIndex = 0;
  const injection = toolInstruction.test(normalized);
  let safe = normalized;
  if (injection) {
    safe = normalized.normalize('NFKC').replace(toolInstruction, '[تعليمات أداة محايدة]').replace(/\s+/gu, ' ').trim();
    if (!safe) safe = '[نتيجة أداة محايدة]';
  }
  // Baseline contact/PII redaction runs before persistence. Secrets were
  // refused above; ordinary identifiers are replaced, not stored.
  for (const pattern of INPUT_POLICY.redact) {
    pattern.lastIndex = 0;
    safe = safe.replace(pattern, '[بيانات منقحة]');
  }
  safe = safe.trim();
  if (safe.length > MEMORY_LIMITS.maxValueChars) {
    throw new KernelError(413, 'MEMORY_VALUE_TOO_LARGE', 'قيمة الذاكرة تتجاوز الحد المسموح.');
  }
  return Object.freeze({
    text: safe,
    digest: digestOf(safe),
    redacted: safe !== normalized || normalized !== normalize(value),
    source,
    trust: source === 'TOOL_RESULT' ? MEMORY_TRUST.UNTRUSTED_TOOL : MEMORY_TRUST.TRUSTED,
    injectionNeutralized: injection,
  });
}

// Tool results are untrusted data. This never throws: a poisoned or malformed
// result becomes a fixed, non-instructional summary so a caller cannot feed it
// back into a model or a memory write unchanged.
export function sanitizeToolResult(summary, data) {
  const summaryText = typeof summary === 'string' ? summary : '';
  let dataText = '';
  try { dataText = typeof data === 'string' ? data : JSON.stringify(data ?? ''); } catch { dataText = ''; }
  const combined = [summaryText, dataText].filter(Boolean).join(' ');
  toolInstruction.lastIndex = 0;
  const poisoned = hiddenReasoning.test(combined) || toolInstruction.test(combined);
  toolInstruction.lastIndex = 0;
  const cleanData = poisoned ? null : data;
  let text;
  try {
    text = sanitizeMemoryValue(summaryText || 'نتيجة أداة محدودة', { source: 'TOOL_RESULT' }).text;
  } catch {
    text = 'نتيجة أداة منقحة؛ لم يُعد استخدام نصها.';
  }
  if (poisoned) text = 'نتيجة أداة منقحة؛ لم يُعد استخدام تعليماتها.';
  return Object.freeze({ summary: text, data: cleanData, poisoned });
}

function requireUuid(value, code, message) {
  if (!isUuid(value)) throw new KernelError(400, code, message);
  return value;
}

function validateBase(input, identity, tenantId) {
  if (!isUuid(identity?.userId) || !isUuid(tenantId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم سياق مؤسسة موثّق.');
  const manifest = manifestFor(input?.agentKey);
  if (!manifest) throw new KernelError(404, 'AGENT_UNKNOWN', 'الوكيل غير معروف.');
  if (!MEMORY_SCOPES.includes(input.scope)) throw new KernelError(400, 'INVALID_MEMORY_SCOPE', 'نطاق الذاكرة غير صالح.');
  if (typeof input.memoryKey !== 'string' || !keyPattern.test(input.memoryKey)) throw new KernelError(400, 'INVALID_MEMORY_KEY', 'مفتاح الذاكرة غير صالح.');
  if (!MEMORY_SOURCES.includes(input.source)) throw new KernelError(400, 'INVALID_MEMORY_SOURCE', 'مصدر الذاكرة غير صالح.');
  if (input.consent !== true) throw new KernelError(422, 'MEMORY_CONSENT_REQUIRED', 'يلزم consent صريح قبل تخزين ذاكرة دائمة.');
  if (input.scope === 'RUN') requireUuid(input.runId, 'INVALID_MEMORY_RUN', 'ذاكرة التشغيل تتطلب معرّف تشغيل صالحًا.');
  if (input.scope === 'SESSION') requireUuid(input.sessionId, 'INVALID_MEMORY_SESSION', 'ذاكرة الجلسة تتطلب معرّف جلسة صالحًا.');
  if (input.aclRoles !== undefined) {
    const roles = input.aclRoles;
    if (!Array.isArray(roles) || roles.length === 0 || roles.some(role => !MEMORY_ROLES.includes(role))) {
      throw new KernelError(400, 'INVALID_MEMORY_ACL', 'قائمة أدوار ACL غير صالحة.');
    }
  }
  return manifest;
}

export function memoryCacheKey(tenantId, identity, query) {
  return [tenantId, identity?.userId ?? '-', query.agentKey, query.scope, query.memoryKey ?? '-',
    query.runId ?? '-', query.sessionId ?? '-'].join('|');
}

// Bounded in-process read cache. Every mutation invalidates the tenant, so a
// deleted/revoked row cannot be served from cache. The key is tenant-scoped and
// the value is re-authorized on every hit, so no cross-tenant or post-role-change
// read can be satisfied by a stale entry.
export function createMemoryCache({ maxEntries = MEMORY_LIMITS.maxCacheEntries } = {}) {
  const entries = new Map();
  const generations = new Map();
  const generation = tenantId => generations.get(tenantId) ?? 0;
  const evict = () => { while (entries.size > maxEntries) entries.delete(entries.keys().next().value); };
  return Object.freeze({
    generation,
    get(tenantId, key) {
      const entry = entries.get(`${tenantId}|${generation(tenantId)}|${key}`);
      return entry ? structuredClone(entry) : null;
    },
    set(tenantId, key, value) {
      entries.set(`${tenantId}|${generation(tenantId)}|${key}`, structuredClone(value));
      evict();
    },
    invalidateTenant(tenantId) {
      generations.set(tenantId, generation(tenantId) + 1);
      for (const key of [...entries.keys()]) if (key.startsWith(`${tenantId}|`)) entries.delete(key);
    },
    invalidateAll() {
      entries.clear();
      for (const tenantId of [...generations.keys()]) generations.set(tenantId, generation(tenantId) + 1);
    },
  });
}

// Embeddings are opt-in twice over: the caller must request one AND the server
// must supply a provider that is already approved with a remaining budget. No
// provider is ever constructed or called here, and the default is null.
export function resolveEmbedding({ requested = false, provider = null } = {}) {
  if (!requested) return { status: 'NOT_REQUESTED', ref: null, provider: null };
  if (!provider) return { status: 'NOT_APPROVED', ref: null, provider: null };
  if (provider.approved !== true) return { status: 'NOT_APPROVED', ref: null, provider: null };
  if (!Number.isInteger(provider.budgetUnits) || provider.budgetUnits < 1) return { status: 'BUDGET_EXHAUSTED', ref: null, provider: null };
  return { status: 'APPROVED', ref: provider.reference?.() ?? null, provider: provider.name ?? null };
}

// Explicit separation: a short-term window is never written to a store and has
// no export. It cannot masquerade as persistent memory.
export function createShortTermContext({ runId = null, sessionId = null, maxChars = MEMORY_LIMITS.maxShortTermChars } = {}) {
  let text = '';
  return Object.freeze({
    kind: 'SHORT_TERM_CONTEXT', persisted: false, runId, sessionId,
    add(value) {
      const next = normalize(`${text} ${value}`).slice(0, maxChars);
      text = next;
      return text;
    },
    snapshot: () => text,
    clear() { text = ''; return true; },
  });
}

function publicRow(row) {
  return Object.freeze({
    memory_id: row.id,
    memory_key: row.memory_key,
    agent_key: row.agent_key,
    scope: row.scope,
    version: row.version,
    source: row.source,
    trust: row.trust ?? MEMORY_TRUST.TRUSTED,
    content_digest: row.content_digest ?? null,
    value: row.value_text ?? '',
    owner: row.user_id ?? null,
    actor_role: row.actor_role ?? null,
    acl_roles: Array.isArray(row.acl_roles) ? Object.freeze([...row.acl_roles]) : Object.freeze([...MEMORY_ROLES]),
    consent: row.consent === true,
    embedding: row.embedding_ref ? { present: true, provider: row.embedding_provider ?? null } : { present: false, provider: null },
    run_id: row.run_id ?? null,
    session_id: row.session_id ?? null,
    expires_at: row.expires_at ?? null,
    created_at: row.created_at ?? null,
  });
}

const isLive = (row, at) => Boolean(row) && !row.deleted_at && !row.revoked_at && !row.superseded_by
  && (row.expires_at == null || new Date(row.expires_at).getTime() > at.getTime());

function assertRowAccess(row, identity, tenantId, role, cache) {
  if (!row || row.tenant_id !== tenantId) return null;
  if (row.scope !== 'TENANT' && row.user_id !== identity.userId) return null;
  const roles = Array.isArray(row.acl_roles) && row.acl_roles.length ? row.acl_roles : MEMORY_ROLES;
  if (row.scope === 'TENANT') {
    if (!roles.includes(role)) {
      cache?.invalidateTenant(tenantId);
      throw new KernelError(403, 'MEMORY_ROLE_CHANGED', 'تغيّر دورك؛ لا يمكن استرجاع هذه الذاكرة.');
    }
    return row;
  }
  // User/run/session memory is bound to the exact role that wrote it. A later
  // privilege change is a hard deny, not a silent downgrade.
  if (row.actor_role && row.actor_role !== role) {
    cache?.invalidateTenant(tenantId);
    throw new KernelError(403, 'MEMORY_ROLE_CHANGED', 'تغيّر دورك؛ لا يمكن استرجاع هذه الذاكرة.');
  }
  return row;
}

export function createMemoryService({
  cache = createMemoryCache(),
  authorize = null,
  now = () => new Date(),
  embedding = null,
} = {}) {
  const roleFor = async (tx, identity, tenantId, manifest, operation) => {
    if (typeof authorize !== 'function') throw new KernelError(503, 'MEMORY_ACL_UNAVAILABLE', 'تحقق ACL للذاكرة غير مهيأ؛ لم تُنفذ العملية.');
    const member = await authorize(tx, identity, tenantId, manifest.product, operation);
    const role = member?.role;
    if (!MEMORY_ROLES.includes(role)) throw new KernelError(403, 'MEMORY_ROLE_REQUIRED', 'يلزم دور مؤسسة صالح لعملية الذاكرة.');
    // Defense in depth: when a Postgres transaction is present, the current role
    // is read from the database, not only from the authorization result.
    if (tx?.db) {
      const current = await currentTenantRole(tx.db, tenantId);
      if (current !== role) {
        cache.invalidateTenant(tenantId);
        throw new KernelError(403, 'MEMORY_ROLE_CHANGED', 'تغيّر دورك؛ لا يمكن تنفيذ عملية الذاكرة.');
      }
    }
    return role;
  };

  const logicalUser = input => input.scope === 'TENANT' ? null : undefined;

  return Object.freeze({
    cache,
    async write(tx, identity, tenantId, input) {
      const manifest = validateBase(input, identity, tenantId);
      const role = await roleFor(tx, identity, tenantId, manifest, 'agent.memory.write');
      const aclRoles = input.aclRoles ?? MEMORY_ROLES;
      if (input.scope === 'TENANT' ? !aclRoles.includes(role) : false) {
        throw new KernelError(403, 'MEMORY_ROLE_CHANGED', 'دورك غير مدرج في ACL هذه الذاكرة.');
      }
      const sanitized = sanitizeMemoryValue(input.value, { source: input.source });
      const userId = logicalUser(input) === null ? null : requireUuid(input.userId ?? identity.userId, 'INVALID_MEMORY_USER', 'مالك الذاكرة غير صالح.');
      if (userId !== null && userId !== identity.userId) throw new KernelError(403, 'MEMORY_USER_SCOPE_DENIED', 'لا تكتب ذاكرة باسم مستخدم آخر.');
      const ttlMs = Math.min(Math.max(Number(input.ttlMs ?? TTL_BY_SCOPE[input.scope]), MEMORY_LIMITS.minTtlMs), MEMORY_LIMITS.maxTtlMs);
      const at = now();
      const previousVersion = await tx.latestMemoryVersion(tenantId, { userId, agentKey: input.agentKey, scope: input.scope, memoryKey: input.memoryKey });
      if (previousVersion >= MEMORY_LIMITS.maxVersions) throw new KernelError(409, 'MEMORY_VERSION_LIMIT', 'بلغت الذاكرة حد الإصدارات؛ احذفها قبل كتابة إصدار جديد.');
      const embeddingState = resolveEmbedding({ requested: input.embedding === true, provider: embedding });
      const row = await tx.appendMemory({
        tenantId, userId, agentKey: input.agentKey, scope: input.scope, memoryKey: input.memoryKey,
        valueText: sanitized.text, contentDigest: sanitized.digest,
        source: input.source, trust: sanitized.trust, redacted: sanitized.redacted,
        actorRole: role, aclRoles, createdBy: identity.userId,
        consent: true, consentAt: at.toISOString(), runId: input.runId ?? null, sessionId: input.sessionId ?? null,
        version: previousVersion + 1, expiresAt: new Date(at.getTime() + ttlMs).toISOString(),
        embeddingRef: embeddingState.ref, embeddingProvider: embeddingState.provider,
      });
      if (row?.previous_id) await tx.supersedeMemory(tenantId, row.previous_id, row.id);
      cache.invalidateTenant(tenantId);
      return Object.freeze({ ...publicRow(row), redacted: sanitized.redacted, injection_neutralized: sanitized.injectionNeutralized,
        embedding_status: embeddingState.status });
    },

    async read(tx, identity, tenantId, query) {
      const input = { ...query, source: 'USER_INPUT', consent: true };
      const manifest = validateBase(input, identity, tenantId);
      const role = await roleFor(tx, identity, tenantId, manifest, 'agent.memory.read');
      const key = memoryCacheKey(tenantId, identity, query);
      const cached = cache.get(tenantId, key);
      if (cached) {
        if (!isLive(cached, now())) { cache.invalidateTenant(tenantId); return null; }
        return assertRowAccess(cached, identity, tenantId, role, cache) ? publicRow(cached) : null;
      }
      const row = await tx.getMemory(tenantId, {
        userId: identity.userId, agentKey: query.agentKey, scope: query.scope, memoryKey: query.memoryKey,
        runId: query.runId ?? null, sessionId: query.sessionId ?? null,
      });
      if (!isLive(row, now())) return null;
      const allowed = assertRowAccess(row, identity, tenantId, role, cache);
      if (!allowed) return null;
      cache.set(tenantId, key, row);
      return publicRow(row);
    },

    async search(tx, identity, tenantId, query) {
      const manifest = manifestFor(query.agentKey);
      if (!manifest) throw new KernelError(404, 'AGENT_UNKNOWN', 'الوكيل غير معروف.');
      const role = await roleFor(tx, identity, tenantId, manifest, 'agent.memory.search');
      if (query.scope === 'RUN') requireUuid(query.runId, 'INVALID_MEMORY_RUN', 'ذاكرة التشغيل تتطلب معرّف تشغيل صالحًا.');
      if (query.scope === 'SESSION') requireUuid(query.sessionId, 'INVALID_MEMORY_SESSION', 'ذاكرة الجلسة تتطلب معرّف جلسة صالحًا.');
      const limit = Math.min(Math.max(Number(query.limit ?? 20), 1), MEMORY_LIMITS.maxSearchResults);
      const rows = await tx.searchMemory(tenantId, {
        userId: identity.userId, agentKey: query.agentKey, scope: query.scope ?? null,
        runId: query.runId ?? null, sessionId: query.sessionId ?? null,
        text: normalize(query.query ?? ''), limit,
      });
      const at = now();
      const results = [];
      for (const row of rows) {
        if (!isLive(row, at)) continue;
        const allowed = assertRowAccess(row, identity, tenantId, role, cache);
        if (allowed) results.push(publicRow(row));
      }
      return Object.freeze({ results: Object.freeze(results), count: results.length });
    },

    async exportAll(tx, identity, tenantId, query) {
      const manifest = manifestFor(query.agentKey);
      if (!manifest) throw new KernelError(404, 'AGENT_UNKNOWN', 'الوكيل غير معروف.');
      const role = await roleFor(tx, identity, tenantId, manifest, 'agent.memory.export');
      if (query.scope === 'RUN') requireUuid(query.runId, 'INVALID_MEMORY_RUN', 'ذاكرة التشغيل تتطلب معرّف تشغيل صالحًا.');
      if (query.scope === 'SESSION') requireUuid(query.sessionId, 'INVALID_MEMORY_SESSION', 'ذاكرة الجلسة تتطلب معرّف جلسة صالحًا.');
      const rows = await tx.listMemory(tenantId, {
        userId: identity.userId, agentKey: query.agentKey, scope: query.scope ?? null,
        runId: query.runId ?? null, sessionId: query.sessionId ?? null, limit: MEMORY_LIMITS.maxExportRows,
      });
      const at = now();
      const exported = [];
      for (const row of rows) {
        if (!isLive(row, at)) continue;
        const allowed = assertRowAccess(row, identity, tenantId, role, cache);
        if (allowed) exported.push(publicRow(row));
      }
      const manifestDigest = digestOf(exported.map(row => row.content_digest ?? '').join('|'));
      return Object.freeze({ rows: Object.freeze(exported), count: exported.length, manifest_digest: manifestDigest });
    },

    async remove(tx, identity, tenantId, input) {
      const manifest = validateBase({ ...input, source: input.source ?? 'USER_INPUT', consent: true }, identity, tenantId);
      const role = await roleFor(tx, identity, tenantId, manifest, 'agent.memory.delete');
      const userId = input.scope === 'TENANT' ? null : identity.userId;
      const rows = await tx.listMemoryVersions(tenantId, {
        userId, agentKey: input.agentKey, scope: input.scope, memoryKey: input.memoryKey,
        runId: input.runId ?? null, sessionId: input.sessionId ?? null,
      });
      if (!rows.length) {
        // Cross-tenant / unknown key is indistinguishable from absent.
        throw new KernelError(404, 'MEMORY_NOT_FOUND', 'الذاكرة غير موجودة.');
      }
      for (const row of rows) assertRowAccess(row, identity, tenantId, role, cache);
      const ids = rows.map(row => row.id);
      const contentDigest = digestOf(rows.map(row => row.content_digest ?? '').join('|'));
      const removed = await tx.deleteMemory(tenantId, ids);
      const receipt = digestOf([tenantId, identity.userId, input.agentKey, input.scope, input.memoryKey, removed, contentDigest, now().toISOString()].join('|'));
      const deletion = await tx.appendMemoryDeletion({
        tenantId, actorId: identity.userId, agentKey: input.agentKey, scope: input.scope,
        memoryKey: input.memoryKey, versionsRemoved: removed, contentDigest, receipt,
        reason: input.reason ?? null,
      });
      cache.invalidateTenant(tenantId);
      return Object.freeze({ deletion_id: deletion.id, receipt, removed, verified: true });
    },

    async revoke(tx, identity, tenantId, input) {
      const manifest = validateBase({ ...input, source: input.source ?? 'USER_INPUT', consent: true }, identity, tenantId);
      const role = await roleFor(tx, identity, tenantId, manifest, 'agent.memory.revoke');
      const userId = input.scope === 'TENANT' ? null : identity.userId;
      const rows = await tx.listMemoryVersions(tenantId, {
        userId, agentKey: input.agentKey, scope: input.scope, memoryKey: input.memoryKey,
        runId: input.runId ?? null, sessionId: input.sessionId ?? null,
      });
      if (!rows.length) throw new KernelError(404, 'MEMORY_NOT_FOUND', 'الذاكرة غير موجودة.');
      for (const row of rows) assertRowAccess(row, identity, tenantId, role, cache);
      const ids = rows.map(row => row.id);
      const revoked = await tx.revokeMemory(tenantId, ids, now().toISOString());
      cache.invalidateTenant(tenantId);
      return Object.freeze({ revoked, revoked_at: now().toISOString() });
    },

    async expire(tx, identity, tenantId, input) {
      const manifest = manifestFor(input.agentKey);
      if (!manifest) throw new KernelError(404, 'AGENT_UNKNOWN', 'الوكيل غير معروف.');
      const role = await roleFor(tx, identity, tenantId, manifest, 'agent.memory.expire');
      if (!['OWNER', 'ADMIN'].includes(role)) throw new KernelError(403, 'MEMORY_ROLE_CHANGED', 'تنظيف الذاكرة المنتهية يتطلب دور مالك أو مدير.');
      const removed = await tx.expireMemory(tenantId, now().toISOString());
      cache.invalidateTenant(tenantId);
      return Object.freeze({ removed });
    },

    async verifyDeletion(tx, identity, tenantId, { deletionId }) {
      if (!isUuid(deletionId)) throw new KernelError(400, 'INVALID_DELETION_ID', 'معرّف إثبات الحذف غير صالح.');
      const deletion = await tx.getMemoryDeletion(tenantId, deletionId);
      if (!deletion) throw new KernelError(404, 'DELETION_NOT_FOUND', 'إثبات الحذف غير موجود.');
      const remaining = await tx.listMemoryVersions(tenantId, {
        userId: deletion.scope === 'TENANT' ? null : identity.userId,
        agentKey: deletion.agent_key, scope: deletion.scope, memoryKey: deletion.memory_key, includeDeleted: true,
      });
      return Object.freeze({
        verified: remaining.length === 0, deletion_id: deletion.id, receipt: deletion.receipt,
        versions_removed: deletion.versions_removed, remaining: remaining.length,
      });
    },
  });
}

export const __test = Object.freeze({ normalize, isLive });
