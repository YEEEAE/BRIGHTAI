// R12.8.2-G-D16 — Evidence investigation contracts on real PostgreSQL 18.
// Proves against the trial service: the approvals view exposes the full
// information-request lifecycle and the tenant chain integrity result,
// information exchange stays governed/idempotent/tenant-isolated, and a
// tampered ledger row flips presentation integrity instead of hiding.
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';
import { evidenceInventory } from '../src/features/governance-lab/human-gate/presentation.ts';

const url = localDatabaseUrl('HUMAN_GATE_GD16_TEST_DATABASE_URL');

test('GD16: lifecycle history, chain integrity, governed exchange, tenant isolation', { skip: !url }, async () => {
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

    const asset = (await service.addAsset(ownerIdentity, null, {
      name: 'أصل اصطناعي GD16', purpose: 'هدف اصطناعي لاختبار تحقيق الأدلة.',
    }, randomUUID())).asset;
    assert.ok(asset?.id);
    const assessment = (await service.addAssessment(ownerIdentity, null, {
      asset_id: asset.id, likelihood: 2, impact: 3,
      details: {
        description: 'تقييم اصطناعي مرتبط.', controls: 'ضوابط اصطناعية.',
        effectiveness: 'فعالية اصطناعية مقبولة.', treatment: 'معالجة اصطناعية.',
        residual: { likelihood: 1, impact: 2 },
      },
    }, randomUUID())).assessment;
    assert.ok(assessment?.id);
    const approval = (await service.addApproval(ownerIdentity, null, {
      title: 'طلب مراجعة اصطناعي GD16', description: 'وصف اصطناعي.',
      asset_id: asset.id, assessment_id: assessment.id,
    }, randomUUID())).approval;
    assert.ok(approval?.id);

    // Baseline view: intact chain, empty lifecycle, recorded previous hashes.
    const listed = await service.listApprovals(reviewerIdentity, null);
    const row = listed.approvals.find(item => item.id === approval.id);
    assert.ok(row, 'reviewer sees the approval');
    assert.equal(row.information_request, null);
    assert.deepEqual(row.information_requests, []);
    assert.equal(row.ledger_integrity.state, 'VERIFIED');
    assert.ok(row.events.length >= 1);
    assert.ok(row.events.some(item => item.event_type === 'approval.requested'));
    const laterEvents = row.events.filter(item => item.sequence_no > 1);
    assert.ok(laterEvents.every(item => /^[0-9a-f]{64}$/.test(item.previous_hash ?? '')));

    // The requester cannot open an information request on their own approval.
    await assert.rejects(
      service.requestApprovalInformation(ownerIdentity, null, approval.id, {
        questions: ['سؤال اصطناعي؟'], rationale: 'مبرر اصطناعي',
      }),
      { status: 403, code: 'SELF_REVIEW' },
    );

    // An outsider tenant cannot see or address this approval at all.
    const outsiderList = await service.listApprovals(outsiderIdentity, null);
    assert.ok(!outsiderList.approvals.some(item => item.id === approval.id));
    await assert.rejects(
      service.requestApprovalInformation(outsiderIdentity, null, approval.id, {
        questions: ['سؤال اصطناعي؟'], rationale: 'مبرر اصطناعي',
      }),
      { status: 404 },
    );

    // Governed creation: idempotent replay, then a conflicting second OPEN.
    const createKey = randomUUID();
    const created = await service.requestApprovalInformation(reviewerIdentity, null, approval.id, {
      questions: ['ما نطاق الأصل الاصطناعي؟'], rationale: 'لاستكمال سياق المراجعة',
    }, createKey);
    assert.equal(created.information_request.state, 'OPEN');
    const replayed = await service.requestApprovalInformation(reviewerIdentity, null, approval.id, {
      questions: ['ما نطاق الأصل الاصطناعي؟'], rationale: 'لاستكمال سياق المراجعة',
    }, createKey);
    assert.equal(replayed.information_request.id, created.information_request.id);
    assert.equal(replayed.replayed, true);
    assert.deepEqual(await service.readCommandReceipt(reviewerIdentity, tenantA, createKey), {
      state: 'COMMITTED', operation: 'trial.information-request.create',
      resource_id: created.information_request.id,
    });
    assert.deepEqual(await service.readCommandReceipt(outsiderIdentity, null, createKey), { state: 'UNCONFIRMED' });
    const counts = (await owner.query(
      `SELECT
        (SELECT count(*)::int FROM aigas_trial_approval_info_requests WHERE tenant_id=$1 AND approval_id=$2) AS requests,
        (SELECT count(*)::int FROM aigas_trial_ledger WHERE tenant_id=$1
          AND event_type='human_gate.information_requested' AND payload->>'approval_id'=$2::text) AS events`,
      [tenantA, approval.id],
    )).rows[0];
    assert.deepEqual(counts, { requests: 1, events: 1 });
    await assert.rejects(
      service.requestApprovalInformation(reviewerIdentity, null, approval.id, {
        questions: ['سؤال مختلف؟'], rationale: 'مبرر مختلف',
      }, createKey),
      { code: 'IDEMPOTENCY_CONFLICT' },
    );
    await assert.rejects(
      service.requestApprovalInformation(reviewerIdentity, null, approval.id, {
        questions: ['سؤال ثانٍ؟'], rationale: 'مبرر ثانٍ',
      }),
      { status: 409, code: 'INFORMATION_REQUEST_EXISTS' },
    );

    // Concurrent creation: exactly one wins the partial unique index.
    const secondApproval = (await service.addApproval(ownerIdentity, null, {
      title: 'طلب ثانٍ اصطناعي GD16', asset_id: asset.id, assessment_id: assessment.id,
    }, randomUUID())).approval;
    const rollbackKey = randomUUID();
    const rollbackBody = { questions: ['سؤال مع اختبار التراجع؟'], rationale: 'مبرر اصطناعي' };
    await owner.query(`CREATE FUNCTION public.gd16_fixture_fail_information_event()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'GD16_FIXTURE_ROLLBACK';
      END $$;
      CREATE TRIGGER gd16_fixture_fail_information_event
      BEFORE INSERT ON public.aigas_trial_ledger FOR EACH ROW
      WHEN (NEW.event_type = 'human_gate.information_requested')
      EXECUTE FUNCTION public.gd16_fixture_fail_information_event()`);
    try {
      await assert.rejects(service.requestApprovalInformation(
        reviewerIdentity, tenantA, secondApproval.id, rollbackBody, rollbackKey,
      ));
    } finally {
      await owner.query('DROP TRIGGER gd16_fixture_fail_information_event ON public.aigas_trial_ledger');
      await owner.query('DROP FUNCTION public.gd16_fixture_fail_information_event()');
    }
    const rolledBack = (await service.listApprovals(reviewerIdentity, tenantA))
      .approvals.find(item => item.id === secondApproval.id);
    assert.deepEqual(rolledBack.information_requests, []);
    assert.ok(!rolledBack.events.some(entry => entry.event_type === 'human_gate.information_requested'));
    assert.deepEqual(await service.readCommandReceipt(reviewerIdentity, tenantA, rollbackKey), { state: 'UNCONFIRMED' });

    const attempts = await Promise.allSettled([
      service.requestApprovalInformation(reviewerIdentity, null, secondApproval.id, {
        questions: ['سؤال متزامن أ؟'], rationale: 'مبرر متزامن',
      }),
      service.requestApprovalInformation(reviewerIdentity, null, secondApproval.id, {
        questions: ['سؤال متزامن ب؟'], rationale: 'مبرر متزامن',
      }),
    ]);
    assert.equal(attempts.filter(item => item.status === 'fulfilled').length, 1);
    assert.equal(attempts.filter(item => item.status === 'rejected').length, 1);
    const secondRequest = attempts.find(item => item.status === 'fulfilled').value.information_request;
    await owner.query(
      `UPDATE aigas_trial_approval_info_requests SET due_at = now() - interval '1 minute'
        WHERE tenant_id=$1 AND id=$2`, [tenantA, secondRequest.id],
    );
    const expired = (await service.listApprovals(reviewerIdentity, tenantA))
      .approvals.find(item => item.id === secondApproval.id).information_request;
    assert.equal(expired.state, 'OPEN');
    assert.equal(expired.effective_state, 'EXPIRED');
    await assert.rejects(
      service.respondApprovalInformation(ownerIdentity, tenantA, secondApproval.id, secondRequest.id, {
        response: 'رد اصطناعي بعد انتهاء المهلة.',
      }),
      { status: 409, code: 'INFORMATION_REQUEST_EXPIRED' },
    );

    // Human response: lifecycle history now carries RESPONDED with the text,
    // while the legacy single field returns to null (no OPEN row remains).
    const responded = await service.respondApprovalInformation(ownerIdentity, null, approval.id, created.information_request.id, {
      response: 'النطاق محدد في وصف الأصل الاصطناعي.',
    });
    assert.equal(responded.information_request.state, 'RESPONDED');
    const afterResponse = (await service.listApprovals(reviewerIdentity, null))
      .approvals.find(item => item.id === approval.id);
    assert.equal(afterResponse.information_request, null);
    assert.equal(afterResponse.information_requests.length, 1);
    assert.equal(afterResponse.information_requests[0].effective_state, 'RESPONDED');
    assert.equal(afterResponse.information_requests[0].response, 'النطاق محدد في وصف الأصل الاصطناعي.');
    const inventory = evidenceInventory(afterResponse);
    const responseItem = inventory.find(item => item.kind === 'information-response');
    assert.ok(responseItem, 'responded request appears as information-response evidence');
    assert.equal(responseItem.integrityState, 'UNAVAILABLE');
    assert.ok(inventory.filter(item => item.kind === 'event').every(item => item.integrityState === 'VERIFIED'));

    // A decided approval no longer accepts information requests.
    const decided = await service.decideApproval(reviewerIdentity, null, approval.id, {
      decision: 'APPROVE', reason: 'مراجعة اصطناعية مكتملة',
    });
    assert.ok(decided);
    await assert.rejects(
      service.requestApprovalInformation(reviewerIdentity, null, approval.id, {
        questions: ['سؤال بعد القرار؟'], rationale: 'مبرر لاحق',
      }),
      { status: 409, code: 'REQUEST_CLOSED' },
    );

    // Tampering with a stored hash breaks chain verification honestly. The
    // append-only trigger must be suspended by the table owner for this
    // deliberate corruption; the service reads it back as BLOCKED.
    const victim = afterResponse.events.find(item => item.event_type === 'approval.requested');
    await owner.query('ALTER TABLE public.aigas_trial_ledger DISABLE TRIGGER USER');
    try {
      await owner.query(
        `UPDATE public.aigas_trial_ledger SET hash=$2 WHERE tenant_id=$1 AND id=$3`,
        [tenantA, 'f'.repeat(64), victim.id],
      );
    } finally {
      await owner.query('ALTER TABLE public.aigas_trial_ledger ENABLE TRIGGER USER');
    }
    const tampered = (await service.listApprovals(reviewerIdentity, null))
      .approvals.find(item => item.id === approval.id);
    assert.equal(tampered.ledger_integrity.state, 'BLOCKED');
    const tamperedInventory = evidenceInventory(tampered);
    const victimItem = tamperedInventory.find(item => item.ref === `event:${victim.id}`);
    assert.equal(victimItem.integrityState, 'VERIFICATION_FAILED');
    assert.ok(tamperedInventory
      .filter(item => item.kind === 'event' && item.sequenceNo > victim.sequence_no)
      .every(item => item.integrityState === 'NOT_VERIFIED'));
    assert.ok(tamperedInventory
      .filter(item => item.kind === 'event' && item.sequenceNo < victim.sequence_no)
      .every(item => item.integrityState === 'VERIFIED'));
  } finally {
    await runtime.end().catch(() => undefined);
    await owner.end().catch(() => undefined);
  }
});
