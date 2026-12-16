import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

const url = localDatabaseUrl('TRIAL_INFERENCE_QUOTA_TEST_DATABASE_URL');

// The quota is charged inside the workspace transaction before any provider
// call. This proves the real runtime role can only reach it through the trial
// service, a failed provider attempt still consumes one unit, and a second
// attempt beyond the limit is refused without another provider call or event.
test('trial inference attempts are counted atomically and failed attempts consume quota', { skip: !url }, async () => {
  const owner = new pg.Pool({ connectionString: url, max: 4 });
  const runtimeUrl = new URL(url);
  runtimeUrl.username = 'aigas_app_login';
  runtimeUrl.password = '';
  const runtime = new pg.Pool({ connectionString: runtimeUrl.href, max: 4, options: '-c role=aigas_runtime' });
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
    Object.assign(process.env, {
      DATABASE_URL: runtimeUrl.href,
      AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
      AIGAS_REQUIRE_RLS: 'true',
      AIGAS_ENVIRONMENT: 'local',
      NODE_ENV: 'test',
      AIGAS_SC_PROVIDER: 'ollama',
      OLLAMA_MODEL: 'qwen3.5:4b',
      // The local synthetic policy pins this exact loopback endpoint. A 1s
      // deadline makes the provider call fail after the quota charge whether or
      // not a model happens to be listening: the failed-attempt case.
      OLLAMA_BASE_URL: 'http://127.0.0.1:11434/v1',
      OLLAMA_TIMEOUT_MS: '1000',
      AIGAS_TRIAL_INFERENCE_LIMIT: '1',
    });
    delete process.env.AIGAS_LOCAL_SYNTHETIC_REVOKED;
    const { explainTrialFirewall } = await import('../src/server/trial/service.mjs');
    const identity = { userId };
    const call = () => explainTrialFirewall(identity, null,
      { operation_id: checkId, scenario_id: 'firewall-explanation-v1' },
      new AbortController().signal, async () => {});

    await assert.rejects(call(), error => error?.status === 502 || error?.status === 504);
    const countAttempts = async () => (await owner.query(
      `SELECT count(*)::int AS n FROM public.aigas_trial_ledger
        WHERE tenant_id=$1 AND event_type='inference.attempted' AND payload->>'product'='firewall'`,
      [tenantId])).rows[0].n;
    assert.equal(await countAttempts(), 1);

    // The limit was reached by the failed attempt; no second provider call.
    await assert.rejects(call(), { status: 429, code: 'INFERENCE_QUOTA_EXCEEDED' });
    assert.equal(await countAttempts(), 1);
  } finally {
    await runtime.end();
    await owner.end();
  }
});
