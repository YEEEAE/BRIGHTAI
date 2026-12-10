import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
const built=buildSyntheticRequest({product:'risk-engine',operation:'trial-explanation',parameters:{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null}});
const schema={type:'object',additionalProperties:false,required:['explanation','controls','treatment'],properties:{explanation:{type:'string',minLength:2,maxLength:450},controls:{type:'string',minLength:2,maxLength:450},treatment:{type:'string',minLength:2,maxLength:450}}};
const wire=[{role:'system',content:'Return only one JSON object matching this JSON Schema. No prose, no code fences: '+JSON.stringify(schema)},{role:'user',content:built.messages[1].content}];
for(let i=0;i<4;i++){
 const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:512,reasoning_effort:'none',temperature:0})});
 const b=await r.json(); const c=b.choices?.[0]?.message?.content;
 console.log('---',i,'finish',b.choices?.[0]?.finish_reason,'usage',JSON.stringify(b.usage)); console.log(JSON.stringify(c));
}
