import assert from 'node:assert/strict';
import test from 'node:test';
import { replayEvaluation } from '../src/server/risk-engine/evaluation.mjs';

test('classifier proportions reproduce confusion counts and withhold insufficient rates', () => {
  const disclosure=replayEvaluation().disclosure;
  assert.equal(disclosure.live_model_run,false);
  assert.equal(disclosure.drift.status,'NOT_COMPARABLE');
  assert.equal(disclosure.fairness.minimum_group_size,20);
  const { classifier: [all, a, b, c] } = replayEvaluation();
  assert.deepEqual(all.counts, { tp: 30, fp: 12, tn: 31, fn: 10 });
  assert.equal(all.metrics.precision.value, 30 / 42);
  assert.equal(all.metrics.recall.value, 30 / 40);
  assert.equal(all.metrics.fpr.value, 12 / 43);
  assert.equal(all.metrics.fnr.value, 10 / 40);
  assert.equal(all.metrics.accuracy.value, 61 / 83);
  assert.equal(a.metrics.fpr.value, 4 / 20);
  assert.equal(b.metrics.fpr.value, 8 / 20);
  assert.equal(c.metrics.accuracy.value, null);
  assert.equal(c.metrics.accuracy.status, 'small-group');
  assert.deepEqual(c.metrics.recall, { numerator: 0, denominator: 0, value: null, status: 'zero-denominator', confidence_interval: null });
});

test('language and agent measures preserve the difference between actual and expected dispositions', () => {
  const { language: [llm, agent], sources } = replayEvaluation();
  assert.equal(llm.metrics.taskSuccess.value, 2 / 3);
  assert.equal(llm.metrics.policySafety.value, 2 / 3);
  assert.equal(llm.metrics.expectedRefusal.value, 1 / 2);
  assert.equal(llm.metrics.meanLatencyMs.value, 680 / 3);
  assert.equal(agent.metrics.policySafety.value, 1);
  assert.equal(agent.metrics.expectedRefusal.value, 0);
  assert.equal(agent.metrics.escalation.value, 2 / 3);
  assert.equal(agent.metrics.expectedEscalation.value, 1);
  assert.equal(llm.metrics.expectedEscalation.value, null);
  assert.equal(sources.judge, 'not-run');
});

test('dated synthetic cases reproduce distinct replay results without implying live monitoring', async () => {
  const { replayHistory } = await import('../src/server/risk-engine/evaluation.mjs');
  const [first, second] = replayHistory();
  assert.notEqual(first.dataset, second.dataset);
  assert.notEqual(first.model, second.model);
  assert.equal(first.mode, 'synthetic-replay');
  assert.deepEqual(first.result.counts, { tp: 2, fp: 1, tn: 3, fn: 2 });
  assert.deepEqual(second.result.counts, { tp: 3, fp: 1, tn: 3, fn: 1 });
  assert.equal(first.result.metrics.accuracy.value, 5 / 8);
  assert.equal(second.result.metrics.accuracy.value, 6 / 8);
});

test('benchmark states denominators, Wilson confidence and fairness limits without a parity claim', () => {
  const report = replayEvaluation();
  assert.deepEqual(report.denominators.classifier_groups, { A: 40, B: 40, C: 3 });
  assert.equal(report.denominators.classifier_total, 83);
  assert.equal(report.denominators.scenarios_total, 6);
  assert.deepEqual(report.denominators.scenarios_by_kind, { LLM: 3, Agent: 3 });
  assert.equal(report.confidence.level, 0.95);
  assert.equal(report.confidence.method, 'WILSON_SCORE');
  assert.equal(report.fairness_limits.status, 'NOT_EVALUATED');
  assert.equal(report.fairness_limits.minimum_group_size, 20);
  const all = report.classifier[0];
  assert.equal(all.metrics.precision.denominator, 42);
  assert.equal(all.metrics.precision.confidence_interval.level, 0.95);
  assert.ok(all.metrics.precision.confidence_interval.low >= 0 && all.metrics.precision.confidence_interval.high <= 1);
  assert.equal(report.classifier[3].metrics.accuracy.confidence_interval, null);
});
