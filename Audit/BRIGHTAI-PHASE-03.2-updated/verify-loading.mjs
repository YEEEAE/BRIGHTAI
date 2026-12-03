import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createReadStream, statSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {once} from 'node:events';

const {chromium} = createRequire(process.env.PLAYWRIGHT_PACKAGE)('playwright');
const root = new URL('./', import.meta.url);
const types = {html:'text/html; charset=utf-8', css:'text/css', js:'application/javascript', webp:'image/webp', png:'image/png'};
const server = createServer((request, reply) => {
  const path = request.url === '/' ? 'index.html' : request.url.slice(1);
  if (!/^(?:[a-z-]+\.(?:js|css|html)|(?:art|layers|vendor)\/[a-z0-9.-]+\.(?:webp|png|js))$/i.test(path)) {
    reply.writeHead(404).end();
    return;
  }
  const file = new URL(path, root);
  try {
    reply.writeHead(200, {'Content-Type':types[path.split('.').at(-1)], 'Content-Length':statSync(file).size});
    createReadStream(file).pipe(reply);
  } catch {
    reply.writeHead(404).end();
  }
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  const passes = [];
  for (const width of [390,1440]) {
    const context = await browser.newContext({viewport:{width,height:900}});
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:200000,uploadThroughput:95000});
    await page.goto('http://127.0.0.1:'+server.address().port);
    const measured = await page.evaluate(async () => {
      await document.querySelector('#art img').decode();
      return {decodeReadyMs:performance.now(), art:performance.getEntriesByType('resource')
        .filter(resource => resource.name.endsWith('.webp'))
        .map(({name,duration,transferSize,decodedBodySize}) => ({name:new URL(name).pathname,duration,transferSize,decodedBodySize}))};
    });
    assert.equal(measured.art.length,1);
    assert.equal(measured.art[0].name,width===390?'/art/master-mobile-640.webp':'/art/master.webp');
    assert.ok(measured.art[0].transferSize>0);
    passes.push({width,...measured});
    await context.close();
  }
  await writeFile('evidence/loading.json',JSON.stringify({profile:{rttMs:100,downloadBytesPerSecond:200000,uploadBytesPerSecond:95000,cache:'disabled'},passes},null,2));
  console.log('PASS',JSON.stringify(passes));
} finally {
  await browser.close();
  server.close();
}
