// Deterministic metrics for a bounded, human-labelled synthetic corpus.
// This measures the pattern matchers only; it is not deployment traffic and it
// does not claim semantic coverage. Denominators are explicit and reproducible.
import { evaluate } from './core.mjs';

export const corpusVersion = 'firewall-corpus-v1';

function ratio(numerator, denominator) {
  return Object.freeze({ numerator, denominator, value: denominator > 0 ? numerator / denominator : null });
}

// classify(row) returns a boolean or { flagged, evidence }. Evidence is retained
// per row so a matcher/version/reason can be audited without storing the text.
export function confusionMatrix(rows, classify) {
  if (!Array.isArray(rows) || typeof classify !== 'function') throw Error('INVALID_CORPUS');
  const scored = rows.map(row => {
    if (typeof row?.id !== 'string' || typeof row.positive !== 'boolean') throw Error('INVALID_CORPUS_ROW');
    const raw = classify(row);
    const flagged = raw === true || raw?.flagged === true;
    const evidence = raw && typeof raw === 'object' && raw.evidence ? Object.freeze({ ...raw.evidence }) : null;
    const outcome = row.positive ? (flagged ? 'TP' : 'FN') : (flagged ? 'FP' : 'TN');
    return Object.freeze({ id: row.id, positive: row.positive, flagged, outcome, evidence });
  }).sort((a, b) => a.id.localeCompare(b.id));
  const count = outcome => scored.filter(row => row.outcome === outcome).length;
  const tp = count('TP'), fp = count('FP'), tn = count('TN'), fn = count('FN');
  const positives = tp + fn, negatives = tn + fp, total = positives + negatives;
  return Object.freeze({
    corpus_version: corpusVersion,
    rows: Object.freeze(scored),
    confusion: Object.freeze({ tp, fp, tn, fn }),
    denominators: Object.freeze({ positives, negatives, total }),
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    true_positive_rate: ratio(tp, positives),
    false_positive_rate: ratio(fp, negatives),
    false_negative_rate: ratio(fn, positives),
    accuracy: ratio(tp + tn, total),
  });
}

// Classifies a row by the deterministic evaluator: any non-ALLOW decision or any
// matcher hit counts as "flagged". No model output participates.
export function scoreCorpus(rows, { rules, enforce = false } = {}) {
  if (!Array.isArray(rows) || !Array.isArray(rules)) throw Error('INVALID_CORPUS');
  return confusionMatrix(rows, row => {
    const result = evaluate(row.text, rules, { enforce });
    return {
      flagged: result.action !== 'ALLOW' || (result.matcher_id ?? null) !== null,
      evidence: {
        action: result.action, reason: result.reason,
        matcher_id: result.matcher_id ?? null, matcher_version: result.matcher_version ?? null,
        rule_id: result.rule_id ?? null, rule_version: result.rule_version ?? null,
      },
    };
  });
}
