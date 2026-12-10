import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
const built=buildSyntheticRequest({product:'risk-engine',operation:'trial-explanation',parameters:{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null}});
const sys='Return only one JSON object with these fields: explanation (string), controls (string), treatment (string). Return no other keys, no prose, no code fences.';
const wire=[{role:'system',content:sys},{role:'user',content:built.messages[1].content}];
for(const mt of [512,1024,2048]){
 const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:mt,reasoning_effort:'none',temperature:0,format:'json'})});
 const b=await r.json(); const c=b.choices?.[0]?.message?.content;
 console.log('max',mt,'finish',b.choices?.[0]?.finish_reason,'usage',JSON.stringify(b.usage),'len',c?.length);
 console.log(JSON.stringify(c));
}
