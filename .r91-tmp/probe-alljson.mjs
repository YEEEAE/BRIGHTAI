import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
const cases=[
 ['firewall','trial-explanation',{action:'REDACT'},{explanation:'string',recommendation:'string'}],
 ['risk-engine','trial-explanation',{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null},{explanation:'string',controls:'string',treatment:'string'}],
 ['human-gate','trial-advisory',{risk_level:'HIGH',score:9,residual_level:'MEDIUM',seeded:false},{recommendation:'string',considerations:'string'}],
 ['ledger','trial-explanation',{category:'approval'},{explanation:'string'}],
 ['secure-chat','trial-completion',{topic:'controls',detail:'standard'},{reply:'string'}],
];
const sysFor=keys=>`Return valid JSON only. Use exactly the keys: ${Object.entries(keys).map(([k,t])=>`${k} (${t})`).join(', ')}. Each value is a plain string. Do not backslash-escape any character, and return no other keys.`;
for(const [p,o,params,keys] of cases){
 const built=buildSyntheticRequest({product:p,operation:o,parameters:params});
 const wire=[{role:'system',content:sysFor(keys)},{role:'user',content:built.messages[1].content}];
 let ok=0, samples=[];
 for(let i=0;i<3;i++){
  const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:512,reasoning_effort:'none',temperature:0,format:'json'})});
  const b=await r.json(); const c=b.choices?.[0]?.message?.content;
  try{const parsed=JSON.parse(c);const good=Object.keys(parsed).length===Object.keys(keys).length&&Object.values(parsed).every(v=>typeof v==='string'&&v.trim().length>0);if(good)ok++;else samples.push(JSON.stringify(c).slice(0,120))}catch(e){samples.push('PARSE '+e.message.slice(0,50))}
 }
 console.log(ok+'/3',p,samples[0]??'');
}
