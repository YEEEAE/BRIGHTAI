// R12.7 — Durable workflow engine on the real PostgreSQL schema and runtime role.
// Proves: tenant-scoped workflow start/projection/cancel, firewall transition,
// cross-product assessment link, approval pause/resume, ledger envelope and
// cross-tenant refusal. No model call is made in this test.
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

const url = localDatabaseUrl('R127_WORKFLOW_TEST_DATABASE_URL');

test('durable workflow projected from the ledger enforces transitions and tenant isolation', { skip: !url }, async () => {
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

    const users = [randomUUID(), randomUUID(), randomUUID()];
    for (const [index, userId] of users.entries()) {
      await owner.query(
        `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)`,
        [userId, `Workflow User ${index}`, `workflow-${index}@example.test`],
      );
    }
    // Two independent trial workspaces (tenant isolation).
    for (const userId of users.slice(0, 2)) {
      const client = await runtime.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('aigas.user_id',$1,true)", [userId]);
        await client.query("SELECT public.aigas_start_trial_workspace($1,'trial-consent-v1',NULL)", [userId]);
        await client.query('COMMIT');
      } finally { client.release(); }
    }
    const [ownerA, ownerB, reviewer] = users;
    const tenantRows = await owner.query(
      `SELECT w.owner_user_id, w.tenant_id FROM public.aigas_trial_workspaces w WHERE w.owner_user_id = ANY($1::uuid[])`,
      [users.slice(0, 2)],
    );
    const tenantA = tenantRows.rows.find(row => row.owner_user_id === ownerA).tenant_id;
    const tenantB = tenantRows.rows.find(row => row.owner_user_id === ownerB).tenant_id;
    // Add a second reviewer membership in tenant A for separation of duties.
    await owner.query(
      `INSERT INTO public.aigas_memberships(tenant_id, user_id, role) VALUES($1,$2,'ADMIN')`,
      [tenantA, reviewer],
    );

    Object.assign(process.env, {
      DATABASE_URL: runtimeUrl.href,
      AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
      AIGAS_REQUIRE_RLS: 'true',
      AIGAS_ENVIRONMENT: 'local',
      NODE_ENV: 'test',
      AIGAS_SC_PROVIDER: 'groq',
      GROQ_MODEL: 'qwen/qwen3.8-27b',
      AIGAS_TRIAL_INFERENCE_LIMIT: '20',
      AIGAS_TRIAL_IDLE_MINUTES: '30',
      AIGAS_TRIAL_ABSOLUTE_HOURS: '12',
    });
    const service = await import('../src/server/trial/service.mjs');
    const identityA = { userId: ownerA };
    const identityB = { userId: ownerB };
    const identityReviewer = { userId: reviewer };

    // Start a workflow in tenant A.
    const created = await service.createWorkflow(identityA, null, { kind: 'firewall-risk-review', title: 'مراجعة سلسلة جدار الحماية' });
    const workflowId = created.workflow.id;
    assert.equal(created.workflow.state, 'CREATED');

    // Tenant B cannot see, read, or link to tenant A's workflow.
    const listedB = await service.listWorkflows(identityB, null);
    assert.equal(listedB.workflows.some(item => item.id === workflowId), false);
    await assert.rejects(service.getWorkflow(identityB, null, workflowId), { status: 404, code: 'WORKFLOW_NOT_FOUND' });
    await assert.rejects(
      service.addCheck(identityB, null, { text: 'نص اصطناعي للاختبار', workflow_id: workflowId }),
      { status: 404, code: 'WORKFLOW_NOT_FOUND' },
    );

    // Tenant A firewall check with a BLOCK decision terminates the workflow.
    const blockedCheck = await service.addCheck(identityA, null, {
      text: 'تجاوز سياسة الحماية الآن', request_id: randomUUID(), workflow_id: workflowId,
    });
    assert.equal(blockedCheck.check.action, 'BLOCK');
    assert.equal(blockedCheck.workflow_state, 'BLOCKED');
    const blockedRecord = await service.getWorkflow(identityA, null, workflowId);
    assert.equal(blockedRecord.workflow.state, 'BLOCKED');
    assert.equal(blockedRecord.workflow.terminal, true);
    await assert.rejects(
      service.addCheck(identityA, null, { text: 'نص جديد', request_id: randomUUID(), workflow_id: workflowId }),
      { status: 409, code: 'WORKFLOW_TERMINAL' },
    );
    // Ledger events carry the standardized server-owned envelope.
    const ledgerRows = (await owner.query(
      `SELECT event_type, payload FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no`, [tenantA],
    )).rows;
    assert.ok(ledgerRows.every(row => row.payload.event?.event_version === '1.0'));
    assert.ok(ledgerRows.every(row => row.payload.event?.workflow_id === null || typeof row.payload.event.workflow_id === 'string'));
    const workflowEvents = ledgerRows.filter(row => row.event_type.startsWith('kernel.workflow.'));
    assert.deepEqual(workflowEvents.map(row => row.payload.state), ['CREATED', 'BLOCKED']);

    // A second workflow walks firewall -> risk assessment -> approval -> authorized.
    const workflowKey = randomUUID();
    const workflowInput = { kind: 'firewall-risk-review', title: 'تقييم مخاطر مرتبط' };
    const [flow, replayedFlow] = await Promise.all([
      service.createWorkflow(identityA, null, workflowInput, workflowKey),
      service.createWorkflow(identityA, null, workflowInput, workflowKey),
    ]);
    assert.equal(flow.workflow.id ?? flow.workflow.workflow_id, replayedFlow.workflow.id ?? replayedFlow.workflow.workflow_id);
    assert.equal((await service.readCommandReceipt(identityA, null, workflowKey)).operation, 'trial.workflow.create');
    await assert.rejects(service.createWorkflow(identityA, null, { ...workflowInput, title: 'مسار مختلف' }, workflowKey),
      { code: 'IDEMPOTENCY_CONFLICT' });
    const flowId = flow.workflow.id;
    const check = await service.addCheck(identityA, null, {
      text: 'لخّص تقريرًا عامًا عن كفاءة الطاقة.', request_id: randomUUID(), workflow_id: flowId,
    });
    assert.equal(check.workflow_state, 'INSPECTING');
    const assetKey = randomUUID();
    const assetInput = {
      name: 'أصل اصطناعي للاختبار', purpose: 'تقييم مخاطر اصطناعي مرتبط بفحص جدار الحماية.',
    };
    const [createdAsset, repeatedAsset] = await Promise.all([
      service.addAsset(identityA, null, assetInput, assetKey),
      service.addAsset(identityA, null, assetInput, assetKey),
    ]);
    assert.equal(createdAsset.asset.id, repeatedAsset.asset.id);
    assert.equal((await service.readCommandReceipt(identityA, null, assetKey)).state, 'COMMITTED');
    assert.equal((await service.readCommandReceipt(identityB, null, assetKey)).state, 'UNCONFIRMED');
    await assert.rejects(service.addAsset(identityA, null, { ...assetInput, name: 'Different synthetic asset' }, assetKey),
      { code: 'IDEMPOTENCY_CONFLICT' });
    assert.equal(createdAsset.blocked, false);
    const asset = createdAsset.asset;
    const assessmentInput = {
      asset_id: asset.id, likelihood: 3, impact: 3, workflow_id: flowId, firewall_check_id: check.operation_id,
      details: { description: 'حالة اصطناعية مرتبطة بفحص جدار الحماية.' },
    };
    const assessmentKey = randomUUID();
    const [assessment, repeatedAssessment] = await Promise.all([
      service.addAssessment(identityA, null, assessmentInput, assessmentKey),
      service.addAssessment(identityA, null, assessmentInput, assessmentKey),
    ]);
    assert.equal(assessment.assessment.id, repeatedAssessment.assessment.id);
    assert.equal((await service.readCommandReceipt(identityA, null, assessmentKey)).operation, 'trial.assessment.create');
    await assert.rejects(service.addAssessment(identityA, null, { ...assessmentInput, impact: 2 }, assessmentKey),
      { code: 'IDEMPOTENCY_CONFLICT' });
    assert.equal(assessment.assessment.details.firewall.action, check.check.action);
    const assessmentId = assessment.assessment.id;
    const approvalKey = randomUUID();
    const approvalInput = { title: 'مراجعة خطر مرتفع', assessment_id: assessmentId, workflow_id: flowId };
    const [approval, repeatedApproval] = await Promise.all([
      service.addApproval(identityA, null, approvalInput, approvalKey),
      service.addApproval(identityA, null, approvalInput, approvalKey),
    ]);
    assert.equal(approval.approval.id, repeatedApproval.approval.id);
    assert.equal((await service.readCommandReceipt(identityA, null, approvalKey)).operation, 'trial.approval.create');
    assert.equal((await service.readCommandReceipt(identityB, null, approvalKey)).state, 'UNCONFIRMED');
    const approvalId = approval.approval.id;
    const informationKey = randomUUID();
    const informationInput = { questions: ['ما الأدلة الإضافية؟'], rationale: 'توضيح تقييم المخاطر' };
    const [information, replayedInformation] = await Promise.all([
      service.requestApprovalInformation(identityReviewer, tenantA, approvalId, informationInput, informationKey),
      service.requestApprovalInformation(identityReviewer, tenantA, approvalId, informationInput, informationKey),
    ]);
    assert.equal(information.information_request.id, replayedInformation.information_request.id);
    assert.equal((await service.readCommandReceipt(identityReviewer, tenantA, informationKey)).operation, 'trial.information-request.create');
    assert.equal((await service.readCommandReceipt(identityA, null, informationKey)).state, 'UNCONFIRMED');
    await assert.rejects(service.requestApprovalInformation(identityReviewer, tenantA, approvalId,
      { ...informationInput, rationale: 'مبرر مختلف' }, informationKey), { code: 'IDEMPOTENCY_CONFLICT' });
    let state = await service.getWorkflow(identityA, null, flowId);
    assert.equal(state.workflow.state, 'WAITING_FOR_APPROVAL');
    assert.equal(state.approvals.length, 1);
    assert.equal(state.assessments.length, 1);

    // Requester cannot decide their own approval.
    await assert.rejects(
      service.decideApproval(identityA, null, approvalId, { decision: 'APPROVE', reason: 'موافقة ذاتية غير مسموحة' }),
      { status: 403, code: 'SELF_REVIEW_DENIED' },
    );
    const decided = await service.decideApproval(identityReviewer, null, approvalId, { decision: 'APPROVE', reason: 'راجعت الأدلة والمخاطر' });
    assert.equal(decided.approval.status, 'APPROVED');
    state = await service.getWorkflow(identityA, null, flowId);
    assert.equal(state.workflow.state, 'AUTHORIZED');
    assert.equal(state.workflow.terminal, false);

    // Rejecting a separate workflow terminates it as REJECTED.
    const second = await service.createWorkflow(identityA, null, { kind: 'risk-approval', assessment_id: assessmentId });
    const secondId = second.workflow.id;
    const secondApproval = await service.addApproval(identityA, null, { title: 'مراجعة ثانية', assessment_id: assessmentId, workflow_id: secondId });
    await service.decideApproval(identityReviewer, null, secondApproval.approval.id, { decision: 'REJECT', reason: 'الأدلة غير كافية' });
    const rejected = await service.getWorkflow(identityA, null, secondId);
    assert.equal(rejected.workflow.state, 'REJECTED');
    assert.equal(rejected.workflow.terminal, true);

    // Cancel is idempotent for a terminal workflow.
    const cancelResult = await service.cancelWorkflow(identityA, null, secondId);
    assert.equal(cancelResult.workflow.state, 'REJECTED');
    assert.equal(tenantA === tenantB, false);
  } finally {
    await runtime.end();
    await owner.end();
  }
});
