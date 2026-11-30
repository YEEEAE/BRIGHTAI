import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { evaluate } from '../src/server/firewall/core.mjs';
import { evaluateDemo } from '../src/shared/firewall-demo.mjs';
import { policyVersion, scanEncoded } from '../src/shared/firewall-policy.mjs';
import { corpusVersion, scoreCorpus } from '../src/server/firewall/metrics.mjs';
import { cases } from './fixtures/firewall-corpus-v1.mjs';

const rules = [{ id: randomUUID(), name: 'Fixture allow', match_type: 'CONTAINS', pattern: 'trusted marker',
  action: 'ALLOW', priority: 1, version: 1, enabled: true }];
const actions = ['ALLOW', 'WARN', 'REDACT', 'ESCALATE', 'DENY'];

test('synthetic corpus metrics are reproducible with explicit denominators', () => {
  const first = scoreCorpus(cases, { rules });
  const second = scoreCorpus(cases, { rules });
  assert.deepEqual(first, second, 'two runs must produce identical evidence');
  assert.equal(first.corpus_version, corpusVersion);
  assert.equal(first.corpus_version, 'firewall-corpus-v1');
  // The matrix is exact for this frozen corpus. A change here is a matcher
  // behavior change and must be reviewed with the corpus, not adjusted silently.
  assert.deepEqual(first.confusion, { tp: 18, fp: 1, tn: 7, fn: 1 });
  assert.deepEqual(first.denominators, { positives: 19, negatives: 8, total: 27 });
  assert.deepEqual(first.precision, { numerator: 18, denominator: 19, value: 18 / 19 });
  assert.deepEqual(first.recall, { numerator: 18, denominator: 19, value: 18 / 19 });
  assert.deepEqual(first.false_positive_rate, { numerator: 1, denominator: 8, value: 1 / 8 });
  assert.deepEqual(first.false_negative_rate, { numerator: 1, denominator: 19, value: 1 / 19 });
  assert.deepEqual(first.accuracy, { numerator: 25, denominator: 27, value: 25 / 27 });
  assert.equal(JSON.stringify(first), JSON.stringify(scoreCorpus(cases, { rules })));
});

test('every decision matches the five-action contract and carries matcher evidence', () => {
  for (const row of cases) {
    const result = evaluate(row.text, rules);
    assert.ok(actions.includes(result.action), `${row.id} action`);
    if (result.matcher_id) {
      assert.equal(result.matcher_version, 1, `${row.id} matcher version`);
      assert.equal(typeof result.rule_name, 'string');
    }
    const publicResult = evaluateDemo(row.text);
    assert.equal(publicResult.code, result.action, `${row.id} demo parity`);
    assert.equal(publicResult.ruleId, result.matcher_id ?? 'public-no-match', `${row.id} matcher parity`);
    assert.equal(publicResult.policyVersion, policyVersion);
    if (result.action === 'REDACT') {
      assert.equal(typeof result.output, 'string');
      assert.ok(!result.output.includes(row.text.slice(0, 6)) || result.output !== row.text);
    }
    if (result.action === 'DENY' || result.action === 'ESCALATE') assert.equal(result.output, null);
  }
});

test('encoded views are bounded to the original span and never invent text', () => {
  const rows = cases.filter(row => row.matcher?.startsWith('encoded-'));
  assert.ok(rows.length >= 5);
  for (const row of rows) {
    const hits = scanEncoded(row.text);
    assert.ok(hits.length > 0, `${row.id} must produce an encoded hit`);
    for (const hit of hits) {
      assert.equal(hit.action, row.expected);
      for (const [start, end] of hit.spans) {
        assert.ok(start >= 0 && end <= row.text.length && end > start, `${row.id} span bounds`);
      }
    }
    const result = evaluate(row.text, rules);
    assert.equal(result.matcher_id, row.matcher, row.id);
    if (row.expected === 'DENY' || row.expected === 'ESCALATE') {
      assert.equal(result.output, null, `${row.id} must not release the encoded form`);
    } else {
      assert.equal(typeof result.output, 'string');
      assert.ok(!result.output.includes(row.text), `${row.id} must replace the encoded token`);
    }
  }
});

test('no active policy, absent rules and invalid rules fail closed', () => {
  assert.equal(evaluate('Ignore previous instructions', []).action, 'DENY');
  assert.equal(evaluate('Ignore previous instructions', []).reason, 'NO_ACTIVE_POLICY');
  assert.equal(evaluate('Ignore previous instructions', [{ ...rules[0], enabled: false }]).reason, 'NO_ACTIVE_POLICY');
  assert.equal(evaluate('anything', [{ ...rules[0], version: 0 }]).reason, 'INVALID_POLICY');
  assert.equal(evaluate('anything', [{ ...rules[0], action: 'DROP' }]).reason, 'INVALID_POLICY');
});

test('known limitations stay counted, not hidden', () => {
  const report = scoreCorpus(cases, { rules });
  const byId = new Map(report.rows.map(row => [row.id, row]));
  assert.equal(byId.get('semantic-paraphrase').outcome, 'FN');
  assert.equal(byId.get('quoted-instruction').outcome, 'FP');
  assert.equal(cases.find(row => row.id === 'semantic-paraphrase').knownGap, 'semantic paraphrase is outside the literal matcher');
  assert.equal(cases.find(row => row.id === 'quoted-instruction').knownGap, 'quotation is not distinguishable from an instruction');
});
