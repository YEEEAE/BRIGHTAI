const schema = { type:'object', additionalProperties:false, required:['reply'], properties:{ reply:{ type:'string', minLength:1, maxLength:1200 } } };
const wire=[{role:'system',content:'Return only one JSON object matching this JSON Schema. No prose, no code fences: '+JSON.stringify(schema)},{role:'user',content:'احسب 7 + 5. اكتب الناتج فقط.'}];
const payload={model:'qwen3.5:4b',messages:wire,stream:false,max_tokens:512,reasoning_effort:'none'};
for(let i=1;i<=8;i++){
  const t=Date.now();
  const r=await fetch('http://127.0.0.1:11434/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
  const b=await r.json();
  const content=b.choices?.[0]?.message?.content;
  console.log(i,(Date.now()-t)+'ms','finish=',b.choices?.[0]?.finish_reason,'usage=',JSON.stringify(b.usage),'content=',JSON.stringify(content).slice(0,300));
}
