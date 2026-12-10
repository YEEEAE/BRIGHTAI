import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
const built=buildSyntheticRequest({product:'risk-engine',operation:'trial-explanation',parameters:{likelihood:2,impact:3,inherent_level:'MEDIUM',residual_level:null}});
const systems=[
 'Return these fields, one per line, as KEY: value. Keys: explanation, controls, treatment. Do not use quotes, braces, or JSON.',
 'Respond with three lines only. Line format KEY: value. Keys in order: explanation, controls, treatment. No quotes or braces.',
];
for(const sys of systems){
 const wire=[{role:'system',content:sys},{role:'user',content:built.messages[1].content}];
 for(let i=0;i<3;i++){
  const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:512,reasoning_effort:'none',temperature:0})});
  const b=await r.json(); const c=b.choices?.[0]?.message?.content;
  const lines=String(c).split(/\r?\n/).filter(l=>l.trim());
  const parsed={}; for(const line of lines){const m=/^\s*(explanation|controls|treatment)\s*:\s*(.+)$/i.exec(line); if(m) parsed[m[1].toLowerCase()]=m[2].replace(/^["']|["']$/g,'').trim();}
  console.log(i,Object.keys(parsed).length,JSON.stringify(c).slice(0,180));
 }
 console.log('---');
}
