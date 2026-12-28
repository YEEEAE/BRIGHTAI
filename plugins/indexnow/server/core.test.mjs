import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { configuration, readKey, validateUrls, checkOwnership, submit, ENDPOINT } from './core.mjs';

test('host validation and URL boundaries', () => {
  assert.equal(configuration({}).host, 'brightai.live');
  assert.throws(() => configuration({ INDEXNOW_HOST: 'localhost' }));
  assert.deepEqual(validateUrls(['https://brightai.live/a','https://brightai.live/a'], 'brightai.live'), ['https://brightai.live/a']);
  for (const url of ['https://evil.test/', 'https://brightai.live.evil.test/', 'file:///etc/passwd', 'https://user@brightai.live/', 'https://brightai.live:8443/', 'https://brightai.live/#x']) {
    assert.throws(() => validateUrls([url], 'brightai.live'));
  }
  assert.throws(() => validateUrls([], 'brightai.live'));
});

test('ownership and confirmed submission', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'indexnow-test-'));
  const key = '0123456789abcdef0123456789abcdef';
  const config = { host: 'brightai.live', keyFile: join(dir, key + '.txt') };
  try {
    await writeFile(config.keyFile, key);
    assert.equal(await readKey(config), key);
    const calls = [];
    const transport = async (url, options) => {
      calls.push({url, options});
      return url === ENDPOINT ? new Response(null, {status: 202}) : new Response(key);
    };
    await assert.rejects(submit(config, ['https://brightai.live/a'], false, transport));
    assert.equal(calls.length, 0);
    assert.deepEqual(await checkOwnership(config, transport), {verified:true, host:'brightai.live'});
    const result = await submit(config, ['https://brightai.live/a'], true, transport);
    assert.equal(result.status, 202);
    assert.equal(result.indexingConfirmed, false);
    assert.deepEqual(JSON.parse(calls.at(-1).options.body), {host:'brightai.live',key,urlList:['https://brightai.live/a']});
    await assert.rejects(submit(config, ['https://brightai.live/a'], true, async () => new Response('wrong')));
    await assert.rejects(submit(config, ['https://brightai.live/a'], true, async () => new Response(null, {status:404})));
    await assert.rejects(submit(config, ['https://brightai.live/a'], true, async (url) => {
      if (url === ENDPOINT) throw new Error('network');
      return new Response(key);
    }), /Receipt is unknown/);
  } finally { await rm(dir, {recursive:true, force:true}); }
});

test('stdio initialize, list and validate', async () => {
  const child = spawn(process.execPath, [new URL('./index.mjs', import.meta.url).pathname], {stdio:['pipe','pipe','pipe']});
  let output = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => output += chunk);
  const messages = [
    {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},
    {jsonrpc:'2.0',method:'notifications/initialized'},
    {jsonrpc:'2.0',id:2,method:'tools/list'},
    {jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'indexnow_validate',arguments:{urls:['https://brightai.live/test']}}},
    {jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'indexnow_submit',arguments:{urls:['https://brightai.live/test'],confirmed:false}}}
  ];
  child.stdin.end(messages.map(x => JSON.stringify(x)).join('\n') + '\n');
  const code = await new Promise((resolve, reject) => { child.on('exit', resolve); child.on('error', reject); });
  assert.equal(code, 0);
  const replies = output.trim().split('\n').map(x => JSON.parse(x));
  assert.equal(replies.length, 4);
  assert.equal(replies[0].result.serverInfo.name, 'indexnow');
  assert.equal(replies[1].result.tools.length, 3);
  assert.equal(JSON.parse(replies[2].result.content[0].text).count, 1);
  assert.equal(replies[3].result.isError, true);
});
