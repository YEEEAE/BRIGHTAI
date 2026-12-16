import { writeFileSync } from 'node:fs';
import { runLocalAdvisory } from '../src/server/ai/local-intelligence.mjs';
import { localModel } from '../src/server/secure-chat/ollama.mjs';
import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';

if (process.env.NODE_ENV !== 'test' || process.env.OLLAMA_BASE_URL !== 'http://127.0.0.1:11434/v1') throw Error('Local test only');
const cases = [
  ['firewall','trial-explanation',{action:'REDACT'}],
  ['risk-engine','trial-explanation',{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null}],
  ['human-gate','trial-advisory',{risk_level:'HIGH',score:9,residual_level:'MEDIUM',seeded:false}],
  ['ledger','trial-explanation',{category:'approval'},'ledger-evidence-v1'],
  ['secure-chat','trial-completion',{topic:'privacy',detail:'standard'}],
];
async function measure([product,operation,parameters,scenarioId]) {
  const built = buildSyntheticRequest({product,operation,parameters,scenarioId});
  const start = Date.now();
  try {
    const {receipt} = await runLocalAdvisory({tenantId:'synthetic-benchmark',product,operation,model:localModel,
      messages:built.messages,scenario:{id:built.scenarioId,parameters:built.parameters},validate:value=>value});
    return {product,ms:Date.now()-start,receipt};
  } catch(error) { return {product,ms:Date.now()-start,error:error.code ?? 'FAILED'}; }
}
if (process.argv.includes('--warmup')) {
  const result = await measure(cases[0]);
  console.log('Firewall warm-up', result.ms, result.error ?? 'PASS');
  process.exit(result.receipt ? 0 : 1);
}
const runs = [];
for (const concurrency of [1,1,1,5,10,20,50]) {
  if (concurrency > 1 && process.env.OLLAMA_MAX_CONCURRENCY !== '1') break;
  const start = Date.now();
  const rows = [];
  if (concurrency === 1) for (const item of cases) rows.push(await measure(item));
  else rows.push(...await Promise.all(Array.from({length:concurrency},(_,i)=>measure(cases[i%5]))));
  runs.push({concurrency,elapsedMs:Date.now()-start,rows});
  console.log(concurrency, rows.filter(r=>r.receipt).length, rows.find(r=>r.error)?.error);
  writeFileSync('Audit/R12.6/MODEL-RECEIPTS/local.json',JSON.stringify(runs,null,2));
  if (rows.some(r=>r.error && r.error !== 'PROVIDER_BUSY')) break;
}
