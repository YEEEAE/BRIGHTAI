// R12.7 — Real governed-chat workflow over PostgreSQL and Groq.
// Exercises: workflow create -> firewall preflight -> risk requirement ->
// human approval (separate reviewer) -> authorization -> real Groq inference ->
// output validation -> ledger evidence -> workflow COMPLETED.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { installSchema } from '../tests/helpers/database.mjs';

const url = process.env.R127_WORKFLOW_GROQ_DATABASE_URL;
if (!url) throw new Error('R127_WORKFLOW_GROQ_DATABASE_URL missing');

const envText = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const envValues = name => envText.split(/\r?\n/).filter(l => l.startsWith(`${name}=`))
  .map(l => l.slice(name.length + 1).trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
const groqModel = envValues('GROQ_MODEL')[0];
let workingKey = null;
for (const candidate of [...new Set(envValues('GROQ_API_KEY'))]) {
  const response = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { Authorization: `Bearer ${candidate}` }, signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (response?.status === 200) { workingKey = candidate; break; }
}
if (!workingKey) throw new Error('No working GROQ_API_KEY');

const owner = new pg.Pool({ connectionString: url, max: 4 });
const runtimeUrl = new URL(url);
runtimeUrl.username = 'aigas_app_login';
runtimeUrl.password = '';
const runtime = new pg.Pool({ connectionString: runtimeUrl.href, max: 6, options: '-c role=aigas_runtime' });

try {
  await installSchema(owner);
  await owner.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aigas_app_login') THEN
      CREATE ROLE aigas_app_login LOGIN NOSUPERUSER NOBYPASSRLS;
    END IF;
  END $$`);
  await owner.query('GRANT aigas_runtime TO aigas_app_login');

  const ownerId = randomUUID();
  const reviewerId = randomUUID();
  for (const [id, index] of [[ownerId, 0], [reviewerId, 1]]) {
    await owner.query(
      `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)`,
      [id, `Workflow Groq ${index}`, `workflow-groq-${index}@example.test`],
    );
  }
  const client = await runtime.connect();
  let tenantId;
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('aigas.user_id',$1,true)", [ownerId]);
    tenantId = (await client.query("SELECT public.aigas_start_trial_workspace($1,'trial-consent-v1',NULL) AS id", [ownerId])).rows[0].id;
    await client.query('COMMIT');
  } finally { client.release(); }
  await owner.query(`INSERT INTO public.aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'ADMIN')`, [tenantId, reviewerId]);

  const budgetDir = mkdtempSync(join(tmpdir(), 'r127-wf-budget-'));
  const budgetFile = join(budgetDir, 'ledger');
  writeFileSync(budgetFile, JSON.stringify({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 }));
  Object.assign(process.env, {
    DATABASE_URL: runtimeUrl.href,
    AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
    AIGAS_REQUIRE_RLS: 'true',
    AIGAS_ENVIRONMENT: 'local',
    NODE_ENV: 'test',
    AIGAS_SC_PROVIDER: 'groq',
    GROQ_MODEL: groqModel,
    GROQ_API_KEY: workingKey,
    AIGAS_SC_GROQ_PROCESSING: 'approved-synthetic',
    AIGAS_GROQ_DAILY_BUDGET_USD: '5',
    AIGAS_GROQ_MONTHLY_BUDGET_USD: '50',
    AIGAS_GROQ_BUDGET_FILE: budgetFile,
    AIGAS_GROQ_TIMEOUT_MS: '30000',
    AIGAS_GROQ_MAX_CONCURRENCY: '1',
    AIGAS_TRIAL_INFERENCE_LIMIT: '20',
    AIGAS_TRIAL_IP_HASH_SECRET: 'synthetic-workflow-ip-hash-secret-0123456789',
    AIGAS_SC_CONTEXT_KEY: 'synthetic-workflow-context-key-0123456789',
  });
  delete process.env.AIGAS_REMOTE_SYNTHETIC_REVOKED;
  delete process.env.AIGAS_SC_PROVIDER_OLLAMA;

  const service = await import('../src/server/trial/service.mjs');
  const { buildSyntheticRequest } = await import('../src/server/governance/synthetic-scenarios.mjs');
  const { resolveIntelligenceModel } = await import('../src/server/ai/unified-intelligence.mjs');
  const model = await resolveIntelligenceModel();
  if (!model) throw new Error('No approved intelligence model');

  const ownerIdentity = { userId: ownerId };
  const reviewerIdentity = { userId: reviewerId };
  const asset = (await service.addAsset(ownerIdentity, null, {
    name: 'أصل اصطناعي لمسار محكوم', purpose: 'اختبار workflow متكامل عبر المنتجات الخمسة ببيانات اصطناعية.',
  })).asset;
  const assessment = await service.addAssessment(ownerIdentity, null, {
    asset_id: asset.id, likelihood: 3, impact: 3,
    details: { description: 'حالة اصطناعية عالية الخطورة لاختبار الموافقة البشرية.' },
  });
  const assessmentId = assessment.assessment.id;
  const component = buildSyntheticRequest({
    product: 'secure-chat', operation: 'trial-completion', scenarioId: 'secure-chat-topics-v1',
    parameters: { topic: 'governance', detail: 'brief' },
  });
  const text = component.messages[1].content;
  const operationId = randomUUID();
  const conversationId = randomUUID();
  const session = 'synthetic-session-workflow-groq';
  const workflow = await service.createWorkflow(ownerIdentity, null, {
    kind: 'governed-chat', assessment_id: assessmentId, correlation_id: operationId, title: 'مسار محادثة محكوم',
  });
  const workflowId = workflow.workflow.id;

  const base = {
    text, mode: 'live', assessment_id: assessmentId, operation_id: operationId, conversation_id: conversationId,
    workflow_id: workflowId, synthetic: { scenario_id: 'secure-chat-topics-v1', parameters: { topic: 'governance', detail: 'brief' } },
  };
  const preflight = await service.completeTrialChat(ownerIdentity, null, { ...base, phase: 'review' }, new AbortController().signal, session, async () => {});
  if (!preflight.approval_id) throw new Error('Expected human approval requirement');
  const workflowAfterPreflight = await service.getWorkflow(ownerIdentity, null, workflowId);

  const humanAdvisory = await service.explainTrialApproval(ownerIdentity, null, preflight.approval_id, { workflow_id: workflowId }, new AbortController().signal, async () => {});
  void humanAdvisory;
  // Provider output/token-per-minute limits: space the second call inside the window.
  await new Promise(resolve => setTimeout(resolve, 35000));

  const decision = await service.decideApproval(reviewerIdentity, null, preflight.approval_id, {
    decision: 'APPROVE', reason: 'راجع المراجع الأدلة والمخاطر ووافق على التشغيل المحكوم.',
  });
  const workflowAfterApproval = await service.getWorkflow(ownerIdentity, null, workflowId);

  const startedAt = Date.now();
  const result = await service.completeTrialChat(ownerIdentity, null, { ...base, phase: 'send' }, new AbortController().signal, session, async () => {});
  const wallMs = Date.now() - startedAt;
  const finalWorkflow = await service.getWorkflow(ownerIdentity, null, workflowId);
  const chain = await service.verify(ownerIdentity, null);
  const ledger = await service.listLedger(ownerIdentity, null);
  const workflowEvents = ledger.entries.filter(entry => entry.payload?.workflow_id === workflowId || entry.event_type.startsWith('kernel.workflow.'));

  const receipt = {
    generatedAt: new Date().toISOString(),
    contract: 'aigas-r12.7-workflow-groq-verification-v1',
    tenantId,
    workflowId,
    correlationId: operationId,
    approvalId: preflight.approval_id,
    model: { requested: groqModel, served: result.model, provider: result.intelligence?.inference?.provider },
    prompt: { promptId: result.intelligence?.ai_output ? 'see-ledger' : null },
    decision: result.decision,
    mode: result.mode,
    workflowStates: {
      afterPreflight: workflowAfterPreflight.workflow.state,
      afterApproval: workflowAfterApproval.workflow.state,
      final: finalWorkflow.workflow.state,
      terminal: finalWorkflow.workflow.terminal,
      steps: finalWorkflow.workflow.steps.map(step => step.state),
    },
    approval: { status: decision.approval.status, decidedBy: decision.approval.decided_by, decision: decision.approval.decision },
    intelligence: {
      schemaVersion: result.intelligence?.schema_version,
      richOutputTitle: result.intelligence?.rich_output?.title,
      richBlockTypes: result.intelligence?.rich_output?.blocks?.map(block => block.type),
      verification: result.intelligence?.inference?.validation_status,
      inferenceId: result.intelligence?.inference?.inference_id,
      tokens: {
        input: result.intelligence?.inference?.input_tokens,
        output: result.intelligence?.inference?.output_tokens,
      },
      latencyMs: result.intelligence?.inference?.latency_ms,
    },
    evidence: {
      completionHash: result.evidence_hash,
      ledgerVerified: chain,
      ledgerEvents: ledger.entries.length,
      workflowEventTypes: workflowEvents.map(entry => entry.event_type),
      workflowStateSequence: workflowEvents.filter(entry => entry.event_type.startsWith('kernel.workflow.')).map(entry => entry.payload.state),
    },
    wallMs,
    outputDigest: result.intelligence?.inference?.inference_id ? result.evidence_hash : null,
    replyLength: typeof result.reply === 'string' ? result.reply.length : 0,
    budgetLedger: JSON.parse(readFileSync(budgetFile, 'utf8')),
  };
  writeFileSync(new URL('../Audit/R12.7/WORKFLOW-EVIDENCE/governed-chat-groq.json', import.meta.url), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify({
    workflowId,
    finalState: finalWorkflow.workflow.state,
    steps: finalWorkflow.workflow.steps.map(step => step.state),
    decision: result.decision,
    model: result.model,
    richBlocks: receipt.intelligence.richBlockTypes,
    ledger: receipt.evidence.ledgerVerified.state,
    workflowEventTypes: [...new Set(receipt.evidence.workflowEventTypes)],
  }, null, 2));
  if (finalWorkflow.workflow.state !== 'COMPLETED' || chain.state !== 'VERIFIED' || result.model !== groqModel) {
    process.exitCode = 1;
  }
} finally {
  await runtime.end();
  await owner.end();
}
