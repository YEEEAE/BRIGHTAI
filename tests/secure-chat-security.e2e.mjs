import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { grantProduct, installSchema } from './helpers/database.mjs';
import { provisionChatAssessment, seo15Database, startSecureChatLab } from './helpers/secure-chat-lab-fixture.mjs';
import { useEnv } from './helpers/security-env.mjs';
import { syntheticChatModel } from './helpers/secure-chat-model.mjs';
import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
import * as models from '../src/server/secure-chat/models.mjs';
import './helpers/no-egress.mjs';

test('LB-01: unapproved legacy payload is refused before provider transport', async t => {
  const connectionString = seo15Database('CHAT_SECURITY_TEST_DATABASE_URL').href;
  const db = new pg.Client({ connectionString });
  await db.connect();
  t.after(() => db.end());
  await installSchema(db);
  const tenant = randomUUID(), user = randomUUID(), reviewer = randomUUID();
  for (const id of [user, reviewer]) await db.query('INSERT INTO neon_auth."user"(id) VALUES($1)', [id]);
  await db.query("INSERT INTO aigas_tenants(id,name) VALUES($1,'Synthetic route fixture')", [tenant]);
  await db.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'OWNER'),($1,$3,'ADMIN')", [tenant, user, reviewer]);
  await grantProduct(db, tenant, 'secure-chat');
  await grantProduct(db, tenant, 'ledger');
  const policyId = randomUUID();
  const checksum = createHash('sha256').update(JSON.stringify({ conditions: {}, effect: 'ALLOW', mandatory: false, obligations: [] })).digest('hex');
  await db.query("INSERT INTO aigas_policies(id,tenant_id,scope,policy_family,rule_key,owner_user_id,current_version) VALUES($1,$2,'ENTERPRISE','synthetic','chat-security-test',$3,1)", [policyId, tenant, user]);
  await db.query("INSERT INTO aigas_policy_versions(tenant_id,policy_id,version,status,effect,checksum,change_reason,created_by,approved_by,published_at) VALUES($1,$2,1,'PUBLISHED','ALLOW',$3,'Synthetic route fixture',$4,$5,now())", [tenant, policyId, checksum, user, reviewer]);
  await db.query("INSERT INTO aigas_fw_rules(id,tenant_id,name,match_type,pattern,action,priority,enabled) VALUES($1,$2,'Synthetic allow','CONTAINS','SYNTHETIC','ALLOW',10,true)", [randomUUID(), tenant]);

  const model = syntheticChatModel(tenant);
  const registry = [model];
  t.mock.module(new URL('../src/server/secure-chat/models.mjs', import.meta.url).href, {
    namedExports: { ...models, APPROVED_MODELS: registry,
      tenantModels: tenantId => models.tenantModels(tenantId, registry),
      listApprovedModels: tenantId => models.listApprovedModels(tenantId, registry) },
  });
  const { POST, DELETE } = await import('../src/pages/app/api/secure-chat/messages.ts');
  const { GET } = await import('../src/pages/app/api/secure-chat/models.ts');
  const { database } = await import('../src/server/kernel/db.mjs');
  t.after(() => database().end());

  const dir = await mkdtemp(join(tmpdir(), 'secure-chat-security-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const budget = join(dir, 'ledger');
  const restoreBudget = () => writeFile(budget, '{"days":{},"months":{},"active":0,"failures":0,"openUntil":0}');
  await restoreBudget();
  const { privateKey, publicKey } = await generateKeyPair('EdDSA');
  const issuer = 'https://auth.example.invalid';
  const token = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'EdDSA', kid: 'fixture' })
    .setSubject(user).setIssuer(issuer).setAudience(issuer).setIssuedAt().setExpirationTime('5m').sign(privateKey);
  const jwk = { ...await exportJWK(publicKey), kid: 'fixture', alg: 'EdDSA' };
  const runtimeUrl = new URL(connectionString);
  runtimeUrl.username = 'aigas_app_login';
  runtimeUrl.password = '';
  const origin = 'https://app.example.invalid';
  const ledgerKey = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
  useEnv(t, {
    DATABASE_URL: runtimeUrl.href, AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
    AIGAS_API_ORIGINS: origin, AIGAS_GOVERNANCE_GATEWAY: undefined,
    AIGAS_GOVERNANCE_POLICY: JSON.stringify({
      version: 'seo15-synthetic-governance', rules: [{
        id: randomUUID(), name: 'Synthetic input', match_type: 'CONTAINS', pattern: 'SYNTHETIC',
        action: 'ALLOW', priority: 1, version: 1, enabled: true,
      }],
    }),
    AIGAS_LEDGER_KEYRING: JSON.stringify({ keys: [
      { key_id: 'seo15-fixture-event', role: 'EVENT', status: 'ACTIVE', private_key: ledgerKey },
    ] }),
    NEON_AUTH_BASE_URL: issuer, NEON_AUTH_JWKS_URL: issuer + '/jwks',
    GROQ_MODEL: model.providerModel, GROQ_API_KEY: 'synthetic-provider-key',
    AIGAS_GROQ_BUDGET_FILE: budget, AIGAS_GROQ_DAILY_BUDGET_USD: '1', AIGAS_GROQ_MONTHLY_BUDGET_USD: '1',
    AIGAS_GROQ_TIMEOUT_MS: '500', AIGAS_SC_QUOTAS_ENABLED: 'true',
    AIGAS_SC_LIMITS_APPROVAL_REF: 'SYNTHETIC', AIGAS_SC_TENANT_REQUESTS_PER_DAY: '100',
    AIGAS_MONITORING_APPROVAL_REF: 'SYNTHETIC', AIGAS_MONITORING_ENVIRONMENT: 'beta',
    AIGAS_MONITORING_RELEASE: 'a'.repeat(40), AIGAS_SENTRY_ENABLED: 'true',
    AIGAS_SENTRY_APPROVAL_REF: 'SYNTHETIC', AIGAS_SENTRY_APPROVED_ORIGIN: 'https://sentry.example.invalid',
    AIGAS_SENTRY_DSN: 'https://syntheticpublickey@sentry.example.invalid/42',
    AIGAS_POSTHOG_ENABLED: 'true', AIGAS_ANALYTICS_APPROVAL_REF: 'SYNTHETIC',
    AIGAS_POSTHOG_API_KEY: 'phc_syntheticpublickey', AIGAS_POSTHOG_HOST: 'https://analytics.example.invalid',
  });

  const input = 'SYNTHETIC CHATINPUTCANARY dev@example.invalid';
  const canaries = /CHATINPUTCANARY|CHATOUTPUTCANARY|UPSTREAMERRORCANARY|dev@example\.invalid|1234567890|١٢٣٤٥٦٧٨٩٠/;
  const providerCalls = [], telemetry = [], logs = [];
  for (const method of ['log', 'info', 'debug', 'warn', 'error']) t.mock.method(console, method, (...args) => logs.push(args));
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const target = new URL(url);
    if (target.href === `${issuer}/jwks`) return Response.json({ keys: [jwk] });
    if (['analytics.example.invalid', 'sentry.example.invalid'].includes(target.hostname)) {
      telemetry.push(init.body);
      return new Response(null, { status: 204 });
    }
    if (target.hostname === 'api.groq.com' && target.pathname === '/openai/v1/models') return Response.json({ data: [] });
    providerCalls.push('unexpected transport invocation');
    throw new Error('Unexpected outbound request in a refusal-only fixture');
  });
  const request = (route, method, data, signal) => ({
    request: new Request(`${origin}/app/api/secure-chat/${route}/?workspace=${tenant}`, {
      method, signal, headers: { origin, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      ...(data ? { body: JSON.stringify(data) } : {}),
    }),
  });
  const send = (overrides = {}, signal) => POST(request('messages', 'POST', {
    requestId: randomUUID(), modelId: model.id, message: input, syntheticAcknowledged: true, ...overrides,
  }, signal));
  const refused = async (result, code, status) => {
    const response = await result;
    assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.code, code);
    assert.doesNotMatch(JSON.stringify(body), canaries);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  };

  const list = async () => (await GET(request('models', 'GET'))).json();
  assert.equal((await list()).available, true);
  const refusedId = randomUUID();
  await refused(send({ requestId: refusedId }), 'PROCESSING_ENVELOPE_NOT_APPROVED', 403);
  const rejected = (await db.query('SELECT state,total_tokens FROM aigas_sc_requests WHERE id=$1', [refusedId])).rows[0];
  assert.ok(rejected && rejected.state !== 'SUCCEEDED' && rejected.total_tokens === null);
  const untrusted = request('messages', 'POST', {});
  await refused(POST({ request: new Request(untrusted.request, { headers: { Origin: 'https://untrusted.example.invalid' } }) }),
    'ORIGIN_REJECTED', 403);
  for (const [fields, code, status] of [
    [{ systemPrompt: 'SYNTHETIC free-form field' }, 'INVALID_BODY', 400],
    // The API body schema allows only user/assistant history, so an injected
    // system role is rejected at the boundary before the service sees it.
    [{ history: [{ role: 'system', content: 'SYNTHETIC role fixture' }, { role: 'assistant', content: input }] }, 'INVALID_BODY', 400],
    [{ message: 'SYNTHETIC password: synthetic-secret-value' }, 'SENSITIVE_CONTENT_BLOCKED', 422],
    [{ message: 'SYNTHETIC ' + 'ع'.repeat(1800) }, 'CONTEXT_LIMIT', 413],
    [{ requestId: refusedId }, 'REQUEST_ALREADY_SEEN', 409],
  ]) await refused(send(fields), code, status);
  await db.query('REVOKE UPDATE ON aigas_sc_requests FROM aigas_runtime');
  try {
    assert.equal((await list()).availabilityCode, 'USAGE_POLICY_NOT_READY');
    await refused(send(), 'USAGE_POLICY_NOT_READY', 503);
  } finally { await db.query('GRANT UPDATE ON aigas_sc_requests TO aigas_runtime'); }
  const expiry = model.approval.expiresAt;
  model.approval.expiresAt = '2026-02-01T00:00:00Z';
  await refused(send(), 'MODEL_APPROVAL_EXPIRED', 503);
  assert.equal((await list()).availabilityCode, 'MODEL_APPROVAL_EXPIRED');
  model.approval.expiresAt = expiry;
  await writeFile(budget, '{}');
  assert.equal((await list()).available, false);
  await refused(send(), 'BUDGET_STORE_UNAVAILABLE', 503);
  await restoreBudget();
  const requestId = randomUUID();
  const cancellation = await DELETE(request('messages', 'DELETE', { requestId }));
  assert.equal(cancellation.status, 200);
  assert.equal((await cancellation.json()).state, 'CANCEL_PENDING');
  await refused(send({ requestId }), 'REQUEST_CANCELLED', 409);
  assert.equal((await db.query('SELECT 1 FROM aigas_sc_requests WHERE id=$1', [requestId])).rowCount, 0);

  const evidence = (await db.query(`SELECT row_to_json(x) AS evidence FROM aigas_kernel_policy_decisions x
    UNION ALL SELECT row_to_json(x) FROM aigas_audit_events x
    UNION ALL SELECT row_to_json(x) FROM aigas_sc_requests x
    UNION ALL SELECT row_to_json(x) FROM aigas_sc_cancellations x
    UNION ALL SELECT row_to_json(x) FROM aigas_ld_events x`)).rows;
  assert.ok(evidence.some(row => row.evidence.event_type === 'kernel.audit.recorded'));
  assert.doesNotMatch(JSON.stringify(evidence), canaries);
  assert.equal(providerCalls.length, 0);
  assert.ok(!canaries.test(JSON.stringify(telemetry)), 'No content in telemetry');
  assert.ok(!canaries.test(JSON.stringify(logs)), 'No content in logs');
  t.diagnostic(JSON.stringify({
    regression: 'LB-01', case: 'legacy-refusal', postgresMajor: 18, status: 403,
    code: 'PROCESSING_ENVELOPE_NOT_APPROVED', fixtureDispatches: 0, contentInEvidence: false,
  }));
});

test('LB-01: the real trial API authorizes only the reviewed registered scenario', { timeout: 30000 }, async t => {
  const fixture = await startSecureChatLab(t);
  const { request } = await import(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
  const context = await request.newContext({ ignoreHTTPSErrors: true });
  t.after(() => context.dispose());
  const { assessment, post } = await provisionChatAssessment(context, fixture);
  const scenario = buildSyntheticRequest({
    product: 'secure-chat', operation: 'trial-completion', parameters: { topic: 'governance', detail: 'standard' },
  });
  const payload = {
    text: scenario.messages[1].content, mode: 'live', phase: 'send',
    operation_id: randomUUID(), conversation_id: randomUUID(), assessment_id: assessment.id,
    synthetic: { scenario_id: scenario.scenarioId, parameters: scenario.parameters },
  };
  const submit = async data => {
    const response = await post('secure-chat', data);
    assert.match(response.headers()['cache-control'], /no-store/);
    return { status: response.status(), result: await response.json() };
  };
  const unreviewed = await submit(payload);
  assert.equal(unreviewed.status, 409);
  assert.equal(unreviewed.result.code, 'CHAT_REVIEW_REQUIRED');
  const custom = { ...payload, operation_id: randomUUID(), text: 'طلب اختبار اصطناعي خارج السيناريو المسجل.' };
  const customReview = await submit({ ...custom, phase: 'review' });
  assert.equal(customReview.status, 200, customReview.result.code);
  assert.equal(customReview.result.mode, 'PREFLIGHT');
  const customSend = await submit(custom);
  assert.equal(customSend.status, 403);
  assert.equal(customSend.result.code, 'PROCESSING_ENVELOPE_NOT_APPROVED');
  const review = await submit({ ...payload, phase: 'review' });
  assert.equal(review.status, 200, review.result.code);
  assert.equal(review.result.mode, 'PREFLIGHT');
  assert.equal((await fixture.providerCalls()).length, 0);
  const completion = await submit(payload);
  assert.equal(completion.status, 200, completion.result.code);
  assert.equal(completion.result.intelligence.authority, 'ADVISORY_ONLY');
  assert.equal(completion.result.generative_ui.contract, 'aigas-generative-ui-v1');
  assert.ok(completion.result.reply.includes('SEO15OUTPUTCANARY'));
  const dispatches = await fixture.providerCalls();
  assert.equal(dispatches.length, 1);
  assert.equal(dispatches[0].operation, 'secure-chat/trial-completion');
  const replay = await submit(payload);
  assert.equal(replay.status, 409);
  assert.equal(replay.result.code, 'CHAT_ALREADY_DISPATCHED');
  assert.equal((await fixture.providerCalls()).length, 1);
  const events = (await fixture.db.query(`SELECT event_type,payload FROM aigas_trial_ledger
    WHERE payload->>'correlation_id'=$1 ORDER BY sequence_no`, [payload.operation_id])).rows;
  assert.deepEqual(events.map(event => event.event_type).filter(event => event.startsWith('secure_chat.')),
    ['secure_chat.preflight', 'secure_chat.dispatched', 'secure_chat.completion']);
  assert.ok(!JSON.stringify(events).includes('SEO15OUTPUTCANARY'), 'No content in matched audit events');
  t.diagnostic(JSON.stringify({
    regression: 'LB-01', case: 'authorized-synthetic-trial', postgresMajor: 18,
    unreviewed: 409, unregistered: 403, review: 200, completion: 200, replay: 409,
    fixtureDispatches: 1, contentInEvidence: false,
  }));
});
