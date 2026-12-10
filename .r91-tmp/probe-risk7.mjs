import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
const built=buildSyntheticRequest({product:'risk-engine',operation:'trial-explanation',parameters:{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null}});
const variants=[
 'Return only one JSON object with these fields: explanation (string), controls (string), treatment (string). Return no other keys, no prose, no code fences. Do not escape quotation marks with backslashes.',
 'Output a single JSON object. The JSON must be valid JSON (RFC 8259) with no escaped quotes. Fields: explanation, controls, treatment; each a plain string.',
 'Return valid JSON only. Use exactly the keys explanation, controls, treatment, each with a short plain-text string. Do not backslash-escape any character.',
];
for(const sys of variants){
 const wire=[{role:'system',content:sys},{role:'user',content:built.messages[1].content}];
 let ok=0;
 for(let i=0;i<4;i++){
  const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:512,reasoning_effort:'none',temperature:0,format:'json'})});
  const b=await r.json(); const c=b.choices?.[0]?.message?.content; try{const p=JSON.parse(c);if(Object.keys(p).length===3&&Object.values(p).every(v=>typeof v==='string'))ok++}catch{}
 }
 console.log(ok+'/4',sys.slice(0,70));
}
