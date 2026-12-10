import { runLocalAdvisory } from '../src/server/ai/local-intelligence.mjs';
import { localModel } from '../src/server/secure-chat/ollama.mjs';
import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
import { contextReceipt } from '../src/server/secure-chat/context.mjs';
process.env.NODE_ENV='test'; process.env.AIGAS_SC_PROVIDER='ollama'; process.env.OLLAMA_MODEL='qwen3.5:4b';
process.env.OLLAMA_BASE_URL='http://127.0.0.1:11434/v1'; process.env.OLLAMA_TIMEOUT_MS='90000';
process.env.AIGAS_SC_CONTEXT_KEY='r91-context-key-0123456789abcdef0123456789';
const cases=[
 ['firewall','trial-explanation',{action:'REDACT'}],
 ['firewall','trial-explanation',{action:'ESCALATE'},'firewall-followup-v1'],
 ['risk-engine','trial-explanation',{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null}],
 ['human-gate','trial-advisory',{risk_level:'HIGH',score:9,residual_level:'MEDIUM',seeded:false}],
 ['ledger','trial-explanation',{category:'approval'},'ledger-evidence-v1'],
 ['secure-chat','trial-completion',{topic:'privacy',detail:'standard'}],
];
const validate={ 'firewall/trial-explanation':v=>v,'risk-engine/trial-explanation':v=>v,'human-gate/trial-advisory':v=>v,'ledger/trial-explanation':v=>v,'secure-chat/trial-completion':v=>{if(!v.reply)throw new Error('no reply');return v;} };
for(const [product,operation,parameters,scenarioId] of cases){
 const built=buildSyntheticRequest({product,operation,parameters,scenarioId});
 const t=Date.now();
 try{
  const r=await runLocalAdvisory({tenantId:'synthetic-tenant',product,operation,model:localModel,messages:built.messages,
   scenario:{id:built.scenarioId,parameters:built.parameters},validate:validate[`${product}/${operation}`]});
  console.log('OK',product,Date.now()-t+'ms','model='+r.receipt.servedModel,'tokens='+r.receipt.totalTokens,'scenario='+r.receipt.synthetic.scenarioId,JSON.stringify(r.value).slice(0,120));
 }catch(e){console.log('ERR',product,Date.now()-t+'ms',e.code,e.message)}
}
// multi-turn
const built=buildSyntheticRequest({product:'secure-chat',operation:'trial-completion',parameters:{topic:'controls',detail:'brief'}});
const scope={tenantId:'synthetic-tenant',userId:'synthetic-user',sessionId:'synthetic-session'};
async function turn(history, text){
 const user={role:'user',content:text};
 const receipt=history.length?contextReceipt(scope,history):undefined;
 const messages=[built.messages[0],...history,user];
 const t=Date.now();
 try{const r=await runLocalAdvisory({tenantId:scope.tenantId,product:'secure-chat',operation:'trial-completion',model:localModel,messages,scenario:{id:built.scenarioId,parameters:built.parameters},contextScope:history.length?scope:undefined,contextReceipt:receipt,validate:v=>v});
  console.log('CHAT OK',Date.now()-t+'ms',JSON.stringify(r.value).slice(0,160));
  return {role:'assistant',content:r.value.reply};
 }catch(e){console.log('CHAT ERR',e.code,e.message);throw e}
}
const history=[]; let assistant=await turn(history,built.messages[1].content); history.push(built.messages[1],assistant);
assistant=await turn(history,built.followUps[1].content); history.push({role:'user',content:built.followUps[1].content},assistant);
assistant=await turn(history,built.followUps[2].content);
