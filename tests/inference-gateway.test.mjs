import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { request } from 'node:https';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { gateway } from '../infra/inference/gateway.mjs';
import { hash, route, sign, verifier } from '../src/server/ai/inference-auth.mjs';

const key = randomBytes(32).toString('hex'), digest = hash('fixture');
const payload = JSON.stringify({model:'qwen3.5:4b',messages:[{role:'user',content:'synthetic'}],stream:false,max_tokens:32});
test('signatures bind bytes, clock, key, nonce and model digest', () => {
  const accept = verifier(key,digest);
  const headers = sign(payload,key,digest);
  assert.equal(accept(headers,payload+' '),false);
  assert.equal(accept(sign(payload,key,hash('other')),payload),false);
  assert.equal(accept(sign(payload,hash('wrong'),digest),payload),false);
  assert.equal(accept(headers,payload,Date.now()+31000),false);
  assert.equal(accept(headers,payload),true);
  assert.equal(accept(headers,payload),false);
});
test('TLS gateway rejects unauthorized requests before contacting a simulated model',async t=>{
  const dir = mkdtempSync(tmpdir()+'/brightai-tls-');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost',
    '-keyout',dir+'/key','-out',dir+'/cert'],{stdio:'ignore'});
  const tls = {key:readFileSync(dir+'/key'),cert:readFileSync(dir+'/cert')};
  let calls = 0, loaded = digest, hold;
  const server = gateway({tls,key,digest,approved:{[hash(payload)]:'secure-chat/trial-completion'},
    expires:new Date(Date.now()+60000).toISOString(),request:async url=>{
      calls++;
      if (url.endsWith('/tags')) return Response.json({models:[{name:'qwen3.5:4b',digest:loaded}]});
      if (hold) await hold;
      return Response.json({model:'qwen3.5:4b',usage:{total_tokens:12}});
    }});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const send = (body,headers=sign(body,key,digest),ca=tls.cert)=>new Promise((resolve,reject)=>{
    const req = request({host:'127.0.0.1',servername:'localhost',agent:false,ca,port:server.address().port,
      method:'POST',path:route,headers:{...headers,'content-type':'application/json'}},res=>{
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error',reject);
    req.end(body);
  });
  await assert.rejects(send(payload,{},[]),{code:'DEPTH_ZERO_SELF_SIGNED_CERT'});
  assert.equal(await send(payload,{}),401);
  assert.equal(await send('x'.repeat(3400)),413);
  assert.equal(await send(payload.replace('synthetic','unapproved')),403);
  assert.equal(calls,0);
  loaded = 'wrong';
  assert.equal(await send(payload),503);
  assert.equal(calls,1);
  loaded = digest;
  const signed = sign(payload,key,digest);
  let release;
  hold = new Promise(resolve=>{release=resolve;});
  const first = send(payload,signed);
  try {
    for(let i=0;i<100 && calls<3;i++) await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(await send(payload),429);
  } finally { release(); }
  assert.equal(await first,200);
  assert.equal(await send(payload,signed),401);
  assert.equal(server.metrics().tokens,12);
});
