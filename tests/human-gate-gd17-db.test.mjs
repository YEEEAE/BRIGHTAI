// R12.8.2-G-D17 — Technical audit & traceability contracts on real PostgreSQL 18.
// Proves against the trial service: the approvals view carries the recorded
// envelope fields the Level-4 derivations read; identifiers, timestamps, policy
// versions, accountability and relationships come from real rows; the tenant
// chain result bounds verification claims; tampering fails closed; receipts are
// exact-key and actor/workspace scoped; the sanitized metadata pack carries no
// free text; no advisory model is called by any of these reads.
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';
import {
  auditAccountability, auditIdentifiers, auditInferenceMetadata, auditPolicyVersions,
  auditRelationships, auditTimestamps, auditVerificationItems, auditVerificationSummary,
  sanitizedAuditMetadata,
} from '../src/features/governance-lab/human-gate/presentation.ts';

const url = localDatabaseUrl('HUMAN_GATE_GD17_TEST_DATABASE_URL');

test('GD17: recorded audit fields, chain verification, receipts, tamper failure', { skip: !url }, async () => {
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

    const [ownerId, reviewerId, outsiderId] = [randomUUID(), randomUUID(), randomUUID()];
    for (const [userId, name] of [[ownerId, 'Owner'], [reviewerId, 'Reviewer'], [outsiderId, 'Outsider']]) {
      await owner.query(
        `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)`,
        [userId, name, `${name.toLowerCase()}@example.test`],
      );
    }
    for (const userId of [ownerId, outsiderId]) {
      const client = await runtime.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('aigas.user_id',$1,true)", [userId]);
        await client.query("SELECT public.aigas_start_trial_workspace($1,'trial-consent-v1',NULL)", [userId]);
        await client.query('COMMIT');
      } finally { client.release(); }
    }
    const tenantRows = await owner.query(
      `SELECT w.owner_user_id, w.tenant_id FROM public.aigas_trial_workspaces w WHERE w.owner_user_id = ANY($1::uuid[])`,
      [[ownerId, outsiderId]],
    );
    const tenantA = tenantRows.rows.find(row => row.owner_user_id === ownerId).tenant_id;
    await owner.query(
      `INSERT INTO public.aigas_memberships(tenant_id, user_id, role) VALUES($1,$2,'ADMIN')`,
      [tenantA, reviewerId],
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
    const ownerIdentity = { userId: ownerId };
    const reviewerIdentity = { userId: reviewerId };
    const outsiderIdentity = { userId: outsiderId };

    // --- Owner-created case: recorded envelope fields, firewall anchor, workflow ---
    const asset = (await service.addAsset(ownerIdentity, null, {
      name: 'أصل اصطناعي GD17', purpose: 'هدف اصطناعي لاختبار التدقيق التقني.',
    }, randomUUID())).asset;
    const assessment = (await service.addAssessment(ownerIdentity, null, {
      asset_id: asset.id, likelihood: 2, impact: 3,
      details: {
        description: 'تقييم اصطناعي مرتبط.', controls: 'ضوابط اصطناعية.',
        effectiveness: 'فعالية اصطناعية مقبولة.', treatment: 'معالجة اصطناعية.',
        residual: { likelihood: 1, impact: 2 },
      },
    }, randomUUID())).assessment;
    const approvalKey = randomUUID();
    const approval = (await service.addApproval(ownerIdentity, null, {
      title: 'طلب مراجعة اصطناعي GD17', description: 'وصف اصطناعي للتدقيق التقني.',
      asset_id: asset.id, assessment_id: assessment.id,
    }, approvalKey)).approval;

    // Real ledger rows recorded through the shared append path: a firewall
    // check correlated to the approval and a workflow link. These are the
    // exact fields the server maps into approval.firewall and event payloads.
    const checkId = randomUUID();
    const workflowId = randomUUID();
    const now = Date.now();
    await service.ledgerAppend(owner, {
      tenantId: tenantA, userId: ownerId, now, eventType: 'firewall.checked',
      payload: {
        correlation_id: approval.id, check_id: checkId, action: 'ESCALATE',
        rule_id: 'FW-RULE-1', rule_version: 2, reason: 'تصعيد اصطناعي',
      },
      event: {
        policyVersion: 'firewall:FW-RULE-1@2', correlationId: approval.id,
        idempotencyKey: `gd17.firewall:${approval.id}`,
      },
    });
    await service.ledgerAppend(owner, {
      tenantId: tenantA, userId: ownerId, now: now + 1, eventType: 'workflow.transitioned',
      payload: { correlation_id: approval.id, approval_id: approval.id, workflow_id: workflowId },
      event: {
        policyVersion: 'human-gate-v1', correlationId: approval.id, workflowId,
        idempotencyKey: `gd17.workflow:${approval.id}`,
      },
    });

    const listed = await service.listApprovals(reviewerIdentity, null);
    const row = JSON.parse(JSON.stringify(listed.approvals.find(item => item.id === approval.id)));
    assert.ok(row, 'reviewer sees the created approval');
    assert.ok(row.firewall?.check_id === checkId && row.firewall?.evidence_event);

    const ids = auditIdentifiers(row);
    const idValues = ids.map(item => item.value);
    for (const expected of [row.id, row.tenant_id, row.asset.id, row.assessment.id,
      row.firewall.check_id, row.firewall.evidence_event, ...row.events.map(entry => entry.id)]) {
      assert.ok(idValues.includes(expected), `missing recorded identifier ${expected}`);
    }
    const times = auditTimestamps(row);
    assert.equal(times.find(item => item.source === 'approval.created_at').iso, row.created_at);
    assert.equal(times.filter(item => item.source === 'approval.events[].created_at').length, row.events.length);
    const policies = auditPolicyVersions(row);
    assert.ok(policies.some(item => item.label === 'إصدار سياسة الأحداث المسجّل'
      && item.value === 'human-gate-v1' && item.sources.length > 0));
    assert.ok(policies.some(item => item.value === 'firewall:FW-RULE-1@2'));
    assert.ok(policies.some(item => item.label === 'منهجية تقييم المخاطر' && item.value === assessment.method_version));
    assert.ok(policies.some(item => item.label === 'قاعدة جدار الحماية وإصدارها'
      && item.value === 'FW-RULE-1 · النسخة 2'));

    const graph = auditRelationships(row);
    const firewallRef = `firewall:${checkId}`;
    const firewallNode = graph.nodes.find(node => node.ref === firewallRef);
    assert.ok(firewallNode, 'firewall node present');
    assert.equal(firewallNode.integrityState, 'VERIFIED');
    assert.ok(graph.edges.some(edge => edge.from === `event:${row.firewall.evidence_event}` && edge.to === firewallRef));
    assert.ok(graph.edges.some(edge => edge.from === `approval:${row.id}` && edge.to === firewallRef));
    const workflowNode = graph.nodes.find(node => node.kind === 'workflow');
    assert.ok(workflowNode, 'recorded workflow link appears as a node');
    assert.equal(workflowNode.detail, workflowId);
    assert.ok(graph.timeline.length === row.events.length);
    assert.ok(graph.timeline.every(entry => entry.integrityState === 'VERIFIED'));

    const items = auditVerificationItems(row);
    assert.equal(items.length, row.events.length);
    assert.ok(items.every(item => item.integrityState === 'VERIFIED' && item.coveragePosition != null));
    assert.ok(items.some(item => item.policyVersion === 'human-gate-v1' && item.productOrigin === 'human-gate'));
    const summary = auditVerificationSummary(row);
    assert.equal(summary.state, 'VERIFIED');
    assert.equal(summary.coveredEvents, items.length);
    assert.equal(summary.totalEvents, items.length);
    assert.equal(summary.failure, null);
    assert.match(summary.head, /^[0-9a-f]{64}$/);

    const accountability = auditAccountability(row);
    assert.equal(accountability.recorded, false);
    assert.equal(accountability.decision, null);
    assert.equal(accountability.decidedBy, null);
    assert.equal(accountability.decisionEvent, null);
    assert.equal(accountability.requestedBy, ownerId);
    assert.equal(accountability.canDecide, true);

    // The governed metadata pack is allowlisted and carries no free text.
    const metadata = sanitizedAuditMetadata(row);
    assert.equal(metadata.case.approval_id, row.id);
    assert.equal(metadata.events.length, row.events.length);
    assert.ok(metadata.events.every(entry => entry.envelope.policy_version));
    const serialized = JSON.stringify(metadata);
    assert.ok(!serialized.includes(row.title));
    assert.ok(!serialized.includes(row.description));
    assert.ok(!('title' in metadata.case) && !('description' in metadata.case));
    assert.ok(metadata.sanitization.redacted_field_count > 0);
    assert.deepEqual(auditInferenceMetadata(row), [], 'no advisory event means no inference metadata');

    assert.deepEqual(await service.readCommandReceipt(ownerIdentity, null, approvalKey), {
      state: 'COMMITTED', operation: 'trial.approval.create', resource_id: approval.id,
    });
    assert.deepEqual(await service.readCommandReceipt(reviewerIdentity, null, approvalKey), { state: 'UNCONFIRMED' });
    assert.deepEqual(await service.readCommandReceipt(outsiderIdentity, null, approvalKey), { state: 'UNCONFIRMED' });
    const outsiderList = await service.listApprovals(outsiderIdentity, null);
    assert.ok(!outsiderList.approvals.some(item => item.id === approval.id));
    await assert.rejects(service.readCommandReceipt(ownerIdentity, null, 'not-a-uuid'), { status: 400 });

    // Information request: recorded relationship + reviewer-scoped receipt.
    const infoKey = randomUUID();
    const info = await service.requestApprovalInformation(reviewerIdentity, null, approval.id, {
      questions: ['ما نطاق الأصل الاصطناعي؟'], rationale: 'لاستكمال سياق المراجعة',
    }, infoKey);
    assert.deepEqual(await service.readCommandReceipt(reviewerIdentity, null, infoKey), {
      state: 'COMMITTED', operation: 'trial.information-request.create',
      resource_id: info.information_request.id,
    });
    assert.deepEqual(await service.readCommandReceipt(ownerIdentity, null, infoKey), { state: 'UNCONFIRMED' });
    const withInfo = JSON.parse(JSON.stringify((await service.listApprovals(reviewerIdentity, null))
      .approvals.find(item => item.id === approval.id)));
    const infoGraph = auditRelationships(withInfo);
    assert.ok(infoGraph.edges.some(edge => edge.to === `info:${info.information_request.id}`));
    assert.equal(infoGraph.nodes.find(node => node.ref === `info:${info.information_request.id}`).integrityState, 'UNAVAILABLE');

    // Failed write: transaction rolls back and the receipt is not COMMITTED.
    const rollbackApproval = (await service.addApproval(ownerIdentity, null, {
      title: 'طلب ثانٍ اصطناعي GD17', asset_id: asset.id, assessment_id: assessment.id,
    }, randomUUID())).approval;
    const rollbackKey = randomUUID();
    await owner.query(`CREATE FUNCTION public.gd17_fixture_fail_information_event()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'GD17_FIXTURE_ROLLBACK';
      END $$;
      CREATE TRIGGER gd17_fixture_fail_information_event
      BEFORE INSERT ON public.aigas_trial_ledger FOR EACH ROW
      WHEN (NEW.event_type = 'human_gate.information_requested')
      EXECUTE FUNCTION public.gd17_fixture_fail_information_event()`);
    try {
      await assert.rejects(service.requestApprovalInformation(
        reviewerIdentity, tenantA, rollbackApproval.id,
        { questions: ['سؤال مع اختبار التراجع؟'], rationale: 'مبرر اصطناعي' }, rollbackKey,
      ));
    } finally {
      await owner.query('DROP TRIGGER gd17_fixture_fail_information_event ON public.aigas_trial_ledger');
      await owner.query('DROP FUNCTION public.gd17_fixture_fail_information_event()');
    }
    assert.deepEqual(await service.readCommandReceipt(reviewerIdentity, tenantA, rollbackKey), { state: 'UNCONFIRMED' });
    const rolledBack = (await service.listApprovals(reviewerIdentity, tenantA))
      .approvals.find(item => item.id === rollbackApproval.id);
    assert.ok(!rolledBack.events.some(entry => entry.event_type === 'human_gate.information_requested'));

    // Tampering with a stored hash fails closed at the exact break point.
    const victim = row.events.find(item => item.event_type === 'approval.requested');
    assert.ok(victim);
    await owner.query('ALTER TABLE public.aigas_trial_ledger DISABLE TRIGGER USER');
    try {
      await owner.query(
        `UPDATE public.aigas_trial_ledger SET hash=$2 WHERE tenant_id=$1 AND id=$3`,
        [tenantA, 'f'.repeat(64), victim.id],
      );
    } finally {
      await owner.query('ALTER TABLE public.aigas_trial_ledger ENABLE TRIGGER USER');
    }
    const tampered = JSON.parse(JSON.stringify((await service.listApprovals(reviewerIdentity, null))
      .approvals.find(item => item.id === approval.id)));
    assert.equal(tampered.ledger_integrity.state, 'BLOCKED');
    const tamperedSummary = auditVerificationSummary(tampered);
    assert.equal(tamperedSummary.state, 'VERIFICATION_FAILED');
    assert.equal(tamperedSummary.ledgerState, 'BLOCKED');
    assert.ok(Number.isSafeInteger(tamperedSummary.failure.index));
    assert.equal(tamperedSummary.failure.eventRef, `event:${victim.id}`);
    const tamperedItems = auditVerificationItems(tampered);
    const victimItem = tamperedItems.find(item => item.eventId === victim.id);
    assert.equal(victimItem.integrityState, 'VERIFICATION_FAILED');
    assert.ok(tamperedItems.filter(item => item.sequenceNo < victim.sequence_no)
      .every(item => item.integrityState === 'VERIFIED'));
    assert.ok(tamperedItems.filter(item => item.sequenceNo > victim.sequence_no)
      .every(item => item.integrityState === 'NOT_VERIFIED'));
    // A metadata pack on a failed chain still reports the honest state.
    assert.equal(sanitizedAuditMetadata(tampered).integrity.state, 'VERIFICATION_FAILED');
  } finally {
    await runtime.end().catch(() => undefined);
    await owner.end().catch(() => undefined);
  }
});
