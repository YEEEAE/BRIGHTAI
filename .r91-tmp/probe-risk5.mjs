import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
const built=buildSyntheticRequest({product:'risk-engine',operation:'trial-explanation',parameters:{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null}});
const sys='Return only one JSON object with these fields: explanation (string), controls (string), treatment (string). Return no other keys, no prose, no code fences.';
const wire=[{role:'system',content:sys},{role:'user',content:built.messages[1].content}];
for(let i=0;i<6;i++){
 const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:512,reasoning_effort:'none',temperature:0,format:'json'})});
 const b=await r.json(); const c=b.choices?.[0]?.message?.content;
 let err=null; try{const p=JSON.parse(c); err=JSON.stringify(Object.keys(p))}catch(e){err='PARSE:'+e.message.slice(0,60)}
 console.log(i,'finish',b.choices?.[0]?.finish_reason,'usage',b.usage?.completion_tokens,err,JSON.stringify(c).slice(0,120));
}
const ledger=buildSyntheticRequest({product:'ledger',operation:'trial-explanation',parameters:{category:'approval'}});
const sys2='Return only one JSON object with these fields: explanation (string). Return no other keys, no prose, no code fences.';
const w2=[{role:'system',content:sys2},{role:'user',content:ledger.messages[1].content}];
for(let i=0;i<4;i++){
 const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',messages:w2,stream:false,max_tokens:512,reasoning_effort:'none',temperature:0,format:'json'})});
 const b=await r.json(); const c=b.choices?.[0]?.message?.content;
 let err=null; try{const p=JSON.parse(c); err=JSON.stringify(Object.keys(p))}catch(e){err='PARSE:'+e.message.slice(0,60)}
 console.log('L',i,err,JSON.stringify(c).slice(0,180));
}
