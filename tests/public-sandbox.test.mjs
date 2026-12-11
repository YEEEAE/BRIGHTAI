import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicSandbox} from '../src/server/ai/public-sandbox-limiter.mjs';
const env={NODE_ENV:'development',AIGAS_PUBLIC_DEMO_GROQ_ENABLED:'true',AIGAS_PUBLIC_DEMO_DAILY_REQUESTS:'10',GROQ_API_KEY:'private-test-key',GROQ_MODEL:'test'};
const req=(extra={},origin='http://localhost:4321')=>new Request('http://localhost:4321/api/public-demo/groq-sandbox',{method:'POST',headers:{origin},body:JSON.stringify({text:'لخص دليل عام',sessionId:'test',consent:{syntheticOnly:true,regionAndTermsAccepted:true},...extra})});

test('served sandbox returns a no-store fallback even with legacy enablement', async t => {
  const names = ['AIGAS_PUBLIC_DEMO_GROQ_ENABLED', 'AIGAS_PUBLIC_DEMO_DAILY_REQUESTS', 'GROQ_API_KEY', 'GROQ_MODEL'];
  for (const name of names) {
    const previous = process.env[name];
    process.env[name] = env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  const transport = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected provider call'));
  const result = await publicSandbox({ request: req({}, 'https://brightai.live'), clientAddress: '192.0.2.1' });
  assert.equal(result.status, 503);
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await result.json(), { code: 'DISABLED', fallback: true });
  assert.equal(transport.mock.callCount(), 0);
});

test('transitive sandbox import graph has no database driver or query',async()=>{
 const {readFile}=await import('node:fs/promises');const seen=new Set();
 async function walk(url){if(seen.has(url.href))return;seen.add(url.href);const source=await readFile(url,'utf8');assert.doesNotMatch(source,/from\s+['"](?:pg|@neon)|\b(?:pool\.query|connectDatabase|DATABASE_URL)\b/);for(const m of source.matchAll(/from\s+['"](\.[^'"]+)['"]/g))await walk(new URL(m[1],url));}
 await walk(new URL('../src/server/ai/public-sandbox-limiter.mjs',import.meta.url));
});
