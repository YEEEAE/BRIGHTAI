import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ledgerEventLink,
  payloadResourceLinks,
} from '../src/features/governance-lab/shared/contextual-navigation.ts';

const assessment = '11111111-1111-4111-8111-111111111111';
const approval = '22222222-2222-4222-8222-222222222222';
const firewall = '33333333-3333-4333-8333-333333333333';

test('Ledger links an approval event to its recorded assessment and review', () => {
  const links = payloadResourceLinks({ assessment_id: assessment, approval_id: approval }, 'approval.requested');
  assert.deepEqual(links.map(({ href }) => href), [
    `/app/lab/risk-engine/?assessment=${assessment}`,
    `/app/lab/human-gate/?approval=${approval}`,
  ]);
});

test('Ledger links assessment evidence to Firewall only through the recorded check ID', () => {
  const payload = { assessment_id: assessment, firewall_check_id: firewall };
  assert.ok(payloadResourceLinks(payload, 'assessment.created').some(({ href }) =>
    href === `/app/lab/firewall/?check=${firewall}`));
  assert.deepEqual(payloadResourceLinks(payload, 'unrelated.event'), []);
  assert.equal(ledgerEventLink('https://example.com/event'), null);
});
