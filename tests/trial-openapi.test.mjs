import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';

const contract = JSON.parse(await readFile(new URL('../docs/openapi/trial-workspace.json', import.meta.url), 'utf8'));

test('the trial contract is OpenAPI 3.1 and covers every Phase B resource', () => {
  assert.equal(contract.openapi, '3.1.0');
  assert.equal(contract.components.securitySchemes.bearerAuth.scheme, 'bearer');
  const paths = Object.keys(contract.paths);
  for (const expected of [
    '/app/api/trial/workspace/summary',
    '/app/api/trial/workspace/provisioning',
    '/app/api/trial/workspace/consent',
    '/app/api/trial/workspace/assets',
    '/app/api/trial/workspace/assessments',
    '/app/api/trial/workspace/firewall-checks',
    '/app/api/trial/workspace/firewall-advisory',
    '/app/api/trial/workspace/risk-advisory',
    '/app/api/trial/workspace/approvals',
    '/app/api/trial/workspace/approvals/{approvalId}/decision',
    '/app/api/trial/workspace/approvals/{approvalId}/advisory',
    '/app/api/trial/workspace/ledger',
    '/app/api/trial/workspace/ledger/verify',
    '/app/api/trial/workspace/ledger/advisory',
    '/app/api/trial/workspace/ledger/search',
    '/app/api/trial/workspace/report',
    '/app/api/trial/workspace/secure-chat',
    '/app/api/trial/workspace/workflows',
    '/app/api/trial/workspace/workflows/{workflowId}',
    '/app/api/trial/workspace/workflows/{workflowId}/cancel',
    '/app/api/trial/workspace/workflows/{workflowId}/summary',
    '/app/api/trial/workspace/sessions/revoke-all',
    '/auth/trial/api/request',
    '/auth/trial/api/verify',
  ]) assert.ok(paths.includes(expected), `missing ${expected}`);
  assert.deepEqual(contract.paths['/app/api/trial/workspace/approvals/{approvalId}/decision'].post.responses['403'] !== undefined, true);
});

test('every referenced schema, parameter and response exists', async () => {
  const components = contract.components;
  for (const schema of Object.values(components.schemas)) assert.equal(typeof schema, 'object');
  for (const parameter of Object.values(components.parameters)) assert.equal(typeof parameter, 'object');
  for (const response of Object.values(components.responses)) assert.equal(typeof response, 'object');
  const refs = JSON.stringify(contract).match(/#\/components\/[a-zA-Z]+\/[a-zA-Z0-9_]+/g) ?? [];
  for (const ref of refs) {
    const [, , group, name] = ref.split('/');
    assert.ok(components[group]?.[name], `missing ${ref}`);
  }
});

test('new trial copy makes no external assurance claim', async () => {
  const roots = [
    'src/engines/governance',
    'src/server/trial',
    'src/pages/auth/trial',
    'src/pages/app/trial',
    'src/features/trial/onboarding/controller.ts',
    'src/pages/data-handling.astro',
    'docs/openapi/trial-workspace.json',
  ];
  const files = [];
  for (const root of roots) {
    if (root.endsWith('.ts') || root.endsWith('.astro') || root.endsWith('.json')) {
      files.push(new URL(`../${root}`, import.meta.url));
      continue;
    }
    const path = new URL(`../${root}${root.endsWith('/') ? '' : '/'}`, import.meta.url);
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (entry.isFile()) files.push(new URL(entry.name, path));
    }
  }
  const forbidden = /compliant|certified|معتمد|متوافق|مضمون/i;
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, forbidden, `${file.pathname} contains an assurance term`);
  }
});
