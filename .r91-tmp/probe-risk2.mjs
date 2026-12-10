import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
const built=buildSyntheticRequest({product:'risk-engine',operation:'trial-explanation',parameters:{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null}});
const variants=[
 {name:'json_object', body:{response_format:{type:'json_object'}}, sys:'Return only one JSON object with exactly these string keys: explanation, controls, treatment. No prose, no code fences.'},
 {name:'format-json', body:{format:'json'}, sys:'Return only one JSON object with exactly these string keys: explanation, controls, treatment. No prose, no code fences.'},
 {name:'plain-terse', body:{}, sys:'Return only one compact JSON object with exactly three string fields: explanation, controls, treatment. No markdown.'},
];
for(const v of variants){
 const wire=[{role:'system',content:v.sys+' '+JSON.stringify({explanation:'string',controls:'string',treatment:'string'})},{role:'user',content:built.messages[1].content}];
 const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:512,reasoning_effort:'none',temperature:0,...v.body})});
 const b=await r.json(); console.log('===',v.name,'status',r.status,'error',JSON.stringify(b.error||null).slice(0,150));
 const c=b.choices?.[0]?.message?.content; if(typeof c!=='string'){console.log('NO CONTENT');continue;} console.log(JSON.stringify(c).slice(0,600));
 try{const p=JSON.parse(c);console.log('PARSE OK keys',Object.keys(p))}catch(e){console.log('PARSE FAIL',e.message.slice(0,80))}
}
