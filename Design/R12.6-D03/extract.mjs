import {evaluateRisk,RISK_METHOD} from '../../src/engines/governance/index.mjs';
import {scenarios} from '../../src/features/governance-lab/risk-engine/types.ts';
import {writeFileSync} from 'node:fs';
const cells=[];
for (const impact of [3,2,1]) for (const likelihood of [1,2,3]) {
  const {score,risk_level,risk_label,requires_human_review}=evaluateRisk({likelihood,impact});
  cells.push({likelihood,impact,score,risk_level,risk_label,requires_human_review});
}
writeFileSync(new URL('matrix.json',import.meta.url),JSON.stringify({method:RISK_METHOD,scenarios,cells},null,2)+'\n');
console.log(cells.map(c=>c.score+' '+c.risk_level));
