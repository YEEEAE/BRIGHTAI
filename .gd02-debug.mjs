import { bootDesignHarness, seedDesignWorkspace } from './tests/helpers/design-harness.mjs';
process.env.PRODUCT_DESIGN_EXCELLENCE_TEST_DATABASE_URL = 'postgresql://bootstrap_admin@127.0.0.1:5455/fx_product_design_excellence_test_database_url';
const ctx = await bootDesignHarness();
try {
  await seedDesignWorkspace(ctx);
  const wf = await ctx.ok('/app/api/trial/workspace/workflows');
  const workflowId = wf.workflows[0].id;
  const res = await ctx.api('/app/api/trial/workspace/capabilities', { method: 'POST', body: { capability_id: 'E-KR-01', workflow_id: workflowId } });
  console.log('STATUS', res.status, JSON.stringify(res.body).slice(0, 800));
  console.log('STDERR', ctx.serverStderr().slice(-3000));
} catch (e) {
  console.error('ERR', e, '\nSTDERR', ctx.serverStderr().slice(-3000));
} finally {
  await ctx.close();
}
