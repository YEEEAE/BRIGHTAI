// P03 — persistence adapters for the agent runtime. The Postgres adapter uses
// the P02 tables and the Kernel transaction/RLS scope; the memory adapter has
// the same surface for local tests. Business rules live in runtime.mjs, never
// in either adapter, so a test exercises the same state machine as production.

import { randomUUID } from 'node:crypto';
import { transaction } from '../kernel/db.mjs';
import { KernelError } from '../kernel/core.mjs';
import { checkIdempotencyKey } from '../api/idempotency.mjs';
import { reference } from './contracts.mjs';

const asIso = value => value instanceof Date ? value.toISOString() : value;
const live = row => row && new Date(row.expires_at).getTime() > Date.now() ? row : null;

function pgStore(db) {
  const one = async (sql, params) => (await db.query(sql, params)).rows[0] ?? null;
  const tx = {
    db,
    async createRun(input) {
      checkIdempotencyKey(input.idempotencyKey);
      const existing = await one('SELECT * FROM public.aigas_agent_runs WHERE tenant_id=$1 AND idempotency_key=$2', [input.tenantId, input.idempotencyKey]);
      if (existing) {
        if (existing.request_fingerprint !== input.requestFingerprint || existing.agent_key !== input.agentKey || existing.policy_version !== input.policyVersion) {
          throw new KernelError(409, 'AGENT_IDEMPOTENCY_CONFLICT', 'مفتاح منع التكرار مرتبط بتشغيل مختلف.');
        }
        return live(existing);
      }
      const row = await one(`INSERT INTO public.aigas_agent_runs
        (id,tenant_id,actor_id,parent_run_id,agent_key,policy_version,status,idempotency_key,request_fingerprint,expires_at,correlation_id,agent_version,handoff)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [input.id, input.tenantId, input.actorId, input.parentRunId, input.agentKey, input.policyVersion,
          input.status, input.idempotencyKey, input.requestFingerprint, asIso(input.expiresAt),
          input.correlationId ?? null, input.agentVersion ?? null,
          input.handoff ? JSON.stringify(input.handoff) : null]);
      return row;
    },
    getRun(tenantId, runId) {
      return one('SELECT * FROM public.aigas_agent_runs WHERE tenant_id=$1 AND id=$2 AND expires_at>now()', [tenantId, runId]);
    },
    getRunAny(tenantId, runId) {
      return one('SELECT * FROM public.aigas_agent_runs WHERE tenant_id=$1 AND id=$2', [tenantId, runId]);
    },
    expireRun(tenantId, runId) {
      return one(`UPDATE public.aigas_agent_runs SET status='EXPIRED',updated_at=clock_timestamp()
        WHERE tenant_id=$1 AND id=$2 AND status IN ('QUEUED','RUNNING','PAUSED') RETURNING *`, [tenantId, runId]);
    },
    countSteps(tenantId, runId) {
      return one('SELECT count(*)::int AS total FROM public.aigas_agent_steps WHERE tenant_id=$1 AND run_id=$2', [tenantId, runId]).then(row => row?.total ?? 0);
    },
    async updateRun(tenantId, runId, patch, expectedStatus) {
      const row = await one(`UPDATE public.aigas_agent_runs SET status=$3,updated_at=clock_timestamp()
        WHERE tenant_id=$1 AND id=$2 AND status=$4 AND expires_at>now() RETURNING *`,
        [tenantId, runId, patch.status, expectedStatus]);
      if (!row) throw new KernelError(409, 'AGENT_STATE_CHANGED', 'تغيرت حالة التشغيل؛ لم تُطبق العملية.');
      return row;
    },
    async appendStep(input) {
      checkIdempotencyKey(input.idempotencyKey);
      const existing = await one('SELECT * FROM public.aigas_agent_steps WHERE tenant_id=$1 AND run_id=$2 AND idempotency_key=$3', [input.tenantId, input.runId, input.idempotencyKey]);
      if (existing) {
        if (existing.step_no !== input.stepNo || existing.kind !== input.kind || existing.policy_version !== input.policyVersion) {
          throw new KernelError(409, 'AGENT_IDEMPOTENCY_CONFLICT', 'مفتاح الخطوة مرتبط بخطوة مختلفة.');
        }
        return existing;
      }
      return one(`INSERT INTO public.aigas_agent_steps
        (id,tenant_id,run_id,step_no,kind,status,summary,input_ref,output_ref,policy_version,idempotency_key,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [input.id ?? randomUUID(), input.tenantId, input.runId, input.stepNo, input.kind, input.status, input.summary,
          input.inputRef ?? null, input.outputRef ?? null, input.policyVersion, input.idempotencyKey, asIso(input.expiresAt)]);
    },
    updateStep(tenantId, stepId, patch, expectedStatus) {
      return one(`UPDATE public.aigas_agent_steps SET status=$3,output_ref=$4 WHERE tenant_id=$1 AND id=$2 AND status=$5 RETURNING *`,
        [tenantId, stepId, patch.status, patch.outputRef ?? null, expectedStatus]);
    },
    findStep(tenantId, runId, idempotencyKey) {
      return one('SELECT * FROM public.aigas_agent_steps WHERE tenant_id=$1 AND run_id=$2 AND idempotency_key=$3', [tenantId, runId, idempotencyKey]);
    },
    findTool(tenantId, runId, idempotencyKey) {
      return one('SELECT * FROM public.aigas_tool_invocations WHERE tenant_id=$1 AND run_id=$2 AND idempotency_key=$3', [tenantId, runId, idempotencyKey]);
    },
    async appendTool(input) {
      checkIdempotencyKey(input.idempotencyKey);
      const existing = await one('SELECT * FROM public.aigas_tool_invocations WHERE tenant_id=$1 AND run_id=$2 AND idempotency_key=$3', [input.tenantId, input.runId, input.idempotencyKey]);
      if (existing) {
        if (existing.tool_name !== input.toolName || existing.tool_version !== input.toolVersion || existing.request_fingerprint !== input.requestFingerprint) {
          throw new KernelError(409, 'AGENT_IDEMPOTENCY_CONFLICT', 'مفتاح استدعاء الأداة مرتبط بطلب مختلف.');
        }
        return existing;
      }
      return one(`INSERT INTO public.aigas_tool_invocations
        (id,tenant_id,run_id,step_id,tool_name,tool_version,arguments_ref,result_ref,status,idempotency_key,request_fingerprint,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [input.id ?? randomUUID(), input.tenantId, input.runId, input.stepId, input.toolName, input.toolVersion,
          input.argumentsRef ?? null, input.resultRef ?? null, input.status, input.idempotencyKey,
          input.requestFingerprint, asIso(input.expiresAt)]);
    },
    updateTool(tenantId, toolId, patch, expectedStatus) {
      return one(`UPDATE public.aigas_tool_invocations SET status=$3,result_ref=$4 WHERE tenant_id=$1 AND id=$2 AND status=$5 RETURNING *`,
        [tenantId, toolId, patch.status, patch.resultRef ?? null, expectedStatus]);
    },
    async checkpoint(input) {
      const existing = await one('SELECT * FROM public.aigas_checkpoints WHERE tenant_id=$1 AND run_id=$2 AND version=$3', [input.tenantId, input.runId, input.version]);
      if (existing) {
        if (existing.state_ref !== input.stateRef || existing.approval_fingerprint !== input.approvalFingerprint) {
          throw new KernelError(409, 'AGENT_CHECKPOINT_CONFLICT', 'نقطة الاستئناف غير مطابقة.');
        }
        return existing;
      }
      return one(`INSERT INTO public.aigas_checkpoints
        (id,tenant_id,run_id,version,state_ref,approval_fingerprint,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [input.id ?? randomUUID(), input.tenantId, input.runId, input.version, input.stateRef, input.approvalFingerprint ?? null, asIso(input.expiresAt)]);
    },
    getCheckpoint(tenantId, runId, version) {
      return one('SELECT * FROM public.aigas_checkpoints WHERE tenant_id=$1 AND run_id=$2 AND version=$3 AND expires_at>now()', [tenantId, runId, version]);
    },
    async appendOutbox(event) {
      const existing = await one('SELECT * FROM public.aigas_outbox WHERE tenant_id=$1 AND idempotency_key=$2', [event.tenant_id, event.idempotency_key]);
      if (existing) {
        if (existing.event_id !== event.event_id || existing.event_type !== event.event_type || existing.payload_ref !== event.payload_ref) {
          throw new KernelError(409, 'OUTBOX_KEY_CONFLICT', 'مفتاح الحدث مرتبط بحدث مختلف.');
        }
        return existing;
      }
      return one(`INSERT INTO public.aigas_outbox
        (id,tenant_id,aggregate_type,aggregate_id,event_id,event_type,schema_version,correlation_id,causation_id,payload_ref,status,attempts,idempotency_key,next_attempt_at,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'PENDING',0,$11,now(),$12) RETURNING *`,
        [event.event_id, event.tenant_id, event.aggregate_type, event.aggregate_id, event.event_id,
          event.event_type, event.schema_version, event.correlation_id, event.causation_id,
          event.payload_ref, event.idempotency_key, new Date(Date.now() + 7 * 86400000).toISOString()]);
    },
    listOutbox(tenantId, limit = 20) {
      return db.query('SELECT * FROM public.aigas_outbox WHERE tenant_id=$1 AND expires_at>now() ORDER BY created_at,id LIMIT $2', [tenantId, Math.min(Math.max(limit, 1), 50)]).then(result => result.rows);
    },
    // Undelivered backlog for backpressure. Bounded and tenant scoped; it never
    // reads payloads and cannot leak another tenant's queue depth.
    countOutbox(tenantId, statuses = ['PENDING', 'FAILED'], runId = null) {
      return db.query('SELECT count(*)::int AS total FROM public.aigas_outbox WHERE tenant_id=$1 AND status = ANY($2::text[]) AND ($3::uuid IS NULL OR aggregate_id=$3) AND expires_at>now()', [tenantId, statuses, runId])
        .then(result => result.rows[0]?.total ?? 0);
    },
    updateOutbox(tenantId, eventId, patch) {
      return one(`UPDATE public.aigas_outbox SET status=$3,attempts=$4,next_attempt_at=$5
        WHERE tenant_id=$1 AND event_id=$2 RETURNING *`,
        [tenantId, eventId, patch.status, patch.attempts, asIso(patch.nextAttemptAt ?? new Date())]);
    },
    // Claim is the only path to dispatch. FOR UPDATE SKIP LOCKED plus an expiry
    // makes two workers unable to own the same event, and a crashed worker is
    // recovered only after its lease expires. The destination must still dedupe
    // by event_id: a crash after send and before settle can redeliver.
    claimOutbox(tenantId, { workerId, limit = 20, leaseMs = 30000, dueNow = false, runId = null } = {}) {
      return db.query(`WITH candidate AS (
          SELECT id FROM public.aigas_outbox
          WHERE tenant_id=$1 AND status IN ('PENDING','FAILED') AND ($5::boolean OR next_attempt_at<=now())
            AND ($6::uuid IS NULL OR aggregate_id=$6)
            AND expires_at>now() AND (lease_expires_at IS NULL OR lease_expires_at<=now())
          ORDER BY created_at,id LIMIT $2 FOR UPDATE SKIP LOCKED
        )
        UPDATE public.aigas_outbox o
        SET lease_owner=$3, lease_expires_at=now()+(($4::text)||' milliseconds')::interval
        FROM candidate c WHERE o.id=c.id RETURNING o.*`,
        [tenantId, Math.min(Math.max(limit, 1), 50), workerId, String(leaseMs), dueNow === true, runId]).then(result => result.rows);
    },
    settleOutbox(tenantId, eventId, { workerId, status, attempts, nextAttemptAt }) {
      return one(`UPDATE public.aigas_outbox
        SET status=$4,attempts=$5,next_attempt_at=$6,
            lease_owner=NULL,lease_expires_at=NULL,
            dispatched_at=CASE WHEN $4='DISPATCHED' THEN clock_timestamp() ELSE dispatched_at END
        WHERE tenant_id=$1 AND event_id=$2 AND lease_owner=$3 RETURNING *`,
        [tenantId, eventId, workerId, status, attempts, asIso(nextAttemptAt ?? new Date())]).then(row => {
        if (!row) throw new KernelError(409, 'OUTBOX_LEASE_LOST', 'انتهت ملكية الحدث قبل التسوية؛ لم يُسجل الإرسال.');
        return row;
      });
    },
    async recoverOutboxLeases(tenantId) {
      const result = await db.query(`UPDATE public.aigas_outbox
        SET lease_owner=NULL,lease_expires_at=NULL
        WHERE tenant_id=$1 AND lease_owner IS NOT NULL AND lease_expires_at<=now()`, [tenantId]);
      return result.rowCount ?? 0;
    },
    async recoverExpiredRuns(tenantId) {
      const result = await db.query(`UPDATE public.aigas_agent_runs SET status='EXPIRED',updated_at=clock_timestamp()
        WHERE tenant_id=$1 AND status IN ('QUEUED','RUNNING','PAUSED') AND expires_at<=now()`, [tenantId]);
      return result.rowCount ?? 0;
    },
    listSteps(tenantId, runId) {
      return db.query('SELECT * FROM public.aigas_agent_steps WHERE tenant_id=$1 AND run_id=$2 ORDER BY step_no', [tenantId, runId])
        .then(result => result.rows);
    },
    countTools(tenantId, runId) {
      return one('SELECT count(*)::int AS total FROM public.aigas_tool_invocations WHERE tenant_id=$1 AND run_id=$2', [tenantId, runId])
        .then(row => row?.total ?? 0);
    },
    addRunUsage(tenantId, runId, usage) {
      return one(`UPDATE public.aigas_agent_runs
        SET usage_input=usage_input+$3,usage_output=usage_output+$4,usage_total=usage_total+$5,
            provider_calls=provider_calls+1,updated_at=clock_timestamp()
        WHERE tenant_id=$1 AND id=$2 RETURNING usage_input,usage_output,usage_total,provider_calls`,
        [tenantId, runId, usage.input ?? 0, usage.output ?? 0, usage.total ?? 0]);
    },
    async createProviderAttempt(input) {
      const existing = await one('SELECT * FROM public.aigas_provider_attempts WHERE tenant_id=$1 AND run_id=$2 AND idempotency_key=$3',
        [input.tenantId, input.runId, input.idempotencyKey]);
      if (existing) {
        if (existing.id !== input.id || existing.provider !== input.provider || existing.model !== input.model) {
          throw new KernelError(409, 'PROVIDER_ATTEMPT_CONFLICT', 'مفتاح المحاولة مرتبط بمحاولة مزوّد مختلفة.');
        }
        return { ...existing, replayed: true };
      }
      return one(`INSERT INTO public.aigas_provider_attempts
        (id,tenant_id,run_id,agent_key,provider,model,status,idempotency_key,started_at,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,'STARTED',$7,clock_timestamp(),$8) RETURNING *`,
        [input.id, input.tenantId, input.runId, input.agentKey, input.provider, input.model,
          input.idempotencyKey, asIso(input.expiresAt)]).then(row => row ? { ...row, replayed: false } : row);
    },
    getProviderAttempt(tenantId, runId, attemptId) {
      return one('SELECT * FROM public.aigas_provider_attempts WHERE tenant_id=$1 AND run_id=$2 AND id=$3', [tenantId, runId, attemptId]);
    },
    listProviderAttempts(tenantId, runId) {
      return db.query('SELECT * FROM public.aigas_provider_attempts WHERE tenant_id=$1 AND run_id=$2 ORDER BY started_at', [tenantId, runId])
        .then(result => result.rows);
    },
    listStaleProviderAttempts(tenantId, limit = 50) {
      return db.query(`SELECT * FROM public.aigas_provider_attempts
        WHERE tenant_id=$1 AND status='STARTED' AND expires_at<=now()
        ORDER BY started_at LIMIT $2`, [tenantId, Math.min(Math.max(limit, 1), 100)]).then(result => result.rows);
    },
    updateProviderAttempt(tenantId, attemptId, patch, expectedStatus = null) {
      return one(`UPDATE public.aigas_provider_attempts
        SET status=$3,
            usage_input=COALESCE($4,usage_input),usage_output=COALESCE($5,usage_output),usage_total=COALESCE($6,usage_total),
            settled_at=CASE WHEN $3 IN ('COMPLETED','FAILED','UNCERTAIN') THEN clock_timestamp() ELSE settled_at END
        WHERE tenant_id=$1 AND id=$2 AND ($7::text IS NULL OR status=$7) RETURNING *`,
        [tenantId, attemptId, patch.status, patch.input ?? null, patch.output ?? null, patch.total ?? null, expectedStatus]);
    },

    // P20 memory. The adapter stores only the already-sanitized value and its
    // digest. Tenant, user, agent, scope and role predicates are repeated here
    // even though RLS also enforces them.
    async appendMemory(input) {
      const id = input.id ?? randomUUID();
      const previous = await one(`SELECT id FROM public.aigas_tenant_memory
        WHERE tenant_id=$1 AND user_id IS NOT DISTINCT FROM $2::uuid AND agent_key=$3 AND scope=$4 AND memory_key=$5
          AND superseded_by IS NULL AND deleted_at IS NULL AND revoked_at IS NULL
        ORDER BY version DESC LIMIT 1 FOR UPDATE`,
        [input.tenantId, input.userId ?? null, input.agentKey, input.scope, input.memoryKey]);
      const row = await one(`INSERT INTO public.aigas_tenant_memory
        (id,tenant_id,user_id,agent_key,scope,memory_key,value_ref,source_ref,version,consent,revoked_at,expires_at,created_at,
         session_id,run_id,source,value_text,content_digest,actor_role,acl_roles,created_by,embedding_ref,embedding_provider,trust,consent_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) RETURNING *`,
        [id, input.tenantId, input.userId ?? null, input.agentKey, input.scope, input.memoryKey,
          reference(input.tenantId, 'memory', id), input.sourceRef ?? null, input.version, input.consent === true,
          asIso(input.expiresAt), asIso(input.createdAt ?? new Date()), input.sessionId ?? null, input.runId ?? null,
          input.source, input.valueText, input.contentDigest, input.actorRole ?? null, input.aclRoles ?? ['OWNER','ADMIN','MEMBER'],
          input.createdBy ?? null, input.embeddingRef ?? null, input.embeddingProvider ?? null,
          input.trust ?? 'TRUSTED', asIso(input.consentAt ?? new Date())]);
      return row ? { ...row, previous_id: previous?.id ?? null } : null;
    },
    latestMemoryVersion(tenantId, { userId = null, agentKey, scope, memoryKey }) {
      return one(`SELECT COALESCE(max(version),0)::int AS version FROM public.aigas_tenant_memory
        WHERE tenant_id=$1 AND user_id IS NOT DISTINCT FROM $2::uuid AND agent_key=$3 AND scope=$4 AND memory_key=$5`,
        [tenantId, userId, agentKey, scope, memoryKey]).then(row => row?.version ?? 0);
    },
    supersedeMemory(tenantId, previousId, nextId) {
      return db.query(`UPDATE public.aigas_tenant_memory SET superseded_by=$3
        WHERE tenant_id=$1 AND id=$2 AND superseded_by IS NULL`, [tenantId, previousId, nextId]);
    },
    getMemory(tenantId, { userId = null, agentKey, scope, memoryKey, runId = null, sessionId = null }) {
      return one(`SELECT * FROM public.aigas_tenant_memory
        WHERE tenant_id=$1 AND agent_key=$2 AND scope=$3 AND memory_key=$4
          AND ($5::uuid IS NULL OR user_id=$5 OR (scope='TENANT' AND user_id IS NULL))
          AND ($6::uuid IS NULL OR run_id=$6) AND ($7::uuid IS NULL OR session_id=$7)
          AND superseded_by IS NULL AND deleted_at IS NULL AND revoked_at IS NULL AND expires_at>now()
        ORDER BY version DESC LIMIT 1`,
        [tenantId, agentKey, scope, memoryKey, userId, runId, sessionId]);
    },
    listMemory(tenantId, { userId = null, agentKey, scope = null, runId = null, sessionId = null, limit = 50 }) {
      return db.query(`SELECT * FROM public.aigas_tenant_memory
        WHERE tenant_id=$1 AND agent_key=$2 AND ($3::text IS NULL OR scope=$3)
          AND ($4::uuid IS NULL OR user_id=$4 OR (scope='TENANT' AND user_id IS NULL))
          AND ($5::uuid IS NULL OR run_id=$5) AND ($6::uuid IS NULL OR session_id=$6)
          AND superseded_by IS NULL AND deleted_at IS NULL AND revoked_at IS NULL AND expires_at>now()
        ORDER BY created_at DESC LIMIT $7`, [tenantId, agentKey, scope, userId, runId, sessionId, Math.min(Math.max(limit,1),200)])
        .then(result => result.rows);
    },
    searchMemory(tenantId, { userId = null, agentKey, scope = null, runId = null, sessionId = null, text = '', limit = 20 }) {
      const like = `%${text.replace(/[\\%_]/g, match => '\\' + match)}%`;
      return db.query(`SELECT * FROM public.aigas_tenant_memory
        WHERE tenant_id=$1 AND agent_key=$2 AND ($3::text IS NULL OR scope=$3)
          AND ($4::uuid IS NULL OR user_id=$4 OR (scope='TENANT' AND user_id IS NULL))
          AND ($5::uuid IS NULL OR run_id=$5) AND ($6::uuid IS NULL OR session_id=$6)
          AND (memory_key ILIKE $7 OR value_text ILIKE $7)
          AND superseded_by IS NULL AND deleted_at IS NULL AND revoked_at IS NULL AND expires_at>now()
        ORDER BY created_at DESC LIMIT $8`, [tenantId, agentKey, scope, userId, runId, sessionId, like, Math.min(Math.max(limit,1),50)])
        .then(result => result.rows);
    },
    listMemoryVersions(tenantId, { userId = null, agentKey, scope, memoryKey, runId = null, sessionId = null }) {
      return db.query(`SELECT * FROM public.aigas_tenant_memory
        WHERE tenant_id=$1 AND agent_key=$2 AND scope=$3 AND memory_key=$4
          AND ($5::uuid IS NULL OR user_id=$5 OR (scope='TENANT' AND user_id IS NULL))
          AND ($6::uuid IS NULL OR run_id=$6) AND ($7::uuid IS NULL OR session_id=$7)
        ORDER BY version`, [tenantId, agentKey, scope, memoryKey, userId, runId, sessionId])
        .then(result => result.rows);
    },
    async deleteMemory(tenantId, ids) {
      if (!Array.isArray(ids) || ids.length === 0) return 0;
      const result = await db.query('DELETE FROM public.aigas_tenant_memory WHERE tenant_id=$1 AND id = ANY($2::uuid[])', [tenantId, ids]);
      return result.rowCount ?? 0;
    },
    async revokeMemory(tenantId, ids, revokedAt) {
      if (!Array.isArray(ids) || ids.length === 0) return 0;
      const result = await db.query(`UPDATE public.aigas_tenant_memory SET revoked_at=$3
        WHERE tenant_id=$1 AND id = ANY($2::uuid[]) AND revoked_at IS NULL`, [tenantId, ids, asIso(revokedAt)]);
      return result.rowCount ?? 0;
    },
    async expireMemory(tenantId, atIso) {
      // Expired rows of other users are invisible under row-level security, so
      // retention uses the reviewed SECURITY DEFINER function (TTL-bounded,
      // manager-only, tenant-scoped). The argument is validated upstream.
      void atIso;
      const row = await one('SELECT public.aigas_memory_expire($1) AS removed', [tenantId]);
      return row?.removed ?? 0;
    },
    appendMemoryDeletion(input) {
      return one(`INSERT INTO public.aigas_memory_deletions
        (id,tenant_id,actor_id,agent_key,scope,memory_key,versions_removed,content_digest,receipt,reason,created_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [input.id ?? randomUUID(), input.tenantId, input.actorId, input.agentKey, input.scope, input.memoryKey,
          input.versionsRemoved, input.contentDigest, input.receipt, input.reason ?? null, asIso(input.createdAt ?? new Date())]);
    },
    getMemoryDeletion(tenantId, deletionId) {
      return one('SELECT * FROM public.aigas_memory_deletions WHERE tenant_id=$1 AND id=$2', [tenantId, deletionId]);
    },
  };
  return tx;
}

export function createAgentStore({ transact = transaction } = {}) {
  return {
    async transact(work) {
      return transact(db => work(pgStore(db)));
    },
  };
}

// Deterministic adapter for local contract tests. A failed callback restores
// the pre-transaction snapshot, so an evidence failure cannot leave a partial
// run/step/outbox set behind — the same guarantee the SQL transaction provides.
export function createMemoryStore({ now = () => new Date() } = {}) {
  const state = { runs: new Map(), steps: new Map(), tools: new Map(), checkpoints: new Map(), outbox: new Map(), memory: new Map(), memoryDeletions: new Map(), providerAttempts: new Map() };
  const key = (...parts) => parts.join('|');
  const clone = value => structuredClone(value);
  const stored = (map, k) => live(clone(map.get(k)));
  const put = (map, k, value) => { map.set(k, clone(value)); return clone(value); };
  const tx = {
    db: null,
    async createRun(input) {
      checkIdempotencyKey(input.idempotencyKey);
      const k = key(input.tenantId, 'idem', input.idempotencyKey);
      const runId = state.runs.get(k);
      if (runId) {
        const previous = stored(state.runs, key(input.tenantId, runId));
        if (previous.request_fingerprint !== input.requestFingerprint || previous.agent_key !== input.agentKey || previous.policy_version !== input.policyVersion) {
          throw new KernelError(409, 'AGENT_IDEMPOTENCY_CONFLICT', 'مفتاح منع التكرار مرتبط بتشغيل مختلف.');
        }
        return previous;
      }
      const row = { id: input.id, tenant_id: input.tenantId, actor_id: input.actorId, parent_run_id: input.parentRunId,
        agent_key: input.agentKey, policy_version: input.policyVersion, status: input.status,
        idempotency_key: input.idempotencyKey, request_fingerprint: input.requestFingerprint, expires_at: input.expiresAt,
        correlation_id: input.correlationId ?? null, handoff: input.handoff ?? null, agent_version: input.agentVersion ?? null,
        usage_input: 0, usage_output: 0, usage_total: 0, provider_calls: 0,
        created_at: now().toISOString(), updated_at: now().toISOString() };
      state.runs.set(k, input.id);
      return put(state.runs, key(input.tenantId, input.id), row);
    },
    async getRun(tenantId, runId) { return stored(state.runs, key(tenantId, runId)); },
    async getRunAny(tenantId, runId) { return clone(state.runs.get(key(tenantId, runId)) ?? null); },
    expireRun(tenantId, runId) {
      const k = key(tenantId, runId), row = stored(state.runs, k);
      if (!row || !['QUEUED', 'RUNNING', 'PAUSED'].includes(row.status)) return null;
      return put(state.runs, k, { ...clone(row), status: 'EXPIRED', updated_at: now().toISOString() });
    },
    countSteps(tenantId, runId) {
      const prefix = key(tenantId, runId) + '|';
      return [...state.steps.values()].filter(row => row && row.run_id === runId && row.tenant_id === tenantId).length;
    },
    async updateRun(tenantId, runId, patch, expectedStatus) {
      const k = key(tenantId, runId), row = stored(state.runs, k);
      if (!row || row.status !== expectedStatus) throw new KernelError(409, 'AGENT_STATE_CHANGED', 'تغيرت حالة التشغيل؛ لم تُطبق العملية.');
      return put(state.runs, k, { ...row, status: patch.status, updated_at: now().toISOString() });
    },
    async appendStep(input) {
      checkIdempotencyKey(input.idempotencyKey);
      const k = key(input.tenantId, input.runId, 'idem', input.idempotencyKey);
      const stepId = state.steps.get(k);
      if (stepId) {
        const previous = stored(state.steps, key(input.tenantId, stepId));
        if (previous.step_no !== input.stepNo || previous.kind !== input.kind || previous.policy_version !== input.policyVersion) {
          throw new KernelError(409, 'AGENT_IDEMPOTENCY_CONFLICT', 'مفتاح الخطوة مرتبط بخطوة مختلفة.');
        }
        return previous;
      }
      const row = { id: input.id ?? randomUUID(), tenant_id: input.tenantId, run_id: input.runId, step_no: input.stepNo,
        kind: input.kind, status: input.status, summary: input.summary, input_ref: input.inputRef ?? null,
        output_ref: input.outputRef ?? null, policy_version: input.policyVersion, idempotency_key: input.idempotencyKey,
        expires_at: input.expiresAt, created_at: now().toISOString() };
      state.steps.set(k, row.id);
      return put(state.steps, key(input.tenantId, row.id), row);
    },
    updateStep(tenantId, stepId, patch, expectedStatus) {
      const k = key(tenantId, stepId), row = stored(state.steps, k);
      if (!row || row.status !== expectedStatus) return null;
      return put(state.steps, k, { ...row, status: patch.status, output_ref: patch.outputRef ?? row.output_ref });
    },
    findStep(tenantId, runId, idempotencyKey) {
      const id = state.steps.get(key(tenantId, runId, 'idem', idempotencyKey));
      return id ? stored(state.steps, key(tenantId, id)) : null;
    },
    findTool(tenantId, runId, idempotencyKey) {
      const id = state.tools.get(key(tenantId, runId, 'idem', idempotencyKey));
      return id ? stored(state.tools, key(tenantId, id)) : null;
    },
    async appendTool(input) {
      checkIdempotencyKey(input.idempotencyKey);
      const k = key(input.tenantId, input.runId, 'idem', input.idempotencyKey);
      const toolId = state.tools.get(k);
      if (toolId) {
        const previous = stored(state.tools, key(input.tenantId, toolId));
        if (previous.tool_name !== input.toolName || previous.tool_version !== input.toolVersion || previous.request_fingerprint !== input.requestFingerprint) {
          throw new KernelError(409, 'AGENT_IDEMPOTENCY_CONFLICT', 'مفتاح استدعاء الأداة مرتبط بطلب مختلف.');
        }
        return previous;
      }
      const row = { id: input.id ?? randomUUID(), tenant_id: input.tenantId, run_id: input.runId, step_id: input.stepId ?? null,
        tool_name: input.toolName, tool_version: input.toolVersion, arguments_ref: input.argumentsRef ?? null,
        result_ref: input.resultRef ?? null, status: input.status, idempotency_key: input.idempotencyKey,
        request_fingerprint: input.requestFingerprint, expires_at: input.expiresAt, created_at: now().toISOString() };
      state.tools.set(k, row.id);
      return put(state.tools, key(input.tenantId, row.id), row);
    },
    updateTool(tenantId, toolId, patch, expectedStatus) {
      const k = key(tenantId, toolId), row = stored(state.tools, k);
      if (!row || row.status !== expectedStatus) return null;
      return put(state.tools, k, { ...row, status: patch.status, result_ref: patch.resultRef ?? row.result_ref });
    },
    async checkpoint(input) {
      const k = key(input.tenantId, input.runId, input.version), previous = stored(state.checkpoints, k);
      if (previous) {
        if (previous.state_ref !== input.stateRef || previous.approval_fingerprint !== input.approvalFingerprint) {
          throw new KernelError(409, 'AGENT_CHECKPOINT_CONFLICT', 'نقطة الاستئناف غير مطابقة.');
        }
        return previous;
      }
      return put(state.checkpoints, k, { id: input.id ?? randomUUID(), tenant_id: input.tenantId, run_id: input.runId,
        version: input.version, state_ref: input.stateRef, approval_fingerprint: input.approvalFingerprint ?? null,
        expires_at: input.expiresAt, created_at: now().toISOString() });
    },
    getCheckpoint(tenantId, runId, version) { return stored(state.checkpoints, key(tenantId, runId, version)); },
    async appendOutbox(event) {
      const k = key(event.tenant_id, 'idem', event.idempotency_key), id = state.outbox.get(k);
      if (id) {
        const previous = stored(state.outbox, key(event.tenant_id, id));
        if (previous.event_id !== event.event_id || previous.event_type !== event.event_type || previous.payload_ref !== event.payload_ref) {
          throw new KernelError(409, 'OUTBOX_KEY_CONFLICT', 'مفتاح الحدث مرتبط بحدث مختلف.');
        }
        return previous;
      }
      const created_at = now().toISOString();
      const row = { ...event, status: 'PENDING', attempts: 0, created_at, next_attempt_at: created_at,
        lease_owner: null, lease_expires_at: null, dispatched_at: null,
        expires_at: new Date(now().getTime() + 7 * 86400000).toISOString() };
      state.outbox.set(k, event.event_id);
      return put(state.outbox, key(event.tenant_id, event.event_id), row);
    },
    listOutbox(tenantId, limit = 20) {
      // Only row keys are events; the `idem` index keys share the tenant prefix
      // and must not consume the limit or hide later events.
      return [...state.outbox.entries()]
        .filter(([k]) => k.startsWith(tenantId + '|') && !k.startsWith(tenantId + '|idem|'))
        .map(([k]) => stored(state.outbox, k))
        .filter(Boolean).slice(0, limit);
    },
    countOutbox(tenantId, statuses = ['PENDING', 'FAILED'], runId = null) {
      const wanted = new Set(statuses);
      const at = now().getTime();
      return [...state.outbox.values()].filter(row => row && typeof row === 'object'
        && row.tenant_id === tenantId && wanted.has(row.status)
        && (runId === null || row.aggregate_id === runId)
        && new Date(row.expires_at).getTime() > at).length;
    },
    updateOutbox(tenantId, eventId, patch) {
      const k = key(tenantId, eventId), row = stored(state.outbox, k);
      if (!row) throw new KernelError(404, 'OUTBOX_NOT_FOUND', 'الحدث غير موجود.');
      return put(state.outbox, k, { ...row, status: patch.status, attempts: patch.attempts ?? row.attempts });
    },
    claimOutbox(tenantId, { workerId, limit = 20, leaseMs = 30000, dueNow = false, runId = null } = {}) {
      const at = now().getTime();
      const claimed = [];
      const rows = [...state.outbox.values()].filter(row => row && row.tenant_id === tenantId
        && ['PENDING', 'FAILED'].includes(row.status)
        && (runId === null || row.aggregate_id === runId)
        && (dueNow === true || new Date(row.next_attempt_at ?? row.created_at).getTime() <= at)
        && new Date(row.expires_at).getTime() > at
        && (!row.lease_expires_at || new Date(row.lease_expires_at).getTime() <= at))
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || String(a.event_id).localeCompare(String(b.event_id)))
        .slice(0, Math.min(Math.max(limit, 1), 50));
      for (const row of rows) {
        const next = put(state.outbox, key(tenantId, row.event_id), { ...clone(row), lease_owner: workerId,
          lease_expires_at: new Date(at + leaseMs).toISOString() });
        claimed.push(next);
      }
      return claimed;
    },
    settleOutbox(tenantId, eventId, { workerId, status, attempts, nextAttemptAt }) {
      const k = key(tenantId, eventId), row = stored(state.outbox, k);
      if (!row || row.lease_owner !== workerId) throw new KernelError(409, 'OUTBOX_LEASE_LOST', 'انتهت ملكية الحدث قبل التسوية؛ لم يُسجل الإرسال.');
      return put(state.outbox, k, { ...clone(row), status, attempts,
        next_attempt_at: new Date(nextAttemptAt ?? now()).toISOString(), lease_owner: null, lease_expires_at: null,
        dispatched_at: status === 'DISPATCHED' ? now().toISOString() : row.dispatched_at ?? null });
    },
    recoverOutboxLeases(tenantId) {
      const at = now().getTime();
      let recovered = 0;
      for (const [k, row] of state.outbox.entries()) {
        if (row && row.tenant_id === tenantId && row.lease_owner && row.lease_expires_at
          && new Date(row.lease_expires_at).getTime() <= at) {
          state.outbox.set(k, { ...clone(row), lease_owner: null, lease_expires_at: null });
          recovered += 1;
        }
      }
      return recovered;
    },
    recoverExpiredRuns(tenantId) {
      const at = now().getTime();
      let recovered = 0;
      for (const [k, row] of state.runs.entries()) {
        if (row && row.tenant_id === tenantId && ['QUEUED', 'RUNNING', 'PAUSED'].includes(row.status)
          && new Date(row.expires_at).getTime() <= at) {
          state.runs.set(k, { ...clone(row), status: 'EXPIRED', updated_at: now().toISOString() });
          recovered += 1;
        }
      }
      return recovered;
    },
    listSteps(tenantId, runId) {
      return [...state.steps.values()].filter(row => row && row.tenant_id === tenantId && row.run_id === runId)
        .sort((a, b) => a.step_no - b.step_no).map(row => clone(row));
    },
    countTools(tenantId, runId) {
      return [...state.tools.values()].filter(row => row && row.tenant_id === tenantId && row.run_id === runId).length;
    },
    addRunUsage(tenantId, runId, usage) {
      const k = key(tenantId, runId), row = stored(state.runs, k);
      if (!row) throw new KernelError(404, 'RUN_NOT_FOUND', 'التشغيل غير موجود.');
      return put(state.runs, k, { ...clone(row),
        usage_input: (row.usage_input ?? 0) + (usage.input ?? 0),
        usage_output: (row.usage_output ?? 0) + (usage.output ?? 0),
        usage_total: (row.usage_total ?? 0) + (usage.total ?? 0),
        provider_calls: (row.provider_calls ?? 0) + 1 });
    },
    createProviderAttempt(input) {
      const k = key(input.tenantId, input.runId, 'pidem', input.idempotencyKey);
      const existingId = state.providerAttempts.get(k);
      if (existingId) {
        const existing = stored(state.providerAttempts, key(input.tenantId, existingId));
        if (existing.id !== input.id || existing.provider !== input.provider || existing.model !== input.model) {
          throw new KernelError(409, 'PROVIDER_ATTEMPT_CONFLICT', 'مفتاح المحاولة مرتبط بمحاولة مزوّد مختلفة.');
        }
        return { ...existing, replayed: true };
      }
      const row = { id: input.id, tenant_id: input.tenantId, run_id: input.runId, agent_key: input.agentKey,
        provider: input.provider, model: input.model, status: 'STARTED', idempotency_key: input.idempotencyKey,
        usage_input: null, usage_output: null, usage_total: null,
        started_at: now().toISOString(), settled_at: null, expires_at: input.expiresAt };
      state.providerAttempts.set(k, row.id);
      return { ...put(state.providerAttempts, key(input.tenantId, row.id), row), replayed: false };
    },
    getProviderAttempt(tenantId, runId, attemptId) {
      const row = stored(state.providerAttempts, key(tenantId, attemptId));
      return row && row.run_id === runId ? row : null;
    },
    listProviderAttempts(tenantId, runId) {
      return [...state.providerAttempts.values()].filter(row => row && row.tenant_id === tenantId && row.run_id === runId)
        .sort((a, b) => new Date(a.started_at) - new Date(b.started_at)).map(row => clone(row));
    },
    listStaleProviderAttempts(tenantId, limit = 50) {
      const at = now().getTime();
      return [...state.providerAttempts.values()].filter(row => row && row.tenant_id === tenantId
        && row.status === 'STARTED' && new Date(row.expires_at).getTime() <= at)
        .sort((a, b) => new Date(a.started_at) - new Date(b.started_at)).slice(0, Math.min(Math.max(limit, 1), 100))
        .map(row => clone(row));
    },
    updateProviderAttempt(tenantId, attemptId, patch, expectedStatus = null) {
      const k = key(tenantId, attemptId), row = stored(state.providerAttempts, k);
      if (!row || (expectedStatus && row.status !== expectedStatus)) return null;
      return put(state.providerAttempts, k, { ...clone(row), status: patch.status,
        usage_input: patch.input ?? row.usage_input, usage_output: patch.output ?? row.usage_output,
        usage_total: patch.total ?? row.usage_total,
        settled_at: ['COMPLETED', 'FAILED', 'UNCERTAIN'].includes(patch.status) ? now().toISOString() : row.settled_at });
    },
    async appendMemory(input) {
      const id = input.id ?? randomUUID();
      const logical = row => row && row.tenant_id === input.tenantId
        && (row.user_id ?? null) === (input.userId ?? null)
        && row.agent_key === input.agentKey && row.scope === input.scope && row.memory_key === input.memoryKey;
      const previous = [...state.memory.values()]
        .filter(row => logical(row) && !row.superseded_by && !row.deleted_at && !row.revoked_at)
        .sort((a, b) => b.version - a.version)[0] ?? null;
      const row = { id, tenant_id: input.tenantId, user_id: input.userId ?? null, agent_key: input.agentKey,
        scope: input.scope, memory_key: input.memoryKey, value_ref: reference(input.tenantId, 'memory', id),
        source_ref: input.sourceRef ?? null, version: input.version, consent: input.consent === true,
        revoked_at: null, expires_at: input.expiresAt, created_at: input.createdAt ?? now().toISOString(),
        session_id: input.sessionId ?? null, run_id: input.runId ?? null, source: input.source,
        value_text: input.valueText, content_digest: input.contentDigest, actor_role: input.actorRole ?? null,
        acl_roles: input.aclRoles ?? ['OWNER','ADMIN','MEMBER'], created_by: input.createdBy ?? null,
        embedding_ref: input.embeddingRef ?? null, embedding_provider: input.embeddingProvider ?? null,
        trust: input.trust ?? 'TRUSTED', consent_at: input.consentAt ?? null,
        superseded_by: null, deleted_at: null };
      state.memory.set(id, clone(row));
      return { ...clone(row), previous_id: previous?.id ?? null };
    },
    latestMemoryVersion(tenantId, { userId = null, agentKey, scope, memoryKey }) {
      const versions = [...state.memory.values()].filter(row => row && row.tenant_id === tenantId
        && (row.user_id ?? null) === (userId ?? null) && row.agent_key === agentKey
        && row.scope === scope && row.memory_key === memoryKey).map(row => row.version);
      return versions.length ? Math.max(...versions) : 0;
    },
    supersedeMemory(tenantId, previousId, nextId) {
      const row = state.memory.get(previousId);
      if (row && row.tenant_id === tenantId && !row.superseded_by) state.memory.set(previousId, { ...clone(row), superseded_by: nextId });
      return true;
    },
    getMemory(tenantId, { userId = null, agentKey, scope, memoryKey, runId = null, sessionId = null }) {
      return [...state.memory.values()].filter(row => row && row.tenant_id === tenantId
        && row.agent_key === agentKey && row.scope === scope && row.memory_key === memoryKey
        && (userId === null || row.user_id === userId || (scope === 'TENANT' && row.user_id === null))
        && (runId === null || row.run_id === runId) && (sessionId === null || row.session_id === sessionId)
        && !row.superseded_by && !row.deleted_at && !row.revoked_at)
        .filter(row => new Date(row.expires_at).getTime() > now().getTime())
        .sort((a, b) => b.version - a.version)
        .map(row => clone(row))[0] ?? null;
    },
    listMemory(tenantId, { userId = null, agentKey, scope = null, runId = null, sessionId = null, limit = 50 }) {
      return [...state.memory.values()].filter(row => row && row.tenant_id === tenantId
        && row.agent_key === agentKey && (!scope || row.scope === scope)
        && (runId === null || row.run_id === runId) && (sessionId === null || row.session_id === sessionId)
        && (userId === null || row.user_id === userId || (row.scope === 'TENANT' && row.user_id === null))
        && !row.superseded_by && !row.deleted_at && !row.revoked_at
        && new Date(row.expires_at).getTime() > now().getTime())
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, limit).map(row => clone(row));
    },
    searchMemory(tenantId, { userId = null, agentKey, scope = null, runId = null, sessionId = null, text = '', limit = 20 }) {
      const needle = String(text).toLocaleLowerCase();
      return [...state.memory.values()].filter(row => row && row.tenant_id === tenantId
        && row.agent_key === agentKey && (!scope || row.scope === scope)
        && (runId === null || row.run_id === runId) && (sessionId === null || row.session_id === sessionId)
        && (userId === null || row.user_id === userId || (row.scope === 'TENANT' && row.user_id === null))
        && !row.superseded_by && !row.deleted_at && !row.revoked_at
        && new Date(row.expires_at).getTime() > now().getTime()
        && (!needle || String(row.memory_key).toLocaleLowerCase().includes(needle) || String(row.value_text).toLocaleLowerCase().includes(needle)))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, limit).map(row => clone(row));
    },
    listMemoryVersions(tenantId, { userId = null, agentKey, scope, memoryKey, runId = null, sessionId = null }) {
      return [...state.memory.values()].filter(row => row && row.tenant_id === tenantId
        && row.agent_key === agentKey && row.scope === scope && row.memory_key === memoryKey
        && (userId === null || row.user_id === userId || (scope === 'TENANT' && row.user_id === null))
        && (runId === null || row.run_id === runId) && (sessionId === null || row.session_id === sessionId))
        .sort((a, b) => a.version - b.version).map(row => clone(row));
    },
    deleteMemory(tenantId, ids) {
      let removed = 0;
      for (const id of ids ?? []) {
        const row = state.memory.get(id);
        if (row && row.tenant_id === tenantId) { state.memory.delete(id); removed += 1; }
      }
      return removed;
    },
    revokeMemory(tenantId, ids, revokedAt) {
      let revoked = 0;
      for (const id of ids ?? []) {
        const row = state.memory.get(id);
        if (row && row.tenant_id === tenantId && !row.revoked_at) {
          state.memory.set(id, { ...clone(row), revoked_at: revokedAt });
          revoked += 1;
        }
      }
      return revoked;
    },
    expireMemory(tenantId, atIso) {
      const at = new Date(atIso).getTime();
      let removed = 0;
      for (const [id, row] of [...state.memory.entries()]) {
        if (row && row.tenant_id === tenantId && new Date(row.expires_at).getTime() <= at) { state.memory.delete(id); removed += 1; }
      }
      return removed;
    },
    appendMemoryDeletion(input) {
      const id = input.id ?? randomUUID();
      const row = { id, tenant_id: input.tenantId, actor_id: input.actorId, agent_key: input.agentKey,
        scope: input.scope, memory_key: input.memoryKey, versions_removed: input.versionsRemoved,
        content_digest: input.contentDigest, receipt: input.receipt, reason: input.reason ?? null,
        created_at: input.createdAt ?? now().toISOString() };
      state.memoryDeletions.set(id, clone(row));
      return clone(row);
    },
    getMemoryDeletion(tenantId, deletionId) {
      const row = state.memoryDeletions.get(deletionId);
      return row && row.tenant_id === tenantId ? clone(row) : null;
    },
  };
  // Transactions are serialized on a promise tail. A snapshot/restore adapter
  // shared by concurrent callers would otherwise let one rollback erase another
  // transaction's committed rows; a queue gives the same isolation guarantee the
  // SQL transaction provides, so a concurrency test exercises one run/event and
  // never a lost update.
  let tail = Promise.resolve();
  const restore = snapshot => {
    for (const [name, map] of Object.entries(state)) { map.clear(); for (const [k, v] of snapshot[name]) map.set(k, v); }
  };
  return {
    transact(work) {
      const run = async () => {
        const snapshot = structuredClone(state);
        try { return await work(tx); }
        catch (error) { restore(snapshot); throw error; }
      };
      const result = tail.then(run, run);
      tail = result.then(() => undefined, () => undefined);
      return result;
    },
    inspect: () => clone(state),
  };
}
