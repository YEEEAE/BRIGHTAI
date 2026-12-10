import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
const built=buildSyntheticRequest({product:'risk-engine',operation:'trial-explanation',parameters:{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null}});
const variants=[
 'Return only one JSON object with exactly these string fields: explanation, controls, treatment. No other keys, no prose, no code fences.',
 'Return only one JSON object. Keys: explanation, controls, treatment. All values are plain strings. No other keys.',
];
for(const sys of variants){
 const wire=[{role:'system',content:sys},{role:'user',content:built.messages[1].content}];
 for(let i=0;i<3;i++){
  const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:512,reasoning_effort:'none',temperature:0,format:'json'})});
  const b=await r.json(); const c=b.choices?.[0]?.message?.content;
  let keys=null; try{keys=Object.keys(JSON.parse(c))}catch{}
  console.log(JSON.stringify(sys).slice(0,40),i,keys);
 }
}
