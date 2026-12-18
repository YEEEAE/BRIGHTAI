import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';
import { appendLedgerEntry } from '../src/engines/governance/index.mjs';

const url = localDatabaseUrl('TRIAL_INFERENCE_QUOTA_TEST_DATABASE_URL');

// R12.8.2-C (B-06): the trial quota is a two-phase reservation.
//   * local provider configuration failure happens before any reservation;
//   * a request refused before external dispatch (processing envelope, budget,
//     request bounds) releases its reservation;
//   * a request that may have reached the provider keeps its reservation;
//   * only active (unreleased) reservations count against the limit.
test('trial inference quota reserves after local preflight and releases pre-dispatch refusals', { skip: !url }, async () => {
  const owner = new pg.Pool({ connectionString: url, max: 4 });
  const runtimeUrl = new URL(url);
  runtimeUrl.username = 'aigas_app_login';
  runtimeUrl.password = '';
  const runtime = new pg.Pool({ connectionString: runtimeUrl.href, max: 4, options: '-c role=aigas_runtime' });
  const originalFetch = globalThis.fetch;
  const workDir = mkdtempSync(join(tmpdir(), 'trial-quota-db-'));
  const budgetFile = join(workDir, 'groq-budget.json');
  writeFileSync(budgetFile, JSON.stringify({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 }));
  const modelId = 'synthetic/quota-fixture';
  let chatCalls = 0;
  try {
    await installSchema(owner);
    const userId = randomUUID();
    await owner.query(
      `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified")
       VALUES($1,'Quota User','quota@example.test',false,true)`, [userId]);
    const client = await runtime.connect();
    let tenantId;
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('aigas.user_id',$1,true)", [userId]);
      tenantId = (await client.query(
        "SELECT public.aigas_start_trial_workspace($1,'trial-consent-v1',NULL) AS id", [userId])).rows[0].id;
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const checkId = randomUUID();
    await owner.query(
      `INSERT INTO public.aigas_trial_firewall_checks
        (id,tenant_id,input_digest,input_length,action,rule_id,rule_version,reason,created_by,created_at)
       VALUES($1,$2,$4,10,'ALLOW','fixture-rule',1,'fixture',$3,clock_timestamp())`,
      [checkId, tenantId, userId, 'f'.repeat(64)]);
    // Server-established synthetic provenance (the only kind of record eligible
    // for external advisory dispatch under B-09).
    const last = (await owner.query(
      'SELECT sequence_no, hash FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no DESC LIMIT 1',
      [tenantId])).rows[0];
    const seeded = appendLedgerEntry({
      tenant_id: tenantId,
      sequence_no: (last?.sequence_no ?? 0) + 1,
      previous_hash: last?.hash ?? null,
      event_type: 'firewall.checked',
      payload: {
        check_id: checkId, action: 'ALLOW', rule_id: 'fixture-rule', rule_version: 1,
        scenario: 'synthetic-clinical-review-v1', synthetic: true, provenance: 'SEED_SCENARIO',
      },
      created_at: new Date().toISOString(),
      created_by: userId,
    });
    await owner.query(
      `INSERT INTO public.aigas_trial_ledger
        (id,tenant_id,sequence_no,event_type,payload,previous_hash,hash,hash_profile,created_by,created_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [randomUUID(), tenantId, seeded.sequence_no, seeded.event_type, seeded.payload,
        seeded.previous_hash, seeded.hash, seeded.hash_profile, seeded.created_by, seeded.created_at]);

    Object.assign(process.env, {
      DATABASE_URL: runtimeUrl.href,
      AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
      AIGAS_REQUIRE_RLS: 'true',
      AIGAS_ENVIRONMENT: 'local',
      NODE_ENV: 'test',
      AIGAS_SC_PROVIDER: 'groq',
      GROQ_MODEL: modelId,
      AIGAS_TRIAL_INFERENCE_LIMIT: '1',
      AIGAS_GROQ_DAILY_BUDGET_USD: '5',
      AIGAS_GROQ_MONTHLY_BUDGET_USD: '50',
      AIGAS_GROQ_BUDGET_FILE: budgetFile,
    });
    delete process.env.AIGAS_SC_GROQ_PROCESSING;
    delete process.env.GROQ_API_KEY;
    delete process.env.AIGAS_SC_GROQ_API_KEY;

    const { explainTrialFirewall } = await import('../src/server/trial/service.mjs');
    const identity = { userId };
    const call = () => explainTrialFirewall(identity, null,
      { operation_id: checkId, scenario_id: 'firewall-explanation-v1' },
      new AbortController().signal, async () => {});
    const counts = async () => (await owner.query(
      `SELECT
         (SELECT count(*)::int FROM public.aigas_trial_ledger
           WHERE tenant_id=$1 AND event_type='inference.attempted' AND payload->>'product'='firewall') AS attempted,
         (SELECT count(*)::int FROM public.aigas_trial_ledger
           WHERE tenant_id=$1 AND event_type='inference.released' AND payload->>'product'='firewall') AS released`,
      [tenantId])).rows[0];

    // 1. Missing local provider configuration fails before any reservation.
    await assert.rejects(call(), { status: 503, code: 'PROVIDER_NOT_CONFIGURED' });
    assert.deepEqual(await counts(), { attempted: 0, released: 0 });
    assert.equal(chatCalls, 0);

    // 2. Resolvable model, but the processing envelope refuses before dispatch:
    //    the reservation is written and then released.
    globalThis.fetch = async input => {
      const target = typeof input === 'string' ? input : input?.url ?? String(input);
      if (target === 'https://api.groq.com/openai/v1/models') {
        return Response.json({ data: [{
          id: modelId, object: 'model', active: true, name: 'Synthetic Quota Model',
          context_window: 131072, max_completion_tokens: 8192,
          input_modalities: ['text'], output_modalities: ['text'],
          supported_sampling_parameters: ['temperature', 'top_p', 'stop', 'seed', 'max_tokens'],
          supported_features: ['tools', 'json_mode', 'structured_outputs', 'reasoning'],
          pricing: { prompt: '0.00000033', completion: '0.00000071' },
        }] });
      }
      if (target === 'https://api.groq.com/openai/v1/chat/completions') { chatCalls += 1; throw new Error('must not dispatch'); }
      throw new Error(`unexpected fetch ${target}`);
    };
    process.env.GROQ_API_KEY = 'synthetic-quota-key';
    await assert.rejects(call(), { status: 403, code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
    assert.deepEqual(await counts(), { attempted: 1, released: 1 });
    assert.equal(chatCalls, 0);

    // 3. The released reservation does not consume the limit: a second request
    //    is accepted by the quota gate (and again refused pre-dispatch).
    await assert.rejects(call(), { status: 403, code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
    assert.deepEqual(await counts(), { attempted: 2, released: 2 });
    assert.equal(chatCalls, 0);

    // 4. An unreleased reservation consumes the limit; the next request is
    //    refused with 429 before any provider configuration or dispatch.
    await owner.query(
      `INSERT INTO public.aigas_trial_ledger
        (id,tenant_id,sequence_no,event_type,payload,previous_hash,hash,hash_profile,created_by,created_at)
       SELECT $1,$2,sequence_no+1,'inference.attempted',
              jsonb_build_object('product','firewall','operation','trial-explanation','reservation_id',$3::text),
              hash,$4,hash_profile,$5,clock_timestamp()
         FROM public.aigas_trial_ledger WHERE tenant_id=$2 ORDER BY sequence_no DESC LIMIT 1`,
      [randomUUID(), tenantId, randomUUID(), 'e'.repeat(64), userId]);
    const before = await counts();
    await assert.rejects(call(), { status: 429, code: 'INFERENCE_QUOTA_EXCEEDED' });
    assert.equal((await counts()).attempted, before.attempted);
    assert.equal(chatCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await runtime.end();
    await owner.end();
    rmSync(workDir, { recursive: true, force: true });
  }
});
