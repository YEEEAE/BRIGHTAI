import { createServer } from 'node:https';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { hash, route, verifier, validKey } from '../../src/server/ai/inference-auth.mjs';

const model = 'qwen3.5:4b';
const base = 'http://127.0.0.1:11434';
const operations = new Set(['firewall/trial-explanation','risk-engine/trial-explanation',
  'human-gate/trial-advisory','ledger/trial-explanation','secure-chat/trial-completion']);

export function gateway({ tls, key, digest, approved, expires, request = fetch }) {
  const verify = verifier(key, digest);
  const until = Date.parse(expires);
  if (!Number.isFinite(until) || !approved || Object.entries(approved).some(([h,op]) =>
    !validKey(h) || !operations.has(op))) throw Error('Invalid approval manifest');
  const busy = new Set();
  const counters = { accepted: 0, denied: 0, errors: 0, tokens: 0 };
  let windowStart = Date.now(), count = 0;
  const server = createServer({ ...tls, minVersion:'TLSv1.3', requestTimeout:10000, headersTimeout:5000,
    maxHeaderSize:4096 }, async (req, res) => {
    const start = Date.now();
    const cancel = new AbortController();
    res.on('close', () => cancel.abort());
    const signal = AbortSignal.any([cancel.signal,AbortSignal.timeout(85000)]);
    const end = (status, data = {}) => {
      if (status >= 500) counters.errors++;
      else if (status >= 400) counters.denied++;
      res.writeHead(status, {'content-type':'application/json','cache-control':'no-store','connection':'close'});
      res.end(JSON.stringify(data));
    };
    let lane;
    try {
      if (req.method !== 'POST' || req.url !== route) return end(404);
      if (start - windowStart >= 60000) { windowStart = start; count = 0; }
      if (++count > 120) return end(429);
      if (req.headers['content-type'] !== 'application/json' || !(Number(req.headers['content-length']) <= 3328)) return end(413);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      if (!verify(req.headers,body)) return end(401);
      const op = approved[hash(body)];
      if (!operations.has(op) || Date.now() >= until) return end(403);
      const input = JSON.parse(body);
      if (input.model !== model || input.stream !== false || !Number.isInteger(input.max_tokens) ||
          input.max_tokens < 1 || input.max_tokens > 512 || !Array.isArray(input.messages) ||
          Object.keys(input).some(k => !['model','messages','stream','max_tokens','reasoning_effort','temperature','format','response_format'].includes(k))) return end(400);
      const group = op.startsWith('secure-chat/') ? 'chat' : 'advisory';
      if (busy.has(group)) return end(429);
      busy.add(group);
      lane = group;
      const tags = await request(base+'/api/tags',{signal,redirect:'error'});
      if (!tags.ok || !(await tags.json()).models.some(m => m.name === model && m.digest === digest)) return end(503);
      const upstream = await request(base+route,{method:'POST',body,signal,redirect:'error',headers:{'content-type':'application/json'}});
      if (!upstream.ok) return end(502);
      const result = await upstream.json();
      if (result.model !== model || !Number.isSafeInteger(result.usage?.total_tokens) ||
          result.usage.total_tokens < 1 || result.usage.total_tokens > 4096 ||
          JSON.stringify(result).length > 131072 || Date.now() >= until) return end(502);
      counters.accepted++;
      counters.tokens += result.usage.total_tokens;
      const id = req.headers['x-aigas-id'];
      res.setHeader('x-aigas-id',id);
      res.setHeader('x-aigas-model',digest);
      console.info(JSON.stringify({id,op,ms:Date.now()-start,tokens:result.usage.total_tokens}));
      end(200,result);
    } catch {
      if (!res.destroyed && !res.headersSent) end(signal.aborted ? 504 : 502);
    } finally {
      if (lane) busy.delete(lane);
    }
  });
  server.maxConnections = 32;
  server.setTimeout(90000, socket=>socket.destroy());
  server.metrics = () => ({...counters, active:busy.size});
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = name => readFileSync(process.env.CREDENTIALS_DIRECTORY+'/'+name,'utf8').trim();
  const manifest = JSON.parse(read('approval'));
  const server = gateway({tls:{key:read('tls-key'),cert:read('tls-cert')},key:read('signing-key'),
    digest:manifest.digest,approved:manifest.approved,expires:manifest.expires});
  setInterval(()=>console.info(JSON.stringify(server.metrics())),30000).unref();
  server.listen(8443,'127.0.0.1');
}
