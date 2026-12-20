import { evaluateRisk, RISK_METHOD } from '../../../engines/governance/index.mjs';
import type { GenerativeUi } from '../../../scripts/ai-response-renderer';
import { riskLabels, type RiskScore } from './types';

const maxScore = RISK_METHOD.axes.likelihood.max * RISK_METHOD.axes.impact.max;
export const formatSimulationScore = (value: RiskScore) => `${value.score}/${maxScore} · ${riskLabels[value.risk_level]}`;
export const simulationRequiresReview = (value: RiskScore) => evaluateRisk(value).requires_human_review;
export const formatSimulationReview = (required: boolean) => required ? 'مطلوبة وفق الدرجة' : 'غير مطلوبة وفق الدرجة';
export const point = (value?: Pick<RiskScore, 'likelihood' | 'impact'>) => value && `${value.likelihood}-${value.impact}`;

export function consistentScore(value?: RiskScore) {
  if (!value || ![1, 2, 3].includes(value.likelihood) || ![1, 2, 3].includes(value.impact)) return false;
  const expected = evaluateRisk(value);
  return value.score === expected.score && value.risk_level === expected.risk_level;
}

export type SimulationResult = {
  capability_id: string;
  mode: string;
  model_used: boolean;
  deterministic: {
    assessment_id: string;
    method_version: string;
    stored_score: number;
    stored_risk_level: RiskScore['risk_level'];
    assessment_mutated: boolean;
  };
  baseline: RiskScore;
  proposed: RiskScore;
  delta: number;
  control_effectiveness_applied: boolean;
  generative_ui?: GenerativeUi;
};
export type Scenario = { number: number; assumption: string; result: SimulationResult };

