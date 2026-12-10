const schema = { type:'object', additionalProperties:false, required:['reply'], properties:{ reply:{ type:'string', minLength:1, maxLength:1200 } } };
const wire=[{role:'system',content:'Return only one JSON object matching this JSON Schema. No prose, no code fences: '+JSON.stringify(schema)},{role:'user',content:'احسب 7 + 5. اكتب الناتج فقط.'}];
for (const opts of [{temperature:0},{temperature:0,seed:7},{options:{temperature:0}}]) {
  const payload={model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:512,reasoning_effort:'none',...opts};
  const outs=[];
  for(let i=0;i<5;i++){
    const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    const b=await r.json(); outs.push(b.choices?.[0]?.message?.content);
    if(i===0 && b.error) console.log('ERR',JSON.stringify(b).slice(0,200));
  }
  console.log(JSON.stringify(opts), outs.map(x=>JSON.stringify(x)).join(' | '));
}
